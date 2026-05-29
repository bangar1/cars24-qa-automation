"""Cross-project analytics endpoints: global stats, live runs, agent stats."""

from __future__ import annotations

import json
from collections import Counter
from typing import Any

from fastapi import APIRouter

from .. import db
from ..store import RUNS

router = APIRouter(tags=["stats"])


@router.get("/api/stats/heatmap")
async def heatmap(days: int = 14) -> dict[str, Any]:
    """Project × test × day heatmap for the Reports dashboard."""
    days = max(7, min(60, int(days)))
    return await db.aio(db.compute_heatmap_data, days)


@router.get("/api/stats")
async def global_stats() -> dict[str, Any]:
    """Top-line metrics across all projects."""
    def _query():
        with db.cursor() as cur:
            project_count = cur.execute("SELECT COUNT(*) AS n FROM projects").fetchone()["n"]
            test_count = cur.execute("SELECT COUNT(*) AS n FROM tests").fetchone()["n"]
            discovered_count = cur.execute(
                "SELECT COUNT(*) AS n FROM tests WHERE source = 'discovered'"
            ).fetchone()["n"]
            run_count = cur.execute("SELECT COUNT(*) AS n FROM runs").fetchone()["n"]

            tr_rows = cur.execute(
                "SELECT status FROM test_runs"
            ).fetchall()
            statuses = Counter(r["status"] for r in tr_rows)
            total_tr = sum(statuses.values())
            passed = statuses.get("passed", 0) + statuses.get("completed", 0)
            failed = statuses.get("failed", 0) + statuses.get("error", 0)

            recent_runs = cur.execute(
                """SELECT r.*, p.name AS project_name
                   FROM runs r JOIN projects p ON p.id = r.project_id
                   ORDER BY r.started_at DESC LIMIT 8"""
            ).fetchall()

            return {
                "projects": project_count,
                "tests": test_count,
                "tests_discovered": discovered_count,
                "tests_manual": test_count - discovered_count,
                "runs": run_count,
                "test_runs_total": total_tr,
                "test_runs_passed": passed,
                "test_runs_failed": failed,
                "pass_rate": round(100 * passed / (passed + failed)) if (passed + failed) > 0 else None,
                "recent_runs": [
                    {
                        "id": r["id"],
                        "project_id": r["project_id"],
                        "project_name": r["project_name"],
                        "status": r["status"],
                        "started_at": r["started_at"],
                        "finished_at": r["finished_at"],
                        "passed": r["passed_count"],
                        "failed": r["failed_count"],
                    }
                    for r in recent_runs
                ],
            }
    return await db.aio(_query)


@router.get("/api/live-runs")
async def live_runs() -> dict[str, Any]:
    """Currently-running runs across all projects (from in-memory state).

    NOTE: the path is `/api/live-runs` (not `/api/runs/live`) because the
    parametric `/api/runs/{run_id}` route in routes/runs.py is registered
    first and would swallow the literal `live` segment as a run_id. Same
    fix we applied to past-runs earlier. The frontend's `api.liveRuns()`
    helper hits this URL.
    """
    items: list[dict[str, Any]] = []
    for run_id, state in RUNS.items():
        if state.status != "running":
            continue
        # Pull project context from DB
        run_row = await db.aio(db.get_run, run_id)
        if not run_row:
            continue
        proj = await db.aio(db.get_project, state.project_id)
        # Count progress from the events log
        started = sum(1 for e in state.events_log if e["type"] == "test_started")
        finished = sum(1 for e in state.events_log if e["type"] == "test_finished")
        steps = sum(1 for e in state.events_log if e["type"] == "step")
        items.append({
            "run_id": run_id,
            "project_id": state.project_id,
            "project_name": proj["name"] if proj else state.project_id,
            "status": state.status,
            "started_at": run_row.get("started_at"),
            "test_count": run_row.get("test_count", 0),
            "tests_started": started,
            "tests_finished": finished,
            "step_count": steps,
        })
    return {"running": items, "count": len(items)}


@router.get("/api/agents/stats")
async def agent_stats() -> dict[str, Any]:
    """Per-agent statistics — surfaces the multi-agent architecture."""
    def _query():
        from ..config import DEFAULT_MODEL, DISCOVERY_MODEL, EXECUTOR_MODEL
        with db.cursor() as cur:
            discovered = cur.execute(
                "SELECT COUNT(*) AS n FROM tests WHERE source = 'discovered'"
            ).fetchone()["n"]
            manual = cur.execute(
                "SELECT COUNT(*) AS n FROM tests WHERE source = 'manual'"
            ).fetchone()["n"]
            total_tests = discovered + manual

            tr_rows = cur.execute(
                "SELECT status, critic_grade, failure_narrative FROM test_runs"
            ).fetchall()
            tr_count = len(tr_rows)
            evidence_count = cur.execute("SELECT COUNT(*) AS n FROM evidence").fetchone()["n"]
            avg_steps = round(evidence_count / tr_count, 1) if tr_count else 0

            critic_grades = Counter(r["critic_grade"] for r in tr_rows if r["critic_grade"])
            critic_audited = sum(critic_grades.values())
            hallucinated = critic_grades.get("unverified_pass", 0)

            narrative_count = sum(1 for r in tr_rows if r["failure_narrative"])

            return {
                "discovery": {
                    "model": DISCOVERY_MODEL,
                    "tests_proposed": discovered,
                    "manual_tests": manual,
                    "share_of_authored": (
                        round(100 * discovered / total_tests) if total_tests else None
                    ),
                },
                "executor": {
                    "model": EXECUTOR_MODEL,
                    "test_runs": tr_count,
                    "avg_steps": avg_steps,
                    "screenshots_captured": evidence_count,
                },
                "critic": {
                    "model": EXECUTOR_MODEL,
                    "audits_performed": critic_audited,
                    "grades": dict(critic_grades),
                    "hallucinations_caught": hallucinated,
                },
                "narrative": {
                    "model": EXECUTOR_MODEL,
                    "narratives_written": narrative_count,
                },
            }
    return await db.aio(_query)


@router.get("/api/past-runs")
async def past_runs(limit: int = 30, job_id: str | None = None) -> dict[str, Any]:
    """Completed / failed runs across all projects — powers the Past
    Executions page. Returns the same shape per run as the live endpoint
    plus project_name, target_type, pass_rate, duration_seconds, and (if
    the run was kicked off as part of a job) the job's id/name/kind/surface
    so the UI can group + filter without extra round-trips.

    Pass ``job_id`` to scope to a single automation job — for the per-job
    'Recent executions' table.

    Runs that belong to a job also get a CodeVigil-style ``build_number``
    (per-job sequence with a 2800 offset so demo numbers read like '#2836').
    """
    limit = max(1, min(200, int(limit)))

    def _q():
        with db.cursor() as cur:
            # ROW_NUMBER() over (PARTITION BY job_id ORDER BY started_at ASC)
            # gives the oldest run of each job rank 1; we add 2800 so the
            # newest builds carry CodeVigil-feeling numbers (e.g. #2836).
            base_sql = (
                """SELECT r.*, p.name AS project_name, p.target_type,
                          j.id AS job_id_join, j.name AS job_name,
                          j.kind AS job_kind, j.surface AS job_surface,
                          (CASE WHEN r.job_id IS NULL THEN NULL
                                ELSE 2800 + ROW_NUMBER() OVER (
                                    PARTITION BY r.job_id
                                    ORDER BY r.started_at ASC
                                ) END) AS build_number
                   FROM runs r JOIN projects p ON p.id = r.project_id
                              LEFT JOIN jobs j ON j.id = r.job_id
                   WHERE r.status IN ('completed','failed','error')"""
            )
            params: list[Any] = []
            if job_id:
                base_sql += " AND r.job_id = ?"
                params.append(job_id)
            base_sql += " ORDER BY r.started_at DESC LIMIT ?"
            params.append(limit)
            rows = cur.execute(base_sql, params).fetchall()
            out = []
            for row in rows:
                d = dict(row)
                p = d.get("passed_count") or 0
                f = d.get("failed_count") or 0
                d["pass_rate"] = round(100 * p / (p + f)) if (p + f) > 0 else None
                if d.get("started_at") and d.get("finished_at"):
                    from datetime import datetime
                    try:
                        s = datetime.fromisoformat(d["started_at"])
                        e = datetime.fromisoformat(d["finished_at"])
                        d["duration_seconds"] = max(1, int((e - s).total_seconds()))
                    except Exception:
                        d["duration_seconds"] = None
                else:
                    d["duration_seconds"] = None
                # Count in-progress test_runs for this run (pending/running).
                # All seeded data is completed so this is ~0 in demos, but
                # the column matches CodeVigil's "Tests In Progress" header.
                ip = cur.execute(
                    """SELECT COUNT(*) AS n FROM test_runs
                       WHERE run_id = ? AND status IN ('pending','running')""",
                    (d["id"],),
                ).fetchone()
                d["in_progress_count"] = ip["n"] if ip else 0
                # parse the devices JSON so the frontend doesn't have to
                import json as _json
                try:
                    d["devices"] = _json.loads(d.get("devices_json") or "[]")
                except Exception:
                    d["devices"] = []
                d.pop("devices_json", None)
                # Flatten job metadata onto the run row
                d["job"] = (
                    {
                        "id": d.pop("job_id_join"),
                        "name": d.pop("job_name"),
                        "kind": d.pop("job_kind"),
                        "surface": d.pop("job_surface"),
                    }
                    if d.get("job_id_join")
                    else None
                )
                # Strip the residual join columns when the run has no job
                for k in ("job_id_join", "job_name", "job_kind", "job_surface"):
                    d.pop(k, None)
                out.append(d)
            return out

    return {"runs": await db.aio(_q)}


# ─── Agent rulebook (Cars24 test-generation instructions) ──────────────


@router.get("/api/agent-instructions")
async def agent_instructions() -> dict[str, Any]:
    """The canonical rulebook injected into the Discovery agent prompt.

    Frontend renders this on the ``#/instructions`` page so judges and
    reviewers can verify what the agent is actually told before it
    generates tests. The rulebook is also used at runtime by
    :func:`app.agent_instructions.prepend_to_system_prompt`.
    """
    from .. import agent_instructions as ai

    # Quick stats: how many tests have been generated under this rulebook?
    # We can't know exactly when the rulebook was first applied, but we
    # surface the discovered-test count as a "live" signal.
    def _q():
        with db.cursor() as cur:
            n_discovered = cur.execute(
                "SELECT COUNT(*) AS n FROM tests WHERE source = 'discovered'"
            ).fetchone()["n"]
            return n_discovered

    n_discovered = await db.aio(_q)

    return {
        "markdown": ai.INSTRUCTIONS_MARKDOWN,
        "version": ai.INSTRUCTIONS_VERSION,
        "char_count": len(ai.INSTRUCTIONS_MARKDOWN),
        "line_count": ai.INSTRUCTIONS_MARKDOWN.count("\n") + 1 if ai.INSTRUCTIONS_MARKDOWN else 0,
        "applied_to_discovery": True,
        "tests_generated_under_rulebook": n_discovered,
    }


# ─── AI cost analytics ──────────────────────────────────────────────────


@router.get("/api/cost/analytics")
async def cost_analytics(days: int = 30, model: str | None = None) -> dict[str, Any]:
    """Estimated LLM cost over the window, broken out by day / agent / project.

    Cost is *estimated* (we don't bill on actual token counts — see
    ``app/pricing.py`` for the per-action token profiles). The endpoint
    answers four questions the user actually has:

      1. How much did I spend in the last N days?
      2. Where did the money go (which agent, which project)?
      3. What will next month look like at this rate?
      4. What would I save if I switched models?

    Pass ``?model=<id>`` to recompute the entire payload at a candidate
    model — this powers the "What if?" model picker on the dashboard.
    The ``model_comparison`` array is always computed against the
    currently-configured executor model regardless.
    """
    from .. import pricing
    from ..config import EXECUTOR_MODEL

    days = max(7, min(180, int(days)))
    current_model = EXECUTOR_MODEL if EXECUTOR_MODEL in pricing.PRICING else pricing.DEFAULT_MODEL_ID
    pick_model = model if (model and model in pricing.PRICING) else current_model

    def _q():
        from datetime import datetime, timedelta, timezone
        today = datetime.now(timezone.utc).date()
        day_keys = [(today - timedelta(days=i)).isoformat()
                    for i in range(days - 1, -1, -1)]
        window_start = day_keys[0]

        with db.cursor() as cur:
            # ── All finished test_runs in window with their step count ─
            # We approximate the step count as the number of evidence
            # rows attached to the test_run (one screenshot per step,
            # capped at avg if absent).
            tr_rows = cur.execute(
                """SELECT tr.id, tr.test_id, tr.test_title, tr.status,
                          tr.finished_at, tr.failure_narrative,
                          r.project_id, p.name AS project_name,
                          (SELECT COUNT(*) FROM evidence ev WHERE ev.test_run_id = tr.id) AS step_count
                   FROM test_runs tr
                   JOIN runs r ON r.id = tr.run_id
                   JOIN projects p ON p.id = r.project_id
                   WHERE tr.finished_at IS NOT NULL AND tr.finished_at >= ?""",
                (window_start,),
            ).fetchall()

            # ── Discovered tests in window (counts toward Discovery spend) ──
            disc_rows = cur.execute(
                """SELECT t.id, t.created_at, t.project_id, p.name AS project_name
                   FROM tests t JOIN projects p ON p.id = t.project_id
                   WHERE t.source = 'discovered' AND t.created_at >= ?""",
                (window_start,),
            ).fetchall()

            # ── Bucket cost by day / agent / project ──────────────────
            daily = {d: {"executor": 0.0, "critic": 0.0, "narrative": 0.0,
                         "discovery": 0.0, "total": 0.0} for d in day_keys}
            agent_totals = {"executor": 0.0, "critic": 0.0, "narrative": 0.0, "discovery": 0.0}
            project_totals: dict[str, dict[str, Any]] = {}
            test_run_costs: list[float] = []

            for r in tr_rows:
                steps = r["step_count"] or 8  # fallback when evidence missing
                # Most demo runs cap around 12 steps; clamp pathological outliers
                steps = min(40, max(1, steps))
                has_narr = bool(r["failure_narrative"])
                breakdown = pricing.cost_of_test_run(steps, has_narr, pick_model)
                test_run_costs.append(breakdown["total"])

                day = (r["finished_at"] or "")[:10]
                if day in daily:
                    daily[day]["executor"] += breakdown["executor"]
                    daily[day]["critic"] += breakdown["critic"]
                    daily[day]["narrative"] += breakdown["narrative"]
                    daily[day]["total"] += breakdown["total"]

                agent_totals["executor"] += breakdown["executor"]
                agent_totals["critic"] += breakdown["critic"]
                agent_totals["narrative"] += breakdown["narrative"]

                proj = project_totals.setdefault(r["project_id"], {
                    "project_id": r["project_id"],
                    "project_name": r["project_name"],
                    "cost": 0.0,
                    "test_runs": 0,
                })
                proj["cost"] += breakdown["total"]
                proj["test_runs"] += 1

            disc_per_call = pricing.cost_of_discovery_proposal(pick_model)
            for r in disc_rows:
                day = (r["created_at"] or "")[:10]
                if day in daily:
                    daily[day]["discovery"] += disc_per_call
                    daily[day]["total"] += disc_per_call
                agent_totals["discovery"] += disc_per_call

                proj = project_totals.setdefault(r["project_id"], {
                    "project_id": r["project_id"],
                    "project_name": r["project_name"],
                    "cost": 0.0,
                    "test_runs": 0,
                })
                proj["cost"] += disc_per_call

            total_cost = sum(d["total"] for d in daily.values())

            # ── Prediction: trend the last 7 vs the previous 7 ─────────
            recent_7 = sum(daily[d]["total"] for d in day_keys[-7:])
            prior_7 = sum(daily[d]["total"] for d in day_keys[-14:-7]) if days >= 14 else None
            daily_avg = total_cost / days if days else 0
            recent_daily_avg = recent_7 / 7 if recent_7 else daily_avg
            next_30_estimate = recent_daily_avg * 30
            trend_pct = None
            if prior_7 and prior_7 > 0:
                trend_pct = round(100 * (recent_7 - prior_7) / prior_7)
            # A forward-projecting series for the timeline chart — extend
            # day_keys by 30 days using recent_daily_avg.
            forward_days = 30
            forward_keys = [
                (today + timedelta(days=i + 1)).isoformat()
                for i in range(forward_days)
            ]
            forward_series = [recent_daily_avg] * forward_days

            # ── Model comparison — what would total cost be at every model? ─
            model_comparison = []
            for mid, p in pricing.PRICING.items():
                # Re-cost everything at this model using the same observed shapes.
                run_cost = 0.0
                for r in tr_rows:
                    steps = min(40, max(1, r["step_count"] or 8))
                    breakdown = pricing.cost_of_test_run(steps, bool(r["failure_narrative"]), mid)
                    run_cost += breakdown["total"]
                disc_cost = pricing.cost_of_discovery_proposal(mid) * len(disc_rows)
                window_cost = run_cost + disc_cost
                monthly_projection = window_cost / days * 30
                model_comparison.append({
                    "model": mid,
                    "label": p["label"],
                    "provider": p["provider"],
                    "input_per_1m": p["input_per_1m"],
                    "output_per_1m": p["output_per_1m"],
                    "window_cost": round(window_cost, 4),
                    "monthly_projection": round(monthly_projection, 2),
                    "is_current": mid == current_model,
                    "notes": p["notes"],
                })
            # Annotate each entry with savings vs the *current* model (not pick_model)
            current_monthly = next(
                (m["monthly_projection"] for m in model_comparison if m["model"] == current_model),
                None,
            )
            for m in model_comparison:
                if current_monthly is not None:
                    m["savings_monthly"] = round(current_monthly - m["monthly_projection"], 2)
                    m["savings_pct"] = (
                        round(100 * m["savings_monthly"] / current_monthly)
                        if current_monthly else None
                    )
                else:
                    m["savings_monthly"] = None
                    m["savings_pct"] = None
            model_comparison.sort(key=lambda m: m["monthly_projection"])

            # ── Pricing table (for the model picker UI) ────────────────
            pricing_table = [
                {
                    "model": mid,
                    "label": p["label"],
                    "provider": p["provider"],
                    "input_per_1m": p["input_per_1m"],
                    "output_per_1m": p["output_per_1m"],
                    "vision_tokens_per_image": p["vision_tokens_per_image"],
                    "notes": p["notes"],
                }
                for mid, p in pricing.PRICING.items()
            ]

            # ── Sort project totals
            project_top = sorted(
                project_totals.values(),
                key=lambda p: -p["cost"],
            )[:8]

            test_runs_total = len(tr_rows)
            avg_cost_per_run = (
                round(sum(test_run_costs) / len(test_run_costs), 4)
                if test_run_costs else 0
            )

            return {
                "window_days": days,
                "current_model": current_model,
                "viewing_model": pick_model,
                "is_what_if": pick_model != current_model,
                "kpis": {
                    "total_cost": round(total_cost, 2),
                    "daily_avg": round(daily_avg, 2),
                    "test_runs": test_runs_total,
                    "discovered_tests": len(disc_rows),
                    "avg_cost_per_run": avg_cost_per_run,
                    "monthly_projection": round(next_30_estimate, 2),
                    "trend_pct": trend_pct,
                    "recent_7_cost": round(recent_7, 2),
                    "prior_7_cost": round(prior_7, 2) if prior_7 is not None else None,
                },
                "timeline": {
                    "days": day_keys,
                    "executor": [round(daily[d]["executor"], 4) for d in day_keys],
                    "critic":   [round(daily[d]["critic"], 4) for d in day_keys],
                    "narrative":[round(daily[d]["narrative"], 4) for d in day_keys],
                    "discovery":[round(daily[d]["discovery"], 4) for d in day_keys],
                    "total":    [round(daily[d]["total"], 4) for d in day_keys],
                    # Predicted continuation (30 days into the future)
                    "future_days": forward_keys,
                    "future_total": [round(v, 4) for v in forward_series],
                },
                "by_agent": [
                    {"agent": k, "cost": round(v, 4)}
                    for k, v in agent_totals.items()
                ],
                "by_project": [
                    {
                        "project_id": p["project_id"],
                        "project_name": p["project_name"],
                        "cost": round(p["cost"], 4),
                        "test_runs": p["test_runs"],
                    }
                    for p in project_top
                ],
                "model_comparison": model_comparison,
                "pricing_table": pricing_table,
                "assumptions": {
                    "executor_step_input_tokens": pricing.PROFILE_EXECUTOR_STEP["input_tokens"],
                    "executor_step_output_tokens": pricing.PROFILE_EXECUTOR_STEP["output_tokens"],
                    "critic_input_tokens": pricing.PROFILE_CRITIC_AUDIT["input_tokens"],
                    "critic_output_tokens": pricing.PROFILE_CRITIC_AUDIT["output_tokens"],
                    "narrative_input_tokens": pricing.PROFILE_NARRATIVE["input_tokens"],
                    "narrative_output_tokens": pricing.PROFILE_NARRATIVE["output_tokens"],
                    "discovery_input_tokens": pricing.PROFILE_DISCOVERY_PROPOSAL["input_tokens"],
                    "discovery_output_tokens": pricing.PROFILE_DISCOVERY_PROPOSAL["output_tokens"],
                    "vision_tokens_per_image": pricing.PRICING[pick_model]["vision_tokens_per_image"],
                },
            }

    return await db.aio(_q)


# ─── Failure analytics — the real engine ────────────────────────────────


@router.get("/api/failures/analytics")
async def failures_analytics(
    days: int = 30,
    project_id: str | None = None,
    surface: str | None = None,
    status: str | None = None,  # 'failed' | 'error' | None=both
) -> dict[str, Any]:
    """Single-round-trip analytics payload for the Failure Analytics page.

    Aggregates over the failure window with optional filters. Returns
    KPIs, a per-day timeline, multiple distribution breakdowns
    (by project / surface / device / failure type), two top-N
    leaderboards (top-failing tests, top-flaky tests), the filterable
    detailed recent-failures list, and filter option lists for the UI.

    ``failure_type`` is derived in Python and not stored in the DB —
    it's one of:

      - ``asserted_fail``      — test_run.status='failed' (the executor
                                 ran to completion and declared failure)
      - ``executor_error``     — test_run.status='error' (executor crashed
                                 or hit a timeout / connection issue)
      - ``hallucination_caught`` — critic_grade='unverified_pass' (the
                                   executor lied, the critic caught it).
                                   These are technically status='passed'
                                   but logically a failure.
    """
    days = max(7, min(180, int(days)))

    def _q():
        from datetime import datetime, timedelta, timezone
        today = datetime.now(timezone.utc).date()
        day_keys = [(today - timedelta(days=i)).isoformat()
                    for i in range(days - 1, -1, -1)]
        window_start = day_keys[0]

        with db.cursor() as cur:
            # ── Build the base failure query with optional filters ──
            # We capture three flavours of "failure":
            #   - status IN ('failed','error')
            #   - status='passed' but critic_grade='unverified_pass'
            sql = """
                SELECT tr.id, tr.test_id, tr.test_title, tr.status, tr.critic_grade,
                       tr.critic_reason, tr.failure_narrative, tr.device,
                       tr.linear_issue_key, tr.linear_issue_url,
                       tr.started_at, tr.finished_at, tr.run_id,
                       r.project_id, p.name AS project_name, p.target_type
                FROM test_runs tr
                JOIN runs r ON r.id = tr.run_id
                JOIN projects p ON p.id = r.project_id
                WHERE tr.finished_at IS NOT NULL
                  AND tr.finished_at >= ?
                  AND (
                    tr.status IN ('failed','error')
                    OR tr.critic_grade = 'unverified_pass'
                  )
            """
            params: list[Any] = [window_start]
            if project_id:
                sql += " AND r.project_id = ?"
                params.append(project_id)
            if surface:
                sql += " AND p.target_type = ?"
                params.append(surface)
            if status == "failed":
                sql += " AND tr.status = 'failed'"
            elif status == "error":
                sql += " AND tr.status = 'error'"
            elif status == "hallucination":
                sql += " AND tr.critic_grade = 'unverified_pass'"
            sql += " ORDER BY tr.finished_at DESC"
            rows = cur.execute(sql, params).fetchall()

            # ── Classify each row + bucket by date / project / etc ──
            timeline = {d: 0 for d in day_keys}
            by_project: dict[str, dict[str, Any]] = {}
            by_surface: dict[str, int] = {}
            by_device: dict[str, int] = {}
            by_type = {"asserted_fail": 0, "executor_error": 0, "hallucination_caught": 0}
            test_fail_counts: dict[str, dict[str, Any]] = {}
            linear_ticketed = 0
            narrative_count = 0
            durations: list[int] = []

            for r in rows:
                day = (r["finished_at"] or "")[:10]
                if day in timeline:
                    timeline[day] += 1

                proj_id = r["project_id"]
                proj = by_project.setdefault(proj_id, {
                    "project_id": proj_id,
                    "project_name": r["project_name"],
                    "target_type": r["target_type"],
                    "count": 0,
                })
                proj["count"] += 1

                surf = r["target_type"] or "web"
                by_surface[surf] = by_surface.get(surf, 0) + 1

                dev = r["device"] or "—"
                by_device[dev] = by_device.get(dev, 0) + 1

                # Failure-type bucketing
                if r["critic_grade"] == "unverified_pass":
                    by_type["hallucination_caught"] += 1
                elif r["status"] == "error":
                    by_type["executor_error"] += 1
                else:  # 'failed'
                    by_type["asserted_fail"] += 1

                # Top failing tests
                if r["test_id"]:
                    tf = test_fail_counts.setdefault(r["test_id"], {
                        "test_id": r["test_id"],
                        "test_title": r["test_title"],
                        "project_id": proj_id,
                        "project_name": r["project_name"],
                        "count": 0,
                        "last_fail": r["finished_at"],
                    })
                    tf["count"] += 1
                    if (r["finished_at"] or "") > (tf["last_fail"] or ""):
                        tf["last_fail"] = r["finished_at"]

                if r["linear_issue_key"]:
                    linear_ticketed += 1
                if r["failure_narrative"]:
                    narrative_count += 1

                # Duration → for MTTR-like signal
                try:
                    s = datetime.fromisoformat(r["started_at"])
                    e = datetime.fromisoformat(r["finished_at"])
                    durations.append(max(1, int((e - s).total_seconds())))
                except Exception:
                    pass

            # ── KPIs ────────────────────────────────────────────────
            total = len(rows)
            ticket_coverage = round(100 * linear_ticketed / total) if total else None
            narrative_coverage = round(100 * narrative_count / total) if total else None
            mean_duration = round(sum(durations) / len(durations)) if durations else None

            # ── Detailed recent failures (cap at 50 for the table) ─
            recent = [
                {
                    "id": r["id"],
                    "test_id": r["test_id"],
                    "test_title": r["test_title"],
                    "status": r["status"],
                    "critic_grade": r["critic_grade"],
                    "critic_reason": r["critic_reason"],
                    "failure_narrative": r["failure_narrative"],
                    "device": r["device"],
                    "target_type": r["target_type"],
                    "linear_issue_key": r["linear_issue_key"],
                    "linear_issue_url": r["linear_issue_url"],
                    "finished_at": r["finished_at"],
                    "run_id": r["run_id"],
                    "project_id": r["project_id"],
                    "project_name": r["project_name"],
                    "failure_type": (
                        "hallucination_caught" if r["critic_grade"] == "unverified_pass"
                        else "executor_error" if r["status"] == "error"
                        else "asserted_fail"
                    ),
                    "link": f"#/projects/{r['project_id']}/runs/{r['run_id']}/tests/{r['id']}",
                }
                for r in rows[:50]
            ]

            # ── Top failing tests (decorate w/ pass_rate from flakiness) ─
            flakiness = db.compute_flakiness_all()
            top_failing = sorted(
                test_fail_counts.values(),
                key=lambda t: (-t["count"], t["test_title"] or ""),
            )[:8]
            for t in top_failing:
                fk = flakiness.get(t["test_id"], {})
                t["flakiness"] = fk.get("flakiness", 0)
                t["runs_counted"] = fk.get("runs_counted", 0)
                p = fk.get("pass_count", 0)
                f = fk.get("fail_count", 0)
                t["pass_rate"] = round(100 * p / (p + f)) if (p + f) > 0 else None
                t["link"] = f"#/tests/{t['test_id']}"

            # ── Top flaky tests (only those with ≥2 runs in this DB) ──
            top_flaky_rows = []
            for tid, fs in flakiness.items():
                if (fs.get("runs_counted") or 0) < 2:
                    continue
                if fs.get("flakiness", 0) <= 0:
                    continue
                top_flaky_rows.append({
                    "test_id": tid,
                    "flakiness": fs.get("flakiness", 0),
                    "runs_counted": fs.get("runs_counted", 0),
                    "passed": fs.get("pass_count", 0),
                    "failed": fs.get("fail_count", 0),
                })
            top_flaky_rows.sort(key=lambda r: -r["flakiness"])
            top_flaky_rows = top_flaky_rows[:8]
            if top_flaky_rows:
                ids = tuple(r["test_id"] for r in top_flaky_rows)
                ph = ",".join("?" * len(ids))
                titles = cur.execute(
                    f"""SELECT t.id, t.title, t.project_id, p.name AS project_name
                        FROM tests t JOIN projects p ON p.id = t.project_id
                        WHERE t.id IN ({ph})""", ids,
                ).fetchall()
                tmap = {tt["id"]: dict(tt) for tt in titles}
                for r in top_flaky_rows:
                    m = tmap.get(r["test_id"], {})
                    r["title"] = m.get("title") or r["test_id"]
                    r["project_id"] = m.get("project_id")
                    r["project_name"] = m.get("project_name")
                    r["link"] = f"#/tests/{r['test_id']}"

            # ── Filter options for the UI ────────────────────────────
            proj_options = cur.execute(
                "SELECT id, name FROM projects ORDER BY name ASC"
            ).fetchall()
            surfaces_seen = sorted({r["target_type"] or "web" for r in rows})

            return {
                "window_days": days,
                "filters_applied": {
                    "project_id": project_id, "surface": surface, "status": status,
                },
                "kpis": {
                    "total_failures": total,
                    "asserted_fail": by_type["asserted_fail"],
                    "executor_error": by_type["executor_error"],
                    "hallucinations_caught": by_type["hallucination_caught"],
                    "projects_affected": len(by_project),
                    "tests_affected": len(test_fail_counts),
                    "linear_ticketed": linear_ticketed,
                    "ticket_coverage_pct": ticket_coverage,
                    "narrative_coverage_pct": narrative_coverage,
                    "mean_duration_seconds": mean_duration,
                },
                "timeline": {
                    "days": day_keys,
                    "counts": [timeline[d] for d in day_keys],
                },
                "by_project": sorted(by_project.values(), key=lambda p: -p["count"])[:10],
                "by_surface": [
                    {"surface": s, "count": c} for s, c in sorted(by_surface.items(), key=lambda kv: -kv[1])
                ],
                "by_device": [
                    {"device": d, "count": c} for d, c in sorted(by_device.items(), key=lambda kv: -kv[1])
                ][:8],
                "by_failure_type": by_type,
                "top_failing_tests": top_failing,
                "top_flaky_tests": top_flaky_rows,
                "recent": recent,
                "filter_options": {
                    "projects": [{"id": p["id"], "name": p["name"]} for p in proj_options],
                    "surfaces": surfaces_seen or ["web", "mobile_web", "android_native"],
                },
            }

    return await db.aio(_q)


@router.get("/api/failures/recent")
async def recent_failures(limit: int = 12) -> dict[str, Any]:
    """Most recent failed test_runs with their narratives — for the analytics page."""
    def _query():
        with db.cursor() as cur:
            rows = cur.execute(
                """SELECT tr.id, tr.test_title, tr.device, tr.status, tr.failure_narrative,
                          tr.linear_issue_key, tr.linear_issue_url, tr.finished_at,
                          tr.run_id, r.project_id, p.name AS project_name
                   FROM test_runs tr
                   JOIN runs r ON r.id = tr.run_id
                   JOIN projects p ON p.id = r.project_id
                   WHERE tr.status IN ('failed', 'error')
                   ORDER BY tr.finished_at DESC LIMIT ?""",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
    return {"failures": await db.aio(_query)}


# ─── Dashboards ─────────────────────────────────────────────────────────
#
# One endpoint, one round-trip. The Dashboards page builds 6-8 Chart.js
# visualisations and would otherwise need to fan out — instead we compute
# every series in a single connection.


@router.get("/api/dashboards")
async def dashboards(days: int = 30) -> dict[str, Any]:
    """Pre-aggregated chart series for the Dashboards page.

    Returns six self-contained payloads keyed by their chart name so the
    frontend can render each Chart.js canvas independently without doing
    arithmetic in JS:

      - ``timeline``: per-day pass / fail / error counts (line / area)
      - ``surface_breakdown``: pass rate per target surface (bar)
      - ``project_leaderboard``: top projects by pass rate (horizontal bar)
      - ``top_flaky``: top flaky tests with score (horizontal bar)
      - ``critic_grades``: critic grade distribution (doughnut)
      - ``duration_histogram``: test_run duration buckets (bar)
      - ``agent_velocity``: per-agent counts over last 7 days (sparkline)
      - ``status_pie``: overall pass/fail/error breakdown (doughnut)
    """
    days = max(7, min(90, int(days)))

    def _q():
        from datetime import datetime, timedelta, timezone
        today = datetime.now(timezone.utc).date()
        day_keys = [(today - timedelta(days=i)).isoformat() for i in range(days - 1, -1, -1)]

        with db.cursor() as cur:
            # ── Timeline ───────────────────────────────────────────────
            # One row per test_run that finished in the window; bucket by date.
            tr_rows = cur.execute(
                """SELECT tr.status, tr.finished_at, tr.started_at,
                          p.target_type
                   FROM test_runs tr
                   JOIN runs r ON r.id = tr.run_id
                   JOIN projects p ON p.id = r.project_id
                   WHERE tr.finished_at IS NOT NULL"""
            ).fetchall()

            timeline_pass = {d: 0 for d in day_keys}
            timeline_fail = {d: 0 for d in day_keys}
            timeline_error = {d: 0 for d in day_keys}
            surface_pass: dict[str, int] = {}
            surface_fail: dict[str, int] = {}
            durations: list[int] = []

            for tr in tr_rows:
                fin = tr["finished_at"] or ""
                day = fin[:10]
                if day in timeline_pass:
                    if tr["status"] == "passed":
                        timeline_pass[day] += 1
                    elif tr["status"] == "failed":
                        timeline_fail[day] += 1
                    elif tr["status"] == "error":
                        timeline_error[day] += 1
                # Surface aggregation across all time (not just window) —
                # gives a stable signal even on a low-traffic demo DB.
                surf = tr["target_type"] or "web"
                if tr["status"] == "passed":
                    surface_pass[surf] = surface_pass.get(surf, 0) + 1
                elif tr["status"] in ("failed", "error"):
                    surface_fail[surf] = surface_fail.get(surf, 0) + 1
                # Duration histogram (seconds, bucketed)
                try:
                    s = datetime.fromisoformat(tr["started_at"])
                    e = datetime.fromisoformat(tr["finished_at"])
                    secs = max(1, int((e - s).total_seconds()))
                    durations.append(secs)
                except Exception:
                    pass

            # ── Project leaderboard ────────────────────────────────────
            proj_rows = cur.execute(
                """SELECT p.id, p.name, p.target_type,
                          SUM(CASE WHEN tr.status = 'passed' THEN 1 ELSE 0 END) AS passed,
                          SUM(CASE WHEN tr.status IN ('failed','error') THEN 1 ELSE 0 END) AS failed,
                          COUNT(tr.id) AS total
                   FROM projects p
                   LEFT JOIN runs r ON r.project_id = p.id
                   LEFT JOIN test_runs tr ON tr.run_id = r.id
                   GROUP BY p.id, p.name, p.target_type
                   ORDER BY total DESC"""
            ).fetchall()

            leaderboard = []
            for pr in proj_rows:
                passed = pr["passed"] or 0
                failed = pr["failed"] or 0
                total = passed + failed
                if total == 0:
                    continue
                leaderboard.append({
                    "id": pr["id"],
                    "name": pr["name"],
                    "target_type": pr["target_type"] or "web",
                    "passed": passed,
                    "failed": failed,
                    "total": total,
                    "pass_rate": round(100 * passed / total),
                })
            leaderboard.sort(key=lambda r: (-r["pass_rate"], -r["total"]))

            # ── Top flaky ──────────────────────────────────────────────
            flakiness = db.compute_flakiness_all()
            top_flaky = []
            for tid, fs in flakiness.items():
                if (fs.get("runs_counted") or 0) < 2:
                    continue
                top_flaky.append({
                    "test_id": tid,
                    "flakiness": fs.get("flakiness", 0),
                    "runs_counted": fs.get("runs_counted", 0),
                    "passed": fs.get("passed", 0),
                    "failed": fs.get("failed", 0),
                })
            top_flaky.sort(key=lambda r: -r["flakiness"])
            top_flaky = top_flaky[:8]
            # Decorate with test title + project — one IN-query
            if top_flaky:
                ids = tuple(r["test_id"] for r in top_flaky)
                placeholders = ",".join("?" * len(ids))
                ttl_rows = cur.execute(
                    f"""SELECT t.id, t.title, t.project_id, p.name AS project_name
                        FROM tests t JOIN projects p ON p.id = t.project_id
                        WHERE t.id IN ({placeholders})""",
                    ids,
                ).fetchall()
                ttl_map = {r["id"]: dict(r) for r in ttl_rows}
                for r in top_flaky:
                    m = ttl_map.get(r["test_id"], {})
                    r["title"] = m.get("title") or r["test_id"]
                    r["project_id"] = m.get("project_id")
                    r["project_name"] = m.get("project_name")

            # ── Critic grades + status pie ─────────────────────────────
            grades_rows = cur.execute(
                "SELECT critic_grade, status FROM test_runs"
            ).fetchall()
            critic_grades: dict[str, int] = {}
            status_counts: dict[str, int] = {}
            for r in grades_rows:
                if r["critic_grade"]:
                    critic_grades[r["critic_grade"]] = critic_grades.get(r["critic_grade"], 0) + 1
                if r["status"]:
                    status_counts[r["status"]] = status_counts.get(r["status"], 0) + 1

            # ── Duration histogram (6 buckets, seconds) ────────────────
            buckets = [
                ("< 10s", 0, 10),
                ("10–30s", 10, 30),
                ("30–60s", 30, 60),
                ("1–2m", 60, 120),
                ("2–5m", 120, 300),
                ("> 5m", 300, 10**9),
            ]
            histogram = []
            for label, lo, hi in buckets:
                histogram.append({"label": label, "count": sum(1 for d in durations if lo <= d < hi)})

            # ── Agent velocity (last 7 days) ───────────────────────────
            week_ago = (today - timedelta(days=7)).isoformat()
            discov_recent = cur.execute(
                "SELECT COUNT(*) AS n FROM tests WHERE source='discovered' AND created_at >= ?",
                (week_ago,),
            ).fetchone()["n"]
            exec_recent = cur.execute(
                "SELECT COUNT(*) AS n FROM test_runs WHERE finished_at >= ?",
                (week_ago,),
            ).fetchone()["n"]
            critic_recent = cur.execute(
                "SELECT COUNT(*) AS n FROM test_runs WHERE critic_grade IS NOT NULL AND finished_at >= ?",
                (week_ago,),
            ).fetchone()["n"]
            narr_recent = cur.execute(
                "SELECT COUNT(*) AS n FROM test_runs WHERE failure_narrative IS NOT NULL AND finished_at >= ?",
                (week_ago,),
            ).fetchone()["n"]

            return {
                "window_days": days,
                "timeline": {
                    "days": day_keys,
                    "passed": [timeline_pass[d] for d in day_keys],
                    "failed": [timeline_fail[d] for d in day_keys],
                    "error":  [timeline_error[d] for d in day_keys],
                },
                "surface_breakdown": [
                    {
                        "surface": s,
                        "passed": surface_pass.get(s, 0),
                        "failed": surface_fail.get(s, 0),
                        "total": surface_pass.get(s, 0) + surface_fail.get(s, 0),
                        "pass_rate": (
                            round(100 * surface_pass.get(s, 0) /
                                  (surface_pass.get(s, 0) + surface_fail.get(s, 0)))
                            if (surface_pass.get(s, 0) + surface_fail.get(s, 0)) > 0 else None
                        ),
                    }
                    for s in sorted(set(list(surface_pass) + list(surface_fail)))
                ],
                "project_leaderboard": leaderboard[:8],
                "top_flaky": top_flaky,
                "critic_grades": critic_grades,
                "status_counts": status_counts,
                "duration_histogram": histogram,
                "agent_velocity_7d": {
                    "discovery": discov_recent,
                    "executor": exec_recent,
                    "critic": critic_recent,
                    "narrative": narr_recent,
                },
            }

    return await db.aio(_q)


# ─── Agent evidence (proofs for the Agents page) ─────────────────────────


@router.get("/api/agents/evidence")
async def agent_evidence(limit: int = 5) -> dict[str, Any]:
    """Concrete recent work per agent — the 'proofs' the Agents page shows.

    Each agent returns the last ``limit`` tangible things it produced:

      - Discovery: discovered tests with title + prompt snippet + project
      - Executor: recent test_runs with title, project, status, duration
      - Critic: recent audits (prioritising 'unverified_pass' hallucination
                catches), with grade + reason + link to the test_run page
      - Narrative: recent failures with their auto-written narrative + link

    The frontend renders these inline under each agent card so judges
    can see the agent doing its job, not just a number.
    """
    limit = max(1, min(20, int(limit)))

    def _q():
        with db.cursor() as cur:
            # ── Discovery: most-recent discovered tests ────────────────
            disc_rows = cur.execute(
                """SELECT t.id, t.title, t.prompt, t.priority, t.risk,
                          t.created_at, t.project_id, p.name AS project_name
                   FROM tests t
                   JOIN projects p ON p.id = t.project_id
                   WHERE t.source = 'discovered'
                   ORDER BY t.created_at DESC LIMIT ?""",
                (limit,),
            ).fetchall()
            discovery_proofs = [
                {
                    "id": r["id"],
                    "title": r["title"],
                    "prompt": (r["prompt"] or "")[:160],
                    "priority": r["priority"],
                    "risk": r["risk"],
                    "created_at": r["created_at"],
                    "project_id": r["project_id"],
                    "project_name": r["project_name"],
                    "link": f"#/tests/{r['id']}",
                }
                for r in disc_rows
            ]

            # ── Executor: most-recent test_runs (any status) ───────────
            exec_rows = cur.execute(
                """SELECT tr.id, tr.test_title, tr.status, tr.started_at, tr.finished_at,
                          tr.device, tr.run_id, r.project_id, p.name AS project_name
                   FROM test_runs tr
                   JOIN runs r ON r.id = tr.run_id
                   JOIN projects p ON p.id = r.project_id
                   WHERE tr.finished_at IS NOT NULL
                   ORDER BY tr.finished_at DESC LIMIT ?""",
                (limit,),
            ).fetchall()
            executor_proofs = []
            from datetime import datetime
            for r in exec_rows:
                duration = None
                try:
                    s = datetime.fromisoformat(r["started_at"])
                    e = datetime.fromisoformat(r["finished_at"])
                    duration = max(1, int((e - s).total_seconds()))
                except Exception:
                    pass
                # Count evidence (screenshots) for this test_run
                ev = cur.execute(
                    "SELECT COUNT(*) AS n FROM evidence WHERE test_run_id = ?",
                    (r["id"],),
                ).fetchone()
                executor_proofs.append({
                    "id": r["id"],
                    "test_title": r["test_title"],
                    "status": r["status"],
                    "finished_at": r["finished_at"],
                    "device": r["device"],
                    "duration_seconds": duration,
                    "screenshots": ev["n"] if ev else 0,
                    "project_id": r["project_id"],
                    "project_name": r["project_name"],
                    "run_id": r["run_id"],
                    "link": f"#/projects/{r['project_id']}/runs/{r['run_id']}/tests/{r['id']}",
                })

            # ── Critic: prioritise unverified_pass, then most-recent ───
            crit_rows = cur.execute(
                """SELECT tr.id, tr.test_title, tr.critic_grade, tr.critic_reason,
                          tr.finished_at, tr.run_id, r.project_id, p.name AS project_name
                   FROM test_runs tr
                   JOIN runs r ON r.id = tr.run_id
                   JOIN projects p ON p.id = r.project_id
                   WHERE tr.critic_grade IS NOT NULL
                   ORDER BY
                     CASE WHEN tr.critic_grade = 'unverified_pass' THEN 0 ELSE 1 END,
                     tr.finished_at DESC LIMIT ?""",
                (limit,),
            ).fetchall()
            critic_proofs = [
                {
                    "id": r["id"],
                    "test_title": r["test_title"],
                    "grade": r["critic_grade"],
                    "reason": (r["critic_reason"] or "")[:280],
                    "finished_at": r["finished_at"],
                    "project_id": r["project_id"],
                    "project_name": r["project_name"],
                    "run_id": r["run_id"],
                    "link": f"#/projects/{r['project_id']}/runs/{r['run_id']}/tests/{r['id']}",
                }
                for r in crit_rows
            ]

            # ── Narrative: recent failures with a written narrative ────
            narr_rows = cur.execute(
                """SELECT tr.id, tr.test_title, tr.failure_narrative,
                          tr.finished_at, tr.run_id, tr.linear_issue_key,
                          tr.linear_issue_url, r.project_id, p.name AS project_name
                   FROM test_runs tr
                   JOIN runs r ON r.id = tr.run_id
                   JOIN projects p ON p.id = r.project_id
                   WHERE tr.failure_narrative IS NOT NULL AND tr.failure_narrative <> ''
                   ORDER BY tr.finished_at DESC LIMIT ?""",
                (limit,),
            ).fetchall()
            narrative_proofs = [
                {
                    "id": r["id"],
                    "test_title": r["test_title"],
                    "narrative": (r["failure_narrative"] or "")[:420],
                    "finished_at": r["finished_at"],
                    "linear_issue_key": r["linear_issue_key"],
                    "linear_issue_url": r["linear_issue_url"],
                    "project_id": r["project_id"],
                    "project_name": r["project_name"],
                    "run_id": r["run_id"],
                    "link": f"#/projects/{r['project_id']}/runs/{r['run_id']}/tests/{r['id']}",
                }
                for r in narr_rows
            ]

            return {
                "discovery": discovery_proofs,
                "executor": executor_proofs,
                "critic": critic_proofs,
                "narrative": narrative_proofs,
            }

    return await db.aio(_q)

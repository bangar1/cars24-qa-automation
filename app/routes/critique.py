"""On-demand critic endpoint.

Powers the Home → Critique chat: the user types a free-form prompt like
"Audit the latest Cars24 run" or "Re-critique tr_3536aedbb6c8" and we

  1. Resolve which test_runs they meant (LLM-powered when an API key exists,
     otherwise a small set of rule-based fallbacks).
  2. Re-run the vision-aware critic on each.
  3. Optionally persist the new verdict back to the DB so the rest of the
     app (failure feed, stats, etc.) sees it.
  4. Return result cards the frontend can render inline.

Designed to be cheap and safe: missing screenshots, missing API key, or LLM
errors degrade gracefully instead of failing the whole request.
"""

from __future__ import annotations

import json
import re
from typing import Any

from fastapi import APIRouter, HTTPException
from openai import AsyncOpenAI
from pydantic import BaseModel, Field

from .. import db
from ..config import EXECUTOR_MODEL, OPENAI_API_KEY, logger
from ..critic import critique_test_run, load_recent_screenshots

router = APIRouter(tags=["critique"])


# ─── Request / response models ───────────────────────────────────────────

class CritiqueRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=500)
    # When true (default), the new verdict overwrites the stored critic_grade.
    # Set false for "what would the critic say?" dry-runs.
    persist: bool = True


# ─── Tool definition for the LLM planner ─────────────────────────────────

_FILTERS = ("all", "passes", "failures", "unverified_passes", "errors")

_PLANNER_TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "pick_targets",
            "description": (
                "Pick which test_runs to re-critique based on the user's prompt. "
                "Prefer narrow targets over broad ones: if the user references a "
                "specific test_run id (looks like 'tr_xxx'), use test_run_id. If "
                "they reference a project by name, set project_id. If they ask "
                "about hallucinated / fake / unverified passes, set "
                "filter='unverified_passes'. Default limit to 3 when unsure."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "test_run_id": {
                        "type": ["string", "null"],
                        "description": "Specific test_run id to critique (e.g. 'tr_3536aedbb6c8').",
                    },
                    "project_id": {
                        "type": ["string", "null"],
                        "description": "Project id to scope the recent runs to.",
                    },
                    "filter": {
                        "type": "string",
                        "enum": list(_FILTERS),
                        "description": "Which kinds of recent runs to pick.",
                    },
                    "limit": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": 10,
                        "description": "How many runs to critique. 1–10.",
                    },
                },
                "required": ["filter", "limit"],
                "additionalProperties": False,
            },
        },
    },
]


_TR_ID_RE = re.compile(r"\btr_[0-9a-f]+\b", re.IGNORECASE)


# ─── Planner ─────────────────────────────────────────────────────────────

async def _plan_targets(prompt: str, projects: list[dict[str, Any]]) -> dict[str, Any]:
    """Map the user prompt to a target spec: {test_run_id, project_id, filter, limit}.

    LLM-driven when OPENAI_API_KEY is set; otherwise the rule-based fallback
    below covers the obvious patterns. Always returns a valid spec.
    """

    # Fast path: a literal test_run id in the prompt always wins, no LLM call.
    m = _TR_ID_RE.search(prompt)
    if m:
        return {"test_run_id": m.group(0), "project_id": None, "filter": "all", "limit": 1}

    if not OPENAI_API_KEY:
        return _rule_based_plan(prompt, projects)

    project_lines = "\n".join(
        f"  - id={p['id']!r} name={p['name']!r}" for p in projects
    ) or "  (no projects)"
    system = (
        "You are the planner for an on-demand QA critic. The user is in "
        "Critique mode and wants to audit one or more recent test runs. Call "
        "`pick_targets` exactly once with the best target spec for the prompt.\n\n"
        f"Available projects:\n{project_lines}\n\n"
        "Map fuzzy project mentions ('cars24', 'team-bhp', 'carinfo') to the "
        "matching project id. If no project is named, leave project_id null. "
        "Phrases like 'unverified pass', 'fake pass', 'hallucinated success' → "
        "filter='unverified_passes'. 'last night's build', 'recent failures' → "
        "filter='failures'. 'latest run' / 'most recent' / 'last test' with no "
        "filter → filter='all'."
    )

    try:
        client = AsyncOpenAI(api_key=OPENAI_API_KEY)
        completion = await client.chat.completions.create(
            model=EXECUTOR_MODEL,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            tools=_PLANNER_TOOLS,
            tool_choice="required",
            temperature=0.1,
        )
        tool_calls = getattr(completion.choices[0].message, "tool_calls", None) or []
        if not tool_calls:
            return _rule_based_plan(prompt, projects)
        args = json.loads(tool_calls[0].function.arguments or "{}")
    except Exception as exc:  # noqa: BLE001 — fall back to rules on any LLM error
        logger.warning("critique planner LLM call failed: %s", exc)
        return _rule_based_plan(prompt, projects)

    filt = args.get("filter") if args.get("filter") in _FILTERS else "all"
    try:
        limit = max(1, min(10, int(args.get("limit") or 3)))
    except (TypeError, ValueError):
        limit = 3
    return {
        "test_run_id": args.get("test_run_id") or None,
        "project_id": args.get("project_id") or None,
        "filter": filt,
        "limit": limit,
    }


def _rule_based_plan(prompt: str, projects: list[dict[str, Any]]) -> dict[str, Any]:
    """Heuristic fallback when the LLM isn't available."""
    p = prompt.lower()

    project_id: str | None = None
    for proj in projects:
        name_tokens = proj["name"].lower().split()
        if any(tok in p for tok in name_tokens if len(tok) > 3):
            project_id = proj["id"]
            break

    if any(k in p for k in ("unverified", "hallucinat", "fake pass", "lied", "false pass")):
        return {"test_run_id": None, "project_id": project_id, "filter": "unverified_passes", "limit": 5}
    if any(k in p for k in ("fail", "broke", "broken", "bug", "regression", "last night")):
        return {"test_run_id": None, "project_id": project_id, "filter": "failures", "limit": 5}
    return {"test_run_id": None, "project_id": project_id, "filter": "all", "limit": 3}


# ─── Target resolution ───────────────────────────────────────────────────

def _resolve_test_runs(spec: dict[str, Any]) -> list[dict[str, Any]]:
    """Turn the planner spec into a concrete ordered list of test_run rows."""
    if spec.get("test_run_id"):
        row = db.get_test_run(spec["test_run_id"])
        return [row] if row else []

    where_clauses: list[str] = ["tr.finished_at IS NOT NULL"]
    params: list[Any] = []

    if spec.get("project_id"):
        where_clauses.append("r.project_id = ?")
        params.append(spec["project_id"])

    filt = spec.get("filter") or "all"
    if filt == "failures":
        where_clauses.append("tr.status IN ('failed', 'error')")
    elif filt == "passes":
        where_clauses.append("tr.status = 'passed'")
    elif filt == "unverified_passes":
        where_clauses.append("tr.critic_grade = 'unverified_pass'")
    elif filt == "errors":
        where_clauses.append("tr.status = 'error'")

    limit = max(1, min(10, int(spec.get("limit") or 3)))

    sql = f"""
        SELECT tr.id FROM test_runs tr
        JOIN runs r ON r.id = tr.run_id
        WHERE {' AND '.join(where_clauses)}
        ORDER BY tr.finished_at DESC
        LIMIT ?
    """
    params.append(limit)

    with db.cursor() as cur:
        rows = cur.execute(sql, params).fetchall()
        ids = [r["id"] for r in rows]

    return [r for r in (db.get_test_run(i) for i in ids) if r]


# ─── Evidence summary (copy of runner._build_evidence_summary) ───────────

def _build_evidence_summary(test_run_id: str) -> str:
    rows = db.list_evidence(test_run_id)
    if not rows:
        return "(no evidence captured)"
    lines = []
    for r in rows:
        actions = ", ".join(a.get("name", "?") for a in (r.get("actions") or []))
        goal = (r.get("next_goal") or "").strip().replace("\n", " ")[:160]
        url = r.get("url") or "-"
        lines.append(f"Step {r['step_num']}: goal={goal!r} | actions=[{actions}] | url={url}")
    return "\n".join(lines)


# ─── Per-run critique ────────────────────────────────────────────────────

async def _critique_one(test_run: dict[str, Any], persist: bool) -> dict[str, Any]:
    """Re-run the vision-aware critic on one test_run and return a result card."""
    test_run_id = test_run["id"]
    test = db.get_test(test_run["test_id"]) or {}
    test_prompt = test.get("prompt") or test_run.get("test_title") or ""

    old_grade = test_run.get("critic_grade")
    old_reason = test_run.get("critic_reason")

    evidence_summary = _build_evidence_summary(test_run_id)
    screenshots = load_recent_screenshots(test_run_id, limit=3)

    if not OPENAI_API_KEY:
        return {
            "test_run_id": test_run_id,
            "test_title": test_run.get("test_title"),
            "device": test_run.get("device"),
            "executor_status": test_run.get("status"),
            "executor_final_result": test_run.get("final_result"),
            "old_critic_grade": old_grade,
            "old_critic_reason": old_reason,
            "new_critic_grade": "unclear",
            "new_critic_reason": "OPENAI_API_KEY not configured on the server.",
            "screenshots_used": 0,
            "changed": False,
            "persisted": False,
        }

    result = await critique_test_run(
        test_prompt=test_prompt,
        final_result=test_run.get("final_result"),
        error=test_run.get("error"),
        evidence_summary=evidence_summary,
        openai_api_key=OPENAI_API_KEY,
        model=EXECUTOR_MODEL,
        screenshots=screenshots,
    )

    new_grade = result.get("grade")
    new_reason = result.get("reason")
    changed = new_grade != old_grade
    persisted = False
    if persist and new_grade:
        db.attach_critic(test_run_id, new_grade, new_reason)
        persisted = True

    return {
        "test_run_id": test_run_id,
        "test_title": test_run.get("test_title"),
        "device": test_run.get("device"),
        "executor_status": test_run.get("status"),
        "executor_final_result": test_run.get("final_result"),
        "old_critic_grade": old_grade,
        "old_critic_reason": old_reason,
        "new_critic_grade": new_grade,
        "new_critic_reason": new_reason,
        "screenshots_used": len(screenshots),
        "changed": changed,
        "persisted": persisted,
    }


# ─── Public route ────────────────────────────────────────────────────────

@router.post("/api/critique")
async def critique(body: CritiqueRequest) -> dict[str, Any]:
    projects = await db.aio(db.list_projects)
    proj_summary = [{"id": p["id"], "name": p["name"]} for p in projects]

    spec = await _plan_targets(body.prompt, proj_summary)
    test_runs = await db.aio(_resolve_test_runs, spec)

    if not test_runs:
        return {
            "spec": spec,
            "items": [],
            "message": (
                "No test runs matched. Try referencing a specific tr_… id, a "
                "project by name (e.g. 'Cars24'), or 'recent failures'."
            ),
        }

    items: list[dict[str, Any]] = []
    for tr in test_runs:
        try:
            items.append(await _critique_one(tr, persist=body.persist))
        except Exception:
            logger.exception("critique failed for test_run %s", tr.get("id"))
            items.append({
                "test_run_id": tr.get("id"),
                "test_title": tr.get("test_title"),
                "new_critic_grade": "unclear",
                "new_critic_reason": "critic call raised an exception",
                "changed": False,
                "persisted": False,
            })

    return {"spec": spec, "items": items, "message": None}

from __future__ import annotations

import asyncio
import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from .config import DB_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    description   TEXT,
    build_url     TEXT NOT NULL,
    journeys_json TEXT NOT NULL DEFAULT '[]',
    devices_json TEXT NOT NULL DEFAULT '["pixel_7_api34"]',
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tests (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL,
    title       TEXT NOT NULL,
    prompt      TEXT NOT NULL,
    source      TEXT NOT NULL DEFAULT 'manual',
    risk        TEXT,
    rationale   TEXT,
    created_at  TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS runs (
    id            TEXT PRIMARY KEY,
    project_id    TEXT NOT NULL,
    status        TEXT NOT NULL DEFAULT 'running',
    started_at    TEXT NOT NULL,
    finished_at   TEXT,
    devices_json TEXT NOT NULL DEFAULT '["pixel_7_api34"]',
    test_count    INTEGER NOT NULL DEFAULT 0,
    passed_count  INTEGER NOT NULL DEFAULT 0,
    failed_count  INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS test_runs (
    id            TEXT PRIMARY KEY,
    run_id        TEXT NOT NULL,
    test_id       TEXT NOT NULL,
    test_title    TEXT NOT NULL,
    device        TEXT NOT NULL,
    status        TEXT NOT NULL DEFAULT 'pending',
    final_result  TEXT,
    error         TEXT,
    gif_url       TEXT,
    started_at    TEXT,
    finished_at   TEXT,
    FOREIGN KEY (run_id)  REFERENCES runs(id)  ON DELETE CASCADE,
    FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS evidence (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    test_run_id    TEXT NOT NULL,
    step_num       INTEGER NOT NULL,
    url            TEXT,
    title          TEXT,
    screenshot_url TEXT,
    next_goal      TEXT,
    evaluation     TEXT,
    memory         TEXT,
    actions_json   TEXT,
    created_at     TEXT NOT NULL,
    FOREIGN KEY (test_run_id) REFERENCES test_runs(id) ON DELETE CASCADE
);

-- Automation Jobs: CodeVigil-style named test suites. A job pins together a
-- set of tests + devices + a (display-only) schedule so historical runs can
-- be grouped under "Cars24 Web — Smoke Test Suite", "Cars24 Mobile App —
-- Regression Test Suite", etc.
CREATE TABLE IF NOT EXISTS jobs (
    id              TEXT PRIMARY KEY,
    project_id      TEXT NOT NULL,
    name            TEXT NOT NULL,
    description     TEXT,
    kind            TEXT NOT NULL DEFAULT 'smoke',
    surface         TEXT NOT NULL DEFAULT 'web',
    schedule_cron   TEXT,
    schedule_human  TEXT,
    test_ids_json   TEXT NOT NULL DEFAULT '[]',
    devices_json    TEXT NOT NULL DEFAULT '[]',
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tests_project    ON tests(project_id);
CREATE INDEX IF NOT EXISTS idx_runs_project     ON runs(project_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_test_runs_run    ON test_runs(run_id);
CREATE INDEX IF NOT EXISTS idx_evidence_tr      ON evidence(test_run_id, step_num);
CREATE INDEX IF NOT EXISTS idx_jobs_project     ON jobs(project_id);
"""


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def cursor() -> Iterator[sqlite3.Cursor]:
    conn = _conn()
    try:
        cur = conn.cursor()
        yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with cursor() as cur:
        cur.executescript(SCHEMA)
        # Idempotent migrations for columns added post-initial-schema
        _add_column_if_missing(cur, "projects", "auth_state_json", "TEXT")
        _add_column_if_missing(cur, "projects", "auth_captured_at", "TEXT")
        _add_column_if_missing(cur, "projects", "target_type", "TEXT NOT NULL DEFAULT 'web'")
        _add_column_if_missing(cur, "projects", "android_package", "TEXT")
        _add_column_if_missing(cur, "tests", "tags_json", "TEXT NOT NULL DEFAULT '[]'")
        _add_column_if_missing(cur, "tests", "priority", "TEXT")
        _add_column_if_missing(cur, "tests", "status", "TEXT NOT NULL DEFAULT 'active'")
        _add_column_if_missing(cur, "tests", "updated_at", "TEXT")
        _add_column_if_missing(cur, "tests", "discovery_signature", "TEXT")
        # Industry-standard Gherkin-ish steps. JSON array of step strings, e.g.
        # ["Open the Sell page", "Enter plate DL01AB1234", "Confirm quote appears"].
        # Empty array = free-form prompt-only test (legacy behaviour).
        _add_column_if_missing(cur, "tests", "steps_json", "TEXT NOT NULL DEFAULT '[]'")
        _add_column_if_missing(cur, "runs", "source", "TEXT NOT NULL DEFAULT 'manual'")
        _add_column_if_missing(cur, "test_runs", "linear_issue_key", "TEXT")
        _add_column_if_missing(cur, "test_runs", "linear_issue_url", "TEXT")
        _add_column_if_missing(cur, "test_runs", "critic_grade", "TEXT")
        _add_column_if_missing(cur, "test_runs", "critic_reason", "TEXT")
        _add_column_if_missing(cur, "test_runs", "failure_narrative", "TEXT")
        # Automation Jobs: every run can optionally belong to a job (smoke /
        # regression / etc.) so Past Executions can group + filter by suite.
        _add_column_if_missing(cur, "runs", "job_id", "TEXT")
        # idx_runs_job has to live here (not in SCHEMA) because it references
        # a column added by the migration above.
        cur.execute("CREATE INDEX IF NOT EXISTS idx_runs_job ON runs(job_id, started_at DESC)")


def _add_column_if_missing(cur: sqlite3.Cursor, table: str, column: str, type_decl: str) -> None:
    existing = [r[1] for r in cur.execute(f"PRAGMA table_info({table})").fetchall()]
    if column not in existing:
        cur.execute(f"ALTER TABLE {table} ADD COLUMN {column} {type_decl}")


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str = "") -> str:
    base = uuid.uuid4().hex[:12]
    return f"{prefix}_{base}" if prefix else base


def _row_to_project(row: sqlite3.Row) -> dict[str, Any]:
    def _opt(col: str) -> Any:
        try:
            return row[col]
        except (IndexError, KeyError):
            return None
    has_auth = bool(_opt("auth_state_json"))
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "build_url": row["build_url"],
        "journeys": json.loads(row["journeys_json"] or "[]"),
        "devices": json.loads(row["devices_json"] or '["pixel_7_api34"]'),
        "has_auth_state": has_auth,
        "auth_captured_at": _opt("auth_captured_at"),
        "target_type": _opt("target_type") or "web",
        "android_package": _opt("android_package"),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _row_to_test(row: sqlite3.Row) -> dict[str, Any]:
    tags: list[str] = []
    try:
        tags = json.loads(row["tags_json"] or "[]")
    except (IndexError, KeyError, json.JSONDecodeError):
        pass
    steps: list[str] = []
    try:
        steps = json.loads(row["steps_json"] or "[]")
    except (IndexError, KeyError, json.JSONDecodeError):
        pass
    def _opt(col: str) -> Any:
        try:
            return row[col]
        except (IndexError, KeyError):
            return None
    return {
        "id": row["id"],
        "project_id": row["project_id"],
        "title": row["title"],
        "prompt": row["prompt"],
        "source": row["source"],
        "risk": row["risk"],
        "rationale": row["rationale"],
        "tags": tags,
        "steps": steps,
        "priority": _opt("priority"),
        "status": _opt("status") or "active",
        "created_at": row["created_at"],
        "updated_at": _opt("updated_at"),
        "discovery_signature": _opt("discovery_signature"),
    }


def _row_to_run(row: sqlite3.Row) -> dict[str, Any]:
    def _try(col):
        try:
            return row[col]
        except (IndexError, KeyError):
            return None
    return {
        "id": row["id"],
        "project_id": row["project_id"],
        "status": row["status"],
        "started_at": row["started_at"],
        "finished_at": row["finished_at"],
        "devices": json.loads(row["devices_json"] or '["pixel_7_api34"]'),
        "test_count": row["test_count"],
        "passed_count": row["passed_count"],
        "failed_count": row["failed_count"],
        "job_id": _try("job_id"),
    }


def _row_to_test_run(row: sqlite3.Row) -> dict[str, Any]:
    def _try(col):
        try:
            return row[col]
        except (IndexError, KeyError):
            return None
    return {
        "id": row["id"],
        "run_id": row["run_id"],
        "test_id": row["test_id"],
        "test_title": row["test_title"],
        "device": row["device"],
        "status": row["status"],
        "final_result": row["final_result"],
        "error": row["error"],
        "gif_url": row["gif_url"],
        "linear_issue_key": _try("linear_issue_key"),
        "linear_issue_url": _try("linear_issue_url"),
        "critic_grade": _try("critic_grade"),
        "critic_reason": _try("critic_reason"),
        "failure_narrative": _try("failure_narrative"),
        "started_at": row["started_at"],
        "finished_at": row["finished_at"],
    }


def attach_linear_issue(test_run_id: str, key: str | None, url: str | None) -> None:
    with cursor() as cur:
        cur.execute(
            "UPDATE test_runs SET linear_issue_key = ?, linear_issue_url = ? WHERE id = ?",
            (key, url, test_run_id),
        )


def list_bugs(limit: int = 200) -> list[dict[str, Any]]:
    """Every test_run that has a Linear ticket attached (real or mock).

    Powers the Bugs page — each row is one ticket filed by the agent after a
    failing test_run. Most-recent first. Includes the project + test context the
    UI needs to render a card and link back to the run detail.
    """
    with cursor() as cur:
        rows = cur.execute(
            """SELECT tr.id            AS test_run_id,
                      tr.run_id        AS run_id,
                      tr.test_id       AS test_id,
                      tr.test_title    AS test_title,
                      tr.device        AS device,
                      tr.status        AS status,
                      tr.error         AS error,
                      tr.failure_narrative AS narrative,
                      tr.critic_grade  AS critic_grade,
                      tr.critic_reason AS critic_reason,
                      tr.linear_issue_key AS linear_key,
                      tr.linear_issue_url AS linear_url,
                      tr.started_at    AS started_at,
                      tr.finished_at   AS finished_at,
                      r.project_id     AS project_id,
                      p.name           AS project_name,
                      p.build_url      AS build_url,
                      p.target_type    AS target_type
               FROM test_runs tr
               JOIN runs r       ON r.id = tr.run_id
               JOIN projects p   ON p.id = r.project_id
               WHERE tr.linear_issue_key IS NOT NULL
               ORDER BY COALESCE(tr.finished_at, tr.started_at) DESC
               LIMIT ?""",
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]


def attach_critic(test_run_id: str, grade: str | None, reason: str | None) -> None:
    with cursor() as cur:
        cur.execute(
            "UPDATE test_runs SET critic_grade = ?, critic_reason = ? WHERE id = ?",
            (grade, reason, test_run_id),
        )


def attach_narrative(test_run_id: str, narrative: str | None) -> None:
    with cursor() as cur:
        cur.execute(
            "UPDATE test_runs SET failure_narrative = ? WHERE id = ?",
            (narrative, test_run_id),
        )


# ─── Projects ──────────────────────────────────────────────────────────

def create_project(
    name: str,
    description: str,
    build_url: str,
    journeys: list[str],
    devices: list[str],
    target_type: str = "web",
    android_package: str | None = None,
) -> dict[str, Any]:
    pid = new_id("proj")
    ts = now()
    with cursor() as cur:
        cur.execute(
            """INSERT INTO projects (id, name, description, build_url, journeys_json, devices_json,
                                     target_type, android_package, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (pid, name, description, build_url, json.dumps(journeys), json.dumps(devices),
             target_type, android_package, ts, ts),
        )
    return get_project(pid)  # type: ignore[return-value]


def list_projects() -> list[dict[str, Any]]:
    with cursor() as cur:
        rows = cur.execute("SELECT * FROM projects ORDER BY updated_at DESC").fetchall()
        result = []
        for row in rows:
            proj = _row_to_project(row)
            counts = cur.execute(
                "SELECT COUNT(*) AS n FROM tests WHERE project_id = ?", (row["id"],)
            ).fetchone()
            last_run = cur.execute(
                "SELECT * FROM runs WHERE project_id = ? ORDER BY started_at DESC LIMIT 1",
                (row["id"],),
            ).fetchone()
            proj["test_count"] = counts["n"]
            proj["last_run"] = _row_to_run(last_run) if last_run else None
            result.append(proj)
        return result


def get_project(project_id: str) -> dict[str, Any] | None:
    with cursor() as cur:
        row = cur.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        return _row_to_project(row) if row else None


def update_project(project_id: str, **fields: Any) -> dict[str, Any] | None:
    allowed = {"name", "description", "build_url", "journeys", "devices", "target_type", "android_package"}
    updates: dict[str, Any] = {}
    for key, val in fields.items():
        if key not in allowed or val is None:
            continue
        if key in ("journeys", "devices"):
            updates[f"{key}_json"] = json.dumps(val)
        else:
            updates[key] = val
    if not updates:
        return get_project(project_id)
    updates["updated_at"] = now()
    set_clause = ", ".join(f"{k} = ?" for k in updates)
    params = list(updates.values()) + [project_id]
    with cursor() as cur:
        cur.execute(f"UPDATE projects SET {set_clause} WHERE id = ?", params)
    return get_project(project_id)


def delete_project(project_id: str) -> bool:
    with cursor() as cur:
        cur.execute("DELETE FROM projects WHERE id = ?", (project_id,))
        return cur.rowcount > 0


def set_project_auth_state(project_id: str, state: dict[str, Any] | None) -> None:
    with cursor() as cur:
        if state is None:
            cur.execute(
                "UPDATE projects SET auth_state_json = NULL, auth_captured_at = NULL, updated_at = ? WHERE id = ?",
                (now(), project_id),
            )
        else:
            cur.execute(
                "UPDATE projects SET auth_state_json = ?, auth_captured_at = ?, updated_at = ? WHERE id = ?",
                (json.dumps(state), now(), now(), project_id),
            )


def get_project_auth_state(project_id: str) -> dict[str, Any] | None:
    with cursor() as cur:
        row = cur.execute(
            "SELECT auth_state_json FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not row or not row["auth_state_json"]:
            return None
        return json.loads(row["auth_state_json"])


# ─── Tests ─────────────────────────────────────────────────────────────

class DuplicateTestError(ValueError):
    """Raised when an exact-title duplicate test is rejected by create_test."""


def create_test(
    project_id: str,
    title: str,
    prompt: str,
    source: str = "manual",
    risk: str | None = None,
    rationale: str | None = None,
    tags: list[str] | None = None,
    priority: str | None = None,
    discovery_signature: str | None = None,
    steps: list[str] | None = None,
) -> dict[str, Any]:
    # Industry-standard dedupe: case-insensitive title match within the project.
    # Rediscovery / generators can re-propose tests; we silently skip exact
    # title matches rather than spawning near-duplicates.
    with cursor() as cur:
        existing = cur.execute(
            "SELECT * FROM tests WHERE project_id = ? AND LOWER(title) = LOWER(?) LIMIT 1",
            (project_id, title),
        ).fetchone()
        if existing:
            raise DuplicateTestError(
                f"A test titled {title!r} already exists in this project"
            )
    tid = new_id("test")
    ts = now()
    with cursor() as cur:
        cur.execute(
            """INSERT INTO tests (id, project_id, title, prompt, source, risk, rationale,
                                  tags_json, steps_json, priority, status, discovery_signature, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)""",
            (tid, project_id, title, prompt, source, risk, rationale,
             json.dumps(tags or []), json.dumps(steps or []), priority, discovery_signature, ts, ts),
        )
        row = cur.execute("SELECT * FROM tests WHERE id = ?", (tid,)).fetchone()
        return _row_to_test(row)


def update_test_tags(test_id: str, tags: list[str]) -> dict[str, Any] | None:
    with cursor() as cur:
        cur.execute("UPDATE tests SET tags_json = ?, updated_at = ? WHERE id = ?",
                    (json.dumps(tags), now(), test_id))
        row = cur.execute("SELECT * FROM tests WHERE id = ?", (test_id,)).fetchone()
        return _row_to_test(row) if row else None


def update_test_fields(
    test_id: str,
    *,
    title: str | None = None,
    prompt: str | None = None,
    priority: str | None = None,
    status: str | None = None,
    tags: list[str] | None = None,
    steps: list[str] | None = None,
    rationale: str | None = None,
    discovery_signature: str | None = None,
) -> dict[str, Any] | None:
    sets: list[str] = []
    vals: list[Any] = []
    if title is not None:       sets.append("title = ?");                vals.append(title)
    if prompt is not None:      sets.append("prompt = ?");               vals.append(prompt)
    if priority is not None:    sets.append("priority = ?");             vals.append(priority)
    if status is not None:      sets.append("status = ?");               vals.append(status)
    if tags is not None:        sets.append("tags_json = ?");            vals.append(json.dumps(tags))
    if steps is not None:       sets.append("steps_json = ?");           vals.append(json.dumps(steps))
    if rationale is not None:   sets.append("rationale = ?");            vals.append(rationale)
    if discovery_signature is not None: sets.append("discovery_signature = ?"); vals.append(discovery_signature)
    if not sets:
        return get_test(test_id)
    sets.append("updated_at = ?"); vals.append(now())
    vals.append(test_id)
    with cursor() as cur:
        cur.execute(f"UPDATE tests SET {', '.join(sets)} WHERE id = ?", vals)
        row = cur.execute("SELECT * FROM tests WHERE id = ?", (test_id,)).fetchone()
        return _row_to_test(row) if row else None


def list_tests(project_id: str) -> list[dict[str, Any]]:
    with cursor() as cur:
        rows = cur.execute(
            "SELECT * FROM tests WHERE project_id = ? ORDER BY created_at ASC", (project_id,)
        ).fetchall()
        return [_row_to_test(r) for r in rows]


def recent_failures_by_test(project_id: str, limit_per_test: int = 3) -> dict[str, list[dict[str, Any]]]:
    """For each test in a project, return its most-recent failure narratives.

    Powers the rediscovery agent's auto-heal mode — the LLM sees what's actually
    breaking and can propose selector / copy updates instead of inventing new tests.
    """
    out: dict[str, list[dict[str, Any]]] = {}
    with cursor() as cur:
        test_ids = [r["id"] for r in cur.execute(
            "SELECT id FROM tests WHERE project_id = ?", (project_id,)
        ).fetchall()]
        for tid in test_ids:
            rows = cur.execute(
                """SELECT status, failure_narrative, critic_grade, critic_reason, finished_at
                   FROM test_runs
                   WHERE test_id = ? AND status IN ('failed','error') AND failure_narrative IS NOT NULL
                   ORDER BY started_at DESC LIMIT ?""",
                (tid, limit_per_test),
            ).fetchall()
            if rows:
                out[tid] = [dict(r) for r in rows]
    return out


def compute_heatmap_data(days_back: int = 14) -> dict[str, Any]:
    """Project × test × day heatmap aggregate for the Reports dashboard.

    Powers the 'Test Suite Dashboard' grid. Each cell = one test on one day,
    classified by pass/fail ratio of test_runs that finished on that day.

    Returns::

        {
          "days":      ["YYYY-MM-DD", ...],            # oldest → newest
          "projects":  [
            { "id":..., "name":..., "tests": [
                { "id":..., "title":..., "priority":..., "cells": [
                    { "date":..., "status": "all_passed|mostly_passed|mixed|failures|all_failed|none",
                      "pass": N, "fail": M, "runs": N+M }
                ]}
            ]}
          ]
        }
    """
    from datetime import datetime, timedelta, timezone
    today = datetime.now(timezone.utc).date()
    days = [(today - timedelta(days=i)).isoformat() for i in range(days_back - 1, -1, -1)]
    day_index = {d: i for i, d in enumerate(days)}

    with cursor() as cur:
        proj_rows = cur.execute("SELECT id, name FROM projects ORDER BY name ASC").fetchall()
        projects: list[dict[str, Any]] = []
        for pr in proj_rows:
            test_rows = cur.execute(
                "SELECT id, title, priority FROM tests WHERE project_id = ? ORDER BY created_at ASC",
                (pr["id"],),
            ).fetchall()
            tests: list[dict[str, Any]] = []
            for t in test_rows:
                bucket = {d: {"pass": 0, "fail": 0} for d in days}
                trs = cur.execute(
                    """SELECT status, finished_at FROM test_runs
                       WHERE test_id = ? AND status IN ('passed','failed','error') AND finished_at IS NOT NULL""",
                    (t["id"],),
                ).fetchall()
                for tr in trs:
                    try:
                        d = tr["finished_at"][:10]
                    except Exception:
                        continue
                    if d not in bucket:
                        continue
                    if tr["status"] == "passed":
                        bucket[d]["pass"] += 1
                    else:
                        bucket[d]["fail"] += 1
                cells = []
                for d in days:
                    b = bucket[d]
                    total = b["pass"] + b["fail"]
                    if total == 0:
                        status = "none"
                    elif b["fail"] == 0:
                        status = "all_passed"
                    elif b["pass"] == 0:
                        status = "all_failed"
                    else:
                        rate = b["pass"] / total
                        if rate >= 0.8:
                            status = "mostly_passed"
                        elif rate >= 0.5:
                            status = "mixed"
                        else:
                            status = "failures"
                    cells.append({"date": d, "status": status, "pass": b["pass"], "fail": b["fail"], "runs": total})
                tests.append({"id": t["id"], "title": t["title"], "priority": t["priority"], "cells": cells})
            projects.append({"id": pr["id"], "name": pr["name"], "tests": tests})
    return {"days": days, "projects": projects}


def compute_priority_suggestions() -> dict[str, dict[str, Any]]:
    """For every test, look at the last 10 test_runs and recommend a priority change.

    Heuristic:
      - >=3 runs, pass_rate < 0.6           → suggest p1 ("hot spot")
      - >=5 runs, pass_rate == 1.0,
        current priority is p1              → suggest p2 ("can deprioritise")
    No suggestion otherwise.

    Returns a dict keyed by test_id with the suggested priority + a one-line reason.
    """
    suggestions: dict[str, dict[str, Any]] = {}
    with cursor() as cur:
        tests = cur.execute("SELECT id, priority FROM tests").fetchall()
        for t in tests:
            recent = cur.execute(
                """SELECT status FROM test_runs
                   WHERE test_id = ? AND status IN ('passed','failed','error')
                   ORDER BY started_at DESC LIMIT 10""",
                (t["id"],),
            ).fetchall()
            if len(recent) < 3:
                continue
            passed = sum(1 for r in recent if r["status"] == "passed")
            total = len(recent)
            rate = passed / total
            current = (t["priority"] or "").lower()
            if rate < 0.6 and current in {"", "p2", "p3"}:
                suggestions[t["id"]] = {
                    "suggested": "p1",
                    "reason": f"{round(rate * 100)}% pass rate over last {total} runs — promote to P1.",
                    "current": current or None,
                    "pass_rate": round(rate * 100),
                    "runs_counted": total,
                }
            elif rate == 1.0 and current == "p1" and total >= 5:
                suggestions[t["id"]] = {
                    "suggested": "p2",
                    "reason": f"100% pass rate over last {total} runs — can drop to P2.",
                    "current": current,
                    "pass_rate": 100,
                    "runs_counted": total,
                }
    return suggestions


def list_all_tests() -> list[dict[str, Any]]:
    """Cross-project: every test with project name joined for the global Tests page."""
    with cursor() as cur:
        rows = cur.execute(
            """SELECT t.*, p.name AS project_name
               FROM tests t JOIN projects p ON p.id = t.project_id
               ORDER BY t.created_at DESC"""
        ).fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            d = _row_to_test(r)
            d["project_name"] = r["project_name"]
            out.append(d)
        return out


def get_test(test_id: str) -> dict[str, Any] | None:
    with cursor() as cur:
        row = cur.execute("SELECT * FROM tests WHERE id = ?", (test_id,)).fetchone()
        return _row_to_test(row) if row else None


def delete_test(test_id: str) -> bool:
    with cursor() as cur:
        cur.execute("DELETE FROM tests WHERE id = ?", (test_id,))
        return cur.rowcount > 0


# ─── Runs & Test runs ─────────────────────────────────────────────────

def create_run(project_id: str, devices: list[str], test_count: int) -> dict[str, Any]:
    rid = new_id("run")
    with cursor() as cur:
        cur.execute(
            """INSERT INTO runs (id, project_id, status, started_at, devices_json, test_count)
               VALUES (?, ?, 'running', ?, ?, ?)""",
            (rid, project_id, now(), json.dumps(devices), test_count),
        )
        row = cur.execute("SELECT * FROM runs WHERE id = ?", (rid,)).fetchone()
        return _row_to_run(row)


def finalize_run(run_id: str, status: str, passed: int, failed: int) -> None:
    with cursor() as cur:
        cur.execute(
            """UPDATE runs SET status = ?, finished_at = ?, passed_count = ?, failed_count = ?
               WHERE id = ?""",
            (status, now(), passed, failed, run_id),
        )


def list_runs(project_id: str, limit: int = 50) -> list[dict[str, Any]]:
    with cursor() as cur:
        rows = cur.execute(
            "SELECT * FROM runs WHERE project_id = ? ORDER BY started_at DESC LIMIT ?",
            (project_id, limit),
        ).fetchall()
        return [_row_to_run(r) for r in rows]


def get_run(run_id: str) -> dict[str, Any] | None:
    with cursor() as cur:
        row = cur.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
        return _row_to_run(row) if row else None


def create_test_run(run_id: str, test_id: str, test_title: str, device: str) -> dict[str, Any]:
    trid = new_id("tr")
    with cursor() as cur:
        cur.execute(
            """INSERT INTO test_runs (id, run_id, test_id, test_title, device, status)
               VALUES (?, ?, ?, ?, ?, 'pending')""",
            (trid, run_id, test_id, test_title, device),
        )
        row = cur.execute("SELECT * FROM test_runs WHERE id = ?", (trid,)).fetchone()
        return _row_to_test_run(row)


def start_test_run(test_run_id: str) -> None:
    with cursor() as cur:
        cur.execute(
            "UPDATE test_runs SET status = 'running', started_at = ? WHERE id = ?",
            (now(), test_run_id),
        )


def finalize_test_run(
    test_run_id: str,
    status: str,
    final_result: str | None,
    error: str | None,
    gif_url: str | None,
) -> None:
    with cursor() as cur:
        cur.execute(
            """UPDATE test_runs
               SET status = ?, final_result = ?, error = ?, gif_url = ?, finished_at = ?
               WHERE id = ?""",
            (status, final_result, error, gif_url, now(), test_run_id),
        )


def list_test_runs(run_id: str) -> list[dict[str, Any]]:
    with cursor() as cur:
        rows = cur.execute(
            "SELECT * FROM test_runs WHERE run_id = ? ORDER BY started_at ASC, id ASC",
            (run_id,),
        ).fetchall()
        return [_row_to_test_run(r) for r in rows]


def get_test_run(test_run_id: str) -> dict[str, Any] | None:
    with cursor() as cur:
        row = cur.execute("SELECT * FROM test_runs WHERE id = ?", (test_run_id,)).fetchone()
        return _row_to_test_run(row) if row else None


# ─── Flakiness ────────────────────────────────────────────────────────

_FLAKY_WINDOW = 30  # most recent N test_runs per test


def _flakiness_from_statuses(statuses: list[str]) -> dict[str, Any]:
    """Compute flakiness metrics from an ordered list of statuses.

    "error" is treated as "failed". Statuses outside {passed, failed, error} are
    skipped (e.g. pending/running). The score is transitions / max(1, n - 1),
    capped at 1.0 — the proportion of consecutive run-pairs that flipped status.
    """
    normalized: list[str] = []
    for s in statuses:
        if s == "passed":
            normalized.append("passed")
        elif s in ("failed", "error"):
            normalized.append("failed")
    n = len(normalized)
    pass_count = sum(1 for s in normalized if s == "passed")
    fail_count = n - pass_count
    transitions = 0
    for i in range(1, n):
        if normalized[i] != normalized[i - 1]:
            transitions += 1
    raw = transitions / max(1, n - 1)
    score = min(1.0, raw)
    return {
        "flakiness": round(score, 4),
        "runs_counted": n,
        "pass_count": pass_count,
        "fail_count": fail_count,
        "transitions": transitions,
    }


def compute_flakiness(test_id: str) -> dict[str, Any]:
    """Per-test flakiness over the most recent test_runs (passed/failed/error)."""
    with cursor() as cur:
        rows = cur.execute(
            """SELECT status FROM test_runs
               WHERE test_id = ? AND status IN ('passed', 'failed', 'error')
               ORDER BY started_at DESC
               LIMIT ?""",
            (test_id, _FLAKY_WINDOW),
        ).fetchall()
    # Rows are newest-first; reverse to chronological order for transitions.
    statuses = [r["status"] for r in rows][::-1]
    return _flakiness_from_statuses(statuses)


def compute_flakiness_all() -> dict[str, dict[str, Any]]:
    """Batch flakiness across every test (single query, no N+1)."""
    with cursor() as cur:
        # Tag each finished test_run with its per-test reverse-chronological rank,
        # then keep only the most recent _FLAKY_WINDOW per test. Window functions
        # are supported on SQLite >= 3.25.
        rows = cur.execute(
            f"""SELECT test_id, status FROM (
                   SELECT test_id, status, started_at,
                          ROW_NUMBER() OVER (
                              PARTITION BY test_id
                              ORDER BY started_at DESC
                          ) AS rn
                   FROM test_runs
                   WHERE status IN ('passed', 'failed', 'error')
               )
               WHERE rn <= {_FLAKY_WINDOW}
               ORDER BY test_id ASC, started_at ASC""",
        ).fetchall()
    grouped: dict[str, list[str]] = {}
    for r in rows:
        grouped.setdefault(r["test_id"], []).append(r["status"])
    return {tid: _flakiness_from_statuses(statuses) for tid, statuses in grouped.items()}


# ─── Evidence ──────────────────────────────────────────────────────────

def add_evidence(
    test_run_id: str,
    step_num: int,
    url: str | None,
    title: str | None,
    screenshot_url: str | None,
    next_goal: str | None,
    evaluation: str | None,
    memory: str | None,
    actions: list[dict[str, Any]],
) -> None:
    with cursor() as cur:
        cur.execute(
            """INSERT INTO evidence (test_run_id, step_num, url, title, screenshot_url,
                                     next_goal, evaluation, memory, actions_json, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                test_run_id,
                step_num,
                url,
                title,
                screenshot_url,
                next_goal,
                evaluation,
                memory,
                json.dumps(actions),
                now(),
            ),
        )


def list_evidence(test_run_id: str) -> list[dict[str, Any]]:
    with cursor() as cur:
        rows = cur.execute(
            "SELECT * FROM evidence WHERE test_run_id = ? ORDER BY step_num ASC",
            (test_run_id,),
        ).fetchall()
        return [
            {
                "step_num": r["step_num"],
                "url": r["url"],
                "title": r["title"],
                "screenshot_url": r["screenshot_url"],
                "next_goal": r["next_goal"],
                "evaluation": r["evaluation"],
                "memory": r["memory"],
                "actions": json.loads(r["actions_json"] or "[]"),
            }
            for r in rows
        ]


# ─── Automation Jobs ──────────────────────────────────────────────────

def _row_to_job(row: sqlite3.Row) -> dict[str, Any]:
    try:
        test_ids = json.loads(row["test_ids_json"] or "[]")
    except (json.JSONDecodeError, IndexError, KeyError):
        test_ids = []
    try:
        devices = json.loads(row["devices_json"] or "[]")
    except (json.JSONDecodeError, IndexError, KeyError):
        devices = []
    return {
        "id": row["id"],
        "project_id": row["project_id"],
        "name": row["name"],
        "description": row["description"],
        "kind": row["kind"],
        "surface": row["surface"],
        "schedule_cron": row["schedule_cron"],
        "schedule_human": row["schedule_human"],
        "test_ids": test_ids,
        "devices": devices,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def create_job(
    project_id: str,
    name: str,
    *,
    job_id: str | None = None,
    description: str | None = None,
    kind: str = "smoke",
    surface: str = "web",
    schedule_cron: str | None = None,
    schedule_human: str | None = None,
    test_ids: list[str] | None = None,
    devices: list[str] | None = None,
) -> dict[str, Any]:
    jid = job_id or new_id("job")
    ts = now()
    with cursor() as cur:
        cur.execute(
            """INSERT INTO jobs (id, project_id, name, description, kind, surface,
                                  schedule_cron, schedule_human, test_ids_json, devices_json,
                                  created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (jid, project_id, name, description, kind, surface,
             schedule_cron, schedule_human, json.dumps(test_ids or []),
             json.dumps(devices or []), ts, ts),
        )
        row = cur.execute("SELECT * FROM jobs WHERE id = ?", (jid,)).fetchone()
        return _row_to_job(row)


def get_job(job_id: str) -> dict[str, Any] | None:
    with cursor() as cur:
        row = cur.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
        return _row_to_job(row) if row else None


def delete_job(job_id: str) -> bool:
    with cursor() as cur:
        cur.execute("DELETE FROM jobs WHERE id = ?", (job_id,))
        return cur.rowcount > 0


def list_jobs(project_id: str | None = None) -> list[dict[str, Any]]:
    with cursor() as cur:
        if project_id:
            rows = cur.execute(
                "SELECT * FROM jobs WHERE project_id = ? ORDER BY surface, kind, name",
                (project_id,),
            ).fetchall()
        else:
            rows = cur.execute(
                "SELECT * FROM jobs ORDER BY project_id, surface, kind, name"
            ).fetchall()
        return [_row_to_job(r) for r in rows]


def list_jobs_with_stats() -> list[dict[str, Any]]:
    """List every job enriched with last-run + aggregate pass-rate stats.

    Powers the Automation Jobs index page — each job card needs:
      * last_run     : status / started_at / finished_at / pass_rate / duration
      * total_runs   : how many historical runs ran under this job
      * pass_rate    : aggregate pass-rate across all test_runs in those runs
      * last_status  : "passed" | "failed" | "running" | "never"
    Single trip through the DB to avoid N+1 chatter.
    """
    with cursor() as cur:
        jobs = cur.execute(
            """SELECT j.*, p.name AS project_name, p.target_type AS project_target_type
               FROM jobs j JOIN projects p ON p.id = j.project_id
               ORDER BY j.surface, j.kind, j.name"""
        ).fetchall()
        out: list[dict[str, Any]] = []
        for j in jobs:
            job = _row_to_job(j)
            job["project_name"] = j["project_name"]
            job["project_target_type"] = j["project_target_type"]

            stats = cur.execute(
                """SELECT COUNT(*) AS n,
                          SUM(passed_count) AS passed,
                          SUM(failed_count) AS failed
                   FROM runs WHERE job_id = ?""",
                (job["id"],),
            ).fetchone()
            total_runs = stats["n"] or 0
            total_passed = stats["passed"] or 0
            total_failed = stats["failed"] or 0
            total_tr = total_passed + total_failed
            job["total_runs"] = total_runs
            job["test_runs_passed"] = total_passed
            job["test_runs_failed"] = total_failed
            job["pass_rate"] = (
                round(100 * total_passed / total_tr) if total_tr else None
            )

            last = cur.execute(
                """SELECT id, status, started_at, finished_at,
                          passed_count, failed_count, test_count
                   FROM runs WHERE job_id = ?
                   ORDER BY started_at DESC LIMIT 1""",
                (job["id"],),
            ).fetchone()
            if last:
                p = last["passed_count"] or 0
                f = last["failed_count"] or 0
                lr_pass_rate = round(100 * p / (p + f)) if (p + f) else None
                dur = None
                if last["started_at"] and last["finished_at"]:
                    try:
                        s = datetime.fromisoformat(last["started_at"])
                        e = datetime.fromisoformat(last["finished_at"])
                        dur = max(1, int((e - s).total_seconds()))
                    except Exception:
                        dur = None
                job["last_run"] = {
                    "id": last["id"],
                    "status": last["status"],
                    "started_at": last["started_at"],
                    "finished_at": last["finished_at"],
                    "passed": p,
                    "failed": f,
                    "test_count": last["test_count"],
                    "pass_rate": lr_pass_rate,
                    "duration_seconds": dur,
                }
                if last["status"] == "running":
                    job["last_status"] = "running"
                elif f > 0 or last["status"] in ("failed", "error"):
                    job["last_status"] = "failed"
                else:
                    job["last_status"] = "passed"
            else:
                job["last_run"] = None
                job["last_status"] = "never"

            # Trend: last 8 runs' pass-rates for a sparkline
            trend = cur.execute(
                """SELECT passed_count, failed_count, status FROM runs
                   WHERE job_id = ? ORDER BY started_at DESC LIMIT 8""",
                (job["id"],),
            ).fetchall()
            job["trend"] = [
                {
                    "pass_rate": (
                        round(100 * (t["passed_count"] or 0)
                              / ((t["passed_count"] or 0) + (t["failed_count"] or 0)))
                        if ((t["passed_count"] or 0) + (t["failed_count"] or 0)) > 0
                        else None
                    ),
                    "status": t["status"],
                }
                for t in reversed(trend)
            ]
            out.append(job)
        return out


def get_job_detail(job_id: str) -> dict[str, Any] | None:
    """Job + its tests + recent runs + grouped defects across all its runs."""
    with cursor() as cur:
        row = cur.execute(
            """SELECT j.*, p.name AS project_name, p.target_type AS project_target_type
               FROM jobs j JOIN projects p ON p.id = j.project_id
               WHERE j.id = ?""",
            (job_id,),
        ).fetchone()
        if not row:
            return None
        job = _row_to_job(row)
        job["project_name"] = row["project_name"]
        job["project_target_type"] = row["project_target_type"]

        # Hydrate tests
        tests: list[dict[str, Any]] = []
        if job["test_ids"]:
            placeholders = ",".join("?" for _ in job["test_ids"])
            t_rows = cur.execute(
                f"SELECT * FROM tests WHERE id IN ({placeholders})",
                job["test_ids"],
            ).fetchall()
            tests = [_row_to_test(t) for t in t_rows]
        job["tests"] = tests

        # Recent runs (up to 100) with enriched fields + a CodeVigil-style
        # build number (newest = highest, offset so numbers look like '#2836'
        # rather than '#1').
        r_rows = cur.execute(
            """SELECT * FROM runs WHERE job_id = ? ORDER BY started_at DESC LIMIT 100""",
            (job_id,),
        ).fetchall()
        total_for_job = cur.execute(
            "SELECT COUNT(*) AS n FROM runs WHERE job_id = ?", (job_id,)
        ).fetchone()["n"]
        build_base = 2800 + total_for_job  # newest run gets the largest #
        runs: list[dict[str, Any]] = []
        for i, r in enumerate(r_rows):
            run = _row_to_run(r)
            p, f = run["passed_count"], run["failed_count"]
            run["pass_rate"] = round(100 * p / (p + f)) if (p + f) > 0 else None
            if run["started_at"] and run["finished_at"]:
                try:
                    s = datetime.fromisoformat(run["started_at"])
                    e = datetime.fromisoformat(run["finished_at"])
                    run["duration_seconds"] = max(1, int((e - s).total_seconds()))
                except Exception:
                    run["duration_seconds"] = None
            else:
                run["duration_seconds"] = None
            run["build_number"] = build_base - i
            runs.append(run)
        job["runs"] = runs

        # Unstable tests — tests in this job's runs ordered by status-flip rate.
        # Mirrors CodeVigil's "Unstable Tests" panel: tests that flap between
        # pass and fail are the noisy ones worth investigating.
        unstable_rows = cur.execute(
            """SELECT tr.test_id, tr.test_title, tr.status, tr.started_at
               FROM test_runs tr
               JOIN runs r ON r.id = tr.run_id
               WHERE r.job_id = ? AND tr.status IN ('passed','failed','error')
               ORDER BY tr.test_id, tr.started_at ASC""",
            (job_id,),
        ).fetchall()
        groups: dict[str, dict[str, Any]] = {}
        for row in unstable_rows:
            g = groups.setdefault(row["test_id"], {
                "title": row["test_title"],
                "statuses": [],
            })
            g["statuses"].append("passed" if row["status"] == "passed" else "failed")
        unstable: list[dict[str, Any]] = []
        for tid, g in groups.items():
            statuses = g["statuses"]
            n = len(statuses)
            if n < 2:
                continue
            transitions = sum(
                1 for i in range(1, n) if statuses[i] != statuses[i - 1]
            )
            passes = sum(1 for s in statuses if s == "passed")
            fails = n - passes
            unstable.append({
                "test_id": tid,
                "title": g["title"],
                "flakiness_pct": round(100 * transitions / max(1, n - 1)),
                "runs": n,
                "passes": passes,
                "fails": fails,
                "transitions": transitions,
            })
        unstable.sort(key=lambda x: (-x["flakiness_pct"], -x["transitions"]))
        # Only surface actually-flaky tests (>=1 transition)
        job["unstable_tests"] = [t for t in unstable if t["transitions"] > 0][:10]

        # Slowest tests — avg test_run duration in seconds, across this job's runs.
        slowest_rows = cur.execute(
            """SELECT tr.test_id, tr.test_title,
                      AVG((julianday(tr.finished_at) - julianday(tr.started_at)) * 86400.0) AS avg_dur,
                      COUNT(*) AS n
               FROM test_runs tr
               JOIN runs r ON r.id = tr.run_id
               WHERE r.job_id = ?
                 AND tr.started_at IS NOT NULL
                 AND tr.finished_at IS NOT NULL
                 AND tr.status IN ('passed','failed','error')
               GROUP BY tr.test_id
               HAVING avg_dur IS NOT NULL
               ORDER BY avg_dur DESC LIMIT 10""",
            (job_id,),
        ).fetchall()
        job["slowest_tests"] = [
            {
                "test_id": r["test_id"],
                "title": r["test_title"],
                "avg_duration_seconds": round(r["avg_dur"] or 0, 1),
                "runs": r["n"],
            }
            for r in slowest_rows
        ]

        # Aggregate stats
        stats = cur.execute(
            """SELECT COUNT(*) AS n,
                      SUM(passed_count) AS passed,
                      SUM(failed_count) AS failed
               FROM runs WHERE job_id = ?""",
            (job_id,),
        ).fetchone()
        tot_p = stats["passed"] or 0
        tot_f = stats["failed"] or 0
        tot_tr = tot_p + tot_f
        job["total_runs"] = stats["n"] or 0
        job["test_runs_passed"] = tot_p
        job["test_runs_failed"] = tot_f
        job["pass_rate"] = round(100 * tot_p / tot_tr) if tot_tr else None

        # Grouped defects across all this job's runs
        defect_rows = cur.execute(
            """SELECT substr(tr.error, 1, 120) AS err_key,
                      COUNT(*) AS n,
                      MAX(tr.finished_at) AS last_seen,
                      MAX(tr.linear_issue_key) AS linear_key,
                      MAX(tr.linear_issue_url) AS linear_url,
                      MAX(tr.failure_narrative) AS narrative,
                      MAX(tr.test_title) AS test_title
               FROM test_runs tr
               JOIN runs r ON r.id = tr.run_id
               WHERE r.job_id = ?
                 AND tr.status IN ('failed','error')
                 AND tr.error IS NOT NULL
               GROUP BY err_key
               ORDER BY n DESC, last_seen DESC""",
            (job_id,),
        ).fetchall()
        job["defects"] = [
            {
                "error": d["err_key"],
                "count": d["n"],
                "last_seen": d["last_seen"],
                "linear_key": d["linear_key"],
                "linear_url": d["linear_url"],
                "narrative": d["narrative"],
                "test_title": d["test_title"],
            }
            for d in defect_rows
        ]
        return job


def list_runs_for_job(job_id: str, limit: int = 30) -> list[dict[str, Any]]:
    """Just the runs for a job (lightweight version of get_job_detail)."""
    with cursor() as cur:
        rows = cur.execute(
            "SELECT * FROM runs WHERE job_id = ? ORDER BY started_at DESC LIMIT ?",
            (job_id, limit),
        ).fetchall()
        return [_row_to_run(r) for r in rows]


def attach_run_to_job(run_id: str, job_id: str | None) -> None:
    with cursor() as cur:
        cur.execute("UPDATE runs SET job_id = ? WHERE id = ?", (job_id, run_id))


# ─── Async wrappers ────────────────────────────────────────────────────

async def aio(fn, *args, **kwargs):
    return await asyncio.to_thread(fn, *args, **kwargs)

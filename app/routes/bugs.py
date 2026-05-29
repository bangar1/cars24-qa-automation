"""Bugs route — surfaces every Linear ticket filed by the agent.

A "bug" here is a test_run that has a Linear issue attached (real or mock).
Powers the Bugs page in the SPA. Read-only.
"""

from __future__ import annotations

from fastapi import APIRouter

from .. import db
from ..config import LINEAR_MOCK_MODE

router = APIRouter(tags=["bugs"])


@router.get("/api/bugs")
async def list_bugs(limit: int = 200) -> dict:
    rows = await db.aio(db.list_bugs, limit)
    bugs = []
    for r in rows:
        key = r.get("linear_key")
        # Mock-mode tickets are flagged via the .app/cars24-qa/ URL we mint in
        # linear.py. The frontend uses this to badge them as "mock" so the demo
        # is honest about which tickets are real.
        url = r.get("linear_url") or ""
        is_mock = LINEAR_MOCK_MODE or "/cars24-qa/" in url
        bugs.append({
            "key": key,
            "url": url or None,
            "is_mock": is_mock,
            "title": f"[QA] {r['test_title']} failed on {r['device']}",
            "test_run_id": r["test_run_id"],
            "run_id": r["run_id"],
            "test_id": r["test_id"],
            "test_title": r["test_title"],
            "device": r["device"],
            "status": r["status"],
            "error": r.get("error"),
            "narrative": r.get("narrative"),
            "critic_grade": r.get("critic_grade"),
            "critic_reason": r.get("critic_reason"),
            "started_at": r.get("started_at"),
            "finished_at": r.get("finished_at"),
            "project_id": r["project_id"],
            "project_name": r["project_name"],
            "build_url": r.get("build_url"),
            "target_type": r.get("target_type") or "web",
        })
    return {
        "bugs": bugs,
        "total": len(bugs),
        "linear_mode": "mock" if LINEAR_MOCK_MODE else "real",
    }

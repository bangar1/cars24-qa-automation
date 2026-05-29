from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from .. import auth as auth_capture
from .. import db

router = APIRouter(tags=["auth"])


@router.post("/api/projects/{project_id}/auth/capture")
async def start_capture(project_id: str) -> dict[str, Any]:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    session = await auth_capture.start_capture(project_id, project["build_url"])
    return {
        "session_id": session.id,
        "url": session.url,
        "message": (
            f"Chromium opened at {session.url}. Log into the site, then return "
            f"here and click 'Save auth state'."
        ),
    }


@router.post("/api/projects/{project_id}/auth/save/{session_id}")
async def save_capture(project_id: str, session_id: str) -> dict[str, Any]:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    state = await auth_capture.finish_capture(session_id)
    if state is None:
        raise HTTPException(404, "Capture session not found or already closed")

    await db.aio(db.set_project_auth_state, project_id, state)
    return {
        "saved": True,
        "cookie_count": len(state.get("cookies", [])),
        "origin_count": len(state.get("origins", [])),
    }


@router.post("/api/projects/{project_id}/auth/cancel/{session_id}")
async def cancel_capture(project_id: str, session_id: str) -> dict[str, Any]:
    closed = await auth_capture.cancel_capture(session_id)
    return {"cancelled": closed}


@router.delete("/api/projects/{project_id}/auth", status_code=204)
async def clear_auth(project_id: str) -> None:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    await db.aio(db.set_project_auth_state, project_id, None)

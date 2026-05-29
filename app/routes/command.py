from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .. import db
from ..command import interpret_command
from ..config import EXECUTOR_MODEL, OPENAI_API_KEY, logger

router = APIRouter(tags=["command"])


class CommandRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=500)


@router.post("/api/command")
async def execute_command(body: CommandRequest) -> dict[str, Any]:
    if not OPENAI_API_KEY:
        raise HTTPException(400, "OPENAI_API_KEY not configured")

    projects = await db.aio(db.list_projects)
    # Strip down to just what the LLM needs
    proj_summary = [
        {"id": p["id"], "name": p["name"], "description": p.get("description") or ""}
        for p in projects
    ]

    try:
        result = await interpret_command(
            prompt=body.prompt,
            projects=proj_summary,
            openai_api_key=OPENAI_API_KEY,
            model=EXECUTOR_MODEL,
        )
        logger.info("Command interpreted: %s -> %s", body.prompt[:80], result.get("action"))
        return result
    except Exception as exc:
        logger.exception("command interpretation failed")
        return {
            "action": "unclear",
            "params": {"hint": "Something went wrong while interpreting your request. Try rephrasing."},
            "explanation": str(exc),
        }

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from .. import db
from ..models import ProjectCreate, ProjectUpdate

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get("")
async def list_projects() -> dict[str, Any]:
    return {"projects": await db.aio(db.list_projects)}


@router.post("", status_code=201)
async def create_project(body: ProjectCreate) -> dict[str, Any]:
    return await db.aio(
        db.create_project,
        name=body.name,
        description=body.description,
        build_url=body.build_url,
        journeys=body.journeys,
        devices=body.devices,
        target_type=body.target_type,
        android_package=body.android_package,
    )


@router.get("/{project_id}")
async def get_project(project_id: str) -> dict[str, Any]:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    return project


@router.patch("/{project_id}")
async def update_project(project_id: str, body: ProjectUpdate) -> dict[str, Any]:
    existing = await db.aio(db.get_project, project_id)
    if not existing:
        raise HTTPException(404, "Project not found")
    updated = await db.aio(db.update_project, project_id, **body.model_dump(exclude_none=True))
    return updated  # type: ignore[return-value]


@router.delete("/{project_id}", status_code=204)
async def delete_project(project_id: str) -> None:
    ok = await db.aio(db.delete_project, project_id)
    if not ok:
        raise HTTPException(404, "Project not found")

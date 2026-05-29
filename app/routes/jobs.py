"""Automation Jobs endpoints — CodeVigil-style named test suites.

A Job is a named bundle of (tests + devices + display-only schedule) that
groups historical runs under, e.g., "Cars24 Web — Smoke Test Suite". Runs
can be associated with a job via `runs.job_id` (NULL = ad-hoc, no job).
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from .. import db
from ..models import JobCreate

router = APIRouter(tags=["jobs"])


@router.get("/api/jobs")
async def list_jobs() -> dict[str, Any]:
    """All jobs across all projects with last-run + aggregate stats."""
    jobs = await db.aio(db.list_jobs_with_stats)
    return {"jobs": jobs, "count": len(jobs)}


@router.get("/api/jobs/{job_id}")
async def get_job(job_id: str) -> dict[str, Any]:
    """Single job with hydrated tests + recent runs + grouped defects."""
    detail = await db.aio(db.get_job_detail, job_id)
    if not detail:
        raise HTTPException(status_code=404, detail="Job not found")
    return detail


@router.post("/api/jobs")
async def create_job_endpoint(body: JobCreate) -> dict[str, Any]:
    """Create a new automation job. Used by the seed script + UI."""
    if not await db.aio(db.get_project, body.project_id):
        raise HTTPException(status_code=404, detail="Project not found")
    job = await db.aio(
        db.create_job,
        body.project_id,
        body.name,
        description=body.description,
        kind=body.kind,
        surface=body.surface,
        schedule_cron=body.schedule_cron,
        schedule_human=body.schedule_human,
        test_ids=body.test_ids,
        devices=body.devices,
    )
    return job


@router.get("/api/projects/{project_id}/jobs")
async def list_project_jobs(project_id: str) -> dict[str, Any]:
    """All jobs belonging to a single project."""
    if not await db.aio(db.get_project, project_id):
        raise HTTPException(status_code=404, detail="Project not found")
    jobs = await db.aio(db.list_jobs, project_id)
    return {"jobs": jobs, "count": len(jobs)}


@router.delete("/api/jobs/{job_id}")
async def delete_job_endpoint(job_id: str) -> dict[str, bool]:
    ok = await db.aio(db.delete_job, job_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"ok": True}

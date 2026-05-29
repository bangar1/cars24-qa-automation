from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from .. import db
from ..config import logger
from ..discovery import discover_tests
from ..generators import (
    generate_from_app_name,
    generate_from_screenshot,
    generate_from_url,
    review_proposed_test,
)
from ..models import (
    AcceptProposedRequest,
    DiscoverResponse,
    GenerateFromAppRequest,
    GenerateFromScreenshotRequest,
    GenerateFromUrlRequest,
    ProposedTest,
    ReviewProposalRequest,
    TestCreate,
    TestDiscoverRequest,
    TestUpdate,
)

router = APIRouter(tags=["tests"])


@router.get("/api/projects/{project_id}/tests")
async def list_tests(project_id: str) -> dict[str, Any]:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    return {"tests": await db.aio(db.list_tests, project_id)}


@router.get("/api/tests")
async def list_all_tests() -> dict[str, Any]:
    """Cross-project — used by the global Tests page."""
    return {"tests": await db.aio(db.list_all_tests)}


@router.get("/api/tests/suggestions")
async def priority_suggestions() -> dict[str, Any]:
    """Failure-driven priority recommendations, keyed by test_id."""
    return {"suggestions": await db.aio(db.compute_priority_suggestions)}


@router.post("/api/tests/generate-from-url", response_model=DiscoverResponse)
async def generate_url(body: GenerateFromUrlRequest) -> DiscoverResponse:
    try:
        proposed = await generate_from_url(body.url, body.hint, body.count)
    except Exception as exc:
        logger.exception("generate-from-url failed")
        raise HTTPException(500, f"Generation failed: {exc}") from exc
    return DiscoverResponse(proposed=[ProposedTest(**p) for p in proposed])


@router.post("/api/tests/generate-from-app", response_model=DiscoverResponse)
async def generate_app(body: GenerateFromAppRequest) -> DiscoverResponse:
    try:
        proposed = await generate_from_app_name(body.name, body.kind, body.hint, body.count)
    except Exception as exc:
        logger.exception("generate-from-app failed")
        raise HTTPException(500, f"Generation failed: {exc}") from exc
    return DiscoverResponse(proposed=[ProposedTest(**p) for p in proposed])


@router.post("/api/tests/generate-from-screenshot", response_model=DiscoverResponse)
async def generate_screenshot(body: GenerateFromScreenshotRequest) -> DiscoverResponse:
    try:
        proposed = await generate_from_screenshot(body.image_b64, body.hint, body.count)
    except Exception as exc:
        logger.exception("generate-from-screenshot failed")
        raise HTTPException(500, f"Generation failed: {exc}") from exc
    return DiscoverResponse(proposed=[ProposedTest(**p) for p in proposed])


@router.post("/api/tests/review-with-vision")
async def review_with_vision(body: ReviewProposalRequest) -> dict[str, Any]:
    """Vision review of a single proposed test against a real screenshot."""
    try:
        return await review_proposed_test(body.prompt, body.image_b64, body.context)
    except Exception as exc:
        logger.exception("review-with-vision failed")
        raise HTTPException(500, f"Review failed: {exc}") from exc


@router.get("/api/tests/{test_id}")
async def get_test(test_id: str) -> dict[str, Any]:
    """Single-test detail — used by the test detail page (#/tests/:id)."""
    test = await db.aio(db.get_test, test_id)
    if not test:
        raise HTTPException(404, "Test not found")
    return test


@router.get("/api/tests/{test_id}/runs")
async def list_test_runs_for_test(test_id: str, limit: int = 20) -> dict[str, Any]:
    """Recent test_runs for a single test — powers the trend chart + history list."""
    test = await db.aio(db.get_test, test_id)
    if not test:
        raise HTTPException(404, "Test not found")
    limit = max(1, min(100, int(limit)))
    def _q():
        with db.cursor() as cur:
            rows = cur.execute(
                """SELECT tr.*, r.project_id, r.started_at AS run_started_at
                   FROM test_runs tr JOIN runs r ON r.id = tr.run_id
                   WHERE tr.test_id = ?
                   ORDER BY COALESCE(tr.finished_at, tr.started_at) DESC LIMIT ?""",
                (test_id, limit),
            ).fetchall()
            return [dict(r) for r in rows]
    return {"test_runs": await db.aio(_q)}


@router.get("/api/tests/flakiness")
async def all_flakiness() -> dict[str, Any]:
    """Per-test flakiness map across ALL projects (single batch query).

    Returns ``{"flakiness": {test_id: {flakiness, runs_counted,
    pass_count, fail_count, transitions}}}``. Tests with no finished runs are
    omitted; the frontend should treat missing entries as a zero score.
    """
    return {"flakiness": await db.aio(db.compute_flakiness_all)}


@router.post("/api/projects/{project_id}/tests", status_code=201)
async def create_test(project_id: str, body: TestCreate) -> dict[str, Any]:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    try:
        return await db.aio(
            db.create_test,
            project_id=project_id,
            title=body.title,
            prompt=body.prompt,
            source="manual",
            risk=body.risk,
            priority=body.priority,
            tags=body.tags,
            steps=body.steps,
        )
    except db.DuplicateTestError as exc:
        raise HTTPException(409, str(exc))


@router.patch("/api/tests/{test_id}")
async def update_test(test_id: str, body: TestUpdate) -> dict[str, Any]:
    updates = body.model_dump(exclude_unset=True, exclude_none=False)
    if not updates:
        raise HTTPException(400, "No update fields supplied")
    updated = await db.aio(db.update_test_fields, test_id, **updates)
    if not updated:
        raise HTTPException(404, "Test not found")
    return updated


@router.post("/api/projects/{project_id}/tests/discover", response_model=DiscoverResponse)
async def run_discovery(project_id: str, body: TestDiscoverRequest) -> DiscoverResponse:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    existing = await db.aio(db.list_tests, project_id)
    # Auto-heal: rediscovery sees recent failure narratives so the LLM can
    # propose selector/copy fixes instead of inventing unrelated tests.
    recent_failures = {}
    if body.mode == "rediscover":
        recent_failures = await db.aio(db.recent_failures_by_test, project_id)
    try:
        proposed = await discover_tests(
            project, existing, count=body.count, mode=body.mode,
            recent_failures=recent_failures,
        )
    except Exception as exc:
        logger.exception("discovery failed for project %s", project_id)
        raise HTTPException(500, f"Discovery failed: {exc}") from exc
    return DiscoverResponse(proposed=[ProposedTest(**p) for p in proposed])


@router.post("/api/projects/{project_id}/tests/discover/accept", status_code=201)
async def accept_proposed(project_id: str, body: AcceptProposedRequest) -> dict[str, Any]:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    created: list[dict[str, Any]] = []
    updated: list[dict[str, Any]] = []
    marked: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    for proposal in body.proposed:
        if proposal.action == "create":
            try:
                created.append(
                    await db.aio(
                        db.create_test,
                        project_id=project_id,
                        title=proposal.title,
                        prompt=proposal.prompt,
                        source="discovered",
                        risk=proposal.risk,
                        rationale=proposal.rationale,
                        priority=proposal.priority,
                        tags=list(proposal.tags or []),
                        steps=list(proposal.steps or []),
                    )
                )
            except db.DuplicateTestError:
                skipped.append({"title": proposal.title, "reason": "duplicate"})
        elif proposal.action == "update" and proposal.target_test_id:
            updated_row = await db.aio(
                db.update_test_fields,
                proposal.target_test_id,
                title=proposal.title,
                prompt=proposal.prompt,
                priority=proposal.priority,
                rationale=proposal.rationale,
                tags=list(proposal.tags or []),
                steps=list(proposal.steps or []),
                status="active",
            )
            if updated_row:
                updated.append(updated_row)
        elif proposal.action == "mark_outdated" and proposal.target_test_id:
            marked_row = await db.aio(
                db.update_test_fields,
                proposal.target_test_id,
                status="outdated",
                rationale=proposal.rationale,
            )
            if marked_row:
                marked.append(marked_row)
    return {"created": created, "updated": updated, "marked_outdated": marked, "skipped": skipped}


@router.delete("/api/tests/{test_id}", status_code=204)
async def delete_test(test_id: str) -> None:
    ok = await db.aio(db.delete_test, test_id)
    if not ok:
        raise HTTPException(404, "Test not found")

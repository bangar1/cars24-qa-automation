from __future__ import annotations

import asyncio
import re
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from sse_starlette.sse import EventSourceResponse

from .. import db
from ..config import logger
from ..models import RunCreate
from ..runner import execute_mobile_test
from ..runner_native import execute_native_test
from ..store import RUNS, RunState, emit, sse_stream

router = APIRouter(tags=["runs"])


_TITLE_TAIL_RE = re.compile(r"[\.!\?].*$", re.DOTALL)


def _derive_title_from_prompt(prompt: str) -> str:
    """Turn a free-form prompt into a short, imperative test title.

    Used by the run endpoint when it has to auto-create a test on the fly
    (no matching test_id, but a prompt was provided). Strips trailing
    sentences, common filler phrases, and caps the length so the title
    column in the report stays scannable.
    """
    p = (prompt or "").strip()
    # First sentence only
    p = _TITLE_TAIL_RE.sub("", p)
    # Drop common conversational openers
    p = re.sub(r"^\s*(please|can you|could you|kindly|i want to|i'd like to|open the (?:android |native |web |mobile )?app(?: and)?)\s+",
               "", p, flags=re.IGNORECASE)
    p = p.strip().rstrip(",.;:")
    if not p:
        return "Ad-hoc test"
    # Capitalise the first character only
    return (p[0].upper() + p[1:])[:120]


@router.get("/api/projects/{project_id}/runs")
async def list_runs(project_id: str) -> dict[str, Any]:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    return {"runs": await db.aio(db.list_runs, project_id)}


@router.post("/api/projects/{project_id}/runs", status_code=201)
async def start_run(project_id: str, body: RunCreate) -> dict[str, Any]:
    project = await db.aio(db.get_project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")

    all_tests = await db.aio(db.list_tests, project_id)

    # Only consider active tests by default — outdated/archived skipped automatically
    candidate = [t for t in all_tests if (t.get("status") or "active") == "active"]

    if body.test_ids:
        wanted = set(body.test_ids)
        tests = [t for t in candidate if t["id"] in wanted]
    else:
        tests = candidate
        if body.tags:
            wanted_tags = {tag.lower() for tag in body.tags}
            tests = [t for t in tests if wanted_tags.issubset({tg.lower() for tg in (t.get("tags") or [])})]
        if body.priority:
            tests = [t for t in tests if (t.get("priority") or "").lower() == body.priority.lower()]

    # Safety net — if nothing resolved but the caller supplied a free-form
    # prompt, auto-create a one-shot test from it and run that. Keeps the
    # Home chat ergonomic ("run X" / "test that Y") even when the user has
    # never explicitly authored the test before.
    if not tests and body.prompt:
        title = (body.title or _derive_title_from_prompt(body.prompt))[:200]
        try:
            new_test = await db.aio(
                db.create_test,
                project_id=project_id,
                title=title,
                prompt=body.prompt,
                source="manual",
                tags=list(body.tags or []),
            )
        except db.DuplicateTestError:
            # Title clash — fetch the existing one and reuse it.
            existing = await db.aio(db.list_tests, project_id)
            new_test = next(
                (t for t in existing if t["title"].lower() == title.lower()),
                None,
            )
        if new_test:
            tests = [new_test]

    if not all_tests and not tests:
        raise HTTPException(400, "Project has no tests yet")
    if not tests:
        raise HTTPException(400, "No matching tests")

    devices = body.devices or project["devices"] or ["pixel_7_api34"]
    test_count = len(tests) * len(devices)

    run = await db.aio(db.create_run, project_id, devices, test_count)

    state = RunState(run_id=run["id"], project_id=project_id)
    RUNS[run["id"]] = state

    state.task = asyncio.create_task(
        _execute_run_async(state, project, tests, devices, body.max_steps)
    )

    return {"run_id": run["id"]}


async def _execute_run_async(
    state: RunState,
    project: dict[str, Any],
    tests: list[dict[str, Any]],
    devices: list[str],
    max_steps: int,
) -> None:
    await emit(state, "run_started", {
        "run_id": state.run_id,
        "project_id": project["id"],
        "project_name": project["name"],
        "test_count": len(tests) * len(devices),
        "devices": devices,
        "tests": [{"id": t["id"], "title": t["title"]} for t in tests],
    })

    passed = 0
    failed = 0

    for test in tests:
        for device_id in devices:
            test_run = await db.aio(
                db.create_test_run,
                run_id=state.run_id,
                test_id=test["id"],
                test_title=test["title"],
                device=device_id,
            )
            try:
                runner_fn = (
                    execute_native_test
                    if project.get("target_type") == "android_native"
                    else execute_mobile_test
                )
                ok, _err = await runner_fn(
                    state=state,
                    project=project,
                    test=test,
                    device_id=device_id,
                    test_run_id=test_run["id"],
                    max_steps=max_steps,
                )
            except Exception as exc:
                logger.exception("test_run %s crashed", test_run["id"])
                ok = False
                db.finalize_test_run(
                    test_run_id=test_run["id"],
                    status="error",
                    final_result=None,
                    error=f"{type(exc).__name__}: {exc}",
                    gif_url=None,
                )
                await emit(state, "test_finished", {
                    "test_run_id": test_run["id"],
                    "test_id": test["id"],
                    "test_title": test["title"],
                    "device": device_id,
                    "status": "error",
                    "passed": False,
                    "error": str(exc),
                })
            if ok:
                passed += 1
            else:
                failed += 1

    overall_status = "completed" if failed == 0 else "failed"
    await db.aio(db.finalize_run, state.run_id, overall_status, passed, failed)
    state.status = overall_status

    await emit(state, "done", {
        "run_id": state.run_id,
        "status": overall_status,
        "passed": passed,
        "failed": failed,
    })


@router.get("/api/runs/{run_id}")
async def get_run(run_id: str) -> dict[str, Any]:
    run = await db.aio(db.get_run, run_id)
    if not run:
        raise HTTPException(404, "Run not found")
    test_runs = await db.aio(db.list_test_runs, run_id)
    return {"run": run, "test_runs": test_runs}


@router.get("/api/runs/{run_id}/events")
async def run_events(run_id: str, request: Request) -> EventSourceResponse:
    state = RUNS.get(run_id)
    if not state:
        raise HTTPException(404, "Run not found or already finished")
    return EventSourceResponse(sse_stream(state, request.is_disconnected)())


@router.get("/api/test-runs/{test_run_id}")
async def get_test_run(test_run_id: str) -> dict[str, Any]:
    test_run = await db.aio(db.get_test_run, test_run_id)
    if not test_run:
        raise HTTPException(404, "Test run not found")
    evidence = await db.aio(db.list_evidence, test_run_id)
    return {"test_run": test_run, "evidence": evidence}

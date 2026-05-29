"""Browser-Use runner.

LLM-driven Chromium agent (via browser-use) that executes plain-English test
prompts on a real browser. Streams per-step screenshots + agent thinking + tool
calls back to the SSE channel so the UI can render them live.

We kept the Appium / Android-emulator code in `mobile_tools.py` for when we
revisit native mobile testing; it just isn't wired into this runner.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
from pathlib import Path
from typing import Any

from browser_use import Agent, ChatOpenAI
from browser_use.browser.profile import BrowserProfile

from . import db, linear
from .config import BROWSER_HEADLESS, EXECUTOR_MODEL, LINEAR_MOCK_MODE, OPENAI_API_KEY, RUNS_DIR, logger
from .critic import critique_test_run, load_recent_screenshots
from .devices import get_device
from .narrative import write_failure_narrative
from .store import RunState, emit


SYSTEM_PROMPT_SUFFIX = """
You are a senior QA engineer. Execute the user's test on the live website.
Decide PASS or FAIL at the end based on what you observed, and report concisely.
"""


def _build_task_description(project: dict[str, Any], test: dict[str, Any]) -> str:
    # If the test has explicit Gherkin-style atomic steps, render them numbered
    # under the prose prompt — the agent gets both the high-level intent and a
    # concrete walk-through. Otherwise fall back to prompt-only (legacy).
    steps = [s for s in (test.get("steps") or []) if isinstance(s, str) and s.strip()]
    if steps:
        steps_block = "Follow these steps in order:\n" + "\n".join(
            f"  {i}. {s.strip()}" for i, s in enumerate(steps, start=1)
        )
        test_section = f"TEST TO PERFORM:\n{test['prompt']}\n\n{steps_block}"
    else:
        test_section = f"TEST TO PERFORM:\n{test['prompt']}"

    return (
        f"You are testing the product at {project['build_url']}.\n\n"
        f"PRODUCT: {project['name']}\n"
        f"DESCRIPTION: {project.get('description') or '(none)'}\n\n"
        f"{test_section}\n\n"
        f"After enacting the test, decide if it PASSED or FAILED and explain the "
        f"evidence in your final report."
    )


async def execute_mobile_test(  # name kept for routes/runs.py import stability
    state: RunState,
    project: dict[str, Any],
    test: dict[str, Any],
    device_id: str,
    test_run_id: str,
    max_steps: int,
) -> tuple[bool, str | None]:
    """Run a single test on a single device. Returns (passed, error_text)."""

    if not OPENAI_API_KEY:
        msg = "OPENAI_API_KEY not configured on the server"
        await emit(state, "test_failed", {
            "test_run_id": test_run_id,
            "test_id": test["id"],
            "test_title": test["title"],
            "device": device_id,
            "error": msg,
        })
        db.finalize_test_run(test_run_id, status="error", final_result=None, error=msg, gif_url=None)
        return False, msg

    device = get_device(device_id)
    test_run_dir = RUNS_DIR / state.run_id / test_run_id
    test_run_dir.mkdir(parents=True, exist_ok=True)
    gif_path = test_run_dir / "run.gif"

    db.start_test_run(test_run_id)
    await emit(state, "test_started", {
        "test_run_id": test_run_id,
        "test_id": test["id"],
        "test_title": test["title"],
        "device": device_id,
        "device_label": device.label,
        "mode": "browser",
    })

    error_text: str | None = None
    final_result: str | None = None
    is_successful: bool | None = None

    async def step_callback(browser_state: Any, agent_output: Any, step_num: int) -> None:
        try:
            screenshot_url: str | None = None
            screenshot_b64 = getattr(browser_state, "screenshot", None)
            if screenshot_b64:
                filename = f"step_{step_num:02d}.png"
                (test_run_dir / filename).write_bytes(base64.b64decode(screenshot_b64))
                screenshot_url = f"/runs/{state.run_id}/{test_run_id}/{filename}"

            actions: list[Any] = []
            for action in getattr(agent_output, "action", []) or []:
                try:
                    actions.append(action.model_dump(exclude_none=True))
                except Exception:
                    actions.append({"raw": str(action)})

            next_goal = getattr(agent_output, "next_goal", None)
            evaluation = getattr(agent_output, "evaluation_previous_goal", None)
            memory = getattr(agent_output, "memory", None)
            url = getattr(browser_state, "url", None)
            title = getattr(browser_state, "title", None)

            db.add_evidence(
                test_run_id=test_run_id,
                step_num=step_num,
                url=url,
                title=title,
                screenshot_url=screenshot_url,
                next_goal=next_goal,
                evaluation=evaluation,
                memory=memory,
                actions=actions,
            )

            # Also push the screenshot as a "screen" event so the live preview
            # in the UI updates per step (same channel as the parked Appium runner).
            if screenshot_b64:
                await emit(state, "screen", {
                    "test_run_id": test_run_id,
                    "image_url": screenshot_url,
                })

            await emit(state, "step", {
                "test_run_id": test_run_id,
                "step": step_num,
                "url": url,
                "title": title,
                "screenshot_url": screenshot_url,
                "thinking": next_goal,
                "evaluation": evaluation,
                "memory": memory,
                "actions": actions,
            })
        except Exception as exc:
            logger.exception("step_callback failed for test_run %s step %s", test_run_id, step_num)
            await emit(state, "step_error", {
                "test_run_id": test_run_id,
                "step": step_num,
                "error": str(exc),
            })

    try:
        llm = ChatOpenAI(model=EXECUTOR_MODEL, api_key=OPENAI_API_KEY)
        # Load per-project auth state if captured (cookies + localStorage)
        storage_state = await asyncio.to_thread(db.get_project_auth_state, project["id"])
        if storage_state:
            logger.info(
                "Applying captured auth state: %d cookies, %d origins",
                len(storage_state.get("cookies", [])),
                len(storage_state.get("origins", [])),
            )
        # BrowserProfile params vary across browser-use versions — only pass ones supported.
        profile_kwargs = {
            "headless": BROWSER_HEADLESS,  # default True — see app/config.py
            "viewport": {"width": device.viewport[0], "height": device.viewport[1]},
            "storage_state": storage_state,
        }
        if device.is_mobile:
            profile_kwargs["user_agent"] = device.user_agent
            profile_kwargs["device_scale_factor"] = device.device_scale_factor
            profile_kwargs["is_mobile"] = True
        browser_profile = BrowserProfile(**profile_kwargs)
        task = _build_task_description(project, test)
        agent = Agent(
            task=task,
            llm=llm,
            register_new_step_callback=step_callback,
            use_vision=True,
            browser_profile=browser_profile,
            max_actions_per_step=3,
            generate_gif=str(gif_path),
            # Speed tuning:
            flash_mode=True,         # skip Browser-Use's thinking pre-step
            use_thinking=False,      # don't emit chain-of-thought tokens
            use_judge=False,         # skip the "is this step good?" judge call
        )

        history = await agent.run(max_steps=max_steps)

        with contextlib.suppress(Exception):
            final_result = history.final_result()
        with contextlib.suppress(Exception):
            is_successful = history.is_successful()
    except Exception as exc:
        logger.exception("test run failed: %s", test_run_id)
        error_text = f"{type(exc).__name__}: {exc}"

    if error_text:
        status = "error"
        passed = False
    elif is_successful is True:
        status = "passed"
        passed = True
    elif is_successful is False:
        status = "failed"
        passed = False
    else:
        status = "completed"
        passed = bool(final_result)

    gif_url: str | None = None
    if gif_path.exists() and gif_path.stat().st_size > 0:
        gif_url = f"/runs/{state.run_id}/{test_run_id}/run.gif"

    db.finalize_test_run(
        test_run_id=test_run_id,
        status=status,
        final_result=final_result,
        error=error_text,
        gif_url=gif_url,
    )

    # Build a compact evidence summary for the critic + narrative LLM calls
    evidence_summary = _build_evidence_summary(test_run_id)

    # CRITIC AGENT — re-audit the executor's verdict
    critic_grade: str | None = None
    critic_reason: str | None = None
    if OPENAI_API_KEY:
        try:
            critic_screenshots = await asyncio.to_thread(
                load_recent_screenshots, test_run_id, limit=3
            )
            critic_result = await critique_test_run(
                test_prompt=test["prompt"],
                final_result=final_result,
                error=error_text,
                evidence_summary=evidence_summary,
                openai_api_key=OPENAI_API_KEY,
                model=EXECUTOR_MODEL,
                screenshots=critic_screenshots,
            )
            critic_grade = critic_result.get("grade")
            critic_reason = critic_result.get("reason")
            db.attach_critic(test_run_id, critic_grade, critic_reason)
        except Exception:
            logger.exception("critic agent failed for test_run %s", test_run_id)

    # FAILURE NARRATIVE — PM-readable explanation, only on failures
    narrative: str | None = None
    if not passed and OPENAI_API_KEY:
        try:
            narrative = await write_failure_narrative(
                test_prompt=test["prompt"],
                final_result=final_result,
                error=error_text,
                evidence_summary=evidence_summary,
                openai_api_key=OPENAI_API_KEY,
                model=EXECUTOR_MODEL,
            )
            db.attach_narrative(test_run_id, narrative)
        except Exception:
            logger.exception("narrative generation failed for test_run %s", test_run_id)

    # LINEAR — auto-file ticket on failure with narrative in description
    linear_issue: dict | None = None
    if not passed:
        try:
            tr_row = db.get_test_run(test_run_id) or {}
            issue_title = linear.build_title(project, test, device_id)
            issue_desc = linear.build_description(
                project, test, tr_row, state.run_id,
                narrative=narrative, critic_grade=critic_grade, critic_reason=critic_reason,
            )
            linear_issue = await linear.create_issue(issue_title, issue_desc)
            if linear_issue:
                db.attach_linear_issue(test_run_id, linear_issue["key"], linear_issue["url"])
                logger.info(
                    "Linear ticket %s for failed test_run %s (%s)",
                    linear_issue["key"], test_run_id, "mock" if linear_issue.get("mock") else "real",
                )
        except Exception:
            logger.exception("linear ticket creation failed for test_run %s", test_run_id)

    await emit(state, "test_finished", {
        "test_run_id": test_run_id,
        "test_id": test["id"],
        "test_title": test["title"],
        "device": device_id,
        "status": status,
        "passed": passed,
        "final_result": final_result,
        "error": error_text,
        "gif_url": gif_url,
        "critic_grade": critic_grade,
        "critic_reason": critic_reason,
        "failure_narrative": narrative,
        "linear_issue_key": linear_issue.get("key") if linear_issue else None,
        "linear_issue_url": linear_issue.get("url") if linear_issue else None,
        "linear_mock": linear_issue.get("mock") if linear_issue else None,
    })

    return passed, error_text


def _build_evidence_summary(test_run_id: str) -> str:
    """Compact step-by-step log for the critic + narrative LLM calls."""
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

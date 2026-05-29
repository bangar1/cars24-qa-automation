"""Appium-driven native Android runner.

Mirrors the Browser-Use runner's signature so `routes/runs.py` can dispatch on
`project.target_type`: when it's `android_native`, we run here instead of
Browser-Use. The LLM loop uses `mobile_tools.TOOLS_SCHEMA` to drive a real app
on the connected emulator/device via Appium + uiautomator2.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
from pathlib import Path
from typing import Any

from appium import webdriver as appium_webdriver
from appium.options.android import UiAutomator2Options
from openai import AsyncOpenAI

from . import db, linear
from .config import EXECUTOR_MODEL_NATIVE, LINEAR_MOCK_MODE, OPENAI_API_KEY, RUNS_DIR, logger
from .critic import critique_test_run, load_recent_screenshots
from .mobile_tools import (
    TOOLS_SCHEMA,
    execute_tool_call_async,
    extract_ui_tree,
    format_ui_tree_for_prompt,
)
from .narrative import write_failure_narrative
from .store import RunState, emit


APPIUM_URL = "http://127.0.0.1:4723"

# Settle delay AFTER each action before we capture the result screenshot.
# Tuned to be the minimum time animations + page transitions need on the
# Pixel 7 emulator. Bump if you see "stale" screenshots in the report.
POST_ACTION_SETTLE_S = 0.45


SYSTEM_PROMPT = """You are a senior QA engineer driving a real Android app on a physical-style emulator via Appium.
Each step you receive (a) a fresh screenshot AND (b) a compact list of every interactive element actually present on the screen (UI tree). Use BOTH — the screenshot for layout, the tree for selectors that will WORK.

═══ PRE-FLIGHT (do this BEFORE the test journey, on EVERY test) ═══
Cars24's app always opens with a CITY PICKER + LOCATION PROMPT. Walk through
it ONCE — do NOT re-tap elements that already worked:

1. If you see a "Skip" button (onboarding splash) — tap it once.
2. CITY PICKER appears with:
     • a "Search your city" text input at the top
     • a "Use your current location" button below it
     • a list of popular cities below that

   PICK EXACTLY ONE PATH (don't combine):

   PATH A (fastest — use this by default):
     - Tap "Use your current location" ONCE. The screen will change to the
       home screen within 2-3 seconds. DO NOT tap it again.
     - If a system Android permission dialog appears, tap "While using the
       app" / "Allow", then wait.

   PATH B (only if PATH A is blocked):
     - Tap a city name DIRECTLY in the "Popular Cities" grid (e.g. "Delhi
       NCR", "Bangalore", "Mumbai"). ONE tap on the city tile is enough.
       Do NOT use the search input + autocomplete — that path is unreliable.

3. After picking a city, the home screen renders. You'll see "Buy used car",
   "Sell car", brand cards, etc. THIS is when pre-flight ends.

4. Onboarding tutorials / "Got it" / "Continue" / "Next" → dismiss with one tap.

CRITICAL — DO NOT REPEAT ACTIONS:
- If you tapped a button and the screen still looks the same after a wait,
  the tap probably DID register but the UI is loading. Wait 2-3s before
  trying a different action. NEVER tap the same selector 3+ times in a row.
- If you tap a city autocomplete suggestion and the result list is still
  showing afterwards, that means the suggestion is now SELECTED — the
  next correct action is to tap a "Confirm" / "Done" / arrow button, NOT
  re-tap the suggestion.

ONLY after the home screen is visible do you start the actual test journey.
If the home screen is already showing on step 1, skip pre-flight entirely.

═══ Rules ═══
- Call exactly ONE tool per step.
- Prefer selectors that appear verbatim in the UI tree (text / content_desc / resource_id).
- DO NOT invent selectors that aren't in the tree. If the visible label is "Search" but the tree shows the element only has `content_desc="search_button"`, use content_desc.
- For EditText fields: tap the field first (any selector matching it), then call `type_text`.
- When the test journey is COMPLETE (success or fail), call `report_done` with passed=true/false.
- If you're stuck for 2+ steps, call `report_done` with passed=false and explain.
- Be terse. No commentary outside tool calls.
- After tapping a CTA, EXPECT the screen to change before the next step.
  If you ever see two identical screens back-to-back, your previous action
  failed silently — pivot rather than retry the same selector.
- The `tap` tool auto-cascades through partial_text → content_desc → resource_id
  → bounds-center fallbacks. So if you see a label on screen but aren't sure
  of the exact attribute, take your best guess at `tap(text="...")` and let
  the cascade resolve it. Only fall back to `tap_coordinates` as a last resort.

═══ Search-specific tips (Cars24 Seller app) ═══
- The search bar may be hidden behind a magnifying-glass icon at the top.
  If you don't see a text input on the home screen, look for the search
  icon (usually content_desc="Search" or in the top app bar) and TAP IT
  first to reveal the actual EditText.
- After tapping the search icon, the EditText that appears is the field to
  type into — call `tap` on it first to focus, then `type_text(...)` with
  `submit=true` to trigger the search.
- If the search field is already focused after the icon-tap (focused=true
  in the UI tree), you can skip the second tap and go straight to type_text.
"""


def _trim_old_images(messages: list[dict[str, Any]], keep_recent: int = 1) -> None:
    """Replace older vision-message images with a 1-line text summary.

    The LLM only needs the CURRENT screenshot to decide the next action.
    Sending every previous screenshot back through the API on every step
    bloats latency (each PNG is ~50–150 KB encoded) and inflates cost
    without improving decisions. We walk back from the end, keep the most
    recent `keep_recent` image-bearing turns intact, and replace older ones
    with plain text like "Step N — screen captured, no image".
    """
    seen = 0
    for msg in reversed(messages):
        if msg.get("role") != "user":
            continue
        content = msg.get("content")
        if not isinstance(content, list):
            continue
        has_image = any(part.get("type") == "image_url" for part in content)
        if not has_image:
            continue
        if seen < keep_recent:
            seen += 1
            continue
        # Older image-bearing turn — strip the image
        text_part = next((p for p in content if p.get("type") == "text"), None)
        text = text_part.get("text", "") if text_part else ""
        msg["content"] = f"{text} [screenshot trimmed from history]"


async def _open_session(package: str) -> Any:
    opts = UiAutomator2Options()
    opts.platform_name = "Android"
    opts.automation_name = "UiAutomator2"
    opts.device_name = "Android Emulator"
    opts.app_package = package
    # Let Appium discover the launchable activity for us
    opts.app_wait_activity = "*"
    # CRUCIAL: tests must be independent. `no_reset = False` clears the app
    # task / process between sessions so the next test starts at the launcher
    # / login screen, not "wherever the previous test left it". We don't go
    # as far as `full_reset = True` (that nukes installed data and would slow
    # every test by 10–20s) — just enough to guarantee a clean app state.
    opts.no_reset = False
    opts.full_reset = False
    # In Appium 2 + UiAutomator2 driver, `forceAppLaunch` makes the driver
    # kill any running instance of the app and launch it fresh on every
    # session — exactly what we need between test cases.
    opts.set_capability("forceAppLaunch", True)
    opts.new_command_timeout = 180
    opts.auto_grant_permissions = True
    # UiAutomator2 server install + launch can take longer than 30s on a cold
    # emulator (especially after Appium restart). Push the timeouts up so the
    # session creation gets a chance to complete instead of bailing at 30s.
    opts.set_capability("uiautomator2ServerLaunchTimeout", 120000)
    opts.set_capability("uiautomator2ServerInstallTimeout", 120000)
    opts.set_capability("adbExecTimeout", 60000)
    opts.set_capability("appWaitDuration", 60000)
    opts.set_capability("androidInstallTimeout", 120000)
    opts.set_capability("skipServerInstallation", False)
    # Synchronous Remote → wrap in to_thread to keep the event loop free
    driver = await asyncio.to_thread(
        appium_webdriver.Remote, APPIUM_URL, options=opts,
    )
    return driver


async def _reset_app_state(driver: Any, package: str) -> None:
    """Kill + relaunch the app to guarantee a clean starting state.

    Even with `forceAppLaunch=True` and `no_reset=False`, Compose/RN apps
    sometimes restore their last navigation stack from disk. Terminating
    the process explicitly and re-activating it forces the app to boot
    from its launcher activity, exactly as if the user had just opened
    it from the home screen.

    This runs inside `execute_native_test` so every test case starts from
    a known state — no state-bleed from the previous test.
    """
    try:
        await asyncio.to_thread(driver.terminate_app, package)
    except Exception as exc:
        logger.warning("native runner: terminate_app failed (continuing): %s", exc)
    # Tiny gap for the OS to fully tear down the activity stack.
    await asyncio.sleep(0.4)
    try:
        await asyncio.to_thread(driver.activate_app, package)
    except Exception as exc:
        # Some Appium versions / app states need a fallback — start_activity
        # by direct package + main launcher is more forceful.
        logger.warning("native runner: activate_app failed, falling back to launch_app: %s", exc)
        try:
            await asyncio.to_thread(
                driver.execute_script, "mobile: activateApp", {"appId": package}
            )
        except Exception as exc2:
            logger.exception("native runner: relaunch failed entirely: %s", exc2)
    # Wait for the launcher screen to render before the test loop begins.
    await asyncio.sleep(1.2)


async def execute_native_test(
    state: RunState,
    project: dict[str, Any],
    test: dict[str, Any],
    device_id: str,
    test_run_id: str,
    max_steps: int,
) -> tuple[bool, str | None]:
    """Run one test on the connected Android device. Returns (passed, error_text)."""

    package = project.get("android_package")
    if not package:
        msg = "project.android_package not configured for native run"
        db.finalize_test_run(test_run_id, status="error", final_result=None, error=msg, gif_url=None)
        return False, msg

    if not OPENAI_API_KEY:
        msg = "OPENAI_API_KEY not configured"
        db.finalize_test_run(test_run_id, status="error", final_result=None, error=msg, gif_url=None)
        return False, msg

    test_run_dir = RUNS_DIR / state.run_id / test_run_id
    test_run_dir.mkdir(parents=True, exist_ok=True)

    db.start_test_run(test_run_id)
    await emit(state, "test_started", {
        "test_run_id": test_run_id,
        "test_id": test["id"],
        "test_title": test["title"],
        "device": device_id,
        "device_label": "Android Emulator",
        "mode": "android_native",
        "android_package": package,
    })

    driver = None
    final_result: str | None = None
    passed = False
    error_text: str | None = None
    last_screenshot_url: str | None = None

    try:
        driver = await _open_session(package)
        # CRUCIAL: kill + relaunch the app at the start of every test so the
        # previous test's UI state (search results, modals, deep links, etc.)
        # doesn't bleed into this one. Each test must start from a known
        # baseline — typically the app's launcher activity / home screen.
        await _reset_app_state(driver, package)
        client = AsyncOpenAI(api_key=OPENAI_API_KEY)

        # Mirror runner.py: when the test has explicit Gherkin-style steps,
        # render them numbered so the LLM has a concrete walkthrough on top
        # of the prose prompt. Empty list ⇒ legacy prompt-only behaviour.
        steps = [s for s in (test.get("steps") or []) if isinstance(s, str) and s.strip()]
        if steps:
            steps_block = "\nFollow these steps in order:\n" + "\n".join(
                f"  {i}. {s.strip()}" for i, s in enumerate(steps, start=1)
            ) + "\n"
        else:
            steps_block = ""

        messages: list[dict[str, Any]] = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": (
                f"APP: {project['name']} (package {package})\n"
                f"DESCRIPTION: {project.get('description') or '(none)'}\n\n"
                f"TEST TO PERFORM:\n{test['prompt']}\n"
                f"{steps_block}"
            )},
        ]

        # Take ONE screenshot up front to give the LLM the starting state.
        # From here on, every screenshot we capture is the *result* of an
        # action, so each step's evidence shows what changed.
        current_png = await asyncio.to_thread(driver.get_screenshot_as_png)
        last_hash = hashlib.md5(current_png).hexdigest()
        last_shot_path: Path | None = None
        repeat_count = 0   # how many times we've seen byte-identical screens
        # Track repeated identical tool calls — if the agent fires the SAME
        # action with the SAME args 3+ times in a row, force a pivot. Catches
        # cases where the agent keeps re-tapping an autocomplete suggestion
        # or a "Use your current location" button thinking it didn't register.
        last_action_sig: str | None = None
        action_repeat_count = 0

        for step_num in range(1, max_steps + 1):
            # 1. Show the LLM the CURRENT state (post-previous-action) and
            #    ask for the next move. No screenshot is written to disk
            #    here — we already saved last step's result.
            # ALSO pull the live UI tree (page_source XML, parsed + compacted)
            # so the agent picks selectors that exist in the actual DOM,
            # not hallucinated ones from the screenshot.
            b64 = base64.b64encode(current_png).decode("ascii")
            ui_tree = await asyncio.to_thread(extract_ui_tree, driver, 50)
            ui_block = format_ui_tree_for_prompt(ui_tree)
            messages.append({
                "role": "user",
                "content": [
                    {"type": "text", "text": (
                        f"Step {step_num} of {max_steps}. Decide the next action.\n\n"
                        f"INTERACTIVE ELEMENTS ON SCREEN ({len(ui_tree)}):\n{ui_block}"
                    )},
                    {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}},
                ],
            })
            try:
                completion = await client.chat.completions.create(
                    model=EXECUTOR_MODEL_NATIVE,
                    messages=messages,
                    tools=TOOLS_SCHEMA,
                    tool_choice="required",
                    temperature=0.1,  # lower temp = more decisive, faster convergence
                )
            except Exception as exc:
                error_text = f"openai error: {exc}"
                logger.exception("native runner: openai failed")
                break

            choice = completion.choices[0].message
            tool_calls = getattr(choice, "tool_calls", None) or []
            if not tool_calls:
                error_text = "LLM returned no tool calls"
                break

            call = tool_calls[0]
            args: dict[str, Any] = {}
            try:
                args = json.loads(call.function.arguments or "{}")
            except json.JSONDecodeError:
                args = {}

            # Catch repeated-action loops BEFORE executing — if the agent
            # tries to fire the exact same tool + args 3+ times in a row,
            # synthesise a fake "tap_coordinates of a different region"
            # nudge so the agent breaks out of its loop. We do this by
            # surfacing a hint in the tool result rather than blocking.
            action_sig = f"{call.function.name}::{json.dumps(args, sort_keys=True)}"
            if action_sig == last_action_sig:
                action_repeat_count += 1
            else:
                action_repeat_count = 0
                last_action_sig = action_sig

            # 2. Execute the tool first, then capture the RESULT screenshot.
            result = await execute_tool_call_async(driver, call.function.name, args)

            # If this was the 3rd consecutive identical action, append a
            # hint to the result so the agent's next-step prompt explicitly
            # tells it to pivot.
            if action_repeat_count >= 2:
                hint = (
                    " [SYSTEM HINT: you've repeated this exact action "
                    f"{action_repeat_count + 1} times. The screen isn't responding "
                    "to it the way you expect. Try a DIFFERENT selector, a DIFFERENT "
                    "element, or scroll / swipe to reveal something new. Do NOT repeat "
                    "this action again.]"
                )
                result = dict(result)
                result["detail"] = (result.get("detail") or "") + hint

            # 3. Give the UI a brief beat for animations to finish, then
            #    capture the result. Skip the capture entirely on report_done
            #    — there's no new screen to record, the test is over.
            if call.function.name == "report_done":
                # Reuse the last captured screenshot as the report_done evidence.
                after_png = current_png
                after_hash = last_hash
            else:
                await asyncio.sleep(POST_ACTION_SETTLE_S)
                after_png = await asyncio.to_thread(driver.get_screenshot_as_png)
                after_hash = hashlib.md5(after_png).hexdigest()

            # 4. Dedupe: if the screen is byte-identical to the previous
            #    capture, reuse that URL on disk — no point doubling
            #    storage with the same bitmap.
            if after_hash == last_hash and last_shot_path is not None:
                shot_path = last_shot_path
                screenshot_url = last_screenshot_url
                repeat_count += 1
            else:
                shot_path = test_run_dir / f"step_{step_num:02d}.png"
                await asyncio.to_thread(shot_path.write_bytes, after_png)
                screenshot_url = f"/runs/{state.run_id}/{test_run_id}/{shot_path.name}"
                last_hash = after_hash
                last_shot_path = shot_path
                last_screenshot_url = screenshot_url
                repeat_count = 0

            # 5. Write evidence — paired with the AFTER screenshot.
            db.add_evidence(
                test_run_id=test_run_id,
                step_num=step_num,
                url=None,
                title=None,
                screenshot_url=screenshot_url,
                next_goal=f"{call.function.name}({args})",
                evaluation=args.get("reason", ""),
                memory=(
                    f"screen unchanged for {repeat_count} step{'s' if repeat_count != 1 else ''}"
                    if repeat_count > 0 else None
                ),
                actions=[{"name": call.function.name, "args": args, "result": result}],
            )

            # 6. SSE — one "step" event per iteration, showing the AFTER
            #    screenshot the user will see in the live phone pane.
            await emit(state, "step", {
                "test_run_id": test_run_id,
                "step": step_num,
                "screenshot_url": screenshot_url,
                "next_goal": f"{call.function.name}: {result.get('detail','')}",
                "evaluation": args.get("reason", ""),
            })

            # 7. Roll the screen forward for the next iteration's LLM context.
            current_png = after_png

            # 8. Trim old screenshots from the message history. We only need
            #    the LATEST screen to make the next decision — older images
            #    just bloat every API call (and cost tokens). Walk back from
            #    the end and demote all but the most recent vision message
            #    to text-only ("Step N — screen captured, no image").
            _trim_old_images(messages, keep_recent=1)

            # 9. Safety guards: exit early if we're clearly looping.
            #   (a) same screen for 3 consecutive actions, OR
            #   (b) same exact tool+args 4 times in a row (even when the
            #       screen IS shifting subtly — e.g. autocomplete jiggling).
            if repeat_count >= 3:
                error_text = "agent stuck — same screen for 3 consecutive actions"
                break
            if action_repeat_count >= 3:
                error_text = f"agent stuck — repeated action {last_action_sig} 4+ times"
                break

            # 4. record assistant + tool messages for the next loop iteration
            messages.append({
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": call.id,
                        "type": "function",
                        "function": {"name": call.function.name, "arguments": call.function.arguments},
                    }
                ],
            })
            messages.append({
                "role": "tool",
                "tool_call_id": call.id,
                "content": json.dumps(result),
            })

            if result.get("done"):
                passed = bool(result.get("passed"))
                final_result = result.get("detail") or args.get("summary", "")
                break

        else:
            # Loop exhausted without report_done
            error_text = f"agent exhausted {max_steps} steps without reporting done"

    except Exception as exc:
        error_text = f"{type(exc).__name__}: {exc}"
        logger.exception("native runner: session error")
    finally:
        if driver is not None:
            # Terminate the app process explicitly BEFORE ending the Appium
            # session — otherwise the OS may keep the app warm and the next
            # test could re-attach to it mid-state (the exact bug we're
            # working around). Best-effort; failures here don't block.
            try:
                await asyncio.to_thread(driver.terminate_app, package)
            except Exception as exc:
                logger.warning("native runner: cleanup terminate_app failed: %s", exc)
            try:
                await asyncio.to_thread(driver.quit)
            except Exception:
                pass

    # Finalize
    status = "passed" if passed else ("error" if error_text and not final_result else "failed")
    db.finalize_test_run(
        test_run_id=test_run_id,
        status=status,
        final_result=final_result,
        error=error_text,
        gif_url=None,
    )

    # Build a short evidence summary string for the critic + narrative agents
    evidence_summary = (
        f"native app: {package}\n"
        f"steps taken: {step_num if 'step_num' in dir() else 0}\n"
        f"last screenshot: {last_screenshot_url or '(none)'}\n"
        f"final_result: {final_result or '(none)'}\n"
        f"error: {error_text or '(none)'}"
    )

    try:
        critic_screenshots = await asyncio.to_thread(
            load_recent_screenshots, test_run_id, limit=3
        )
        critic = await critique_test_run(
            test_prompt=test["prompt"],
            final_result=final_result,
            error=error_text,
            evidence_summary=evidence_summary,
            openai_api_key=OPENAI_API_KEY,
            screenshots=critic_screenshots,
        )
        if critic and critic.get("grade"):
            db.attach_critic(test_run_id, critic["grade"], critic.get("reason"))
    except Exception:
        logger.exception("native runner: critic call failed")

    if status in {"failed", "error"}:
        try:
            narrative = await write_failure_narrative(
                test_prompt=test["prompt"],
                final_result=final_result,
                error=error_text,
                evidence_summary=evidence_summary,
                openai_api_key=OPENAI_API_KEY,
            )
            if narrative:
                db.attach_narrative(test_run_id, narrative)
                try:
                    issue = await linear.create_issue(
                        title=f"[{project['name']}] {test['title']} failed",
                        description=narrative + (f"\n\nError: {error_text}" if error_text else ""),
                    )
                    if issue:
                        db.attach_linear_issue(test_run_id, issue.get("key"), issue.get("url"))
                except Exception:
                    logger.exception("native runner: linear create_issue failed")
        except Exception:
            logger.exception("native runner: narrative/linear failed")

    await emit(state, "test_finished" if passed else "test_failed", {
        "test_run_id": test_run_id,
        "test_id": test["id"],
        "test_title": test["title"],
        "device": device_id,
        "status": status,
        "final_result": final_result,
        "error": error_text,
    })

    return passed, error_text

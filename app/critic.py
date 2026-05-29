"""Critic agent — independent audit of the executor's verdict.

The executor (browser-use agent in `runner.py`) sometimes hallucinates success:
it claims a test passed without actually exercising the assertion the user
asked for. This module runs a SECOND, independent LLM call that re-reads the
recorded evidence and grades whether the executor's verdict is trustworthy.

Designed to be cheap, fast, and defensive: any failure inside the critic call
collapses to a safe `unclear` grade rather than crashing the run.
"""

from __future__ import annotations

import asyncio
import base64
import json
import logging
import os
from pathlib import Path
from typing import Any

from openai import AsyncOpenAI

logger = logging.getLogger("cars24_qa")


CRITIC_SYSTEM = """You are an independent audit reviewer for a QA automation agent. The agent
ran a browser test and reported either success or failure. Your job is to
decide whether to TRUST the agent's verdict given the evidence.

Be skeptical of "passed" verdicts where the evidence doesn't actually
show the assertion being checked — agents sometimes hallucinate success.
Be charitable of "failed" verdicts that match real product issues.
Distinguish product bugs from technical errors (page load failures, etc.).

You will receive a step-by-step action log AND up to a few screenshots from
the most recent steps of the run. Treat the screenshots as primary evidence
of what actually appeared on screen — if the executor claims it saw X but
the final screenshot does not show X, that is an unverified_pass.

Grade definitions:
- verified_pass: executor said pass AND the evidence convincingly shows the
  test goal was actually checked.
- unverified_pass: executor said pass BUT the evidence shows the assertion
  was never actually exercised (hallucinated success).
- verified_fail: executor said fail AND the evidence shows a genuine product
  issue worth filing a bug for.
- verified_error: the agent had a technical error (couldn't load the page,
  timed out, browser crashed, etc.) — not a product bug.
- unclear: insufficient evidence to grade confidently.

Return a JSON object with `grade` and a 1-2 sentence `reason` matching the
provided schema. Keep the reason concise and factual. When the screenshots
support or contradict the verdict, cite that explicitly in the reason."""


GRADE_VALUES = (
    "verified_pass",
    "unverified_pass",
    "verified_fail",
    "verified_error",
    "unclear",
)


CRITIC_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "grade": {
            "type": "string",
            "enum": list(GRADE_VALUES),
            "description": "One of the fixed grade values.",
        },
        "reason": {
            "type": "string",
            "description": "1-2 sentences justifying the grade, citing evidence.",
        },
    },
    "required": ["grade", "reason"],
    "additionalProperties": False,
}


def _build_user_message(
    *,
    test_prompt: str,
    final_result: str | None,
    error: str | None,
    evidence_summary: str,
    num_screenshots: int,
) -> str:
    screenshot_note = (
        f"\nThe {num_screenshots} most recent step screenshot(s) are attached below "
        f"as image inputs — use them as the primary evidence of the final UI state.\n"
        if num_screenshots
        else ""
    )
    return (
        f"TEST PROMPT (what the user asked):\n{test_prompt}\n\n"
        f"AGENT'S FINAL REPORT:\n{final_result or '(none)'}\n\n"
        f"ERROR (if any):\n{error or '(none)'}\n\n"
        f"EVIDENCE (step-by-step actions and observations):\n{evidence_summary}\n"
        f"{screenshot_note}\n"
        f"Grade this test's verdict."
    )


def _resolve_screenshot_path(screenshot_url: str, runs_dir: Path) -> Path | None:
    """Map a stored screenshot_url like '/runs/<run_id>/<test_run_id>/step_NN.png'
    back to a filesystem path under RUNS_DIR. Returns None if the URL isn't
    one of ours or the file is missing."""
    if not screenshot_url or not screenshot_url.startswith("/runs/"):
        return None
    rel = screenshot_url[len("/runs/"):]
    path = runs_dir / rel
    return path if path.exists() else None


def load_recent_screenshots(test_run_id: str, *, limit: int = 3) -> list[bytes]:
    """Load the last `limit` step screenshots for a test_run as PNG bytes.

    Reads the evidence table to find screenshot_urls, then loads the files
    from disk. Defensive: missing files are skipped, never raised.
    """
    # Imports kept local to avoid a circular import between critic.py and the
    # runners that this module is itself called from.
    from . import db
    from .config import RUNS_DIR

    rows = db.list_evidence(test_run_id)
    images: list[bytes] = []
    for row in rows[-limit:]:
        path = _resolve_screenshot_path(row.get("screenshot_url") or "", RUNS_DIR)
        if path is None:
            continue
        try:
            images.append(path.read_bytes())
        except Exception:
            logger.warning("critic: failed to read screenshot %s", path)
    return images


async def critique_test_run(
    *,
    test_prompt: str,
    final_result: str | None,
    error: str | None,
    evidence_summary: str,
    openai_api_key: str,
    model: str = "gpt-4o-mini",
    screenshots: list[bytes] | None = None,
) -> dict[str, str]:
    """Run the critic and return {"grade": <enum>, "reason": "..."}.

    `screenshots` is an optional list of PNG bytes (chronological order, last
    one is the final-state screenshot). When provided, they are attached to
    the user message as image inputs so the critic can verify visually.

    Defensive: any exception from the OpenAI call (network, auth, JSON parse,
    schema violation) collapses to an `unclear` grade tagged with the
    exception type — never raises to the caller.
    """

    images = screenshots or []
    text_block = _build_user_message(
        test_prompt=test_prompt,
        final_result=final_result,
        error=error,
        evidence_summary=evidence_summary,
        num_screenshots=len(images),
    )

    if images:
        user_content: Any = [{"type": "text", "text": text_block}]
        for png_bytes in images:
            b64 = base64.b64encode(png_bytes).decode("ascii")
            user_content.append(
                {
                    "type": "image_url",
                    "image_url": {
                        "url": f"data:image/png;base64,{b64}",
                        "detail": "high",
                    },
                }
            )
    else:
        user_content = text_block

    try:
        client = AsyncOpenAI(api_key=openai_api_key)

        completion = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": CRITIC_SYSTEM},
                {"role": "user", "content": user_content},
            ],
            response_format={
                "type": "json_schema",
                "json_schema": {
                    "name": "critic_verdict",
                    "schema": CRITIC_SCHEMA,
                    "strict": True,
                },
            },
            temperature=0.2,
        )

        raw = completion.choices[0].message.content or "{}"
        parsed = json.loads(raw)
        grade = parsed.get("grade")
        reason = parsed.get("reason", "")

        # Belt-and-suspenders: structured output should already enforce this,
        # but if the model ever returns something off-enum, downgrade to unclear.
        if grade not in GRADE_VALUES:
            logger.info("critic returned off-enum grade=%r; downgrading to unclear", grade)
            return {
                "grade": "unclear",
                "reason": f"critic-off-enum-grade: {grade!r}",
            }

        logger.info("critic graded run: %s", grade)
        return {"grade": grade, "reason": reason}

    except Exception as exc:
        logger.exception("critic call failed")
        return {
            "grade": "unclear",
            "reason": f"critic-call-failed: {type(exc).__name__}",
        }


if __name__ == "__main__":
    # Tiny demo / smoke test. Does NOT call the API unless OPENAI_API_KEY is set.
    fake_evidence = (
        "step 1 url=https://example.com/login title='Login'\n"
        "  action: type 'alice@example.com' into #email\n"
        "  action: type '***' into #password\n"
        "  action: click button[type=submit]\n"
        "step 2 url=https://example.com/dashboard title='Dashboard'\n"
        "  observation: page shows 'Welcome, Alice' header\n"
    )

    async def _demo() -> None:
        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key:
            print("OPENAI_API_KEY not set — skipping live call. Module imports OK.")
            return
        result = await critique_test_run(
            test_prompt="Log in as alice@example.com and confirm the dashboard greeting.",
            final_result="PASS — logged in and saw the welcome header.",
            error=None,
            evidence_summary=fake_evidence,
            openai_api_key=api_key,
        )
        print("Critic result:", result)

    asyncio.run(_demo())

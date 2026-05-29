"""Test generators — produce ProposedTest[] from one of three seeds:

  • URL          : "What tests would you write for https://...?"
  • App name     : "What tests would you write for Cars24 mobile app?"
  • Screenshot   : GPT-4o-vision — "What test would exercise this screen?"

All three return the same shape the existing /api/projects/{id}/tests/discover/accept
endpoint already consumes, so generated tests pipe straight into any project.
"""

from __future__ import annotations

import json
from typing import Any, Literal

from openai import AsyncOpenAI

from .config import DISCOVERY_MODEL, OPENAI_API_KEY, logger
from .discovery import PROPOSAL_SCHEMA


SYSTEM_GENERIC = """You are a senior QA engineer drafting test cases for a product you've never seen before.
Write each test as a plain-English customer journey a browser-using agent or Appium driver could enact end-to-end.
Cover: happy paths, edge cases, negative paths, common regressions, accessibility, security-adjacent issues.

Risk levels — low / medium / high / critical.
Priority — p1 (must-pass), p2 (important), p3 (nice-to-have).
Tags — pick from: smoke, sanity, regression, critical, perf, a11y, security.

For every test, also emit `steps`: 3-8 ordered Gherkin-style atomic actions the agent should perform,
each ≤ 300 characters. Examples: "Open the Sell page", "Enter the plate number DL01AB1234",
"Confirm a non-zero price appears." Steps must be imperative, concrete, and reference real UI
elements where possible — they complement (do not duplicate) the prose `prompt`.

For each test, set action="create" and target_test_id=null. Return JSON matching the schema."""


def _client() -> AsyncOpenAI:
    if not OPENAI_API_KEY:
        raise RuntimeError("OPENAI_API_KEY is not configured")
    return AsyncOpenAI(api_key=OPENAI_API_KEY)


async def generate_from_url(url: str, hint: str | None, count: int) -> list[dict[str, Any]]:
    user = (
        f"TARGET URL: {url}\n"
        f"COUNT: {count}\n"
        f"HINT: {hint or '(none)'}\n\n"
        f"You don't have access to the live page — infer plausible flows from the domain "
        f"and write {count} tests a QA engineer would smoke / regression test on day one. "
        f"Be specific (mention forms / buttons / nav by likely labels) so a browser-use agent "
        f"can execute them without further guidance."
    )
    return await _ask(SYSTEM_GENERIC, [{"role": "user", "content": user}])


async def generate_from_app_name(
    name: str,
    kind: Literal["web", "android", "ios", "unknown"],
    hint: str | None,
    count: int,
) -> list[dict[str, Any]]:
    user = (
        f"APP NAME: {name}\n"
        f"KIND: {kind}\n"
        f"COUNT: {count}\n"
        f"HINT: {hint or '(none)'}\n\n"
        f"Write {count} test cases a QA engineer would prioritise on day one for this app. "
        f"Use everything you know about apps of this category to ground the test flows in "
        f"realistic feature naming. Imperative, end-to-end customer journeys."
    )
    return await _ask(SYSTEM_GENERIC, [{"role": "user", "content": user}])


async def generate_from_screenshot(image_b64: str, hint: str | None, count: int) -> list[dict[str, Any]]:
    """Vision-driven — looks at a screenshot of a real screen and proposes a test."""
    text = (
        f"You see a screenshot of one screen from a product under test.\n"
        f"COUNT: {count}\n"
        f"HINT: {hint or '(none)'}\n\n"
        f"Write {count} tests that exercise THIS screen. Reference the actual buttons, fields, "
        f"and text labels you can see in the image. Each test must be enactable by an agent "
        f"that lands on this screen and follows the prompt verbatim."
    )
    messages = [
        {"role": "user", "content": [
            {"type": "text", "text": text},
            {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{image_b64}"}},
        ]},
    ]
    # Vision models cost more per call but are the only path here
    return await _ask(SYSTEM_GENERIC, messages, model="gpt-4o")


REVIEW_SYSTEM = """You are a senior QA engineer reviewing a proposed test case.
The user shows you (a) a screenshot of the actual screen / app, and (b) a draft test prompt that
another engineer wrote. Your job is to decide whether the prompt is enactable on this screen.

Return JSON with:
  - verdict: one of "good" | "needs_work" | "wont_work"
      "good"        — the prompt references real UI elements visible on this screen, the flow is plausible
      "needs_work"  — the intent is right but specific selectors / labels in the prompt don't match what's on screen
      "wont_work"   — the screen doesn't have the elements / flow the prompt requires; this test will fail
  - reason: 1-3 sentences in plain English explaining the verdict, referencing specific UI elements
  - suggested_prompt: optional — only set when verdict is "needs_work", an improved version of the prompt
  - confidence: 0.0 - 1.0 — how confident you are in this verdict (lower if the screen is unusual / blurry)

Be concrete: name the buttons / fields / labels you can actually see in the screenshot."""


REVIEW_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "verdict": {"type": "string", "enum": ["good", "needs_work", "wont_work"]},
        "reason": {"type": "string"},
        "suggested_prompt": {"type": ["string", "null"]},
        "confidence": {"type": "number"},
    },
    "required": ["verdict", "reason", "suggested_prompt", "confidence"],
    "additionalProperties": False,
}


async def review_proposed_test(
    prompt: str,
    image_b64: str,
    context: str | None = None,
) -> dict[str, Any]:
    """Vision-driven review: does this proposed test match the screen?"""
    client = _client()
    text = (
        f"PROPOSED TEST PROMPT:\n{prompt}\n\n"
        f"CONTEXT:\n{context or '(none provided)'}\n\n"
        "Look at the screenshot and decide whether this prompt is enactable on this screen. "
        "Be specific about which UI elements you actually see."
    )
    completion = await client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": REVIEW_SYSTEM},
            {"role": "user", "content": [
                {"type": "text", "text": text},
                {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{image_b64}"}},
            ]},
        ],
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "review", "schema": REVIEW_SCHEMA, "strict": True},
        },
        temperature=0.2,
    )
    return json.loads(completion.choices[0].message.content or "{}")


async def _ask(system: str, messages: list[dict[str, Any]], model: str | None = None) -> list[dict[str, Any]]:
    client = _client()
    mdl = model or DISCOVERY_MODEL
    logger.info("Generator: model=%s msgs=%d", mdl, len(messages))
    completion = await client.chat.completions.create(
        model=mdl,
        messages=[{"role": "system", "content": system}, *messages],
        response_format={
            "type": "json_schema",
            "json_schema": {"name": "proposed_tests", "schema": PROPOSAL_SCHEMA, "strict": True},
        },
        temperature=0.4,
    )
    raw = completion.choices[0].message.content or "{}"
    return json.loads(raw).get("proposed", [])

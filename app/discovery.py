from __future__ import annotations

import json
from typing import Any

from openai import AsyncOpenAI

from .agent_instructions import prepend_to_system_prompt
from .config import DISCOVERY_MODEL, OPENAI_API_KEY, logger

DISCOVERY_SYSTEM = """You are a senior QA engineer who has shipped large consumer products.
Your job: given a product description, user journeys, target surfaces, and tests the team has already written,
propose additional end-to-end test cases the team has likely missed. Cover:

- edge cases (empty states, max-length input, concurrency)
- negative paths (invalid input, server errors, timeouts, no network)
- common regressions (filter combinations that yield zero results, navigation back-stack, deep links)
- accessibility & responsive issues
- mobile-specific concerns (touch targets, viewport, keyboard)
- security-adjacent issues a real customer might hit (PII leaks in URLs, bookmarked-state recovery)
- payment / form-submission idempotency

Each test must be runnable by a browser-using agent on the real product. Write the `prompt` as plain-English
imperative directions a non-engineer could read out loud, in the form of a customer journey to enact, not as
checklist items. Avoid duplicates of the existing tests.

Risk levels:
- low: cosmetic, rare
- medium: degraded experience, recoverable
- high: blocks a journey or hides a bug from a typical user
- critical: data loss, payment failure, security or compliance risk

For every test, also emit `steps`: 3-8 ordered Gherkin-style atomic actions the agent should perform,
each ≤ 300 characters. Examples: "Open the Sell page", "Enter the plate number DL01AB1234",
"Confirm a non-zero price appears." Steps must be imperative, concrete, and reference real UI
elements where possible — they complement (do not duplicate) the prose `prompt`.

Return JSON matching the provided schema."""


REDISCOVERY_SYSTEM = """You are a senior QA engineer auditing an existing test suite.
The product may have changed since these tests were authored: new flows, renamed buttons, removed pages, new validation, different copy.

You are given:
- the project description + journeys
- every existing test (title + prompt + id + priority + tags)

For each existing test, decide one of:
  - "keep" — still accurate, no change needed (do NOT emit; only emit changes)
  - "update" — the journey still exists but the prompt needs to be rewritten to match current UI / copy
  - "mark_outdated" — the journey no longer exists in the product
You may ALSO propose brand-new tests for journeys you can infer that aren't yet covered.

Emit JSON. For each item set `action` to one of:
  - "create"          (new test — leave target_test_id null)
  - "update"          (target_test_id MUST be an existing test id)
  - "mark_outdated"   (target_test_id MUST be an existing test id)

Risk levels: low / medium / high / critical (see new-discovery prompt).
Priority: p1 (must-pass blocker), p2 (important), p3 (nice-to-have).
Tags: pick from smoke, sanity, regression, critical, perf, a11y, security.

Also emit `steps`: 3-8 ordered Gherkin-style atomic actions (imperative sentences ≤ 300 chars each) —
e.g. "Open the Sell page", "Enter the plate number DL01AB1234", "Confirm a non-zero price appears."
For `update` actions, rewrite the steps to match the corrected UI flow. For `mark_outdated`, you may
emit an empty list.

Be conservative — only propose updates when you can articulate exactly what changed."""


PROPOSAL_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "proposed": {
            "type": "array",
            "description": "List of proposed test cases / updates ordered by importance.",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Short title (max ~70 chars), action-phrased."},
                    "prompt": {"type": "string", "description": "Plain-English directions for the browser agent."},
                    "risk": {"type": "string", "enum": ["low", "medium", "high", "critical"]},
                    "rationale": {"type": "string", "description": "1-2 sentences on why this matters."},
                    "priority": {"type": "string", "enum": ["p1", "p2", "p3"]},
                    "tags": {
                        "type": "array",
                        "items": {"type": "string", "enum": ["smoke", "sanity", "regression", "critical", "perf", "a11y", "security"]},
                    },
                    "steps": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Ordered list of imperative atomic steps the agent should perform — Gherkin-style sentences like 'Open the Sell page', 'Enter the plate number DL01AB1234', 'Confirm a non-zero price appears.' Each step ≤ 300 chars. 3-8 steps typically.",
                    },
                    "action": {"type": "string", "enum": ["create", "update", "mark_outdated"]},
                    "target_test_id": {"type": ["string", "null"], "description": "Required when action is update or mark_outdated."},
                },
                "required": ["title", "prompt", "risk", "rationale", "priority", "tags", "steps", "action", "target_test_id"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["proposed"],
    "additionalProperties": False,
}


def _user_prompt(
    project: dict[str, Any],
    existing_tests: list[dict[str, Any]],
    count: int,
    mode: str,
    recent_failures: dict[str, list[dict[str, Any]]] | None = None,
) -> str:
    journeys = "\n".join(f"  - {j}" for j in project.get("journeys", [])) or "  (none provided)"
    surfaces = ", ".join(project.get("surfaces", []) or ["desktop"])
    recent_failures = recent_failures or {}

    if mode == "rediscover":
        def _existing_line(t: dict[str, Any]) -> str:
            fails = recent_failures.get(t["id"]) or []
            fail_block = ""
            if fails:
                fail_lines = "\n".join(
                    f"      ▸ {f.get('finished_at','?')}: {f.get('failure_narrative','')[:240]}"
                    for f in fails
                )
                fail_block = f"\n    recent failures (auto-heal hints):\n{fail_lines}"
            return (
                f"  - id={t['id']} | priority={t.get('priority') or '-'} | tags={','.join(t.get('tags') or []) or '-'}\n"
                f"    title: {t['title']}\n"
                f"    prompt: {t['prompt']}{fail_block}"
            )

        existing = "\n".join(_existing_line(t) for t in existing_tests) or "  (none yet)"
        return (
            f"PROJECT NAME: {project['name']}\n"
            f"BUILD URL: {project['build_url']}\n"
            f"TARGET SURFACES: {surfaces}\n\n"
            f"DESCRIPTION:\n{project.get('description') or '(none provided)'}\n\n"
            f"KEY USER JOURNEYS (current):\n{journeys}\n\n"
            f"EXISTING TESTS:\n{existing}\n\n"
            f"Audit the existing tests against the current journeys + description. "
            f"When a test has recent failure narratives shown above, take them seriously — "
            f"if the failure mentions a UI element/copy that no longer exists, propose an "
            f"`update` with a corrected prompt (auto-heal). If the journey itself is gone, "
            f"propose `mark_outdated`. Otherwise propose up to {count} brand-new tests for any gaps."
        )

    existing = (
        "\n".join(f"  - {t['title']}: {t['prompt']}" for t in existing_tests) or "  (none yet)"
    )
    return (
        f"PROJECT NAME: {project['name']}\n"
        f"BUILD URL: {project['build_url']}\n"
        f"TARGET SURFACES: {surfaces}\n\n"
        f"DESCRIPTION:\n{project.get('description') or '(none provided)'}\n\n"
        f"KEY USER JOURNEYS:\n{journeys}\n\n"
        f"TESTS ALREADY WRITTEN:\n{existing}\n\n"
        f"Propose {count} new test cases the team should add next. Do not duplicate the existing ones. "
        f"For each, set action=\"create\" and target_test_id=null."
    )


async def discover_tests(
    project: dict[str, Any],
    existing_tests: list[dict[str, Any]],
    count: int = 6,
    mode: str = "new",
    recent_failures: dict[str, list[dict[str, Any]]] | None = None,
) -> list[dict[str, Any]]:
    if not OPENAI_API_KEY:
        raise RuntimeError("OPENAI_API_KEY is not configured")

    client = AsyncOpenAI(api_key=OPENAI_API_KEY)
    base_system_prompt = REDISCOVERY_SYSTEM if mode == "rediscover" else DISCOVERY_SYSTEM
    # Project rulebook (priority / suite / tag conventions) prepended to the
    # task-specific prompt. The rulebook is the same one rendered on
    # #/instructions in the UI — judges can see exactly what the agent reads.
    system_prompt = prepend_to_system_prompt(base_system_prompt)

    logger.info(
        "Discovery (mode=%s): project=%s count=%d existing=%d failures=%d",
        mode, project["id"], count, len(existing_tests),
        sum(len(v) for v in (recent_failures or {}).values()),
    )

    completion = await client.chat.completions.create(
        model=DISCOVERY_MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": _user_prompt(project, existing_tests, count, mode, recent_failures)},
        ],
        response_format={
            "type": "json_schema",
            "json_schema": {
                "name": "proposed_tests",
                "schema": PROPOSAL_SCHEMA,
                "strict": True,
            },
        },
        temperature=0.4,
    )

    raw = completion.choices[0].message.content or "{}"
    parsed = json.loads(raw)
    return parsed.get("proposed", [])

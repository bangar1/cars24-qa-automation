from __future__ import annotations

import asyncio

from openai import AsyncOpenAI

from .config import logger

NARRATIVE_SYSTEM = """You are a QA engineer writing a one-paragraph failure summary for a product manager.
Use ONLY the evidence provided. Describe what the agent observed in plain product language a non-engineer
can act on.

Strict rules:
- 2-4 sentences, one paragraph. No bullet lists, no markdown headers, no code blocks.
- No code references, no CSS selectors, no stack traces, no line numbers, no function names.
- Never invent numbers or percentages. We have no usage data, so do not claim "X% of users",
  "most buyers", "many customers", or anything like a traffic estimate.
- Focus on what a real customer doing this would actually see on screen.
- Be calm and factual. Avoid hyperbolic words like "catastrophic", "critical failure", "disaster".
- Plain product language only. Say "the Petrol filter chip" not ".fuel-filter[data-value='Petrol']"."""


def _user_message(
    *,
    test_prompt: str,
    final_result: str | None,
    error: str | None,
    evidence_summary: str,
) -> str:
    return (
        f"TEST PROMPT (what was being tested):\n{test_prompt}\n\n"
        f"AGENT'S FINAL REPORT:\n{final_result or '(no final report — see error)'}\n\n"
        f"ERROR:\n{error or '(none)'}\n\n"
        f"EVIDENCE (what the agent did step by step):\n{evidence_summary}\n\n"
        f"Write the failure narrative."
    )


def _strip_wrapping(text: str) -> str:
    """Remove surrounding quotes, code fences, or stray markdown wrappers."""
    cleaned = text.strip()

    # Strip code fences if the model wrapped the paragraph in ``` ... ```
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        # drop opening fence (with optional language tag)
        lines = lines[1:]
        # drop closing fence if present
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    # Strip a single pair of surrounding quotes (straight or smart).
    quote_pairs = [('"', '"'), ("'", "'"), ("“", "”"), ("‘", "’")]
    for opener, closer in quote_pairs:
        if cleaned.startswith(opener) and cleaned.endswith(closer) and len(cleaned) >= 2:
            cleaned = cleaned[1:-1].strip()
            break

    return cleaned


def _fallback(final_result: str | None, error: str | None) -> str:
    base = "Test failed. The agent's final report: " + (final_result or "no details")
    if error:
        base += " Error: " + error
    return base


async def write_failure_narrative(
    *,
    test_prompt: str,
    final_result: str | None,
    error: str | None,
    evidence_summary: str,
    openai_api_key: str,
    model: str = "gpt-4o-mini",
) -> str:
    """Returns a 2-4 sentence plain-English description of WHAT THE AGENT
    OBSERVED that constitutes the failure. Written for a PM. Uses ONLY the
    evidence provided — no fabricated numbers, no fabricated user impact."""

    if not openai_api_key:
        logger.warning("write_failure_narrative: missing openai_api_key, returning fallback")
        return _fallback(final_result, error)

    try:
        client = AsyncOpenAI(api_key=openai_api_key)
        completion = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": NARRATIVE_SYSTEM},
                {
                    "role": "user",
                    "content": _user_message(
                        test_prompt=test_prompt,
                        final_result=final_result,
                        error=error,
                        evidence_summary=evidence_summary,
                    ),
                },
            ],
            temperature=0.4,
        )
        raw = (completion.choices[0].message.content or "").strip()
        if not raw:
            logger.warning("write_failure_narrative: empty completion, returning fallback")
            return _fallback(final_result, error)
        return _strip_wrapping(raw)
    except Exception as exc:  # noqa: BLE001 — defensive fallback for any OpenAI/network failure
        logger.exception("write_failure_narrative: OpenAI call failed (%s); returning fallback", exc)
        return _fallback(final_result, error)


if __name__ == "__main__":
    import os

    DEMO_TEST_PROMPT = (
        "Open the used-cars listing page, tap the Petrol fuel filter chip, and confirm "
        "that only Petrol cars remain in the results list."
    )
    DEMO_FINAL_RESULT = (
        "I tapped the Petrol filter and it appeared selected, but the cars shown still "
        "included Diesel models. Could not confirm the filter worked."
    )
    DEMO_ERROR = None
    DEMO_EVIDENCE = (
        "Step 1: Navigated to /buy-used-cars. Page loaded with a grid of car listings; "
        "fuel types visible include Petrol, Diesel, and CNG.\n"
        "Step 2: Tapped the 'Petrol' filter chip in the filter bar. The chip turned blue "
        "indicating it was selected.\n"
        "Step 3: Waited 3 seconds for results to refresh. The listings did not change — "
        "the same cars were shown in the same order.\n"
        "Step 4: Counted fuel types in the first 10 visible cards: 4 Diesel, 5 Petrol, 1 CNG.\n"
        "Step 5: Scrolled down. Continued to see Diesel cars below the fold."
    )

    async def _demo() -> None:
        api_key = os.getenv("OPENAI_API_KEY", "")
        narrative = await write_failure_narrative(
            test_prompt=DEMO_TEST_PROMPT,
            final_result=DEMO_FINAL_RESULT,
            error=DEMO_ERROR,
            evidence_summary=DEMO_EVIDENCE,
            openai_api_key=api_key,
        )
        print("---- failure narrative ----")
        print(narrative)
        print("---------------------------")

    asyncio.run(_demo())

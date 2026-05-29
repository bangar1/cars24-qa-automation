"""LLM pricing + token-cost estimation for the AI Cost dashboard.

The platform doesn't bill on actual token counts (we don't store them), so
costs are *estimated* from observed run shape:

  - executor: avg_steps × per_step token profile + 1 vision image per step
  - critic:   one ~2k-in / 400-out call per audited test_run
  - narrative: one ~1.5k-in / 300-out call per failure with a narrative
  - discovery: ~420-in / 250-out per proposed test (a batch of 6 amortised)

Pricing is in USD per 1M tokens — the units published by OpenAI / Anthropic.
Vision tokens are billed as input tokens at the standard rate on every
provider we support; the per-image figure here is the *tokens* charged,
not a separate dollar amount.

Numbers reflect published list pricing as of late 2025. Update when the
provider changes their card.
"""

from __future__ import annotations

from typing import TypedDict


class ModelPricing(TypedDict):
    label: str
    provider: str
    input_per_1m: float    # USD per 1M input tokens
    output_per_1m: float   # USD per 1M output tokens
    vision_tokens_per_image: int  # billed as input; 0 = no vision support
    notes: str


# Keep ordered for the model dropdown UI.
PRICING: dict[str, ModelPricing] = {
    "gpt-4o": {
        "label": "GPT-4o",
        "provider": "OpenAI",
        "input_per_1m": 2.50,
        "output_per_1m": 10.00,
        "vision_tokens_per_image": 765,
        "notes": "Default executor. Strong vision, fast enough for live UI tests.",
    },
    "gpt-4o-mini": {
        "label": "GPT-4o mini",
        "provider": "OpenAI",
        "input_per_1m": 0.15,
        "output_per_1m": 0.60,
        "vision_tokens_per_image": 1105,
        "notes": "~17× cheaper input. Good for high-volume regression sweeps.",
    },
    "gpt-4.1": {
        "label": "GPT-4.1",
        "provider": "OpenAI",
        "input_per_1m": 2.00,
        "output_per_1m": 8.00,
        "vision_tokens_per_image": 765,
        "notes": "Slightly cheaper than 4o, similar quality on web UI tasks.",
    },
    "gpt-4.1-mini": {
        "label": "GPT-4.1 mini",
        "provider": "OpenAI",
        "input_per_1m": 0.40,
        "output_per_1m": 1.60,
        "vision_tokens_per_image": 765,
        "notes": "Sweet-spot for cost vs. tool-use accuracy.",
    },
    "o1": {
        "label": "o1 (reasoning)",
        "provider": "OpenAI",
        "input_per_1m": 15.00,
        "output_per_1m": 60.00,
        "vision_tokens_per_image": 0,
        "notes": "Reasoning model. Use only for high-stakes critic audits.",
    },
    "claude-3-5-sonnet": {
        "label": "Claude 3.5 Sonnet",
        "provider": "Anthropic",
        "input_per_1m": 3.00,
        "output_per_1m": 15.00,
        "vision_tokens_per_image": 1100,
        "notes": "Best-in-class vision for native app screens.",
    },
    "claude-3-5-haiku": {
        "label": "Claude 3.5 Haiku",
        "provider": "Anthropic",
        "input_per_1m": 0.80,
        "output_per_1m": 4.00,
        "vision_tokens_per_image": 1100,
        "notes": "Fast + cheap. Solid for narrative + critic side tasks.",
    },
}

DEFAULT_MODEL_ID = "gpt-4o"


# ─── Token profiles per agent action ──────────────────────────────────
# Empirically derived from observing the executor + critic prompts.
# Conservative — slightly overestimates so the budget warning fires
# before the bill does.

class TokenProfile(TypedDict):
    input_tokens: int
    output_tokens: int
    images_per_call: int


# Cost of one executor *step* (the agent picks the next action on one screen).
# Multiply by the test_run's step count to get its cost.
PROFILE_EXECUTOR_STEP: TokenProfile = {
    "input_tokens": 2800,    # system prompt + UI tree + history
    "output_tokens": 200,    # tool call decision
    "images_per_call": 1,    # one screenshot per step
}

# Cost of one critic audit (one per finished test_run).
PROFILE_CRITIC_AUDIT: TokenProfile = {
    "input_tokens": 2000,
    "output_tokens": 400,
    "images_per_call": 0,    # critic reads text evidence only by default
}

# Cost of one narrative write (one per failure with a narrative).
PROFILE_NARRATIVE: TokenProfile = {
    "input_tokens": 1500,
    "output_tokens": 300,
    "images_per_call": 0,
}

# Cost of proposing one discovered test (amortised: a batch of ~6 proposals
# costs ~3k input + 1.5k output, so divide).
PROFILE_DISCOVERY_PROPOSAL: TokenProfile = {
    "input_tokens": 500,
    "output_tokens": 250,
    "images_per_call": 0,
}


def _dollars(input_tokens: int, output_tokens: int, image_count: int,
             model_id: str) -> float:
    """Compute USD spend for one call's worth of tokens at a given model."""
    p = PRICING.get(model_id) or PRICING[DEFAULT_MODEL_ID]
    vision_tokens = image_count * p["vision_tokens_per_image"]
    # Vision tokens are billed at the input rate by every provider we list.
    total_input = input_tokens + vision_tokens
    return (
        total_input * p["input_per_1m"] / 1_000_000
        + output_tokens * p["output_per_1m"] / 1_000_000
    )


def cost_of_test_run(steps: int, has_narrative: bool, model_id: str) -> dict[str, float]:
    """Break out the estimated cost of one test_run by agent.

    Returns ``{executor, critic, narrative, total}`` in USD.
    """
    steps = max(1, int(steps))
    executor = _dollars(
        PROFILE_EXECUTOR_STEP["input_tokens"] * steps,
        PROFILE_EXECUTOR_STEP["output_tokens"] * steps,
        PROFILE_EXECUTOR_STEP["images_per_call"] * steps,
        model_id,
    )
    critic = _dollars(
        PROFILE_CRITIC_AUDIT["input_tokens"],
        PROFILE_CRITIC_AUDIT["output_tokens"],
        PROFILE_CRITIC_AUDIT["images_per_call"],
        model_id,
    )
    narrative = (
        _dollars(
            PROFILE_NARRATIVE["input_tokens"],
            PROFILE_NARRATIVE["output_tokens"],
            PROFILE_NARRATIVE["images_per_call"],
            model_id,
        )
        if has_narrative
        else 0.0
    )
    return {
        "executor": executor,
        "critic": critic,
        "narrative": narrative,
        "total": executor + critic + narrative,
    }


def cost_of_discovery_proposal(model_id: str) -> float:
    return _dollars(
        PROFILE_DISCOVERY_PROPOSAL["input_tokens"],
        PROFILE_DISCOVERY_PROPOSAL["output_tokens"],
        PROFILE_DISCOVERY_PROPOSAL["images_per_call"],
        model_id,
    )

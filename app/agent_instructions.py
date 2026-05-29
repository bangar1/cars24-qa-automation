"""Loader for the Cars24 agent rulebook.

The canonical rulebook is ``app/agent_instructions.md`` — a single source of
truth read by:

  1. The Discovery agent's system prompt (so every proposed test follows the
     rules), via :func:`prepend_to_system_prompt`.
  2. The frontend ``#/instructions`` page, served by
     ``GET /api/agent-instructions`` — judges and reviewers can see exactly
     what the agent has been told.

Edits to the .md file are picked up on the next process restart (the file is
read once at import time and cached). Restart uvicorn to refresh.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

_RULEBOOK_PATH = Path(__file__).parent / "agent_instructions.md"


def _load() -> str:
    try:
        return _RULEBOOK_PATH.read_text(encoding="utf-8")
    except FileNotFoundError:
        # The frontend will show a friendly empty state in this case.
        return ""


INSTRUCTIONS_MARKDOWN = _load()
"""Full markdown rulebook. Empty string if the file is missing."""

INSTRUCTIONS_VERSION = (
    hashlib.sha1(INSTRUCTIONS_MARKDOWN.encode("utf-8")).hexdigest()[:8]
    if INSTRUCTIONS_MARKDOWN
    else "missing"
)
"""Short content-hash. The frontend shows this so reviewers can confirm the
agent is reading the version they're looking at."""


# Header injected above the existing DISCOVERY/REDISCOVERY system prompts.
# Framing the rulebook as binding rules (not suggestions) materially shifts
# the model's behaviour — vague "consider these guidelines" framings get
# treated as optional.
PROMPT_HEADER = (
    "═══════════════════════════════════════════════════════════════════════\n"
    "READ AND FOLLOW THESE PROJECT RULES BEFORE GENERATING ANY TEST.\n"
    "Tests violating these rules are auto-rejected by the review pipeline.\n"
    "═══════════════════════════════════════════════════════════════════════\n\n"
)

PROMPT_FOOTER = (
    "\n\n═══════════════════════════════════════════════════════════════════════\n"
    "END OF PROJECT RULES. Your task-specific instructions follow below.\n"
    "═══════════════════════════════════════════════════════════════════════\n\n"
)


def prepend_to_system_prompt(system_prompt: str) -> str:
    """Wrap an existing system prompt with the rulebook on top.

    If the rulebook file is missing, the original prompt is returned
    unchanged — the discovery agent still functions, just without the
    project-specific rules.
    """
    if not INSTRUCTIONS_MARKDOWN:
        return system_prompt
    return f"{PROMPT_HEADER}{INSTRUCTIONS_MARKDOWN}{PROMPT_FOOTER}{system_prompt}"

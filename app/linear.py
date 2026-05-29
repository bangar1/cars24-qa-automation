"""Linear ticket creation — real GraphQL client + mock-mode fallback.

When LINEAR_API_KEY + LINEAR_TEAM_ID are set, this calls Linear's GraphQL API
to file a real issue per failed test_run. Otherwise it runs in mock mode:
ticket IDs come from a monotonic counter and the URL points to a fake but
plausible-looking Linear path so the UI shows the same badge either way.
"""

from __future__ import annotations

import itertools
from typing import Any

import httpx

from .config import LINEAR_API_KEY, LINEAR_MOCK_MODE, LINEAR_TEAM_ID, logger

LINEAR_GQL = "https://api.linear.app/graphql"

_mock_counter = itertools.count(401)


def _mock_url(num: int) -> str:
    return f"https://linear.app/cars24-qa/issue/QA-{num}"


def build_title(project: dict[str, Any], test: dict[str, Any], device: str) -> str:
    return f"[QA] {test['title']} failed on {device}"


def build_description(
    project: dict[str, Any],
    test: dict[str, Any],
    test_run: dict[str, Any],
    run_id: str,
    base_url: str = "http://127.0.0.1:8000",
    narrative: str | None = None,
    critic_grade: str | None = None,
    critic_reason: str | None = None,
) -> str:
    narrative_block = (
        f"## What happened\n\n{narrative}\n\n"
        if narrative else ""
    )
    critic_block = (
        f"## Critic agent (independent audit)\n\n**Grade:** `{critic_grade}`  \n**Reason:** {critic_reason}\n\n"
        if critic_grade else ""
    )
    return f"""{narrative_block}## Failure summary

**Project:** {project['name']}
**Build URL:** {project['build_url']}
**Device:** {test_run.get('device', '—')}
**Status:** {test_run.get('status', '—')}

## Test prompt

> {test['prompt']}

{critic_block}## Agent's final report

{test_run.get('final_result') or '(no final report — see error)'}

## Error

```
{test_run.get('error') or '(none)'}
```

## Evidence

- [Open run in QA platform]({base_url}/#/projects/{project['id']}/runs/{run_id})
- Per-step screenshots and the full-run GIF replay are attached on the run page.

---

*Filed automatically by the Agentic QA Team platform.*
"""


async def create_issue(
    title: str,
    description: str,
) -> dict[str, Any] | None:
    """Create a Linear issue, or return a mock one in offline mode. Returns
    `{key: 'QA-401', url: 'https://...'}` or None on failure."""

    if LINEAR_MOCK_MODE:
        n = next(_mock_counter)
        result = {"key": f"QA-{n}", "url": _mock_url(n), "mock": True}
        logger.info("Linear (mock): would file %s — %s", result["key"], title[:80])
        return result

    query = """
    mutation IssueCreate($teamId: String!, $title: String!, $description: String!) {
      issueCreate(input: { teamId: $teamId, title: $title, description: $description }) {
        success
        issue { id identifier url title }
      }
    }
    """
    payload = {
        "query": query,
        "variables": {
            "teamId": LINEAR_TEAM_ID,
            "title": title,
            "description": description,
        },
    }
    headers = {
        "Authorization": LINEAR_API_KEY,
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            r = await client.post(LINEAR_GQL, json=payload, headers=headers)
            r.raise_for_status()
            data = r.json()
        issue = data.get("data", {}).get("issueCreate", {}).get("issue") or {}
        if not issue:
            logger.error("Linear API returned no issue: %s", data)
            return None
        return {"key": issue.get("identifier"), "url": issue.get("url"), "mock": False}
    except Exception as exc:
        logger.exception("Linear API call failed: %s", exc)
        return None

"""Natural-language command interpreter for the QA testing platform.

Exposes a single async function, `interpret_command`, that takes a free-form
user prompt (e.g. "Run all tests on Cars24" or "Add a smoke test that checks
the Petrol filter") and returns a structured action dict describing what the
caller should do next. This module decides — it does not execute.

The decision is made with OpenAI tool-calling: each supported action is
declared as a tool, and the LLM is forced (`tool_choice="required"`) to pick
exactly one. The returned dict has the shape:

    {"action": "<name>", "params": {...}, "explanation": "<short>"}

If anything goes wrong (no API key, OpenAI error, malformed args), we collapse
to a safe `unclear` action so the caller never has to handle exceptions.
"""

from __future__ import annotations

import json
import os
from typing import Any

from openai import AsyncOpenAI

from .config import logger


# --- Tool (action) definitions ----------------------------------------------

NAVIGATE_ROUTES = [
    "/",
    "/live",
    "/projects",
    "/projects/{id}",
    "/projects/{id}/tests",
    "/projects/{id}/runs",
    "/projects/{id}/settings",
    "/agents",
    "/reports",
    "/failures",
]


TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "navigate",
            "description": (
                "Navigate the UI to a known route. Use this when the user wants to "
                "open/view/show a page (e.g. 'go to project settings', 'open the "
                "Cars24 runs tab', 'show me live executions'). Substitute the project "
                "id into routes that contain {id}."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "route": {
                        "type": "string",
                        "description": (
                            "Concrete route path with {id} already replaced by a real "
                            "project id when applicable. Allowed shapes: "
                            + ", ".join(NAVIGATE_ROUTES)
                        ),
                    },
                },
                "required": ["route"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_test",
            "description": (
                "Create a new test case inside a project. Use this when the user "
                "wants to ADD a test (e.g. 'add a smoke test that checks the Petrol "
                "filter on Cars24'). You must extract a short imperative title and a "
                "plain-English `prompt` the browser-use executor agent can follow."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "project_id": {
                        "type": "string",
                        "description": "Target project id (must match one of the listed projects).",
                    },
                    "title": {
                        "type": "string",
                        "description": "Short action-phrased title for the test (max ~70 chars).",
                    },
                    "prompt": {
                        "type": "string",
                        "description": (
                            "Plain-English test instructions for the browser-use executor "
                            "agent — a customer journey in imperative voice."
                        ),
                    },
                    "tags": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": (
                            "Optional tags such as 'smoke', 'regression', 'critical'. "
                            "Include 'smoke' if the user explicitly said 'smoke test'."
                        ),
                    },
                },
                "required": ["project_id", "title", "prompt"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "trigger_run",
            "description": (
                "Kick off a run on a project. Use this when the user wants to EXECUTE "
                "tests. Examples:\n"
                "  - 'run all tests on Cars24'                  -> tags=null, priority=null\n"
                "  - 'run all smoke tests for cars24'           -> tags=['smoke']\n"
                "  - 'run p1 regression tests on Team-BHP'      -> tags=['regression'], priority='p1'\n"
                "  - 'run the petrol filter test'               -> test_ids=[...the one match]\n"
                "Leave fields null when the user doesn't constrain them."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "project_id": {
                        "type": "string",
                        "description": "Target project id (must match one of the listed projects).",
                    },
                    "test_ids": {
                        "type": ["array", "null"],
                        "items": {"type": "string"},
                        "description": "Specific test ids to run, or null. Default: null.",
                    },
                    "tags": {
                        "type": ["array", "null"],
                        "items": {"type": "string"},
                        "description": (
                            "Filter the project's tests to only those carrying ALL of these tags. "
                            "Recognise: 'smoke', 'sanity', 'regression', 'critical', 'perf', 'a11y', 'security'. "
                            "Null = no tag filter."
                        ),
                    },
                    "priority": {
                        "type": ["string", "null"],
                        "enum": ["p1", "p2", "p3", None],
                        "description": (
                            "Filter by priority. 'p1'='high priority blockers', 'p2'='important', 'p3'='nice-to-have'. "
                            "Synonyms: high=p1, medium=p2, low=p3. Null = no priority filter."
                        ),
                    },
                    "devices": {
                        "type": ["array", "null"],
                        "items": {"type": "string"},
                        "description": "Device labels to run on, or null. Default: null.",
                    },
                },
                "required": ["project_id"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "run_discovery",
            "description": (
                "Ask the LLM to propose additional test cases for a project. Use this for "
                "phrases like 'discover new tests', 'suggest more tests'. Set mode='rediscover' "
                "instead when the user wants to AUDIT existing tests against the current app "
                "(phrases: 'rediscover', 'audit tests', 'update tests', 'refresh tests', "
                "'the app changed — update tests')."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "project_id": {
                        "type": "string",
                        "description": "Target project id (must match one of the listed projects).",
                    },
                    "count": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": 20,
                        "description": "How many proposals to ask for. Default: 6.",
                    },
                    "mode": {
                        "type": "string",
                        "enum": ["new", "rediscover"],
                        "description": "'new' (default) = propose brand-new tests. 'rediscover' = audit existing tests for staleness.",
                    },
                },
                "required": ["project_id"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_failures",
            "description": (
                "Surface recent failed tests / failure analytics. Use this for prompts "
                "like 'show me recent failures', 'what broke last night', 'recent bugs'."
            ),
            "parameters": {
                "type": "object",
                "properties": {},
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "unclear",
            "description": (
                "Use this ONLY when the user's intent is genuinely ambiguous and you "
                "cannot pick another action confidently. Most common reason: user "
                "said 'run tests' or 'add a test' WITHOUT naming a project AND there "
                "are multiple projects available. If exactly one project exists, "
                "default to it instead of returning unclear."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "hint": {
                        "type": "string",
                        "description": "Short hint telling the user how to clarify.",
                    },
                },
                "required": ["hint"],
                "additionalProperties": False,
            },
        },
    },
]


# --- System prompt ----------------------------------------------------------

def _build_system_prompt(projects: list[dict[str, Any]]) -> str:
    if projects:
        project_lines = "\n".join(
            f"  - id={p['id']!r} name={p['name']!r} description={p.get('description') or ''!r}"
            for p in projects
        )
        only_one_clause = (
            "\nThere is only ONE project. When the user does not specify a project, "
            "default to it instead of returning `unclear`."
            if len(projects) == 1
            else ""
        )
    else:
        project_lines = "  (no projects configured yet)"
        only_one_clause = ""

    return f"""You are the command-bar interpreter for a QA testing platform built on
FastAPI + browser-use. Users type natural-language commands and you decide
which structured action to take. You MUST call exactly one of the provided
tools — never reply with prose.

Available actions (tools):
  - navigate          : open a UI route
  - create_test       : add a new test to a project
  - trigger_run       : execute tests on a project
  - run_discovery     : ask the LLM to propose more tests for a project
  - search_failures   : show recent failure analytics
  - unclear           : ask the user to clarify (last resort)

Project matching — fuzzy & case-insensitive. The user will rarely say the
full project name. Match on substrings, slugs, and obvious nicknames. For
example, "cars24" matches "Cars24 buyer flow"; "buyer" also matches the same
project. When you pick a project, ALWAYS pass its real id, not its name.

Available projects:
{project_lines}{only_one_clause}

Routing rules for `navigate` (substitute the real project id for {{id}}):
  /                       — global dashboard / home
  /live                   — live executions stream
  /projects               — projects list
  /projects/{{id}}         — project overview tab
  /projects/{{id}}/tests   — project tests tab
  /projects/{{id}}/runs    — project runs tab
  /projects/{{id}}/settings— project settings tab
  /agents                 — multi-agent system page
  /reports                — global reports
  /failures               — failure analytics (also fine for `search_failures`)

When to use `create_test` vs `trigger_run`:
  - "add a test", "create a test", "write a test" -> create_test
  - "run", "execute", "kick off", "go" -> trigger_run
  - "discover", "suggest", "brainstorm", "propose" -> run_discovery

DECLARATIVE journeys (most common — DEFAULT TO create_test):
  Phrases like "search for petrol cars in delhi", "apply the petrol filter
  and open the third result", "check the loan EMI for 5L", "look up RC for
  KA01AB1234" describe a JOURNEY without an action verb. They are almost
  always intended as new tests, NOT immediate runs. Treat them as
  create_test (the UI will confirm with the user before saving) — never
  collapse them to trigger_run unless the user said "run" / "execute".

  CRITICAL — DO NOT confuse JOURNEY VERBS with NAVIGATION verbs:
  - "open the android app and search for X" ........ JOURNEY → create_test
  - "open the web app and login with Y" ............ JOURNEY → create_test
  - "open the cars24 site, browse listings, sort" .. JOURNEY → create_test
  Anything that says "open <APP / SITE>" followed by a real user action
  (search, tap, swipe, login, browse, scroll, type, submit, verify, check,
  click, select, choose, apply, look up, open the Nth result, etc.) is a
  TEST CASE the user wants automated — not a UI navigation request.
  Navigation is ONLY for things like "show me the projects page", "open
  reports", "take me to past executions" — i.e. references to MY UI's pages,
  never to the app-under-test.

  If the user mentions "android app" / "native app" / "mobile app", strongly
  prefer the project whose target_type matches (the one with "(Android)" in
  its name). Don't fall back to the web project just because it has a
  shorter name.

For `create_test`, extract a short imperative title (e.g. "Verify Petrol
filter narrows results") and write the `prompt` field as plain-English
directions the browser agent can enact end-to-end. If the user said "smoke
test", include "smoke" in `tags`.

For `trigger_run`, default `test_ids` to null (= run all tests) and
`devices` to null (= use project defaults) unless the user is explicit.

For `run_discovery`, default `count` to 6 unless the user says otherwise.

Return `unclear` ONLY when truly ambiguous. If there is exactly one project
and the user didn't name one, default to that single project.
"""


# --- Validation helpers -----------------------------------------------------

_VALID_ACTIONS = {
    "navigate",
    "create_test",
    "trigger_run",
    "run_discovery",
    "search_failures",
    "unclear",
}


def _normalize_action(name: str, args: dict[str, Any], projects: list[dict[str, Any]]) -> dict[str, Any]:
    """Apply defaults / coerce types so callers get a predictable shape."""
    project_ids = {p["id"] for p in projects}

    if name == "navigate":
        return {"route": str(args.get("route", "/"))}

    if name == "create_test":
        return {
            "project_id": args.get("project_id"),
            "title": args.get("title", ""),
            "prompt": args.get("prompt", ""),
            "tags": list(args.get("tags") or []),
        }

    if name == "trigger_run":
        test_ids = args.get("test_ids")
        devices = args.get("devices")
        tags = args.get("tags")
        priority = args.get("priority")
        return {
            "project_id": args.get("project_id"),
            "test_ids": list(test_ids) if isinstance(test_ids, list) else None,
            "tags": [t.lower() for t in tags] if isinstance(tags, list) else None,
            "priority": priority if priority in {"p1", "p2", "p3"} else None,
            "devices": list(devices) if isinstance(devices, list) else None,
        }

    if name == "run_discovery":
        count = args.get("count")
        try:
            count_int = int(count) if count is not None else 6
        except (TypeError, ValueError):
            count_int = 6
        mode = args.get("mode") if args.get("mode") in {"new", "rediscover"} else "new"
        return {
            "project_id": args.get("project_id"),
            "count": count_int,
            "mode": mode,
        }

    if name == "search_failures":
        return {}

    if name == "unclear":
        return {"hint": str(args.get("hint") or "Please rephrase the request.")}

    # Unknown action name — collapse to unclear.
    return {"hint": f"Unsupported action: {name}"}


def _ensure_project_id_valid(
    action: str, params: dict[str, Any], projects: list[dict[str, Any]]
) -> dict[str, Any] | None:
    """If the action references a project id but it doesn't exist, return an
    `unclear` payload. Otherwise return None to signal 'all good'."""
    if action not in {"create_test", "trigger_run", "run_discovery"}:
        return None
    project_ids = {p["id"] for p in projects}
    pid = params.get("project_id")
    if pid in project_ids:
        return None
    if len(projects) == 1:
        # Soft-rescue: rewrite to the only project we have.
        params["project_id"] = projects[0]["id"]
        return None
    return {
        "action": "unclear",
        "params": {
            "hint": (
                "I couldn't tell which project you meant — try naming it, "
                "e.g. 'on Cars24'."
            )
        },
        "explanation": f"Project id {pid!r} did not match any known project.",
    }


# --- Public API -------------------------------------------------------------

async def interpret_command(
    *,
    prompt: str,
    projects: list[dict],
    openai_api_key: str,
    model: str = "gpt-4o-mini",
) -> dict:
    """Interpret a natural-language command into a structured action.

    Returns one of:
      {"action": "navigate",        "params": {"route": "..."},                    "explanation": "..."}
      {"action": "create_test",     "params": {"project_id", "title", "prompt", "tags"}, "explanation": "..."}
      {"action": "trigger_run",     "params": {"project_id", "test_ids", "devices"},     "explanation": "..."}
      {"action": "run_discovery",   "params": {"project_id", "count"},             "explanation": "..."}
      {"action": "search_failures", "params": {},                                  "explanation": "..."}
      {"action": "unclear",         "params": {"hint": "..."},                     "explanation": "..."}
    """
    if not openai_api_key:
        return {
            "action": "unclear",
            "params": {"hint": "Command interpretation failed — please rephrase"},
            "explanation": "OPENAI_API_KEY is not configured",
        }

    if not (prompt or "").strip():
        return {
            "action": "unclear",
            "params": {"hint": "Please type a command."},
            "explanation": "Empty prompt.",
        }

    client = AsyncOpenAI(api_key=openai_api_key)
    system = _build_system_prompt(projects)

    try:
        completion = await client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": prompt},
            ],
            tools=TOOLS,
            tool_choice="required",
            temperature=0.2,
        )
    except Exception as exc:  # noqa: BLE001 — defensive on any OpenAI error
        logger.warning("interpret_command: OpenAI call failed: %s", exc)
        return {
            "action": "unclear",
            "params": {"hint": "Command interpretation failed — please rephrase"},
            "explanation": str(exc),
        }

    message = completion.choices[0].message
    tool_calls = getattr(message, "tool_calls", None) or []
    if not tool_calls:
        logger.info("interpret_command: model returned no tool calls; prompt=%r", prompt)
        return {
            "action": "unclear",
            "params": {"hint": "I couldn't pick an action — try rephrasing."},
            "explanation": "Model did not call any tool.",
        }

    call = tool_calls[0]
    name = call.function.name
    raw_args = call.function.arguments or "{}"

    try:
        args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
    except (TypeError, ValueError) as exc:
        logger.warning("interpret_command: malformed tool args: %s; raw=%r", exc, raw_args)
        return {
            "action": "unclear",
            "params": {"hint": "Command interpretation failed — please rephrase"},
            "explanation": f"Malformed tool arguments: {exc}",
        }

    if name not in _VALID_ACTIONS:
        logger.warning("interpret_command: unknown tool name %r", name)
        return {
            "action": "unclear",
            "params": {"hint": "I couldn't pick an action — try rephrasing."},
            "explanation": f"Unknown action: {name}",
        }

    params = _normalize_action(name, args, projects)

    rescue = _ensure_project_id_valid(name, params, projects)
    if rescue is not None:
        logger.info("interpret_command: action=%s rescued -> unclear (bad project id)", name)
        return rescue

    explanation = _build_explanation(name, params, projects)

    logger.info(
        "interpret_command: prompt=%r -> action=%s params=%s",
        prompt,
        name,
        params,
    )

    return {"action": name, "params": params, "explanation": explanation}


def _build_explanation(action: str, params: dict[str, Any], projects: list[dict[str, Any]]) -> str:
    """Compose a short human-readable explanation for the UI."""
    project_name = ""
    pid = params.get("project_id") if isinstance(params, dict) else None
    if pid:
        for p in projects:
            if p["id"] == pid:
                project_name = p["name"]
                break

    if action == "navigate":
        return f"Opening {params.get('route', '/')}"
    if action == "create_test":
        return f"Creating test '{params.get('title', '')}' in {project_name or pid}"
    if action == "trigger_run":
        if params.get("test_ids"):
            scope = f"{len(params['test_ids'])} test(s)"
        else:
            bits = []
            if params.get("priority"): bits.append(params["priority"].upper())
            if params.get("tags"):     bits.append(", ".join(params["tags"]))
            scope = " ".join(bits) + " tests" if bits else "all tests"
        return f"Running {scope} on {project_name or pid}"
    if action == "run_discovery":
        if params.get("mode") == "rediscover":
            return f"Rediscovering tests for {project_name or pid} (audit existing + propose updates)"
        return f"Discovering {params.get('count', 6)} new tests for {project_name or pid}"
    if action == "search_failures":
        return "Showing recent failures"
    if action == "unclear":
        return params.get("hint", "Need more detail to proceed.")
    return ""


# --- Demo block -------------------------------------------------------------

if __name__ == "__main__":
    import asyncio

    DEMO_PROJECTS = [
        {
            "id": "proj_cars24",
            "name": "Cars24 buyer flow",
            "description": "End-to-end buyer journey on the Cars24 web app.",
        },
        {
            "id": "proj_internal_admin",
            "name": "Internal admin console",
            "description": "Back-office tools used by the ops team.",
        },
    ]

    DEMO_PROMPTS = [
        "Run all tests on Cars24",
        "Add a smoke test that checks the Petrol filter on Cars24",
        "Show me recent failures",
        "Run discovery for the Cars24 project",
        "Go to project settings",
        "Run tests",  # ambiguous: should be `unclear` because there are 2 projects
    ]

    async def _demo() -> None:
        api_key = os.getenv("OPENAI_API_KEY", "")
        if not api_key:
            print("OPENAI_API_KEY not set — showing contract only.")
            for prompt in DEMO_PROMPTS:
                result = await interpret_command(
                    prompt=prompt,
                    projects=DEMO_PROJECTS,
                    openai_api_key="",
                )
                print(f"\nPROMPT: {prompt}\nRESULT: {json.dumps(result, indent=2)}")
            return

        for prompt in DEMO_PROMPTS:
            result = await interpret_command(
                prompt=prompt,
                projects=DEMO_PROJECTS,
                openai_api_key=api_key,
            )
            print(f"\nPROMPT: {prompt}\nRESULT: {json.dumps(result, indent=2)}")

    asyncio.run(_demo())

"""Tools that the LLM can call to drive the Android emulator via Appium.

We register them as OpenAI function-calling tools so the LLM can:
  - tap an element by visible text, content-desc, or resource id
  - type into the currently focused field
  - press the system back button
  - swipe up/down/left/right
  - open a URL (Chrome browsing mode)
  - wait N seconds
  - finish and report the result
"""

from __future__ import annotations

import asyncio
import re
import time
import xml.etree.ElementTree as ET
from typing import Any

from appium.webdriver.common.appiumby import AppiumBy

from .config import logger


TOOLS_SCHEMA: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "tap",
            "description": (
                "Tap a UI element. Provide selector_type and selector_value. "
                "Prefer 'text' for buttons/links, 'content_desc' (accessibility id) for icons, "
                "'resource_id' for inputs."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "selector_type": {
                        "type": "string",
                        "enum": ["text", "partial_text", "content_desc", "resource_id"],
                    },
                    "selector_value": {"type": "string"},
                    "reason": {
                        "type": "string",
                        "description": "Short reason this tap advances the test (max 1 sentence).",
                    },
                },
                "required": ["selector_type", "selector_value", "reason"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "tap_coordinates",
            "description": "Fallback when selector matching fails. Tap at absolute x,y pixel coordinates of the device viewport.",
            "parameters": {
                "type": "object",
                "properties": {
                    "x": {"type": "integer"},
                    "y": {"type": "integer"},
                    "reason": {"type": "string"},
                },
                "required": ["x", "y", "reason"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "type_text",
            "description": "Type into the currently focused field. Call tap first to focus a specific field if needed.",
            "parameters": {
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                    "submit": {
                        "type": "boolean",
                        "description": "If true, press Enter / IME action after typing.",
                    },
                },
                "required": ["text"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "swipe",
            "description": "Swipe up/down to scroll, or left/right to navigate.",
            "parameters": {
                "type": "object",
                "properties": {
                    "direction": {
                        "type": "string",
                        "enum": ["up", "down", "left", "right"],
                    },
                    "reason": {"type": "string"},
                },
                "required": ["direction", "reason"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "press_back",
            "description": "Press Android system back button.",
            "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "open_url",
            "description": "Open a URL in the mobile Chrome browser. Use this when the test is on a web target and you need to navigate.",
            "parameters": {
                "type": "object",
                "properties": {"url": {"type": "string"}},
                "required": ["url"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "wait",
            "description": "Wait N seconds for page transition / animation / network call.",
            "parameters": {
                "type": "object",
                "properties": {"seconds": {"type": "number", "minimum": 0.5, "maximum": 10}},
                "required": ["seconds"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "report_done",
            "description": "Call when the test is complete. Reports pass/fail and a summary.",
            "parameters": {
                "type": "object",
                "properties": {
                    "passed": {"type": "boolean"},
                    "summary": {
                        "type": "string",
                        "description": "1-3 sentence summary of what happened and why this verdict.",
                    },
                },
                "required": ["passed", "summary"],
                "additionalProperties": False,
            },
        },
    },
]


def _uiautomator_selector(selector_type: str, value: str) -> tuple[str, str]:
    """Build an Appium AppiumBy + UiSelector string for the given logical selector."""
    if selector_type == "text":
        return AppiumBy.ANDROID_UIAUTOMATOR, f'new UiSelector().text("{_escape(value)}")'
    if selector_type == "partial_text":
        return AppiumBy.ANDROID_UIAUTOMATOR, f'new UiSelector().textContains("{_escape(value)}")'
    if selector_type == "content_desc":
        return AppiumBy.ANDROID_UIAUTOMATOR, f'new UiSelector().description("{_escape(value)}")'
    if selector_type == "resource_id":
        return AppiumBy.ANDROID_UIAUTOMATOR, f'new UiSelector().resourceId("{_escape(value)}")'
    raise ValueError(f"Unknown selector type: {selector_type}")


def _escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


def execute_tool_call(driver: Any, name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Run a single tool call on the Appium driver. Returns {"ok": bool, "detail": str}."""
    try:
        if name == "tap":
            # tap_with_fallback cascades through 5 selector variations + a
            # UI-tree substring search before giving up. This handles the
            # very common case where Compose / RN apps have unlabeled
            # elements that GPT vision can see but the agent's first
            # selector guess can't find.
            return tap_with_fallback(driver, args["selector_type"], args["selector_value"])

        if name == "tap_coordinates":
            x, y = int(args["x"]), int(args["y"])
            driver.execute_script("mobile: clickGesture", {"x": x, "y": y})
            return {"ok": True, "detail": f"tapped at ({x},{y})"}

        if name == "type_text":
            text = args["text"]
            driver.execute_script("mobile: type", {"text": text})
            if args.get("submit"):
                driver.press_keycode(66)  # Enter
            return {"ok": True, "detail": f"typed {text!r}"}

        if name == "swipe":
            size = driver.get_window_size()
            w, h = size["width"], size["height"]
            dir_ = args["direction"]
            if dir_ == "up":
                start = (w // 2, int(h * 0.75))
                end = (w // 2, int(h * 0.25))
            elif dir_ == "down":
                start = (w // 2, int(h * 0.25))
                end = (w // 2, int(h * 0.75))
            elif dir_ == "left":
                start = (int(w * 0.85), h // 2)
                end = (int(w * 0.15), h // 2)
            else:  # right
                start = (int(w * 0.15), h // 2)
                end = (int(w * 0.85), h // 2)
            driver.swipe(start[0], start[1], end[0], end[1], 500)
            return {"ok": True, "detail": f"swiped {dir_}"}

        if name == "press_back":
            driver.press_keycode(4)
            return {"ok": True, "detail": "pressed back"}

        if name == "open_url":
            url = args["url"]
            driver.get(url)
            return {"ok": True, "detail": f"opened {url}"}

        if name == "wait":
            time.sleep(float(args["seconds"]))
            return {"ok": True, "detail": f"waited {args['seconds']}s"}

        if name == "report_done":
            return {
                "ok": True,
                "detail": args.get("summary", ""),
                "done": True,
                "passed": bool(args.get("passed", False)),
            }

        return {"ok": False, "detail": f"unknown tool {name}"}
    except Exception as exc:
        logger.exception("tool %s failed", name)
        return {"ok": False, "detail": f"{type(exc).__name__}: {exc}"}


async def execute_tool_call_async(driver: Any, name: str, args: dict[str, Any]) -> dict[str, Any]:
    return await asyncio.to_thread(execute_tool_call, driver, name, args)


# ─── UI-tree extraction + cascading tap fallback ─────────────────────
# Cars24's Seller app (and most Compose / React-Native apps) doesn't
# expose clean accessibility labels — GPT-4o vision sees "Search" on the
# screen, but the actual Android element has no `text` and no
# `content-desc`, so `tap(text="Search")` raises NoSuchElement. Two fixes:
#
#   1. extract_ui_tree(driver) → compact summary of every clickable /
#      editable element with its real selectors + center coordinates,
#      so the agent picks something it can actually find.
#   2. tap_with_fallback(driver, ...) → if the requested selector misses,
#      we try partial_text → content_desc → resource_id-contains →
#      center-of-bounds tap, all transparently to the agent.

_BOUNDS_RE = re.compile(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]")


def _parse_bounds(s: str) -> tuple[int, int, int, int] | None:
    m = _BOUNDS_RE.match(s or "")
    if not m:
        return None
    return tuple(int(g) for g in m.groups())  # type: ignore[return-value]


def extract_ui_tree(driver: Any, max_elements: int = 50) -> list[dict[str, Any]]:
    """Return a compact list of interactive elements visible on screen.

    Each entry:
        { idx, kind, text, content_desc, resource_id, class, bounds, cx, cy,
          clickable, focusable, editable }

    Keeps the message size bounded — only the most useful tappable / editable
    nodes (filtered + capped at `max_elements`). Bounds come straight from
    UiAutomator's XML; `cx`/`cy` is the precomputed center so the agent can
    fall through to `tap_coordinates` cleanly.
    """
    try:
        xml = driver.page_source
    except Exception:
        return []
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return []

    out: list[dict[str, Any]] = []
    for node in root.iter():
        attrs = node.attrib
        clickable = attrs.get("clickable") == "true"
        focusable = attrs.get("focusable") == "true"
        editable = attrs.get("class", "").endswith("EditText")
        long_clickable = attrs.get("long-clickable") == "true"
        if not (clickable or editable or focusable or long_clickable):
            continue
        bounds = _parse_bounds(attrs.get("bounds", ""))
        if not bounds:
            continue
        x1, y1, x2, y2 = bounds
        # Skip zero-size or off-screen elements
        if x2 <= x1 or y2 <= y1:
            continue
        text = (attrs.get("text") or "").strip()
        cd = (attrs.get("content-desc") or "").strip()
        rid = (attrs.get("resource-id") or "").strip()
        # Skip elements with no identifying text AND no resource-id — they're
        # usually decorative wrappers that the agent shouldn't target.
        if not (text or cd or rid):
            # but still keep EditText since the user may need to type into it
            if not editable:
                continue
        out.append({
            "idx": len(out),
            "kind": "edit" if editable else ("btn" if clickable else "focus"),
            "text": text,
            "content_desc": cd,
            "resource_id": rid,
            "class": attrs.get("class", "").rsplit(".", 1)[-1],
            "bounds": [x1, y1, x2, y2],
            "cx": (x1 + x2) // 2,
            "cy": (y1 + y2) // 2,
        })
        if len(out) >= max_elements:
            break
    return out


def format_ui_tree_for_prompt(tree: list[dict[str, Any]]) -> str:
    """Render the compact element list as a token-efficient prompt block.

    Each row is one line so the LLM can scan + reference by idx if needed.
    """
    if not tree:
        return "(no interactive elements detected — try swiping or waiting)"
    rows = []
    for e in tree:
        parts = [f"#{e['idx']:02d}", f"[{e['kind']}]", e["class"]]
        if e["text"]:
            parts.append(f'text="{e["text"][:48]}"')
        if e["content_desc"]:
            parts.append(f'desc="{e["content_desc"][:48]}"')
        if e["resource_id"]:
            short_rid = e["resource_id"].rsplit("/", 1)[-1]
            parts.append(f"id={short_rid}")
        parts.append(f"@({e['cx']},{e['cy']})")
        rows.append(" ".join(parts))
    return "\n".join(rows)


def tap_with_fallback(driver: Any, selector_type: str, selector_value: str) -> dict[str, Any]:
    """Try the requested selector, then cascade through fallbacks before failing.

    Order:
      1. exact text                → text("X")
      2. partial text              → textContains("X")
      3. content_desc exact        → description("X")
      4. content_desc partial      → descriptionContains("X")
      5. resource_id contains      → resourceIdMatches(".*X.*")
      6. tap center of best UI-tree match (substring on text/desc/id)
    """
    attempts: list[tuple[str, str, str]] = []
    sv = selector_value.strip()

    if selector_type == "text":
        attempts = [
            ("uia", f'new UiSelector().text("{_escape(sv)}")',           f"text={sv!r}"),
            ("uia", f'new UiSelector().textContains("{_escape(sv)}")',   f"partial_text={sv!r}"),
            ("uia", f'new UiSelector().description("{_escape(sv)}")',     f"content_desc={sv!r}"),
            ("uia", f'new UiSelector().descriptionContains("{_escape(sv)}")', f"partial_desc={sv!r}"),
        ]
    elif selector_type == "partial_text":
        attempts = [
            ("uia", f'new UiSelector().textContains("{_escape(sv)}")',   f"partial_text={sv!r}"),
            ("uia", f'new UiSelector().descriptionContains("{_escape(sv)}")', f"partial_desc={sv!r}"),
        ]
    elif selector_type == "content_desc":
        attempts = [
            ("uia", f'new UiSelector().description("{_escape(sv)}")',     f"content_desc={sv!r}"),
            ("uia", f'new UiSelector().descriptionContains("{_escape(sv)}")', f"partial_desc={sv!r}"),
            ("uia", f'new UiSelector().textContains("{_escape(sv)}")',   f"partial_text={sv!r}"),
        ]
    elif selector_type == "resource_id":
        attempts = [
            ("uia", f'new UiSelector().resourceId("{_escape(sv)}")',     f"resource_id={sv!r}"),
            ("uia", f'new UiSelector().resourceIdMatches(".*{_escape(sv)}.*")', f"resource_id~{sv!r}"),
        ]

    for _, sel, label in attempts:
        try:
            elem = driver.find_element(AppiumBy.ANDROID_UIAUTOMATOR, sel)
            elem.click()
            return {"ok": True, "detail": f"tapped {label}"}
        except Exception:
            continue

    # Cascade 6 — search the UI tree for a substring match and tap its center
    try:
        tree = extract_ui_tree(driver, max_elements=80)
        sv_low = sv.lower()
        for e in tree:
            blob = " ".join([e["text"], e["content_desc"], e["resource_id"]]).lower()
            if sv_low and sv_low in blob:
                driver.execute_script("mobile: clickGesture", {"x": e["cx"], "y": e["cy"]})
                return {"ok": True, "detail": f"tapped via UI-tree substring match @({e['cx']},{e['cy']}) ({e['class']})"}
    except Exception:
        pass

    return {"ok": False, "detail": f"no element matched {selector_type}={selector_value!r} after 5 fallback strategies"}

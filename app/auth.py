"""Per-project auth-state capture using Playwright.

Flow:
  1. POST /api/projects/{id}/auth/capture → opens a headed Chromium pointed
     at the project's build URL. Returns a session_id and keeps the browser
     alive in memory. User logs into the site themselves (handles OTP, MFA,
     whatever).
  2. POST /api/projects/{id}/auth/save/{session_id} → calls
     `context.storage_state()`, persists the JSON onto the project row,
     closes the browser.
  3. POST /api/projects/{id}/auth/cancel/{session_id} → closes without saving.

Captured state is then applied by `runner.py` to every test session via
`browser_use.BrowserProfile(storage_state=...)`. The agent never sees a login
screen.
"""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass, field
from typing import Any

from playwright.async_api import (
    BrowserContext,
    Playwright,
    async_playwright,
)

from .config import logger


@dataclass
class CaptureSession:
    id: str
    project_id: str
    url: str
    playwright: Playwright
    browser: Any
    context: BrowserContext
    created_at: float = field(default_factory=lambda: asyncio.get_event_loop().time())


CAPTURE_SESSIONS: dict[str, CaptureSession] = {}


async def start_capture(project_id: str, url: str) -> CaptureSession:
    """Launch a headed Chromium that the user can log into. Returns session id."""
    pw = await async_playwright().start()
    # Use the user's system Chrome (channel="chrome") so they get the full
    # familiar browser UI for login. Falls back to bundled Chromium if Chrome
    # isn't available.
    try:
        browser = await pw.chromium.launch(headless=False, channel="chrome")
    except Exception:
        browser = await pw.chromium.launch(headless=False)
    context = await browser.new_context()
    page = await context.new_page()
    try:
        await page.goto(url, wait_until="domcontentloaded", timeout=30000)
    except Exception as exc:
        logger.warning("auth capture: navigation to %s failed: %s", url, exc)

    session_id = uuid.uuid4().hex[:12]
    session = CaptureSession(
        id=session_id,
        project_id=project_id,
        url=url,
        playwright=pw,
        browser=browser,
        context=context,
    )
    CAPTURE_SESSIONS[session_id] = session
    logger.info("auth capture started: session=%s project=%s url=%s", session_id, project_id, url)
    return session


async def finish_capture(session_id: str) -> dict[str, Any] | None:
    """Extract storage_state, close the browser, remove from in-memory map."""
    session = CAPTURE_SESSIONS.get(session_id)
    if not session:
        return None
    try:
        state = await session.context.storage_state()
        cookie_count = len(state.get("cookies", []))
        origin_count = len(state.get("origins", []))
        logger.info("auth capture saved: session=%s cookies=%d origins=%d",
                    session_id, cookie_count, origin_count)
        return state
    finally:
        await _teardown(session)


async def cancel_capture(session_id: str) -> bool:
    session = CAPTURE_SESSIONS.get(session_id)
    if not session:
        return False
    await _teardown(session)
    logger.info("auth capture cancelled: session=%s", session_id)
    return True


async def _teardown(session: CaptureSession) -> None:
    CAPTURE_SESSIONS.pop(session.id, None)
    try:
        await session.context.close()
    except Exception:
        pass
    try:
        await session.browser.close()
    except Exception:
        pass
    try:
        await session.playwright.stop()
    except Exception:
        pass

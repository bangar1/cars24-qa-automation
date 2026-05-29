from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from typing import Any


@dataclass
class RunState:
    run_id: str
    project_id: str
    queue: asyncio.Queue = field(default_factory=asyncio.Queue)
    events_log: list[dict[str, Any]] = field(default_factory=list)
    task: asyncio.Task | None = None
    status: str = "running"


RUNS: dict[str, RunState] = {}


async def emit(state: RunState, event_type: str, data: dict[str, Any]) -> None:
    entry = {"type": event_type, "data": data}
    state.events_log.append(entry)
    await state.queue.put(entry)


def sse_stream(state: RunState, request_disconnect):
    """Generator factory used by FastAPI routes."""

    async def gen():
        for buffered in state.events_log:
            yield {"event": buffered["type"], "data": json.dumps(buffered["data"])}
        while True:
            if await request_disconnect():
                break
            try:
                event = await asyncio.wait_for(state.queue.get(), timeout=15.0)
            except asyncio.TimeoutError:
                yield {"event": "ping", "data": "{}"}
                continue
            yield {"event": event["type"], "data": json.dumps(event["data"])}
            if event["type"] in ("done", "error"):
                break

    return gen

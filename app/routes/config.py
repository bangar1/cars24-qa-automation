from __future__ import annotations

from fastapi import APIRouter

from ..config import DEFAULT_MODEL, LINEAR_MOCK_MODE, OPENAI_API_KEY
from ..devices import list_devices

router = APIRouter()


@router.get("/api/config")
async def get_config() -> dict:
    return {
        "has_env_key": bool(OPENAI_API_KEY),
        "default_model": DEFAULT_MODEL,
        "devices": list_devices(),
        "linear_mode": "mock" if LINEAR_MOCK_MODE else "real",
    }

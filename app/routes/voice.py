"""Voice input — proxies MediaRecorder audio to ElevenLabs Scribe (STT).

Frontend captures audio via the browser's MediaRecorder API and POSTs the
resulting blob here. We forward it to ElevenLabs' speech-to-text endpoint
and return the transcript so the Home chat can fill it into the prompt.

Returns 503 when ELEVENLABS_API_KEY isn't configured — the frontend treats
that as a signal to fall back to the browser's built-in Web Speech API.
"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, HTTPException, UploadFile, File

from ..config import ELEVENLABS_API_KEY, ELEVENLABS_STT_MODEL, logger

router = APIRouter(tags=["voice"])

ELEVENLABS_STT_URL = "https://api.elevenlabs.io/v1/speech-to-text"


@router.post("/api/voice/transcribe")
async def transcribe(audio: UploadFile = File(...)) -> dict[str, str]:
    """Transcribe a chunk of audio via ElevenLabs Scribe."""
    if not ELEVENLABS_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="ELEVENLABS_API_KEY not configured — frontend should fall back to Web Speech API",
        )

    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(400, "Empty audio payload")

    # Forward to ElevenLabs. The Scribe endpoint accepts most common audio
    # formats — MediaRecorder defaults to audio/webm in Chrome/Firefox, which
    # ElevenLabs handles natively.
    files = {
        "file": (audio.filename or "audio.webm", audio_bytes,
                 audio.content_type or "audio/webm"),
    }
    data = {"model_id": ELEVENLABS_STT_MODEL}

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                ELEVENLABS_STT_URL,
                headers={"xi-api-key": ELEVENLABS_API_KEY},
                files=files,
                data=data,
            )
    except httpx.HTTPError as exc:
        logger.exception("ElevenLabs request failed")
        raise HTTPException(502, f"ElevenLabs request failed: {exc}")

    if resp.status_code >= 400:
        logger.warning("ElevenLabs returned %s: %s", resp.status_code, resp.text[:300])
        raise HTTPException(
            resp.status_code,
            f"ElevenLabs error: {resp.text[:300]}",
        )

    payload = resp.json()
    text = (payload.get("text") or "").strip()
    if not text:
        raise HTTPException(422, "ElevenLabs returned an empty transcript")
    return {
        "text": text,
        "language": payload.get("language_code") or payload.get("language") or "",
    }


@router.get("/api/voice/status")
async def voice_status() -> dict[str, object]:
    """Frontend probe — tells the UI whether to wire up ElevenLabs or fall back."""
    return {
        "enabled": bool(ELEVENLABS_API_KEY),
        "model": ELEVENLABS_STT_MODEL,
        "provider": "elevenlabs" if ELEVENLABS_API_KEY else "browser",
    }

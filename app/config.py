from __future__ import annotations

import logging
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = ROOT / "static"
RUNS_DIR = ROOT / "runs"
DATA_DIR = ROOT / "data"
RUNS_DIR.mkdir(exist_ok=True)
DATA_DIR.mkdir(exist_ok=True)

DB_PATH = DATA_DIR / "app.db"

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
# ElevenLabs Scribe — speech-to-text. When set, the Home mic button posts
# captured audio to /api/voice/transcribe → ElevenLabs → back to the prompt.
# When unset, the frontend falls back to the browser's Web Speech API.
ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY")
ELEVENLABS_STT_MODEL = os.getenv("ELEVENLABS_STT_MODEL", "scribe_v1")
DEFAULT_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o")
# Discovery is one-shot, benefits from gpt-4o quality.
DISCOVERY_MODEL = os.getenv("DISCOVERY_MODEL", DEFAULT_MODEL)
# Executor is per-step (20+ calls per test). Default to gpt-4o for sharper
# vision + selector decisions on tricky native screens — fewer mis-taps =
# fewer wasted steps overall, which usually beats raw model latency.
# Override to gpt-4o-mini via env var if you need raw token throughput.
EXECUTOR_MODEL = os.getenv("EXECUTOR_MODEL", "gpt-4o")
# Native (Appium) tests have stricter latency budgets — emulator wait time
# dominates anyway, so the slight accuracy bump from gpt-4o pays for itself
# in fewer retries.
EXECUTOR_MODEL_NATIVE = os.getenv("EXECUTOR_MODEL_NATIVE", EXECUTOR_MODEL)

# Linear — optional. If LINEAR_API_KEY is set, real tickets are created.
# Otherwise the system runs in mock mode (in-memory ticket numbers + fake URLs).
LINEAR_API_KEY = os.getenv("LINEAR_API_KEY")
LINEAR_TEAM_ID = os.getenv("LINEAR_TEAM_ID")
LINEAR_MOCK_MODE = not (LINEAR_API_KEY and LINEAR_TEAM_ID)

HOST = os.getenv("HOST", "127.0.0.1")
PORT = int(os.getenv("PORT", "8000"))

# Headless browser by default — keeps demos clean (no Chrome window stealing
# focus on top of the user's work). Override with BROWSER_HEADED=1.
BROWSER_HEADLESS = os.getenv("BROWSER_HEADED", "").lower() not in ("1", "true", "yes")

logger = logging.getLogger("cars24_qa")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

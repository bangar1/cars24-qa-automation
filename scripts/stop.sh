#!/usr/bin/env bash
# Stops the backend.

set -u

echo "→ Stopping backend (:8000)…"
lsof -ti :8000 | xargs -r kill -9 2>/dev/null

echo "Done."

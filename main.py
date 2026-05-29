"""Entry point — delegates to app.main.

Run with: uv run uvicorn main:app --reload --port 8000
"""

from app.main import app  # re-export so `uvicorn main:app` works

__all__ = ["app"]


def cli() -> None:
    import uvicorn

    from app.config import HOST, PORT

    uvicorn.run("app.main:app", host=HOST, port=PORT, reload=False)


if __name__ == "__main__":
    cli()

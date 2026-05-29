from __future__ import annotations

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import db
from .config import OPENAI_API_KEY, RUNS_DIR, STATIC_DIR, logger
from .routes import auth as auth_routes
from .routes import bugs as bug_routes
from .routes import command as command_routes
from .routes import config as config_routes
from .routes import critique as critique_routes
from .routes import jobs as job_routes
from .routes import projects as project_routes
from .routes import runs as run_routes
from .routes import stats as stats_routes
from .routes import tests as test_routes
from .routes import voice as voice_routes


def create_app() -> FastAPI:
    db.init_db()

    if OPENAI_API_KEY:
        logger.info("OPENAI_API_KEY loaded from environment (…%s)", OPENAI_API_KEY[-4:])
    else:
        logger.warning("OPENAI_API_KEY not set — discovery and runs will fail until you fix .env")

    app = FastAPI(title="Cars24 QA Automation", version="0.2.0")

    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
    app.mount("/runs", StaticFiles(directory=str(RUNS_DIR)), name="runs")
    app.mount("/mock-cars24", StaticFiles(directory=str(STATIC_DIR / "mock-cars24"), html=True), name="mock-cars24")
    app.mount("/mock-carinfo", StaticFiles(directory=str(STATIC_DIR / "mock-carinfo"), html=True), name="mock-carinfo")
    app.mount("/mock-team-bhp", StaticFiles(directory=str(STATIC_DIR / "mock-team-bhp"), html=True), name="mock-team-bhp")

    app.include_router(config_routes.router)
    app.include_router(project_routes.router)
    app.include_router(test_routes.router)
    app.include_router(run_routes.router)
    app.include_router(auth_routes.router)
    app.include_router(stats_routes.router)
    app.include_router(command_routes.router)
    app.include_router(critique_routes.router)
    app.include_router(job_routes.router)
    app.include_router(voice_routes.router)
    app.include_router(bug_routes.router)

    @app.get("/", include_in_schema=False)
    async def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    @app.get("/health", include_in_schema=False)
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()

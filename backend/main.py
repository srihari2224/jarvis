import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend import ragpipeline  # noqa: F401  (loads RAG PIPELINE/.env before anything else)
from backend.api.routes_ask import router as ask_router
from backend.api.routes_compare import router as compare_router
from backend.api.routes_health import router as health_router
from backend.api.routes_papers import router as papers_router
from backend.api.routes_sources import router as sources_router
from backend.api.routes_synthesis import router as synthesis_router
from backend.errors import ResearchIQError
from backend.figures import router as figures_router
from backend.logging_conf import configure_logging

configure_logging()
logger = logging.getLogger(__name__)


REQUIRED_ENV_VARS = (
    "NEON_DATABASE_URL",
    "GROQ_API_KEY",
    "GROQ_MODEL",
    "EMBEDDING_API_URL",
    "EMBEDDING_MODEL",
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup must not hard-crash the process: a missing env var or a
    transient DB failure used to raise here, which exits uvicorn and puts
    the service in a restart loop serving 502s with the cause buried in
    logs. Instead, log the problem plainly and let the app boot so
    /api/health answers and reports what is wrong.
    """
    missing = [name for name in REQUIRED_ENV_VARS if not os.environ.get(name)]
    if missing:
        logger.error(
            "Missing required environment variable(s): %s. Set them in the "
            "deployment environment; API calls needing them will fail.",
            ", ".join(missing),
        )
        app.state.startup_error = f"Missing environment variables: {', '.join(missing)}"
    else:
        try:
            from db_schema import init_schema  # RAG PIPELINE/ingestion module, flat import

            init_schema()
            app.state.startup_error = None
        except Exception as exc:  # noqa: BLE001 — must not take the process down
            logger.exception("Database schema initialisation failed")
            app.state.startup_error = f"{type(exc).__name__}: {exc}"
    yield


app = FastAPI(title="ResearchIQ API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router, prefix="/api")
app.include_router(papers_router, prefix="/api")
app.include_router(sources_router, prefix="/api")
app.include_router(ask_router, prefix="/api")
app.include_router(compare_router, prefix="/api")
app.include_router(synthesis_router, prefix="/api")
app.include_router(figures_router, prefix="/api")


@app.exception_handler(ResearchIQError)
async def researchiq_error_handler(request: Request, exc: ResearchIQError) -> JSONResponse:
    return JSONResponse(status_code=exc.http_status, content={"detail": exc.message})

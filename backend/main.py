import logging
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    from db_schema import init_schema  # RAG PIPELINE/ingestion module, flat import

    init_schema()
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

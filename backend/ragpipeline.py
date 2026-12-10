"""The one place that wires this FastAPI app to the RAG PIPELINE code.

RAG PIPELINE/{ingestion,retrieval,agent} are flat, non-package modules
(see RAG PIPELINE/agent/build.py, which does the same sys.path trick to
import retrieval/tool.py and ingestion/embed.py). Importing them here once,
at module load time, keeps the path hack in a single file instead of
scattered across every route module.
"""
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAG_PIPELINE_DIR = PROJECT_ROOT / "RAG PIPELINE"

for sub in ("ingestion", "retrieval", "agent"):
    path = str(RAG_PIPELINE_DIR / sub)
    if path not in sys.path:
        sys.path.insert(0, path)

from dotenv import load_dotenv  # noqa: E402

load_dotenv(RAG_PIPELINE_DIR / ".env")

# Re-exported so route modules import everything from one place.
from parse_pdf import parse_pdf  # noqa: E402,F401
from upload_images import upload_document_images  # noqa: E402,F401
from chunk import chunk_document  # noqa: E402,F401
from enrich import enrich_all  # noqa: E402,F401
from embed import embed_all, embed_text  # noqa: E402,F401
from store import store  # noqa: E402,F401
from retriever import retrieve  # noqa: E402,F401

# The Deep Agent is no longer on any request path: /api/ask does direct
# hybrid retrieval + one LLM call (gpt-oss-120b leaked chain-of-thought
# into tool-call slots, which Groq rejects with output_parse_failed).
# Imported optionally so deployments need not install deepagents/langchain
# /langgraph just to boot. RAG PIPELINE/agent/ is kept intact.
try:
    from build import build_agent  # noqa: E402,F401
except ImportError:  # pragma: no cover - optional dependency
    build_agent = None

IMAGE_OUTPUT_DIR = PROJECT_ROOT / "data_sources" / "output" / "images"

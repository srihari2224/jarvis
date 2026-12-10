"""Plain psycopg access to the same Neon DB RAG PIPELINE writes to.

Sync psycopg (same driver/connection style as retriever.py and store.py),
run off the event loop via run_in_threadpool so route handlers stay async
without needing a second, async DB stack.
"""
import os

import psycopg
from fastapi.concurrency import run_in_threadpool
from pgvector.psycopg import register_vector

from backend import ragpipeline  # noqa: F401  (ensures RAG PIPELINE/.env is loaded first)


def _connect():
    conn = psycopg.connect(os.environ["NEON_DATABASE_URL"].strip())
    register_vector(conn)
    return conn


def _run(fn, *args, **kwargs):
    with _connect() as conn:
        with conn.cursor() as cur:
            result = fn(cur, *args, **kwargs)
        conn.commit()
    return result


async def run_db(fn, *args, **kwargs):
    """Runs fn(cursor, *args, **kwargs) in a worker thread, commits, returns fn's result."""
    return await run_in_threadpool(_run, fn, *args, **kwargs)

"""
Step 5 — generate a 1024-dim embedding for every Chunk's embed_text.
Also exposes embed_text() as the shared helper the retrieval tool will
call on a raw query/sub-question string — same endpoint, same model,
so query and chunk vectors land in the same embedding space.

Endpoint: Ollama at EMBEDDING_API_URL, model EMBEDDING_MODEL.
Uses the /api/embed shape (POST {model, input}, returns {embeddings: [[...]]}).
"""

import os

import requests

from schema import Chunk


def embed_text(text: str, url: str, model: str, timeout: float = 30.0) -> list[float]:
    r = requests.post(
        url,
        json={"model": model, "input": text},
        timeout=timeout,
    )
    r.raise_for_status()
    return r.json()["embeddings"][0]


def embed_chunk(chunk: Chunk, url: str, model: str, timeout: float = 30.0) -> Chunk:
    chunk.embedding = embed_text(chunk.embed_text, url, model, timeout)
    return chunk


def embed_all(chunks: list[Chunk]) -> list[Chunk]:
    url = os.environ["EMBEDDING_API_URL"]
    model = os.environ["EMBEDDING_MODEL"]
    for i, chunk in enumerate(chunks, start=1):
        try:
            embed_chunk(chunk, url, model)
        except Exception as exc:
            print(f"  embed {i}/{len(chunks)} FAILED: {type(exc).__name__}: {exc}")
    return chunks

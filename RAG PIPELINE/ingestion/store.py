"""
Step 6 (write) — upsert one SourceDocument + its Chunks into Neon.

- `documents` row: one per source file.
- `chunks` rows: one per Chunk, with embedding written straight into the
  vector(1024) column. Descriptive fields (content_type, page_number,
  section_heading, image_paths) are packed into the metadata jsonb
  column, per the plan.
"""

import json
import os
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from pgvector.psycopg import register_vector
from psycopg.types.json import Json

from schema import Chunk, SourceDocument

load_dotenv(Path(__file__).parent.parent / ".env")


def _connect():
    conn = psycopg.connect(os.environ["NEON_DATABASE_URL"].strip())
    register_vector(conn)
    return conn


def store(doc: SourceDocument, chunks: list[Chunk]) -> tuple[int, int]:
    with _connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO documents (document_id, source_path, file_type, title, parser_used)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (document_id) DO UPDATE SET
                    source_path = EXCLUDED.source_path,
                    file_type   = EXCLUDED.file_type,
                    title       = EXCLUDED.title,
                    parser_used = EXCLUDED.parser_used
                """,
                (
                    doc.document_id,
                    doc.source_path,
                    doc.file_type,
                    doc.title,
                    doc.parser_used,
                ),
            )

            inserted = 0
            for chunk in chunks:
                metadata = {
                    "content_type": chunk.content_type,
                    "page_number": chunk.page_number,
                    "slide_number": chunk.slide_number,
                    "sheet_name": chunk.sheet_name,
                    "section_heading": chunk.section_heading,
                    "image_paths": chunk.image_paths,
                }
                cur.execute(
                    """
                    INSERT INTO chunks (
                        chunk_id, document_id, chunk_text, embed_text,
                        embedding, summary, keywords, hypothetical_questions,
                        category, metadata
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (chunk_id) DO NOTHING
                    """,
                    (
                        chunk.chunk_id,
                        chunk.document_id,
                        chunk.chunk_text,
                        chunk.embed_text,
                        chunk.embedding,
                        chunk.summary,
                        chunk.keywords or None,
                        chunk.hypothetical_questions or None,
                        chunk.category,
                        Json(metadata),
                    ),
                )
                inserted += cur.rowcount
        conn.commit()

    return 1, inserted

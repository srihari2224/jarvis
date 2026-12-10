"""
After Step 6 — read a document's stored chunks back out of Neon and
write them to a JSON file for inspection. Shows the exact shape that
landed: chunk_id, document_id, text fields, embedding (truncated for
readability), and the `metadata` jsonb column.

Usage: python dump_db_rows.py <document_id>
"""

import json
import os
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")


def dump(document_id: str, output_path: Path, embedding_preview: int = 5) -> int:
    with psycopg.connect(os.environ["NEON_DATABASE_URL"].strip()) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT chunk_id, document_id, chunk_text, embed_text,
                       embedding::text, summary, keywords,
                       hypothetical_questions, category, metadata
                FROM chunks
                WHERE document_id = %s
                ORDER BY (metadata->>'page_number')::int NULLS LAST,
                         (metadata->>'slide_number')::int NULLS LAST,
                         chunk_id
                """,
                (document_id,),
            )
            rows = cur.fetchall()

    out = []
    for r in rows:
        vec_text = r[4]
        if vec_text is None:
            vec_preview = None
            vec_dims = 0
        else:
            # pgvector returns the vector as '[0.1,0.2,...]' text.
            values = [float(x) for x in vec_text.strip("[]").split(",") if x]
            vec_dims = len(values)
            vec_preview = values[:embedding_preview]
        out.append({
            "chunk_id": r[0],
            "document_id": r[1],
            "chunk_text": r[2],
            "embed_text": r[3],
            "embedding_dims": vec_dims,
            "embedding_preview": vec_preview,
            "summary": r[5],
            "keywords": r[6],
            "hypothetical_questions": r[7],
            "category": r[8],
            "metadata": r[9],
        })

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(out, indent=2, ensure_ascii=False, default=str),
        encoding="utf-8",
    )
    return len(out)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python dump_db_rows.py <document_id>")
        sys.exit(1)
    document_id = sys.argv[1]
    project_root = Path(__file__).parent.parent.parent
    output_path = (
        project_root / "data_sources" / "output" / f"{document_id}__db_rows.json"
    )
    n = dump(document_id, output_path)
    print(f"wrote {n} rows -> {output_path}")

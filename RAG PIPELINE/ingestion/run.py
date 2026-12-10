"""
End-to-end driver — one PDF path in, all six steps executed, writes
three artifacts to disk for inspection and rows to Neon.

Artifacts written to `data_sources/output/` at the project root:
- <doc_id>__parsed.json      Step 1 output (the SourceDocument).
- <doc_id>__chunks.json      Step 3 output (chunk list with metadata
                             and embed_text but no embeddings yet).
- <doc_id>__enriched.json    Step 4 output (adds summary/keywords/
                             hypothetical_questions/category).

Rows land in Neon (documents + chunks) after Step 6.
"""

import json
import sys
from pathlib import Path

import dns_workaround  # noqa: F401  — must patch socket before network imports
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")

from chunk import chunk_document  # noqa: E402
from embed import embed_all  # noqa: E402
from enrich import enrich_all  # noqa: E402
from parse_pdf import parse_pdf  # noqa: E402
from store import store  # noqa: E402
from upload_images import upload_document_images  # noqa: E402


def _dump(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(data, indent=2, ensure_ascii=False, default=str),
        encoding="utf-8",
    )


PROJECT_ROOT = Path(__file__).parent.parent.parent


def run(pdf_path: str) -> None:
    output_dir = PROJECT_ROOT / "data_sources" / "output"
    image_dir = output_dir / "images"

    print(f"[1/6] parsing: {pdf_path}")
    doc = parse_pdf(pdf_path, image_dir)
    print(f"      document_id={doc.document_id}  sections={len(doc.sections)}")
    _dump(output_dir / f"{doc.document_id}__parsed.json", doc.model_dump())

    print("[2/6] uploading images to Neon Object Storage")
    uploaded = upload_document_images(doc)
    print(f"      uploaded={uploaded}")

    print("[3/6] chunking the JSON")
    chunks = chunk_document(doc)
    print(f"      chunks={len(chunks)}")
    _dump(
        output_dir / f"{doc.document_id}__chunks.json",
        [c.model_dump() for c in chunks],
    )

    print(f"[4/6] enriching {len(chunks)} chunks via Groq gpt-oss-120b")
    enrich_all(chunks)
    _dump(
        output_dir / f"{doc.document_id}__enriched.json",
        [c.model_dump(exclude={"embedding"}) for c in chunks],
    )

    print(f"[5/6] embedding {len(chunks)} chunks via Ollama voyage-4-nano")
    embed_all(chunks)

    print("[6/6] storing in Neon (documents + chunks)")
    docs_written, chunks_written = store(doc, chunks)
    print(f"      documents={docs_written}  chunks={chunks_written}")
    print(f"done. document_id={doc.document_id}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Usage: python run.py <pdf_path>")
        sys.exit(1)
    run(sys.argv[1])

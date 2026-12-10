"""
Step 3 — turn a SourceDocument (JSON) into a list of Chunks.

Strategy per the plan (operates on JSON only, never the original file):

- Prose paragraphs:  accumulated in reading order up to TARGET_CHARS,
                     then flushed as one "prose" chunk. Page boundary
                     always flushes. Section heading (when parsers
                     populate it) also flushes.
- Table:             one chunk per table, header row + body rows in TSV
                     form. Never split mid-row.
- Image:             NOT its own chunk. Its S3 path is queued and
                     attached to the `image_paths` of the next chunk
                     flushed (the chunk that follows the image in
                     reading order). If no chunk follows on the same
                     page, it attaches to the last chunk before page
                     flush so no image gets dropped.

Produces a list of Chunk objects with chunk_text + embed_text filled
and metadata set. summary/keywords/hypothetical_questions/category and
embedding are left None for later steps.
"""

import re
import uuid
from collections import Counter

from schema import (
    Chunk,
    ImageItem,
    ParagraphItem,
    Section,
    SourceDocument,
    TableItem,
)

TARGET_CHARS = 1200
MIN_CHARS = 100
MIN_LETTER_RATIO = 0.3


def chunk_document(doc: SourceDocument) -> list[Chunk]:
    header_footer_texts = _detect_recurring_headers_footers(doc)
    chunks: list[Chunk] = []

    for section in doc.sections:
        _chunk_section(doc, section, chunks, header_footer_texts)

    return _clean_chunks(chunks)


def _detect_recurring_headers_footers(doc: SourceDocument) -> set[str]:
    """
    Running headers/footers are short paragraphs that repeat across pages
    with only the page number varying. Detect by normalizing (strip
    trailing digits / separators) and counting occurrences.
    """
    num_pages = len(doc.sections)
    if num_pages < 3:
        return set()

    counts: Counter = Counter()
    for section in doc.sections:
        for item in section.content:
            if not isinstance(item, ParagraphItem):
                continue
            if len(item.text) > 80:
                continue
            norm = _normalize_header_match(item.text)
            if norm:
                counts[norm] += 1

    threshold = max(3, num_pages // 5)
    return {norm for norm, n in counts.items() if n >= threshold}


def _normalize_header_match(text: str) -> str:
    s = text.strip().lower()
    s = re.sub(r"[\d\|\s\-–—]+$", "", s)
    s = re.sub(r"^[\d\|\s\-–—]+", "", s)
    return s.strip()


def _chunk_section(
    doc: SourceDocument,
    section: Section,
    chunks: list[Chunk],
    header_footer_texts: set[str],
) -> None:
    buffer: list[str] = []
    pending_image_paths: list[str] = []

    def flush_prose() -> None:
        nonlocal pending_image_paths
        if not buffer:
            return
        text = "\n\n".join(buffer).strip()
        buffer.clear()
        if not text:
            return
        chunks.append(
            _build_chunk(
                doc=doc,
                section=section,
                content_type="prose",
                chunk_text=text,
                image_paths=pending_image_paths,
            )
        )
        pending_image_paths = []

    def emit_table(item: TableItem) -> None:
        nonlocal pending_image_paths
        flush_prose()
        text = _table_to_text(item)
        chunks.append(
            _build_chunk(
                doc=doc,
                section=section,
                content_type="table",
                chunk_text=text,
                image_paths=pending_image_paths,
            )
        )
        pending_image_paths = []

    for item in section.content:
        if isinstance(item, ParagraphItem):
            if _normalize_header_match(item.text) in header_footer_texts:
                continue
            buffer.append(item.text)
            if sum(len(p) for p in buffer) >= TARGET_CHARS:
                flush_prose()
        elif isinstance(item, TableItem):
            emit_table(item)
        elif isinstance(item, ImageItem):
            pending_image_paths.append(item.image_path)

    flush_prose()
    if pending_image_paths and chunks and chunks[-1].page_number == section.page_number:
        chunks[-1].image_paths.extend(pending_image_paths)


def _clean_chunks(chunks: list[Chunk]) -> list[Chunk]:
    """
    Two post-process passes:
    1. Drop pure-symbol noise (letter ratio below threshold) — never
       applies to tables, their text shape is naturally skewed.
    2. Merge small prose chunks (< MIN_CHARS) into the previous prose
       chunk on the same page. Tables are never merged.
    """
    kept: list[Chunk] = []
    for c in chunks:
        if c.content_type == "table":
            kept.append(c)
            continue
        if _letter_ratio(c.chunk_text) < MIN_LETTER_RATIO:
            continue
        kept.append(c)

    merged: list[Chunk] = []
    for c in kept:
        if (
            merged
            and c.content_type == "prose"
            and len(c.chunk_text) < MIN_CHARS
            and merged[-1].content_type == "prose"
            and merged[-1].page_number == c.page_number
        ):
            prev = merged[-1]
            prev.chunk_text = prev.chunk_text + "\n\n" + c.chunk_text
            prev.embed_text = prev.embed_text + "\n\n" + c.chunk_text
            for p in c.image_paths:
                if p not in prev.image_paths:
                    prev.image_paths.append(p)
        else:
            merged.append(c)

    return merged


def _letter_ratio(text: str) -> float:
    if not text:
        return 0.0
    letters = sum(1 for ch in text if ch.isalpha())
    return letters / len(text)


def _build_chunk(
    doc: SourceDocument,
    section: Section,
    content_type: str,
    chunk_text: str,
    image_paths: list[str],
) -> Chunk:
    embed_text = _embed_prefix(doc, section) + chunk_text
    return Chunk(
        chunk_id=f"chunk_{uuid.uuid4().hex[:12]}",
        document_id=doc.document_id,
        chunk_text=chunk_text,
        embed_text=embed_text,
        content_type=content_type,
        page_number=section.page_number,
        slide_number=section.slide_number,
        sheet_name=section.sheet_name,
        section_heading=section.heading,
        image_paths=list(image_paths),
    )


def _embed_prefix(doc: SourceDocument, section: Section) -> str:
    parts = []
    if doc.title:
        parts.append(f"Document: {doc.title}")
    if section.heading:
        parts.append(f"Section: {section.heading}")
    if section.page_number is not None:
        parts.append(f"Page: {section.page_number}")
    if section.slide_number is not None:
        parts.append(f"Slide: {section.slide_number}")
    if section.sheet_name:
        parts.append(f"Sheet: {section.sheet_name}")
    return (" > ".join(parts) + "\n\n") if parts else ""


def _table_to_text(item: TableItem) -> str:
    header = "\t".join(item.header_row)
    body = "\n".join("\t".join(row) for row in item.rows)
    return f"{header}\n{body}" if body else header

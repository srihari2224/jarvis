"""
Step 1 (digital PDF) — parse a text-layer PDF into the common
SourceDocument schema using pdfplumber.

Reading order is preserved per page: paragraphs, tables, and images are
sorted by their top-y coordinate before being appended to a Section's
content list. One Section per page.

Does not handle scanned (image-only) PDFs — raises ScannedPDFError so
the driver can route them to parse_scanned_pdf.py instead.

Images are cropped out of the page as PNGs into `image_dir` (local
staging). Uploading them to S3 and rewriting `image_path` is Step 2
(upload_images.py), a separate file.
"""

import uuid
from pathlib import Path

import pdfplumber

from schema import (
    ImageItem,
    ParagraphItem,
    Section,
    SourceDocument,
    TableItem,
)


class ScannedPDFError(Exception):
    """Raised when a PDF has no text layer anywhere."""


def parse_pdf(pdf_path: str | Path, image_dir: str | Path) -> SourceDocument:
    pdf_path = Path(pdf_path)
    image_dir = Path(image_dir)
    image_dir.mkdir(parents=True, exist_ok=True)

    document_id = f"doc_{uuid.uuid4().hex[:12]}"
    sections: list[Section] = []
    total_chars = 0

    with pdfplumber.open(pdf_path) as pdf:
        title = _extract_title(pdf) or pdf_path.stem

        for page_index, page in enumerate(pdf.pages, start=1):
            total_chars += len(page.chars)
            content = _extract_page_content(
                page, page_index, document_id, image_dir
            )
            sections.append(Section(page_number=page_index, content=content))

    if total_chars == 0:
        raise ScannedPDFError(
            f"{pdf_path} has no text layer — route to parse_scanned_pdf.py"
        )

    return SourceDocument(
        document_id=document_id,
        source_path=str(pdf_path),
        file_type="pdf",
        title=title,
        parser_used="pdfplumber",
        sections=sections,
    )


def _extract_title(pdf) -> str | None:
    meta_title = (pdf.metadata or {}).get("Title")
    if meta_title and meta_title.strip():
        return meta_title.strip()
    return None


def _extract_page_content(page, page_index, document_id, image_dir):
    tables = page.find_tables()
    table_bboxes = [t.bbox for t in tables]

    items: list[tuple[float, object]] = []

    for table in tables:
        rows = table.extract()
        if not rows or not any(any(cell for cell in row) for row in rows):
            continue
        header_row = [str(c or "") for c in rows[0]]
        body_rows = [[str(c or "") for c in row] for row in rows[1:]]
        items.append(
            (table.bbox[1], TableItem(header_row=header_row, rows=body_rows))
        )

    for img_index, img in enumerate(page.images, start=1):
        image_item = _save_image(
            page, img, page_index, img_index, document_id, image_dir
        )
        if image_item is not None:
            items.append((float(img["top"]), image_item))

    for top, text in _paragraphs_outside(page, table_bboxes):
        items.append((top, ParagraphItem(text=text)))

    items.sort(key=lambda pair: pair[0])
    return [item for _, item in items]


def _save_image(page, img, page_index, img_index, document_id, image_dir):
    bbox = (img["x0"], img["top"], img["x1"], img["bottom"])
    try:
        cropped = page.crop(bbox).to_image(resolution=150)
    except Exception:
        return None

    image_id = f"img_{page_index:04d}_{img_index:02d}"
    out_path = image_dir / f"{document_id}_page{page_index}_img{img_index}.png"
    cropped.save(out_path, format="PNG")

    return ImageItem(image_id=image_id, image_path=str(out_path))


def _paragraphs_outside(page, table_bboxes):
    def inside_any_table(char) -> bool:
        for (x0, top, x1, bottom) in table_bboxes:
            if (char["x0"] >= x0 and char["x1"] <= x1
                    and char["top"] >= top and char["bottom"] <= bottom):
                return True
        return False

    kept = [c for c in page.chars if not inside_any_table(c)]
    if not kept:
        return []

    lines: dict[int, list] = {}
    for c in kept:
        lines.setdefault(round(c["top"]), []).append(c)

    line_entries: list[tuple[float, str]] = []
    for top in sorted(lines):
        chars = sorted(lines[top], key=lambda c: c["x0"])
        text = "".join(c["text"] for c in chars).strip()
        if text:
            line_entries.append((float(top), text))

    if not line_entries:
        return []

    paragraphs: list[tuple[float, str]] = []
    para_top, para_text = line_entries[0]
    prev_top = para_top
    for top, text in line_entries[1:]:
        if top - prev_top < 18:
            para_text += " " + text
        else:
            paragraphs.append((para_top, para_text))
            para_top, para_text = top, text
        prev_top = top
    paragraphs.append((para_top, para_text))

    return paragraphs


if __name__ == "__main__":
    import json
    import sys

    if len(sys.argv) != 3:
        print("Usage: python parse_pdf.py <pdf_path> <image_dir>")
        sys.exit(1)

    doc = parse_pdf(sys.argv[1], sys.argv[2])
    print(json.dumps(doc.model_dump(), indent=2, ensure_ascii=False))

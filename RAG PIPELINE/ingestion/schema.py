"""
Common JSON schema every parser writes into.

This is the data contract that decouples Step 1 (parse per format) from
Step 3 (chunk). A parser never emits anything else; the chunker never
reads anything else. All five format-specific parsers converge here.

Reading order is preserved by the order of `Section.content` — images
sit between paragraphs where they actually appear, not stacked at the
end.
"""

from typing import Literal, Optional, Union

from pydantic import BaseModel, Field


class ParagraphItem(BaseModel):
    type: Literal["paragraph"] = "paragraph"
    text: str


class ImageItem(BaseModel):
    type: Literal["image"] = "image"
    image_id: str
    image_path: str
    alt_text: Optional[str] = None


class TableItem(BaseModel):
    type: Literal["table"] = "table"
    header_row: list[str]
    rows: list[list[str]]


ContentItem = Union[ParagraphItem, ImageItem, TableItem]


class Section(BaseModel):
    heading: Optional[str] = None
    heading_level: Optional[int] = None
    page_number: Optional[int] = None
    slide_number: Optional[int] = None
    sheet_name: Optional[str] = None
    content: list[ContentItem] = Field(default_factory=list)


FileType = Literal["pdf", "scanned_pdf", "docx", "xlsx", "pptx"]


class SourceDocument(BaseModel):
    document_id: str
    source_path: str
    file_type: FileType
    title: Optional[str] = None
    parser_used: str
    sections: list[Section] = Field(default_factory=list)


ContentType = Literal["prose", "table", "slide", "spreadsheet"]


class Chunk(BaseModel):
    """
    One row in the `chunks` table. Produced by Step 3 (chunker) with
    `chunk_text` and `embed_text` filled; Step 4 fills summary/keywords/
    hypothetical_questions; Step 5 fills `embedding`.
    """

    chunk_id: str
    document_id: str
    chunk_text: str
    embed_text: str
    content_type: ContentType
    page_number: Optional[int] = None
    slide_number: Optional[int] = None
    sheet_name: Optional[str] = None
    section_heading: Optional[str] = None
    image_paths: list[str] = Field(default_factory=list)

    summary: Optional[str] = None
    keywords: list[str] = Field(default_factory=list)
    hypothetical_questions: list[str] = Field(default_factory=list)
    category: Optional[str] = None
    embedding: Optional[list[float]] = None

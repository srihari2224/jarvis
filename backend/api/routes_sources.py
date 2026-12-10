from fastapi import APIRouter

from backend.chunks import hydrate_chunks
from backend.db import run_db
from backend.errors import PaperNotFound
from backend.figures import figure_url
from backend.schemas import SourceResponse

router = APIRouter(tags=["sources"])


@router.get("/sources/{chunk_id}", response_model=SourceResponse)
async def get_source(chunk_id: str) -> SourceResponse:
    def query(cur) -> dict:
        return hydrate_chunks(cur, [chunk_id]).get(chunk_id)

    row = await run_db(query)
    if row is None:
        raise PaperNotFound("This source does not exist.")

    image_paths = row["image_paths"]
    content_type = row["content_type"]
    source_type = "figure" if image_paths else ("table" if content_type == "table" else "text")

    return SourceResponse(
        chunk_id=row["chunk_id"],
        paper_title=row["paper_title"] or "Untitled paper",
        page=row["page_number"],
        section=row["section_heading"],
        type=source_type,
        label=row["section_heading"],
        caption=None,
        content=row["chunk_text"],
        image_url=figure_url(image_paths[0]) if image_paths else None,
    )

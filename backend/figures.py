"""Streams figure images out of Neon Object Storage. image_paths are stored
as s3://bucket/key URIs (see RAG PIPELINE/ingestion/upload_images.py), not
browser-loadable URLs, so this passthrough exists purely to make them one.
No X-User-Id required — a plain <img> tag can't send custom headers.
"""
import os
from urllib.parse import urlparse

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError
from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from backend import ragpipeline  # noqa: F401  (ensures RAG PIPELINE/.env is loaded first)
from backend.errors import PaperNotFound

router = APIRouter(tags=["figures"])


def _s3_client():
    return boto3.client(
        "s3",
        endpoint_url=os.environ["AWS_ENDPOINT_URL_S3"],
        aws_access_key_id=os.environ["AWS_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["AWS_SECRET_ACCESS_KEY"],
        region_name=os.environ["AWS_REGION"],
        config=Config(signature_version="s3v4"),
    )


def figure_url(s3_uri: str) -> str:
    parsed = urlparse(s3_uri)
    key = parsed.path.lstrip("/")
    return f"/api/figures/{key}"


@router.get("/figures/{key:path}")
async def get_figure(key: str) -> StreamingResponse:
    bucket = os.environ["S3_BUCKET"]
    s3 = _s3_client()
    try:
        obj = s3.get_object(Bucket=bucket, Key=key)
    except ClientError as exc:
        raise PaperNotFound("This figure does not exist.") from exc
    return StreamingResponse(obj["Body"], media_type=obj.get("ContentType", "image/png"))

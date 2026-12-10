"""
Step 2 — upload every ImageItem's local file to Neon Object Storage
(S3-protocol) and rewrite its `image_path` to the resulting S3 URI.

Mutates the SourceDocument in place. No bytes stored anywhere else
after upload.
"""

import os
from pathlib import Path

import boto3
from botocore.client import Config

from schema import ImageItem, SourceDocument


def _s3_client():
    return boto3.client(
        "s3",
        endpoint_url=os.environ["AWS_ENDPOINT_URL_S3"],
        aws_access_key_id=os.environ["AWS_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["AWS_SECRET_ACCESS_KEY"],
        region_name=os.environ["AWS_REGION"],
        config=Config(signature_version="s3v4"),
    )


def upload_document_images(doc: SourceDocument) -> int:
    bucket = os.environ["S3_BUCKET"]
    s3 = _s3_client()
    uploaded = 0

    for section in doc.sections:
        for item in section.content:
            if not isinstance(item, ImageItem):
                continue
            local_path = Path(item.image_path)
            if not local_path.exists():
                continue
            key = f"{doc.document_id}/{local_path.name}"
            s3.upload_file(
                Filename=str(local_path),
                Bucket=bucket,
                Key=key,
                ExtraArgs={"ContentType": "image/png"},
            )
            item.image_path = f"s3://{bucket}/{key}"
            uploaded += 1

    return uploaded

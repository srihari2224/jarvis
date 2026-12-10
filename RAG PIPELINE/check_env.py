"""
Sanity-check every service referenced in .env with the smallest real call
each one supports. Pure diagnostic — no schema changes, no writes except
one tiny image put + delete on the S3 bucket.
"""

import io
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name(".env"))


def check_postgres() -> str:
    import psycopg

    url = os.environ["NEON_DATABASE_URL"].strip()
    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            cur.execute("select version(), current_database();")
            version, db = cur.fetchone()
            cur.execute("select extname from pg_extension where extname = 'vector';")
            has_vector = cur.fetchone() is not None
    return (
        f"connected to {db}\n"
        f"    server: {version.split(' on ')[0]}\n"
        f"    pgvector installed: {has_vector}"
    )


def check_embedding() -> str:
    import requests

    url = os.environ["EMBEDDING_API_URL"]
    model = os.environ["EMBEDDING_MODEL"]
    expected_dims = int(os.environ["EMBEDDING_DIMENSIONS"])
    r = requests.post(url, json={"model": model, "input": "ping"}, timeout=30)
    r.raise_for_status()
    dims = len(r.json()["embeddings"][0])
    status = "OK" if dims == expected_dims else f"MISMATCH (got {dims})"
    return f"responded in {r.elapsed.total_seconds():.2f}s, dims={dims} [{status}]"


def check_groq() -> str:
    from groq import Groq

    client = Groq(api_key=os.environ["GROQ_API_KEY"])
    model = os.environ["GROQ_MODEL"]
    # gpt-oss-120b is a reasoning model: reasoning tokens count against
    # max_tokens, so a tight budget leaves nothing for visible content.
    resp = client.chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": "Reply with the single word: pong"}],
        max_tokens=400,
        reasoning_effort="low",
    )
    content = (resp.choices[0].message.content or "").strip()
    return f"model {model} replied: {content!r}"


def check_object_storage() -> str:
    import boto3

    s3 = boto3.client(
        "s3",
        endpoint_url=os.environ["AWS_ENDPOINT_URL_S3"],
        aws_access_key_id=os.environ["AWS_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["AWS_SECRET_ACCESS_KEY"],
        region_name=os.environ["AWS_REGION"],
    )
    bucket = os.environ["S3_BUCKET"]
    key = "__env_check__.txt"
    s3.put_object(Bucket=bucket, Key=key, Body=b"hello")
    body = s3.get_object(Bucket=bucket, Key=key)["Body"].read()
    s3.delete_object(Bucket=bucket, Key=key)
    assert body == b"hello"
    return f"wrote/read/deleted s3://{bucket}/{key}"


if __name__ == "__main__":
    checks = [
        ("Postgres (Neon)", check_postgres),
        ("Embedding (Ollama / voyage-4-nano)", check_embedding),
        ("LLM (Groq / gpt-oss-120b)", check_groq),
        ("Object storage (Neon S3)", check_object_storage),
    ]
    failures = 0
    for name, fn in checks:
        try:
            result = fn()
            print(f"[OK] {name}\n    {result}")
        except Exception as exc:
            failures += 1
            print(f"[FAIL] {name}\n    {type(exc).__name__}: {exc}")
    sys.exit(1 if failures else 0)

"""
Step 6 (schema setup) — create the `documents` and `chunks` tables in Neon.

Idempotent: safe to run multiple times. Assumes the `vector` extension
has already been installed on the database (CREATE EXTENSION vector).

Reads NEON_DATABASE_URL from .env.
"""

import os
from pathlib import Path

import psycopg
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")


SCHEMA_SQL = """
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS documents (
    document_id  TEXT PRIMARY KEY,
    source_path  TEXT NOT NULL,
    file_type    TEXT NOT NULL,
    title        TEXT,
    parser_used  TEXT NOT NULL,
    ingested_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Backend API bookkeeping: per-user/global scoping and upload-status
-- tracking. Added here (not a separate table) so documents stays the
-- single source of truth for both ingestion and the API gateway.
ALTER TABLE documents ADD COLUMN IF NOT EXISTS owner_scope TEXT NOT NULL DEFAULT 'global';
ALTER TABLE documents ADD COLUMN IF NOT EXISTS uploaded_by TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ready';
ALTER TABLE documents ADD COLUMN IF NOT EXISTS error TEXT;
CREATE INDEX IF NOT EXISTS documents_owner_scope_idx ON documents (owner_scope);

-- Chat/conversation history for the Ask page. One row per answered
-- question, so a user's past Q&A survives a page reload / new session.
CREATE TABLE IF NOT EXISTS conversations (
    conversation_id  TEXT PRIMARY KEY,
    owner_scope      TEXT NOT NULL,
    paper_ids        TEXT[],
    question         TEXT NOT NULL,
    answer           TEXT NOT NULL,
    enough_evidence  BOOLEAN NOT NULL,
    citations        JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS conversations_owner_scope_idx ON conversations (owner_scope, created_at DESC);

CREATE TABLE IF NOT EXISTS chunks (
    chunk_id                TEXT PRIMARY KEY,
    document_id             TEXT NOT NULL REFERENCES documents(document_id) ON DELETE CASCADE,
    chunk_text              TEXT NOT NULL,
    embed_text              TEXT NOT NULL,
    embedding               vector(1024),
    summary                 TEXT,
    keywords                TEXT[],
    hypothetical_questions  TEXT[],
    category                TEXT,
    metadata                JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chunks_document_id_idx ON chunks (document_id);
CREATE INDEX IF NOT EXISTS chunks_category_idx    ON chunks (category);
CREATE INDEX IF NOT EXISTS chunks_metadata_gin    ON chunks USING gin (metadata);

-- to_tsvector() and array_to_string() are both STABLE on this Postgres
-- build (18.7), not IMMUTABLE, so Postgres refuses them directly inside
-- a GENERATED column. Confirmed by actually running this against Neon
-- (pg_proc.provolatile = 's' for both) — wrap each in a thin IMMUTABLE
-- SQL function.
CREATE OR REPLACE FUNCTION immutable_to_tsvector(regconfig, text)
RETURNS tsvector AS $$ SELECT to_tsvector($1, $2) $$
LANGUAGE sql IMMUTABLE PARALLEL SAFE;

CREATE OR REPLACE FUNCTION immutable_array_to_string(text[], text)
RETURNS text AS $$ SELECT array_to_string($1, $2) $$
LANGUAGE sql IMMUTABLE PARALLEL SAFE;

ALTER TABLE chunks
    ADD COLUMN IF NOT EXISTS tsv tsvector GENERATED ALWAYS AS (
        setweight(immutable_to_tsvector('english', chunk_text), 'A') ||
        setweight(immutable_to_tsvector('english', immutable_array_to_string(coalesce(keywords, '{}'), ' ')), 'B') ||
        setweight(immutable_to_tsvector('english', immutable_array_to_string(coalesce(hypothetical_questions, '{}'), ' ')), 'B')
    ) STORED;

CREATE INDEX IF NOT EXISTS chunks_tsv_gin ON chunks USING gin (tsv);
"""


def init_schema() -> None:
    url = os.environ["NEON_DATABASE_URL"].strip()
    with psycopg.connect(url, autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute(SCHEMA_SQL)
    print("schema OK — tables: documents, chunks")


if __name__ == "__main__":
    init_schema()

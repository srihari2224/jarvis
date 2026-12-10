CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS papers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id text,
    visibility text NOT NULL CHECK (visibility IN ('host', 'user')),
    title text NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    status text NOT NULL DEFAULT 'ready',
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT paper_visibility_owner_check CHECK (
        (visibility = 'host' AND owner_id IS NULL) OR
        (visibility = 'user' AND owner_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS papers_user_owner_created_idx
    ON papers (owner_id, created_at DESC)
    WHERE visibility = 'user';
CREATE INDEX IF NOT EXISTS papers_host_created_idx
    ON papers (created_at DESC)
    WHERE visibility = 'host';

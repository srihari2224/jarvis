-- Retrieval Step 0 — add a weighted tsvector column + GIN index to
-- `chunks` so stage 3 (keyword / full-text search) in the retrieval
-- pipeline can search chunk_text + keywords + hypothetical_questions
-- in one call.
--
-- Weight A — chunk_text (matches here count the most)
-- Weight B — keywords[] and hypothetical_questions[] (generated metadata)
--
-- Implementation note: a GENERATED ALWAYS column was tried first but
-- Postgres rejects it because the composition isn't strictly IMMUTABLE
-- (text→regconfig lookup + array composition). Using a trigger instead
-- — the standard Postgres pattern for tsvector maintenance.
--
-- Idempotent. Safe to re-run.

ALTER TABLE chunks
    ADD COLUMN IF NOT EXISTS tsv tsvector;

CREATE OR REPLACE FUNCTION chunks_tsv_refresh() RETURNS trigger AS $$
BEGIN
    NEW.tsv :=
        setweight(
            to_tsvector('english'::regconfig, coalesce(NEW.chunk_text, '')),
            'A'
        ) ||
        setweight(
            to_tsvector('english'::regconfig,
                        array_to_string(coalesce(NEW.keywords, '{}'), ' ')),
            'B'
        ) ||
        setweight(
            to_tsvector('english'::regconfig,
                        array_to_string(coalesce(NEW.hypothetical_questions, '{}'), ' ')),
            'B'
        );
    RETURN NEW;
END
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS chunks_tsv_trigger ON chunks;
CREATE TRIGGER chunks_tsv_trigger
    BEFORE INSERT OR UPDATE OF chunk_text, keywords, hypothetical_questions
    ON chunks
    FOR EACH ROW EXECUTE FUNCTION chunks_tsv_refresh();

-- Backfill the existing rows (one UPDATE fires the trigger per row).
UPDATE chunks SET chunk_text = chunk_text WHERE tsv IS NULL;

CREATE INDEX IF NOT EXISTS chunks_tsv_gin
    ON chunks USING gin (tsv);

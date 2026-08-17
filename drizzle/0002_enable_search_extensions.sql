-- Required by the `embedding` column added in the next migration.
-- Available on Neon out of the box; on a local Postgres you need pgvector installed.
CREATE EXTENSION IF NOT EXISTS vector;

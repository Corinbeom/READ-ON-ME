"""Expose reviewed embeddings as pgvector values derived from the stored JSON artifact."""

from alembic import op

revision = "0013_reviewed_embedding_vector"
down_revision = "0012_release_generation"
branch_labels = None
depends_on = None


def upgrade():
    # The JSON result stays the audited source; PostgreSQL keeps this column equal to it.
    # Dimensions are checked when an embedding is produced; a malformed result leaves NULL
    # here, and search then refuses the release instead of ranking without that edition.
    op.execute("""
        ALTER TABLE corpus_derived_artifacts ADD COLUMN embedding vector
        GENERATED ALWAYS AS (
            CASE WHEN kind = 'embedding' AND jsonb_typeof(result) = 'array' AND jsonb_array_length(result) > 0
                 THEN CAST(result::text AS vector) END
        ) STORED
    """)


def downgrade():
    op.execute("ALTER TABLE corpus_derived_artifacts DROP COLUMN embedding")

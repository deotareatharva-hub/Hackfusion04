# Historical grievance semantic retrieval

GrievSathi uses PostgreSQL + pgvector and Gemini dense embeddings to retrieve up to
five semantically similar records from \`grievance_history\`.

## Production data policy

Historical retrieval accepts only privacy-eligible rows whose \`data_origin\` is
one of the explicitly approved real-source values:

- \`LIVE_PRODUCTION\`
- \`VERIFIED_REAL_IMPORT\`
- \`REAL_PRODUCTION\`
- \`PRODUCTION\`

Rows with synthetic, demo, mock, fixture, sample, seed, unknown or null provenance
are excluded before similarity ranking and before the top-five limit is applied.
Sensitive and identity-hiding rows are also excluded.

The repository's \`data/mock_grievance_history.csv\` is a development fixture. The
\`backend/import_history.py\` importer now refuses to import it because its rows are
tagged \`SYNTHETIC_DEMO\`. Do not change those tags to bypass the provenance check.
Load a real, authorised dataset with an approved provenance value instead.

Existing synthetic/legacy records are not deleted automatically. They remain in
the database but cannot be used by production prediction or historical retrieval.

## Setup for an approved real dataset

1. Ensure \`GEMINI_API_KEY\` is configured in the backend environment.
2. Install backend requirements: \`pip install -r requirement.txt\`.
3. Apply the Alembic migration from the \`backend\` directory:
   \`python -m alembic upgrade head\`.
4. Place an authorised, real historical dataset in the configured import location
   and ensure each row has an approved \`data_origin\` value.
5. Run \`python import_history.py\`. The importer validates every row before writing.
6. Generate vectors for eligible historical records with \`python embed_history.py\`.

The embedding model defaults to \`gemini-embedding-001\` with 768 dimensions.
Optional settings: \`GRIEVSATHI_EMBEDDING_MODEL\`,
\`GRIEVSATHI_EMBEDDING_DIMENSIONS\`, and \`HISTORY_EMBEDDING_BATCH_SIZE\`.
The query and document embeddings must use the same model and dimension settings.

## Runtime behavior

- Retrieval uses cosine distance and returns the top five verified-real records
  above a 0.35 similarity floor (configurable in \`historical_retriever.py\`).
- The embedded document represents complaint text and official category context;
  recorded resolutions are returned as evidence after retrieval.
- Retrieval errors are non-blocking: the existing intake and policy flow continues
  with an explicit unavailable status.
- Similarity is not a duplicate verdict, policy decision, department assignment,
  or resolution instruction. Human and official workflow checks remain mandatory.

## Re-indexing

After loading an approved real dataset, run \`python import_history.py\` and then
\`python embed_history.py\` from the backend directory. The importer clears old
vectors for records it updates to prevent stale embeddings from being reused.

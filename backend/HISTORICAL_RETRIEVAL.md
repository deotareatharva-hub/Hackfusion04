# Historical grievance semantic retrieval

GrievSathi uses PostgreSQL + pgvector and Gemini dense embeddings to retrieve up to
five semantically similar records from `grievance_history`.

## Setup

1. Ensure `GEMINI_API_KEY` is configured in the backend environment.
2. Install backend requirements: `pip install -r requirement.txt`.
3. Apply the Alembic migration from the `backend` directory:
   `python -m alembic upgrade head`.
4. Import or refresh the Mock Grievance History dataset if needed:
   `python import_history.py`.
5. Generate vectors for eligible historical records:
   `python embed_history.py`.

The embedding model defaults to `gemini-embedding-001` with 768 dimensions.
Optional settings: `GRIEVSATHI_EMBEDDING_MODEL`,
`GRIEVSATHI_EMBEDDING_DIMENSIONS`, and `HISTORY_EMBEDDING_BATCH_SIZE`.
The query and document embeddings must use the same model and dimension settings.

## Runtime behavior

- Retrieval uses cosine distance and returns the top five records above a 0.35
  similarity floor (configurable in `historical_retriever.py`).
- The embedded document represents complaint text and official category context;
  recorded resolutions are returned as evidence after retrieval.
- Sensitive and identity-hiding historical records are excluded from indexing
  and retrieval. Re-importing the CSV clears stale vectors before re-indexing.
- The retrieval node runs before intake. The intake prompt receives the evidence
  as context; the Policy Guard records evidence metadata but remains authoritative.
- Retrieval errors are non-blocking: the existing intake and policy flow continues
  with an explicit unavailable status.
- Evidence is stored in the grievance's existing `ai_review_data` JSON field and
  displayed only in the System Admin Human Review Centre.
- Similarity is not a duplicate verdict, policy decision, department assignment,
  or resolution instruction. Human and official workflow checks remain mandatory.

## Re-indexing

After changing the source CSV, run `python import_history.py` and then
`python embed_history.py` from the backend directory. The importer clears old
vectors to prevent stale embeddings from being reused.

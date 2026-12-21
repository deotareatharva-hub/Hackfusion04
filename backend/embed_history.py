"""One-time/backfill job: create dense embeddings for Mock Grievance History.

Run from the backend directory after the pgvector migration:
    python embed_history.py
"""
import logging
import os

from app.ai.embeddings import EMBEDDING_MODEL, embed_texts
from app.database import SessionLocal
from app.models.grievance_history import GrievanceHistory

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
BATCH_SIZE = max(1, min(int(os.getenv("HISTORY_EMBEDDING_BATCH_SIZE", "20")), 50))


def document_text(case: GrievanceHistory) -> str:
    # Embed the issue and official classification, not the resolution. This
    # keeps retrieval focused on complaint meaning; resolutions are evidence
    # returned after the nearest complaint records have been found.
    return "\n".join(part for part in (
        case.complaint_text,
        f"Category: {case.category or ''}",
        f"Subcategory: {case.subcategory or ''}",
        f"Department: {case.department_code or ''}",
    ) if part and part.strip())


def backfill_embeddings() -> tuple[int, int]:
    db = SessionLocal()
    embedded = 0
    skipped = 0
    try:
        total = db.query(GrievanceHistory).filter(
            GrievanceHistory.embedding.is_(None),
            GrievanceHistory.sensitive.is_(False),
            GrievanceHistory.identity_hiding.is_(False),
        ).count()
        logging.info("Historical records awaiting embeddings: %s", total)
        while True:
            rows = (
                db.query(GrievanceHistory)
                .filter(
                    GrievanceHistory.embedding.is_(None),
                    GrievanceHistory.sensitive.is_(False),
                    GrievanceHistory.identity_hiding.is_(False),
                )
                .order_by(GrievanceHistory.id)
                .limit(BATCH_SIZE)
                .all()
            )
            if not rows:
                break
            texts = [document_text(row) for row in rows]
            try:
                vectors = embed_texts(texts, task_type="RETRIEVAL_DOCUMENT")
            except Exception:
                db.rollback()
                logging.exception("Embedding batch failed; stopping without marking rows complete.")
                raise
            for row, vector in zip(rows, vectors):
                row.embedding = vector
                row.embedding_model = EMBEDDING_MODEL
            db.commit()
            embedded += len(rows)
            logging.info("Embedded %s/%s historical records", embedded, total)

        skipped = db.query(GrievanceHistory).filter(
            (GrievanceHistory.sensitive.is_(True)) |
            (GrievanceHistory.identity_hiding.is_(True))
        ).count()
        return embedded, skipped
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    count, skipped_count = backfill_embeddings()
    print(f"Embedded {count} historical records; excluded {skipped_count} protected records.")

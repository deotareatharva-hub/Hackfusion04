"""Dense semantic embeddings for GrievSathi historical-case retrieval."""
import logging
import os
from typing import Iterable

from dotenv import load_dotenv
from google import genai
from google.genai import types

logger = logging.getLogger(__name__)

EMBEDDING_MODEL = os.getenv("GRIEVSATHI_EMBEDDING_MODEL", "gemini-embedding-001")
EMBEDDING_DIMENSIONS = int(os.getenv("GRIEVSATHI_EMBEDDING_DIMENSIONS", "768"))


class EmbeddingServiceError(RuntimeError):
    """Raised when the configured embedding provider cannot create a vector."""


def _client():
    load_dotenv()
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise EmbeddingServiceError("GEMINI_API_KEY is not configured for semantic retrieval.")
    return genai.Client(api_key=api_key)


def embed_text(text: str, task_type: str = "RETRIEVAL_QUERY") -> list[float]:
    """Embed one query or document using the same model and dimensions."""
    cleaned = " ".join(str(text or "").split())
    if not cleaned:
        raise ValueError("Cannot embed empty grievance text.")
    try:
        response = _client().models.embed_content(
            model=EMBEDDING_MODEL,
            contents=cleaned,
            config=types.EmbedContentConfig(
                task_type=task_type,
                output_dimensionality=EMBEDDING_DIMENSIONS,
            ),
        )
        values = response.embeddings[0].values
        vector = [float(value) for value in values]
        if len(vector) != EMBEDDING_DIMENSIONS:
            raise ValueError(
                f"Embedding dimension mismatch: expected {EMBEDDING_DIMENSIONS}, got {len(vector)}."
            )
        return vector
    except Exception as exc:
        logger.exception("GrievSathi embedding request failed.")
        raise EmbeddingServiceError("Semantic embedding generation failed.") from exc


def embed_texts(texts: Iterable[str], task_type: str = "RETRIEVAL_DOCUMENT") -> list[list[float]]:
    """Embed a batch of documents; response order matches input order."""
    cleaned = [" ".join(str(item or "").split()) for item in texts]
    if not cleaned:
        return []
    if any(not item for item in cleaned):
        raise ValueError("Embedding batches cannot contain empty text.")
    try:
        response = _client().models.embed_content(
            model=EMBEDDING_MODEL,
            contents=cleaned,
            config=types.EmbedContentConfig(
                task_type=task_type,
                output_dimensionality=EMBEDDING_DIMENSIONS,
            ),
        )
        vectors = [[float(value) for value in item.values] for item in response.embeddings]
        if len(vectors) != len(cleaned):
            raise ValueError("Embedding provider returned an unexpected batch size.")
        if any(len(vector) != EMBEDDING_DIMENSIONS for vector in vectors):
            raise ValueError("Embedding provider returned an unexpected vector dimension.")
        return vectors
    except Exception as exc:
        logger.exception("GrievSathi batch embedding request failed.")
        raise EmbeddingServiceError("Historical embedding batch failed.") from exc

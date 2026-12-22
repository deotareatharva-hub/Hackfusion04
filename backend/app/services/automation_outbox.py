"""Durable, encrypted automation-event delivery to n8n."""

import json
import logging
import os
import time
from datetime import datetime, timezone
from uuid import uuid4

import httpx
from cryptography.fernet import Fernet, InvalidToken

from app.database import SessionLocal
from app.models.workflow import AutomationOutbox

logger = logging.getLogger(__name__)


def _fernet() -> Fernet:
    # Prefer a dedicated automation key. Fall back to the existing Fernet
    # MFA key for backward-compatible first deployment if no dedicated key is set.
    key = (
        os.getenv("AUTOMATION_EVENT_ENCRYPTION_KEY", "").strip()
        or os.getenv("MFA_ENCRYPTION_KEY", "").strip()
    )
    if not key:
        raise RuntimeError(
            "Set AUTOMATION_EVENT_ENCRYPTION_KEY (recommended) or MFA_ENCRYPTION_KEY."
        )
    try:
        return Fernet(key.encode("utf-8"))
    except Exception as exc:
        raise RuntimeError("The automation encryption key must be a valid Fernet key.") from exc


def queue_automation_event(db, event_type: str, data: dict) -> AutomationOutbox:
    """Encrypt and store the event in the same DB transaction as its business change."""
    event_id = str(uuid4())
    payload = {
        "event_id": event_id,
        "event": event_type,
        "occurred_at": datetime.now(timezone.utc).isoformat(),
        "data": data,
    }
    encrypted = _fernet().encrypt(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).decode("ascii")
    event = AutomationOutbox(
        event_id=event_id,
        event_type=event_type,
        payload_encrypted=encrypted,
        status="pending",
    )
    db.add(event)
    db.flush()
    return event


def dispatch_automation_event(event_id: str) -> None:
    """Deliver an outbox event to the protected n8n production webhook with retries."""
    webhook_url = os.getenv("N8N_WEBHOOK_URL", "").strip()
    webhook_secret = os.getenv("N8N_WEBHOOK_SECRET", "")

    if not webhook_url or not webhook_secret:
        with SessionLocal() as db:
            event = db.query(AutomationOutbox).filter(
                AutomationOutbox.event_id == event_id
            ).first()
            if event and event.status != "delivered":
                event.last_error = "N8N_WEBHOOK_URL or N8N_WEBHOOK_SECRET is not configured."
                db.commit()
        return

    for attempt in range(3):
        with SessionLocal() as db:
            event = db.query(AutomationOutbox).filter(
                AutomationOutbox.event_id == event_id
            ).first()
            if not event or event.status == "delivered":
                return
            try:
                payload = json.loads(
                    _fernet().decrypt(event.payload_encrypted.encode("ascii")).decode("utf-8")
                )
                response = httpx.post(
                    webhook_url,
                    json=payload,
                    headers={"X-GrievSathi-Secret": webhook_secret},
                    timeout=15.0,
                )
                response.raise_for_status()
                event.status = "delivered"
                event.delivered_at = datetime.now(timezone.utc)
                event.last_error = None
                event.attempt_count += 1
                db.commit()
                return
            except (InvalidToken, ValueError) as exc:
                event.attempt_count += 1
                event.last_error = (
                    f"Unable to decrypt or serialize automation event: {type(exc).__name__}"
                )[:1000]
                db.commit()
                logger.exception("Automation event %s could not be decrypted.", event_id)
                return
            except Exception as exc:
                event.attempt_count += 1
                event.last_error = f"{type(exc).__name__}: {str(exc)}"[:1000]
                db.commit()
                logger.warning(
                    "Automation event %s delivery attempt %s failed: %s",
                    event_id,
                    attempt + 1,
                    exc,
                )
        if attempt < 2:
            time.sleep(2 ** attempt)

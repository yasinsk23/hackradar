"""Web Push helpers: VAPID keys, subscription upsert and notification delivery."""

from __future__ import annotations

import base64
import json
import logging
from pathlib import Path
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import PushSubscription

logger = logging.getLogger("hackradar.push")

_KEY_FILE = Path(__file__).resolve().parents[2] / ".vapid.json"
_cached: dict[str, str] | None = None


def _public_key_b64(public_key) -> str:
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

    raw = public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def get_vapid() -> dict[str, str]:
    """Return the VAPID key pair. Reads env/settings first, else a local key file."""
    global _cached
    if settings.vapid_public_key and settings.vapid_private_key:
        return {"public_key": settings.vapid_public_key, "private_key": settings.vapid_private_key}
    if _cached is not None:
        return _cached
    if _KEY_FILE.exists():
        _cached = json.loads(_KEY_FILE.read_text(encoding="utf-8"))
        return _cached
    from py_vapid import Vapid

    vapid = Vapid()
    vapid.generate_keys()
    _cached = {
        "public_key": _public_key_b64(vapid.public_key),
        "private_key": vapid.private_pem().decode("utf-8"),
    }
    try:
        _KEY_FILE.write_text(json.dumps(_cached, indent=2), encoding="utf-8")
    except OSError:
        logger.warning("Could not persist VAPID keys. Push subscriptions reset on restart.")
    return _cached


def save_subscription(db: Session, user_id: UUID, endpoint: str, p256dh: str, auth: str) -> PushSubscription:
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    if row is None:
        row = PushSubscription(endpoint=endpoint)
        db.add(row)
    row.user_id = user_id
    row.p256dh = p256dh
    row.auth = auth
    db.commit()
    db.refresh(row)
    return row


def remove_subscription(db: Session, user_id: UUID, endpoint: str) -> None:
    db.execute(
        delete(PushSubscription).where(
            PushSubscription.user_id == user_id, PushSubscription.endpoint == endpoint
        )
    )
    db.commit()


def send_push_to_user(db: Session, user_id: UUID, title: str, body: str, url: str = "/notifications") -> int:
    """Send a browser push to every subscription of the user. Returns the count sent."""
    from pywebpush import WebPushException, webpush

    subs = db.scalars(select(PushSubscription).where(PushSubscription.user_id == user_id)).all()
    if not subs:
        return 0
    keys = get_vapid()
    payload = json.dumps({"title": title, "body": body, "url": url})
    sent = 0
    for sub in subs:
        info = {
            "endpoint": sub.endpoint,
            "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
        }
        try:
            webpush(
                subscription_info=info,
                data=payload,
                vapid_private_key=keys["private_key"],
                vapid_claims={"sub": settings.vapid_subject},
                timeout=10,
            )
            sent += 1
        except WebPushException as exc:
            status_code = getattr(getattr(exc, "response", None), "status_code", None)
            logger.warning("Push failed (%s): %s", status_code, exc)
            if status_code in (404, 410):
                db.execute(delete(PushSubscription).where(PushSubscription.id == sub.id))
        except Exception:
            logger.exception("Push failed")
    db.commit()
    return sent

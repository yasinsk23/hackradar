from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.models import Notification

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _serialize(n: Notification) -> dict:
    return {
        "id": str(n.id),
        "event_id": str(n.event_id) if n.event_id else None,
        "notification_type": n.notification_type,
        "title": n.title,
        "body": n.body,
        "is_read": n.is_read,
        "scheduled_at": n.scheduled_at.isoformat() if n.scheduled_at else None,
        "sent_at": n.sent_at.isoformat() if n.sent_at else None,
        "created_at": n.created_at.isoformat(),
    }


@router.get("")
def list_notifications(user: CurrentUser, db: DbSession, unread_only: bool = False) -> list[dict]:
    query = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        query = query.where(Notification.is_read.is_(False))
    rows = db.scalars(query.order_by(Notification.created_at.desc()).limit(100)).all()
    return [_serialize(n) for n in rows]


@router.patch("/{notification_id}/read")
def mark_read(notification_id: UUID, user: CurrentUser, db: DbSession) -> dict:
    row = db.get(Notification, notification_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    row.is_read = True
    db.commit()
    return _serialize(row)

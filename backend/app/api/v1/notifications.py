from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.models import Event, EventReminder, Notification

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


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _iso_utc(value: datetime) -> str:
    # SQLite drops the timezone, so make the UTC offset explicit for the client.
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc).isoformat()
    return value.astimezone(timezone.utc).isoformat()


def _serialize_reminder(r: EventReminder) -> dict:
    return {
        "id": str(r.id),
        "event_id": str(r.event_id),
        "remind_at": _iso_utc(r.remind_at),
        "sent_at": _iso_utc(r.sent_at) if r.sent_at else None,
        "created_at": _iso_utc(r.created_at),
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


# ---- Deadline reminders ----


@router.get("/reminders")
def list_reminders(user: CurrentUser, db: DbSession) -> list[dict]:
    rows = db.scalars(
        select(EventReminder).where(EventReminder.user_id == user.id).order_by(EventReminder.remind_at.asc())
    ).all()
    return [_serialize_reminder(r) for r in rows]


@router.post("/reminders/{event_id}", status_code=status.HTTP_201_CREATED)
def create_reminder(event_id: UUID, user: CurrentUser, db: DbSession) -> dict:
    event = db.get(Event, event_id)
    if event is None or event.deleted_at is not None or event.status != "published":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    existing = db.scalar(
        select(EventReminder).where(EventReminder.user_id == user.id, EventReminder.event_id == event.id)
    )
    if existing is not None:
        return _serialize_reminder(existing)

    now = datetime.now(timezone.utc)
    deadline = _as_utc(event.registration_deadline)
    start = _as_utc(event.event_start)
    if deadline is not None and deadline > now:
        remind_at = max(now, deadline - timedelta(hours=24))
        reason = "Registration closes soon"
    elif start is not None and start > now:
        remind_at = max(now, start - timedelta(hours=24))
        reason = "Event starts soon"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This event has no upcoming deadline or start time to remind you about",
        )

    row = EventReminder(user_id=user.id, event_id=event.id, remind_at=remind_at)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {**_serialize_reminder(row), "reason": reason}


@router.delete("/reminders/{event_id}")
def delete_reminder(event_id: UUID, user: CurrentUser, db: DbSession) -> dict:
    row = db.scalar(
        select(EventReminder).where(EventReminder.user_id == user.id, EventReminder.event_id == event_id)
    )
    if row is not None:
        db.delete(row)
        db.commit()
    return {"event_id": str(event_id), "reminding": False}


def deliver_due_reminders(db) -> int:
    """Create in-app notifications and send browser pushes for due reminders."""
    from app.services.push import send_push_to_user

    now = datetime.now(timezone.utc)
    rows = db.scalars(
        select(EventReminder).where(EventReminder.sent_at.is_(None), EventReminder.remind_at <= now)
    ).all()
    delivered = 0
    for row in rows:
        event = db.get(Event, row.event_id)
        row.sent_at = now
        if event is None or event.deleted_at is not None:
            continue
        deadline = _as_utc(event.registration_deadline)
        if deadline is not None and deadline > now:
            title = f"Registration closes soon: {event.title}"
        else:
            title = f"Starting soon: {event.title}"
        body = "Open HackRadar to check the deadline and the official registration link."
        db.add(
            Notification(
                user_id=row.user_id,
                event_id=event.id,
                notification_type="deadline_reminder",
                title=title,
                body=body,
                sent_at=now,
            )
        )
        db.commit()
        try:
            send_push_to_user(db, row.user_id, title, body, url=f"/events/{event.slug}")
        except Exception:
            # The in-app notification is still saved if the browser push fails.
            pass
        delivered += 1
    return delivered

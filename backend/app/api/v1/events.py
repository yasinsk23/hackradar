from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.deps import CurrentUser, DbSession, OptionalUser
from app.models import (
    Event,
    EventCategoryLink,
    EventChangeLog,
    RecommendationFeedback,
    SavedEvent,
    User,
)
from app.models.taxonomy import EventCategory as EventCategoryDef
from app.recommendations.engine import (
    StudentContext,
    build_student_context,
    evaluate_eligibility,
    feedback_adjustments,
    haversine_km,
    score_event,
)
from app.schemas.event import (
    CategoryOut,
    DeadlineBucketsOut,
    EventDetailOut,
    EventListOut,
    EventOut,
    FeedbackRequest,
    MatchOut,
    RecommendationsOut,
)
from app.services.serializers import event_to_out

router = APIRouter(prefix="/events", tags=["events"])


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _upcoming_filter(now: datetime):
    return or_(
        Event.event_start >= now,
        and_(
            Event.event_start.is_(None),
            or_(Event.event_end >= now, Event.event_end.is_(None)),
        ),
    )


def _published_query(include_past: bool = False):
    query = select(Event).where(Event.status == "published", Event.deleted_at.is_(None))
    if not include_past:
        query = query.where(_upcoming_filter(_now()))
    return query.options(
        selectinload(Event.categories).selectinload(EventCategoryLink.category),
        selectinload(Event.sources),
    )


def _get_event_or_404(db: Session, event_ref: str) -> Event:
    query = _published_query(include_past=True).where(Event.status.in_(["published"]))
    try:
        event_uuid = UUID(event_ref)
    except ValueError:
        event_uuid = None
    if event_uuid is not None:
        event = db.scalar(query.where(Event.id == event_uuid))
    else:
        event = db.scalar(query.where(Event.slug == event_ref))
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    return event


def _saved_ids(db: Session, user: User | None, event_ids: list[UUID]) -> set[UUID]:
    if user is None or not event_ids:
        return set()
    rows = db.scalars(
        select(SavedEvent.event_id).where(SavedEvent.user_id == user.id, SavedEvent.event_id.in_(event_ids))
    ).all()
    return set(rows)


def _score_for(user: User | None, event: Event, ctx: StudentContext | None = None):
    if user is None:
        return None
    ctx = ctx or build_student_context(user)
    return score_event(event, ctx)


@router.get("", response_model=EventListOut)
def list_events(
    db: DbSession,
    user: OptionalUser = None,
    q: str | None = Query(default=None, max_length=200),
    event_type: str | None = None,
    format: str | None = None,
    category: str | None = None,
    city: str | None = None,
    state: str | None = None,
    country: str | None = None,
    free: bool | None = None,
    level: str | None = None,
    include_past: bool = False,
    sort: str = Query(default="upcoming", pattern="^(upcoming|deadline|newest)$"),
    page: int = Query(default=1, ge=1, le=500),
    page_size: int = Query(default=12, ge=1, le=50),
) -> EventListOut:
    filters = []
    if q:
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                Event.title.ilike(pattern),
                Event.organizer_name.ilike(pattern),
                Event.description.ilike(pattern),
                Event.city.ilike(pattern),
                Event.state.ilike(pattern),
            )
        )
    if event_type:
        filters.append(Event.event_type == event_type)
    if format:
        filters.append(Event.format == format)
    if city:
        filters.append(func.lower(Event.city) == city.strip().lower())
    if state:
        filters.append(func.lower(Event.state) == state.strip().lower())
    if country:
        filters.append(func.lower(Event.country) == country.strip().lower())
    if free is True:
        filters.append(Event.registration_fee == 0)
    elif free is False:
        filters.append(Event.registration_fee > 0)
    if level:
        filters.append(Event.experience_level == level)
    if category:
        filters.append(
            Event.categories.any(EventCategoryLink.category.has(EventCategoryDef.slug == category))
        )

    conditions = [Event.status == "published", Event.deleted_at.is_(None)]
    if not include_past:
        conditions.append(_upcoming_filter(_now()))
    conditions.extend(filters)
    total = db.scalar(select(func.count(Event.id)).where(*conditions)) or 0

    query = _published_query(include_past=include_past)
    if filters:
        query = query.where(*filters)

    if sort == "deadline":
        query = query.order_by(Event.registration_deadline.asc().nullslast(), Event.event_start.asc().nullslast())
    elif sort == "newest":
        query = query.order_by(Event.discovered_at.desc())
    else:
        query = query.order_by(Event.event_start.asc().nullslast(), Event.title.asc())

    events = db.scalars(query.offset((page - 1) * page_size).limit(page_size)).all()
    saved = _saved_ids(db, user, [e.id for e in events])
    ctx = build_student_context(user) if user else None
    items = [
        event_to_out(e, match=_score_for(user, e, ctx), is_saved=e.id in saved)
        for e in events
    ]
    return EventListOut(items=items, total=total, page=page, page_size=page_size)


@router.get("/nearby", response_model=list[EventOut])
def nearby_events(
    db: DbSession,
    user: OptionalUser = None,
    lat: float | None = Query(default=None, ge=-90, le=90),
    lng: float | None = Query(default=None, ge=-180, le=180),
    radius_km: int | None = Query(default=None, ge=1, le=5000),
    page_size: int = Query(default=24, ge=1, le=50),
) -> list[EventOut]:
    profile = user.profile if user else None
    if lat is None and profile is not None:
        lat = profile.latitude
    if lng is None and profile is not None:
        lng = profile.longitude
    if lat is None or lng is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide lat and lng, or save your location in your profile",
        )
    if radius_km is None:
        radius_km = profile.preferred_radius_km if profile is not None else 50

    events = db.scalars(
        _published_query()
        .where(
            Event.format.in_(["offline", "hybrid"]),
            Event.latitude.is_not(None),
            Event.longitude.is_not(None),
        )
        .limit(500)
    ).all()

    scored: list[tuple[float, Event]] = []
    for event in events:
        distance = haversine_km(lat, lng, event.latitude, event.longitude)
        if distance <= radius_km:
            scored.append((distance, event))
    scored.sort(key=lambda pair: pair[0])
    scored = scored[:page_size]

    saved = _saved_ids(db, user, [e.id for _, e in scored])
    ctx = build_student_context(user) if user else None
    return [
        event_to_out(e, match=_score_for(user, e, ctx), is_saved=e.id in saved, distance_km=distance)
        for distance, e in scored
    ]


@router.get("/recommended", response_model=RecommendationsOut)
def recommended_events(
    db: DbSession,
    user: CurrentUser,
    limit: int = Query(default=12, ge=1, le=50),
    recommendation_type: str | None = Query(default=None),
) -> RecommendationsOut:
    ctx = build_student_context(user)
    events = db.scalars(_published_query()).all()
    feedback_rows = db.scalars(
        select(RecommendationFeedback)
        .where(RecommendationFeedback.user_id == user.id)
        .order_by(RecommendationFeedback.created_at.asc())
    ).all()
    adjustments = feedback_adjustments(user, events, feedback_rows)
    saved = _saved_ids(db, user, [e.id for e in events])

    ranked: list[tuple[float, Event, object]] = []
    for event in events:
        if event.id in adjustments["excluded"]:
            continue
        result = score_event(event, ctx)
        if result.eligibility == "not_eligible":
            continue
        if recommendation_type and result.recommendation_type != recommendation_type:
            continue
        delta = adjustments["deltas"].get(event.id, 0.0)
        adjusted_score = round(max(0.0, min(100.0, result.score + delta)), 1)
        result.score = adjusted_score
        ranked.append((adjusted_score, event, result))

    ranked.sort(key=lambda row: (-row[0], row[1].event_start or datetime.max.replace(tzinfo=timezone.utc)))
    top = ranked[:limit]
    items = [
        event_to_out(event, match=result, is_saved=event.id in saved)
        for _, event, result in top
    ]
    return RecommendationsOut(items=items, generated_at=_now())


@router.get("/upcoming", response_model=list[EventOut])
def upcoming_events(
    db: DbSession,
    user: OptionalUser = None,
    page_size: int = Query(default=12, ge=1, le=50),
) -> list[EventOut]:
    events = db.scalars(_published_query().order_by(Event.event_start.asc().nullslast()).limit(page_size)).all()
    saved = _saved_ids(db, user, [e.id for e in events])
    ctx = build_student_context(user) if user else None
    return [event_to_out(e, match=_score_for(user, e, ctx), is_saved=e.id in saved) for e in events]


@router.get("/deadlines", response_model=DeadlineBucketsOut)
def deadline_radar(
    db: DbSession,
    user: OptionalUser = None,
) -> DeadlineBucketsOut:
    now = _now()
    events = db.scalars(_published_query()).all()
    saved = _saved_ids(db, user, [e.id for e in events])
    ctx = build_student_context(user) if user else None

    buckets: dict[str, list[EventOut]] = {
        "closing_today": [],
        "closing_tomorrow": [],
        "closing_in_three_days": [],
        "closing_this_week": [],
        "opening_soon": [],
        "starting_soon": [],
    }
    limit_per_bucket = 20

    for event in sorted(events, key=lambda e: _as_utc(e.registration_deadline) or datetime.max.replace(tzinfo=timezone.utc)):
        out = event_to_out(event, match=_score_for(user, event, ctx), is_saved=event.id in saved)
        deadline = _as_utc(event.registration_deadline)
        status_ok = event.registration_status not in ("closed", "completed", "cancelled")
        if deadline is not None and status_ok:
            delta = deadline - now
            if timedelta(0) <= delta <= timedelta(hours=24):
                buckets["closing_today"].append(out)
            elif timedelta(hours=24) < delta <= timedelta(hours=48):
                buckets["closing_tomorrow"].append(out)
            elif timedelta(hours=48) < delta <= timedelta(hours=72):
                buckets["closing_in_three_days"].append(out)
            elif timedelta(hours=72) < delta <= timedelta(days=7):
                buckets["closing_this_week"].append(out)
        start = _as_utc(event.registration_start)
        if start is not None and now <= start <= now + timedelta(days=14):
            buckets["opening_soon"].append(out)
        event_start = _as_utc(event.event_start)
        if event_start is not None and now <= event_start <= now + timedelta(days=7):
            buckets["starting_soon"].append(out)

    return DeadlineBucketsOut(
        **{key: value[:limit_per_bucket] for key, value in buckets.items()}
    )


@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: DbSession) -> list[CategoryOut]:
    rows = db.execute(
        select(EventCategoryDef.slug, EventCategoryDef.name, func.count(Event.id))
        .join(EventCategoryLink, EventCategoryLink.category_id == EventCategoryDef.id)
        .join(Event, Event.id == EventCategoryLink.event_id)
        .where(Event.status == "published", Event.deleted_at.is_(None), _upcoming_filter(_now()))
        .group_by(EventCategoryDef.slug, EventCategoryDef.name)
        .order_by(EventCategoryDef.name)
    ).all()
    return [CategoryOut(slug=slug, name=name, event_count=count) for slug, name, count in rows]


@router.get("/{event_id}/match", response_model=MatchOut)
def event_match(event_id: str, user: CurrentUser, db: DbSession) -> MatchOut:
    event = _get_event_or_404(db, event_id)
    result = score_event(event, build_student_context(user))
    return MatchOut(**result.as_dict())


@router.get("/{event_id}/eligibility")
def event_eligibility(event_id: str, user: CurrentUser, db: DbSession) -> dict:
    event = _get_event_or_404(db, event_id)
    status_value, reasons = evaluate_eligibility(event, build_student_context(user))
    return {"eligibility": status_value, "reasons": reasons}


@router.get("/{event_id}/history")
def event_history(event_id: str, db: DbSession) -> list[dict]:
    event = _get_event_or_404(db, event_id)
    rows = db.scalars(
        select(EventChangeLog)
        .where(EventChangeLog.event_id == event.id)
        .order_by(EventChangeLog.changed_at.desc())
        .limit(50)
    ).all()
    return [
        {
            "id": str(row.id),
            "changed_field": row.changed_field,
            "old_value": row.old_value,
            "new_value": row.new_value,
            "changed_at": row.changed_at.isoformat(),
        }
        for row in rows
    ]


@router.get("/{event_id}", response_model=EventDetailOut)
def event_detail(event_id: str, db: DbSession, user: OptionalUser = None) -> EventDetailOut:
    event = _get_event_or_404(db, event_id)
    saved = _saved_ids(db, user, [event.id])
    match = _score_for(user, event)
    distance_km = None
    if (
        user is not None
        and user.profile is not None
        and user.profile.latitude is not None
        and user.profile.longitude is not None
        and event.latitude is not None
        and event.longitude is not None
        and event.format != "online"
    ):
        distance_km = haversine_km(
            user.profile.latitude, user.profile.longitude, event.latitude, event.longitude
        )
    return event_to_out(
        event,
        match=match,
        is_saved=event.id in saved,
        distance_km=distance_km,
        include_sources=True,
    )


@router.post("/{event_id}/report", status_code=status.HTTP_201_CREATED)
def report_event(event_id: str, payload: dict, db: DbSession, user: CurrentUser) -> dict:
    from app.models import ModerationReport

    event = _get_event_or_404(db, event_id)
    reason = str(payload.get("reason", "")).strip()
    if not reason:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Reason is required")
    report = ModerationReport(reporter_id=user.id, event_id=event.id, reason=reason[:2000])
    db.add(report)
    db.commit()
    return {"detail": "Report submitted for review", "report_id": str(report.id)}

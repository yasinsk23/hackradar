"""Discovery ingestion: normalize raw source events, upsert, de-duplicate, verify links."""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Callable

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.discovery.adapters import get_adapters
from app.discovery.base import RawEvent, SourceAdapter
from app.discovery.http import check_link
from app.discovery.normalize import (
    clean_text,
    infer_level,
    infer_topics,
    registration_status,
    slugify,
    themes_to_categories,
    utcnow,
)
from app.models import (
    Event,
    EventCategory,
    EventCategoryLink,
    EventChangeLog,
    EventSource,
    EventVerification,
    ModerationReport,
    Notification,
    RecommendationFeedback,
    RecommendationHistory,
    RegistrationClick,
    SavedEvent,
    Skill,
    SourceScan,
    TeamRequest,
)

logger = logging.getLogger("hackradar.discovery")

UPDATABLE_FIELDS = (
    "title",
    "description",
    "organizer_name",
    "organizer_website",
    "event_type",
    "format",
    "registration_status",
    "registration_url",
    "official_website",
    "registration_start",
    "registration_deadline",
    "event_start",
    "event_end",
    "timezone",
    "venue_name",
    "city",
    "state",
    "country",
    "latitude",
    "longitude",
    "registration_fee",
    "currency",
    "prize_pool",
    "prize_currency",
    "min_team_size",
    "max_team_size",
    "eligibility",
    "eligibility_rules",
    "required_skills",
    "preferred_skills",
    "experience_level",
    "learning_outcomes",
    "banner_url",
)

LinkResult = tuple[bool, "int | None", "str | None"]


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _normalized_url(url: str | None) -> str | None:
    if not url:
        return None
    return url.strip().rstrip("/").lower()


def _source_type(raw: RawEvent) -> str:
    if raw.source_name == "mlh":
        return "html"
    if raw.source_name == "codeforces":
        return "api"
    return "api"


def prepare_event(
    raw: RawEvent,
    *,
    valid_skills: set[str],
    valid_categories: set[str],
    now: datetime,
) -> dict:
    """Map a RawEvent to Event column values plus inferred categories."""
    text = " ".join([raw.title, raw.description or "", " ".join(raw.themes or [])])
    inferred_categories, inferred_skills = infer_topics(text, valid_skills, valid_categories)
    categories: list[str] = []
    for slug in [*themes_to_categories(raw.themes or [], valid_categories), *inferred_categories]:
        if slug not in categories:
            categories.append(slug)
    skills = inferred_skills

    status = registration_status(now, raw.registration_deadline, raw.registration_start)
    if raw.event_end is not None and raw.event_end <= now:
        status = "completed"

    return {
        "title": raw.title.strip()[:300],
        "description": clean_text(raw.description),
        "organizer_name": (raw.organizer_name or raw.source_name).strip()[:200],
        "organizer_website": raw.organizer_website,
        "event_type": raw.event_type,
        "format": raw.format,
        "status": "published",
        "registration_status": status,
        "registration_url": raw.registration_url or raw.official_website,
        "official_website": raw.official_website or raw.registration_url,
        "registration_start": raw.registration_start,
        "registration_deadline": raw.registration_deadline,
        "event_start": raw.event_start,
        "event_end": raw.event_end,
        "timezone": raw.timezone or "UTC",
        "venue_name": raw.venue_name,
        "city": raw.city or None,
        "state": raw.state or None,
        "country": raw.country or None,
        "latitude": raw.latitude,
        "longitude": raw.longitude,
        "registration_fee": raw.registration_fee or 0,
        "currency": raw.currency or "USD",
        "prize_pool": raw.prize_pool,
        "prize_currency": raw.prize_currency or raw.currency or "USD",
        "min_team_size": raw.min_team_size,
        "max_team_size": raw.max_team_size,
        "eligibility": raw.eligibility,
        "eligibility_rules": raw.eligibility_rules or {},
        "required_skills": [],
        "preferred_skills": skills[:8],
        "experience_level": infer_level(text),
        "learning_outcomes": skills[:5],
        "banner_url": raw.banner_url,
        "_categories": categories,
    }


def _unique_slug(db: Session, base: str, suffix: str) -> str:
    candidates = [base[:300], f"{base[:280]}-{suffix}"[:300]]
    for candidate in candidates:
        if candidate and db.scalar(select(Event.id).where(Event.slug == candidate)) is None:
            return candidate
    counter = 2
    while True:
        candidate = f"{base[:260]}-{suffix}-{counter}"
        if db.scalar(select(Event.id).where(Event.slug == candidate)) is None:
            return candidate
        counter += 1


def _set_categories(event: Event, slugs: list[str], categories: dict[str, EventCategory]) -> bool:
    current_ids = {link.category_id for link in event.categories}
    target = [slug for slug in slugs if slug in categories]
    if {categories[slug].id for slug in target} == current_ids:
        return False
    event.categories = [EventCategoryLink(category_id=categories[slug].id) for slug in target]
    return True


def _values_equal(field: str, old: object, new: object) -> bool:
    if isinstance(old, datetime) or isinstance(new, datetime):
        return _as_utc(old if isinstance(old, datetime) else None) == _as_utc(  # type: ignore[arg-type]
            new if isinstance(new, datetime) else None
        )
    if field in ("registration_fee", "prize_pool"):
        if (old is None) != (new is None):
            return False
        if old is None:
            return True
        try:
            return float(old) == float(new)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return old == new
    return old == new


def create_event(
    db: Session,
    raw: RawEvent,
    prepared: dict,
    categories: dict[str, EventCategory],
    now: datetime,
) -> Event:
    payload = {key: value for key, value in prepared.items() if not key.startswith("_")}
    event = Event(
        slug=_unique_slug(db, slugify(prepared["title"], 80), raw.source_name),
        discovered_at=now,
        last_updated_at=now,
        verification_status="unverified",
        **payload,
    )
    db.add(event)
    db.flush()
    _set_categories(event, prepared["_categories"], categories)
    event.sources.append(
        EventSource(
            source_name=raw.source_name,
            source_event_id=raw.source_event_id,
            source_url=raw.source_url,
            source_type=_source_type(raw),
            raw_data=raw.raw or {},
            first_seen_at=now,
            last_seen_at=now,
        )
    )
    db.flush()
    return event


def apply_update(
    db: Session,
    event: Event,
    prepared: dict,
    categories: dict[str, EventCategory],
    now: datetime,
) -> bool:
    changed = False
    for field in UPDATABLE_FIELDS:
        if field not in prepared:
            continue
        new_value = prepared[field]
        old_value = getattr(event, field)
        if _values_equal(field, old_value, new_value):
            continue
        setattr(event, field, new_value)
        db.add(
            EventChangeLog(
                event_id=event.id,
                changed_field=field,
                old_value=str(old_value)[:500] if old_value is not None else None,
                new_value=str(new_value)[:500] if new_value is not None else None,
                changed_at=now,
            )
        )
        changed = True
    if _set_categories(event, prepared["_categories"], categories):
        changed = True
    if changed:
        event.last_updated_at = now
    return changed


def _find_event_by_url(db: Session, url: str | None) -> Event | None:
    key = _normalized_url(url)
    if not key:
        return None
    candidates = db.scalars(
        select(Event).where(Event.registration_url.is_not(None), Event.deleted_at.is_(None))
    ).all()
    for candidate in candidates:
        if _normalized_url(candidate.registration_url) == key:
            return candidate
    return None


def refresh_statuses(db: Session, now: datetime) -> None:
    """Update registration status from dates and archive events that ended long ago."""
    events = db.scalars(select(Event).where(Event.status.in_(["published", "archived"]), Event.deleted_at.is_(None))).all()
    for event in events:
        end = _as_utc(event.event_end)
        deadline = _as_utc(event.registration_deadline)
        if event.status == "archived":
            continue
        if end is not None and end <= now:
            new_status = "completed"
        elif deadline is not None and deadline <= now:
            new_status = "closed"
        elif deadline is not None and deadline <= now + timedelta(days=3) and event.registration_status in ("open", "closing_soon", "not_open"):
            new_status = "closing_soon"
        elif deadline is not None and deadline > now + timedelta(days=3) and event.registration_status in ("open", "closing_soon"):
            new_status = "open"
        else:
            new_status = event.registration_status
        if new_status != event.registration_status:
            db.add(
                EventChangeLog(
                    event_id=event.id,
                    changed_field="registration_status",
                    old_value=event.registration_status,
                    new_value=new_status,
                    changed_at=now,
                )
            )
            event.registration_status = new_status
        if end is not None and end < now - timedelta(days=30):
            event.status = "archived"


def _safe_check(checker: Callable[[str], LinkResult], url: str) -> LinkResult:
    try:
        return checker(url)
    except Exception as exc:  # A link check must never stop a scan.
        return False, None, str(exc)[:200]


def _check_links(
    db: Session,
    events: list[Event],
    now: datetime,
    source_stats: dict,
    worker_count: int,
    checker: Callable[[str], LinkResult],
) -> None:
    urls = [event.registration_url or "" for event in events]
    with ThreadPoolExecutor(max_workers=max(1, min(worker_count, len(urls)))) as pool:
        results = list(pool.map(lambda url: _safe_check(checker, url), urls))
    for event, (ok, code, error) in zip(events, results):
        if ok:
            event.verification_status = "official_link_checked"
            event.last_verified_at = now
            source_stats["link_checked"] += 1
            evidence_status = "official_link_checked"
            summary = f"Registration link responded with HTTP {code}"
            confidence = 1.0
        else:
            event.verification_status = "needs_review"
            event.last_verified_at = None
            source_stats["needs_review"] += 1
            evidence_status = "needs_review"
            summary = f"Registration link check failed: {error or 'no response'}"
            confidence = 0.0
        db.add(
            EventVerification(
                event_id=event.id,
                verification_type="registration_link_check",
                verification_status=evidence_status,
                evidence_url=event.registration_url,
                evidence_summary=summary[:500],
                confidence_score=confidence,
                verified_at=now,
            )
        )


def run_discovery(
    db: Session,
    *,
    sources: list[str] | None = None,
    adapters: list[SourceAdapter] | None = None,
    check_links: bool = True,
    max_link_checks: int = 200,
    link_workers: int = 8,
    now: datetime | None = None,
    link_checker: Callable[[str], LinkResult] = check_link,
    log: Callable[[str], None] | None = print,
) -> dict:
    """Fetch every adapter, upsert events and record a SourceScan per source."""
    now = now or utcnow()
    selected = adapters if adapters is not None else get_adapters(sources)
    valid_skills = set(db.scalars(select(Skill.name)).all())
    categories = {category.slug: category for category in db.scalars(select(EventCategory)).all()}
    valid_categories = set(categories)
    stats: dict = {
        "started_at": now.isoformat(),
        "discovered": 0,
        "updated": 0,
        "unchanged": 0,
        "attached": 0,
        "rejected": 0,
        "link_checked": 0,
        "needs_review": 0,
        "sources": {},
        "errors": [],
    }
    remaining_checks = max(0, max_link_checks)

    for adapter in selected:
        source_stats = {
            "status": "success",
            "fetched": 0,
            "discovered": 0,
            "updated": 0,
            "unchanged": 0,
            "attached": 0,
            "rejected": 0,
            "link_checked": 0,
            "needs_review": 0,
        }
        try:
            raw_events = adapter.fetch()
        except Exception as exc:
            message = f"{type(exc).__name__}: {exc}"[:300]
            db.add(
                SourceScan(
                    source_name=adapter.name,
                    started_at=utcnow(),
                    completed_at=utcnow(),
                    status="failed",
                    error_message=str(exc)[:1000],
                )
            )
            db.commit()
            source_stats["status"] = "failed"
            source_stats["error"] = message
            stats["sources"][adapter.name] = source_stats
            stats["errors"].append(f"{adapter.name}: {message}")
            if log:
                log(f"[{adapter.name}] fetch failed: {message}")
            continue

        source_stats["fetched"] = len(raw_events)
        scan = SourceScan(source_name=adapter.name, started_at=utcnow(), status="running")
        db.add(scan)
        db.flush()
        new_events: list[tuple[Event, RawEvent]] = []
        seen_urls: set[str] = set()

        for raw in raw_events:
            try:
                prepared = prepare_event(
                    raw, valid_skills=valid_skills, valid_categories=valid_categories, now=now
                )
            except Exception:
                logger.exception("Could not normalize %s event %s", raw.source_name, raw.source_event_id)
                source_stats["rejected"] += 1
                stats["rejected"] += 1
                continue
            reg_key = _normalized_url(prepared["registration_url"])
            if not reg_key:
                source_stats["rejected"] += 1
                stats["rejected"] += 1
                continue
            if reg_key in seen_urls:
                source_stats["rejected"] += 1
                stats["rejected"] += 1
                continue
            seen_urls.add(reg_key)

            source = db.scalar(
                select(EventSource).where(
                    EventSource.source_name == raw.source_name,
                    EventSource.source_event_id == raw.source_event_id,
                )
            )
            event: Event | None = None
            if source is not None:
                source.last_seen_at = now
                event = db.get(Event, source.event_id)
                if event is not None and event.deleted_at is None:
                    if apply_update(db, event, prepared, categories, now):
                        source_stats["updated"] += 1
                        stats["updated"] += 1
                    else:
                        source_stats["unchanged"] += 1
                        stats["unchanged"] += 1
                continue

            existing = _find_event_by_url(db, prepared["registration_url"])
            if existing is not None:
                existing.sources.append(
                    EventSource(
                        source_name=raw.source_name,
                        source_event_id=raw.source_event_id,
                        source_url=raw.source_url,
                        source_type=_source_type(raw),
                        raw_data=raw.raw or {},
                        first_seen_at=now,
                        last_seen_at=now,
                    )
                )
                if apply_update(db, existing, prepared, categories, now):
                    source_stats["updated"] += 1
                    stats["updated"] += 1
                else:
                    source_stats["unchanged"] += 1
                    stats["unchanged"] += 1
                source_stats["attached"] += 1
                stats["attached"] += 1
                continue

            event = create_event(db, raw, prepared, categories, now)
            new_events.append((event, raw))
            source_stats["discovered"] += 1
            stats["discovered"] += 1

        db.commit()

        if check_links and remaining_checks > 0:
            to_check = [event for event, _raw in new_events]
            checked_ids = {event.id for event in to_check}
            # Retry events from earlier scans whose link was never checked.
            pending = db.scalars(
                select(Event)
                .join(EventSource, EventSource.event_id == Event.id)
                .where(
                    EventSource.source_name == adapter.name,
                    Event.verification_status == "unverified",
                    Event.registration_url.is_not(None),
                    Event.deleted_at.is_(None),
                )
                .limit(remaining_checks + len(checked_ids))
            ).unique().all()
            for event in pending:
                if event.id not in checked_ids:
                    to_check.append(event)
                    checked_ids.add(event.id)
            to_check = [event for event in to_check if event.registration_url][:remaining_checks]
            if to_check:
                remaining_checks -= len(to_check)
                _check_links(db, to_check, now, source_stats, link_workers, link_checker)
                stats["link_checked"] += source_stats["link_checked"]
                stats["needs_review"] += source_stats["needs_review"]
                db.commit()

        scan.completed_at = utcnow()
        scan.status = "success"
        scan.events_discovered = source_stats["discovered"]
        scan.events_updated = source_stats["updated"] + source_stats["attached"]
        scan.events_rejected = source_stats["rejected"]
        db.add(scan)
        db.commit()
        stats["sources"][adapter.name] = source_stats
        if log:
            log(
                f"[{adapter.name}] fetched={source_stats['fetched']} new={source_stats['discovered']} "
                f"updated={source_stats['updated']} unchanged={source_stats['unchanged']} "
                f"attached={source_stats['attached']} rejected={source_stats['rejected']} "
                f"link_ok={source_stats['link_checked']} needs_review={source_stats['needs_review']}"
            )

    refresh_statuses(db, now)
    db.commit()
    return stats


def purge_sample_events(db: Session) -> int:
    """Delete development sample events (source_name == 'seed') and their user data."""
    sample_ids = list(
        db.scalars(select(Event.id).join(EventSource).where(EventSource.source_name == "seed")).unique().all()
    )
    if not sample_ids:
        return 0
    for model in (
        SavedEvent,
        RegistrationClick,
        RecommendationFeedback,
        RecommendationHistory,
        EventVerification,
        EventChangeLog,
        EventCategoryLink,
        EventSource,
        TeamRequest,
    ):
        db.execute(delete(model).where(model.event_id.in_(sample_ids)))
    db.execute(update(Notification).where(Notification.event_id.in_(sample_ids)).values(event_id=None))
    db.execute(update(ModerationReport).where(ModerationReport.event_id.in_(sample_ids)).values(event_id=None))
    db.execute(delete(Event).where(Event.id.in_(sample_ids)))
    db.commit()
    return len(sample_ids)

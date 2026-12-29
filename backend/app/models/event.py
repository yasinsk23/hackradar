import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, Numeric, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.taxonomy import EventCategory

EVENT_TYPES = (
    "hackathon",
    "tech_fest",
    "coding_competition",
    "workshop",
    "bootcamp",
    "innovation_challenge",
    "conference",
    "other",
)
EVENT_FORMATS = ("online", "offline", "hybrid")
EVENT_STATUSES = ("draft", "published", "suspended", "archived")
VERIFICATION_STATUSES = (
    "verified_source",
    "official_link_checked",
    "recently_revalidated",
    "needs_review",
    "unverified",
    "suspended",
)
REGISTRATION_STATUSES = (
    "not_open",
    "open",
    "closing_soon",
    "closed",
    "completed",
    "postponed",
    "cancelled",
    "needs_revalidation",
)
EXPERIENCE_LEVELS = ("beginner", "intermediate", "advanced", "any")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Event(Base):
    __tablename__ = "events"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title: Mapped[str] = mapped_column(String(300), nullable=False, index=True)
    slug: Mapped[str] = mapped_column(String(320), unique=True, nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    organizer_name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    organizer_website: Mapped[str | None] = mapped_column(String(500), nullable=True)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False, default="hackathon", index=True)
    format: Mapped[str] = mapped_column(String(20), nullable=False, default="online", index=True)

    status: Mapped[str] = mapped_column(String(20), nullable=False, default="published", index=True)
    verification_status: Mapped[str] = mapped_column(String(30), nullable=False, default="unverified")
    registration_status: Mapped[str] = mapped_column(String(30), nullable=False, default="open", index=True)

    registration_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    official_website: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    registration_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    registration_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    event_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    event_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    timezone: Mapped[str] = mapped_column(String(60), nullable=False, default="Asia/Kolkata")

    venue_name: Mapped[str | None] = mapped_column(String(300), nullable=True)
    city: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    state: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    country: Mapped[str | None] = mapped_column(String(120), nullable=True, default="India")
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)

    registration_fee: Mapped[float] = mapped_column(Numeric(10, 2), nullable=False, default=0)
    currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    prize_pool: Mapped[float | None] = mapped_column(Numeric(14, 2), nullable=True)
    prize_currency: Mapped[str] = mapped_column(String(10), nullable=False, default="INR")
    min_team_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_team_size: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Human-readable eligibility text plus structured rules.
    # Rules keys (all optional): degrees, states, countries, min_graduation_year,
    # max_graduation_year, min_age, max_age, team_required.
    eligibility: Mapped[str | None] = mapped_column(Text, nullable=True)
    eligibility_rules: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)

    required_skills: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    preferred_skills: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    experience_level: Mapped[str] = mapped_column(String(20), nullable=False, default="any")
    learning_outcomes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    banner_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)

    discovered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    sources: Mapped[list["EventSource"]] = relationship(back_populates="event", cascade="all, delete-orphan")
    categories: Mapped[list["EventCategoryLink"]] = relationship(back_populates="event", cascade="all, delete-orphan")


class EventCategoryLink(Base):
    __tablename__ = "event_categories"

    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("events.id", ondelete="CASCADE"), primary_key=True
    )
    category_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("event_category_defs.id", ondelete="CASCADE"), primary_key=True
    )

    event: Mapped[Event] = relationship(back_populates="categories")
    category: Mapped[EventCategory] = relationship()


class EventSource(Base):
    __tablename__ = "event_sources"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_name: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    source_event_id: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source_url: Mapped[str] = mapped_column(String(1000), nullable=False)
    source_type: Mapped[str] = mapped_column(String(40), nullable=False, default="manual")
    raw_data: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    event: Mapped[Event] = relationship(back_populates="sources")


class EventVerification(Base):
    __tablename__ = "event_verifications"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True
    )
    verification_type: Mapped[str] = mapped_column(String(60), nullable=False)
    verification_status: Mapped[str] = mapped_column(String(40), nullable=False)
    evidence_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    evidence_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    confidence_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class EventChangeLog(Base):
    __tablename__ = "event_change_logs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True
    )
    changed_field: Mapped[str] = mapped_column(String(100), nullable=False)
    old_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    new_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class SourceScan(Base):
    __tablename__ = "source_scans"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_name: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="running")
    events_discovered: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    events_updated: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    events_rejected: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)


from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.discovery.adapters import CodeforcesAdapter, DevfolioAdapter, DevpostAdapter, MlhAdapter
from app.discovery.base import RawEvent
from app.discovery.normalize import (
    infer_topics,
    normalize_country,
    parse_devpost_dates,
    parse_prize,
    registration_status,
)
from app.discovery.pipeline import purge_sample_events, run_discovery
from app.models import Event, EventSource, EventVerification, SourceScan
from scripts.seed import seed_taxonomy

NOW = datetime(2026, 12, 29, 12, 0, tzinfo=timezone.utc)


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    with Session() as session:
        seed_taxonomy(session)
        yield session
    engine.dispose()


class FakeAdapter:
    def __init__(self, name: str, events: list[RawEvent]):
        self.name = name
        self.display_name = name
        self.events = events

    def fetch(self) -> list[RawEvent]:
        return self.events


class BrokenAdapter:
    name = "broken"
    display_name = "Broken"

    def fetch(self) -> list[RawEvent]:
        raise RuntimeError("network down")


def raw_event(**overrides) -> RawEvent:
    data = dict(
        source_name="fake",
        source_event_id="evt-1",
        source_url="https://example.com/events/1",
        title="AI Builders Sprint",
        organizer_name="Fake Org",
        event_type="hackathon",
        format="online",
        description="A machine learning hackathon for students using Python and React.",
        registration_url="https://example.com/events/1/register",
        official_website="https://example.com/events/1",
        registration_deadline=NOW + timedelta(days=10),
        event_start=NOW + timedelta(days=20),
        event_end=NOW + timedelta(days=22),
        timezone="UTC",
        themes=["Machine Learning/AI"],
    )
    data.update(overrides)
    return RawEvent(**data)


def ok_check(url: str) -> tuple[bool, int | None, str | None]:
    return True, 200, None


def failing_check(url: str) -> tuple[bool, int | None, str | None]:
    return False, 403, "HTTP 403"


def test_normalize_helpers():
    start, end = parse_devpost_dates("Nov 11, 2026 - Jan 11, 2027")
    assert start == datetime(2026, 11, 11, tzinfo=timezone.utc)
    assert end == datetime(2027, 1, 11, 23, 59, 59, tzinfo=timezone.utc)
    start, end = parse_devpost_dates("Dec 01 - 31, 2026")
    assert start == datetime(2026, 12, 1, tzinfo=timezone.utc)
    assert end == datetime(2026, 12, 31, 23, 59, 59, tzinfo=timezone.utc)
    assert parse_devpost_dates(None) == (None, None)

    assert parse_prize("$<span data-currency-value>10,000</span>") == 10000.0
    assert parse_prize("$<span>0</span>") is None

    assert normalize_country("IN") == "India"
    assert normalize_country("India") == "India"

    categories, skills = infer_topics(
        "An AI and React hackathon building web apps",
        {"Python", "React", "Machine Learning"},
        {"ai-ml", "web-dev"},
    )
    assert "ai-ml" in categories and "web-dev" in categories
    assert "React" in skills

    assert registration_status(NOW, NOW - timedelta(days=1)) == "closed"
    assert registration_status(NOW, NOW + timedelta(days=1)) == "closing_soon"
    assert registration_status(NOW, NOW + timedelta(days=10)) == "open"
    assert registration_status(NOW, None, NOW + timedelta(days=2)) == "not_open"


def test_devpost_adapter_parses_payload(monkeypatch):
    payload = {
        "hackathons": [
            {
                "id": 32026,
                "title": "Open Agentic Web Challenge",
                "displayed_location": {"icon": "globe", "location": "Online"},
                "open_state": "open",
                "thumbnail_url": "//cdn.example.com/thumb.png",
                "url": "https://example.devpost.com/",
                "submission_period_dates": "Nov 11, 2026 - Jan 11, 2027",
                "themes": [{"id": 6, "name": "Machine Learning/AI"}, {"id": 25, "name": "Web"}],
                "prize_amount": "$<span data-currency-value>10,000</span>",
                "organization_name": "Cognizant",
                "invite_only": False,
            }
        ],
        "meta": {"total_count": 1, "per_page": 9},
    }
    monkeypatch.setattr("app.discovery.adapters.devpost.fetch_json", lambda url: payload)
    events = DevpostAdapter().fetch()
    assert len(events) == 1
    event = events[0]
    assert event.title == "Open Agentic Web Challenge"
    assert event.organizer_name == "Cognizant"
    assert event.format == "online"
    assert event.registration_url == "https://example.devpost.com/"
    assert event.event_start == datetime(2026, 11, 11, tzinfo=timezone.utc)
    assert event.registration_deadline == datetime(2027, 1, 11, 23, 59, 59, tzinfo=timezone.utc)
    assert event.prize_pool == 10000.0
    assert event.banner_url == "https://cdn.example.com/thumb.png"


def test_devfolio_adapter_parses_item():
    item = {
        "uuid": "abc123",
        "name": "DUHacks 6.0",
        "slug": "duhacks6",
        "tagline": "Overtake the Ordinary",
        "desc": "**Great ideas** deserve more than a starting line. [Rules](https://example.com/rules)",
        "team_min": 1,
        "team_size": 4,
        "starts_at": "2027-03-13T03:30:00.000Z",
        "ends_at": "2027-03-14T13:00:00.000Z",
        "is_online": False,
        "city": "Kolkata",
        "country": "India",
        "themes": [{"name": "AI"}],
        "hackathon_setting": {
            "subdomain": "duhacks6",
            "site": "https://duhacks6.tech/",
            "reg_ends_at": "2027-01-27T18:30:00.000Z",
            "paid": False,
            "location_latitude": 22.57,
            "location_longitude": 88.36,
        },
        "cover_img": "https://assets.example.com/cover.png",
    }
    raw = DevfolioAdapter.parse_item(item)
    assert raw is not None
    assert raw.registration_url == "https://duhacks6.devfolio.co/"
    assert raw.official_website == "https://duhacks6.tech/"
    assert raw.format == "offline"
    assert raw.city == "Kolkata" and raw.country == "India"
    assert raw.min_team_size == 1 and raw.max_team_size == 4
    assert raw.currency == "INR"
    assert raw.registration_deadline == datetime(2027, 1, 27, 18, 30, tzinfo=timezone.utc)
    assert "**" not in raw.description and "[Rules]" not in raw.description


def test_codeforces_adapter_keeps_only_upcoming(monkeypatch):
    start = datetime(2027, 1, 7, 14, 35, tzinfo=timezone.utc)
    payload = {
        "status": "OK",
        "result": [
            {
                "id": 2307,
                "name": "Codeforces Round (Div. 2)",
                "type": "CF",
                "phase": "BEFORE",
                "durationSeconds": 7200,
                "startTimeSeconds": int(start.timestamp()),
            },
            {
                "id": 2300,
                "name": "Old Round",
                "type": "CF",
                "phase": "FINISHED",
                "durationSeconds": 7200,
                "startTimeSeconds": 1700000000,
            },
        ],
    }
    monkeypatch.setattr("app.discovery.adapters.codeforces.fetch_json", lambda url: payload)
    events = CodeforcesAdapter().fetch()
    assert [event.source_event_id for event in events] == ["2307"]
    event = events[0]
    assert event.event_type == "coding_competition"
    assert event.registration_url == "https://codeforces.com/contests/2307"
    assert event.registration_deadline == event.event_start == start
    assert event.event_end == start + timedelta(hours=2)


def test_mlh_adapter_parses_schema_org_markup():
    page = (
        '<div><a href="https://brebeufhackathon.com/?utm_source=mlh" target="_blank" itemScope="" '
        'itemType="https://schema.org/Event">'
        '<meta itemProp="url" content="https://brebeufhackathon.com/"/>'
        '<meta itemProp="eventAttendanceMode" content="https://schema.org/OfflineEventAttendanceMode"/>'
        '<meta itemProp="image" content="https://mlhusercontent.com/logo.png"/>'
        '<meta itemProp="startDate" content="2027-01-08T21:30:00Z"/>'
        '<meta itemProp="endDate" content="2027-01-09T23:30:00Z"/>'
        '<div itemProp="location" itemScope="" itemType="https://schema.org/Place">'
        "<span itemProp=\"name\">Montreal<!-- -->, Quebec</span>"
        '<div itemProp="address" itemScope="" itemType="https://schema.org/PostalAddress">'
        '<meta itemProp="addressLocality" content="Montreal"/>'
        '<meta itemProp="addressRegion" content="Quebec"/>'
        '<meta itemProp="addressCountry" content="CA"/>'
        "</div></div><div><h4 >Br\u00e9beufHx 10.0</h4></div></a></div>"
    )
    events = MlhAdapter.parse(page)
    assert len(events) == 1
    event = events[0]
    assert event.title == "Br\u00e9beufHx 10.0"
    assert event.registration_url == "https://brebeufhackathon.com/"
    assert event.format == "offline"
    assert event.city == "Montreal" and event.state == "Quebec" and event.country == "Canada"
    assert event.event_start == datetime(2027, 1, 8, 21, 30, tzinfo=timezone.utc)
    assert event.registration_deadline is None


def test_pipeline_discovers_updates_and_dedupes(db):
    adapter = FakeAdapter("fake", [raw_event()])
    first = run_discovery(db, adapters=[adapter], now=NOW, link_checker=ok_check, log=None)
    assert first["discovered"] == 1 and first["updated"] == 0

    event = db.scalar(select(Event).where(Event.title == "AI Builders Sprint"))
    assert event is not None
    assert event.verification_status == "official_link_checked"
    assert event.last_verified_at is not None and event.last_verified_at.replace(tzinfo=timezone.utc) == NOW
    assert "ai-ml" in [link.category.slug for link in event.categories]
    assert "Python" in event.preferred_skills
    assert event.registration_status == "open"
    assert db.scalar(select(EventVerification).where(EventVerification.event_id == event.id)) is not None

    second = run_discovery(db, adapters=[adapter], now=NOW + timedelta(hours=1), link_checker=ok_check, log=None)
    assert second["discovered"] == 0 and second["unchanged"] == 1 and second["updated"] == 0

    moved = raw_event(registration_deadline=NOW + timedelta(days=12))
    third = run_discovery(
        db, adapters=[FakeAdapter("fake", [moved])], now=NOW + timedelta(hours=2), link_checker=ok_check, log=None
    )
    assert third["updated"] == 1
    db.refresh(event)
    assert event.registration_deadline.replace(tzinfo=timezone.utc) == NOW + timedelta(days=12)

    other = raw_event(source_name="fake2", source_event_id="other-1")
    fourth = run_discovery(
        db, adapters=[FakeAdapter("fake2", [other])], now=NOW + timedelta(hours=3), link_checker=ok_check, log=None
    )
    assert fourth["discovered"] == 0 and fourth["attached"] == 1
    assert db.scalar(select(func.count()).select_from(Event)) == 1
    assert db.scalar(select(func.count()).select_from(EventSource)) == 2
    scans = db.scalars(select(SourceScan)).all()
    assert {scan.source_name for scan in scans} == {"fake", "fake2"}


def test_failed_link_check_marks_needs_review(db):
    stats = run_discovery(
        db,
        adapters=[
            FakeAdapter(
                "fake",
                [raw_event(source_event_id="bad-1", registration_url="https://example.com/bad")],
            )
        ],
        now=NOW,
        link_checker=failing_check,
        log=None,
    )
    assert stats["needs_review"] == 1
    event = db.scalar(select(Event).where(Event.title == "AI Builders Sprint"))
    assert event.verification_status == "needs_review"
    assert event.last_verified_at is None


def test_source_failure_is_recorded(db):
    stats = run_discovery(db, adapters=[BrokenAdapter()], now=NOW, link_checker=ok_check, log=None)
    assert stats["errors"] and "network down" in stats["errors"][0]
    scan = db.scalar(select(SourceScan))
    assert scan.status == "failed" and "network down" in (scan.error_message or "")


def test_past_events_are_marked_completed(db):
    ended = raw_event(
        source_event_id="past-1",
        title="Finished Hack",
        registration_url="https://example.com/past",
        registration_deadline=NOW - timedelta(days=3),
        event_start=NOW - timedelta(days=5),
        event_end=NOW - timedelta(days=4),
    )
    run_discovery(db, adapters=[FakeAdapter("fake", [ended])], now=NOW, link_checker=ok_check, log=None)
    event = db.scalar(select(Event).where(Event.title == "Finished Hack"))
    assert event.registration_status == "completed"


def test_purge_sample_events_removes_only_samples(db):
    sample = Event(title="Sample Hack", slug="sample-hack", organizer_name="Sample Org")
    sample.sources = [
        EventSource(source_name="seed", source_url="https://example.invalid/sample", source_type="seed")
    ]
    real = Event(title="Real Hack", slug="real-hack", organizer_name="Real Org")
    real.sources = [EventSource(source_name="devpost", source_url="https://example.com/real", source_type="api")]
    db.add_all([sample, real])
    db.commit()
    assert purge_sample_events(db) == 1
    assert db.scalars(select(Event.title)).all() == ["Real Hack"]

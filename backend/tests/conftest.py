import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ["DATABASE_URL"] = "sqlite:///./test_hackradar.db"
os.environ["JWT_SECRET"] = "test-secret-key"
os.environ["AUTO_CREATE_SCHEMA"] = "false"
os.environ["DISCOVERY_AUTO_REFRESH"] = "false"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (  # noqa: E402
    Event,
    EventCategory,
    EventCategoryLink,
    EventSource,
    User,
)
from scripts.seed import seed_taxonomy  # noqa: E402

TEST_DB = Path(__file__).resolve().parents[1] / "test_hackradar.db"
API = "/api/v1"


@pytest.fixture(scope="session", autouse=True)
def _database():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_taxonomy(db)
        now = datetime.now(timezone.utc)
        categories = {c.slug: c for c in db.scalars(select(EventCategory)).all()}

        def add_event(**overrides):
            category_slugs = overrides.pop("_categories", [])
            data = dict(
                title="Test Event",
                slug="test-event",
                description="A test event",
                organizer_name="Test Org",
                event_type="hackathon",
                format="offline",
                status="published",
                verification_status="verified_source",
                registration_status="open",
                registration_url="https://devfolio.co/test-event",
                registration_start=now - timedelta(days=1),
                registration_deadline=now + timedelta(days=5),
                event_start=now + timedelta(days=10),
                event_end=now + timedelta(days=12),
                city="Hyderabad",
                state="Telangana",
                country="India",
                latitude=17.385,
                longitude=78.4867,
                registration_fee=0,
                min_team_size=1,
                max_team_size=4,
                eligibility="Open to all",
                eligibility_rules={},
                required_skills=[],
                preferred_skills=[],
                experience_level="any",
                learning_outcomes=[],
                banner_url=None,
            )
            data.update(overrides)
            event = Event(**data)
            event.sources = [
                EventSource(source_name="test", source_url="https://example.com/e", source_type="test")
            ]
            for slug in category_slugs:
                event.categories.append(EventCategoryLink(category_id=categories[slug].id))
            db.add(event)
            db.flush()
            return event

        add_event(
            title="AI Builders Hackathon",
            slug="ai-builders-hackathon",
            organizer_name="AI Org",
            required_skills=["Python", "Machine Learning"],
            preferred_skills=["Deep Learning"],
            experience_level="intermediate",
            learning_outcomes=["Machine Learning"],
            registration_deadline=now + timedelta(hours=12),
            _categories=["ai-ml"],
        )
        add_event(
            title="Online Python Workshop",
            slug="online-python-workshop",
            format="online",
            city=None,
            state=None,
            latitude=None,
            longitude=None,
            event_type="workshop",
            required_skills=[],
            preferred_skills=["Python"],
            experience_level="beginner",
            registration_fee=0,
            registration_deadline=now + timedelta(days=20),
            event_start=now + timedelta(days=25),
            event_end=now + timedelta(days=25, hours=3),
        )
        add_event(
            title="Bengaluru Cloud Meetup",
            slug="bengaluru-cloud-meetup",
            city="Bengaluru",
            state="Karnataka",
            latitude=12.97,
            longitude=77.59,
            event_type="conference",
            experience_level="any",
            registration_deadline=now + timedelta(days=15),
            _categories=["cloud-devops"],
        )
        add_event(
            title="Restricted Advanced AI Conference",
            slug="restricted-advanced-ai-conference",
            format="online",
            city=None,
            state=None,
            latitude=None,
            longitude=None,
            event_type="conference",
            required_skills=["Deep Learning"],
            experience_level="advanced",
            eligibility_rules={"states": ["Kerala"]},
            _categories=["ai-ml"],
        )
        add_event(
            title="Past Hackathon",
            slug="past-hackathon",
            registration_deadline=now - timedelta(days=10),
            event_start=now - timedelta(days=8),
            event_end=now - timedelta(days=6),
            registration_status="completed",
        )
        db.commit()
    yield
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    if TEST_DB.exists():
        TEST_DB.unlink()


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


_counter = {"n": 0}


@pytest.fixture()
def registered_client(client):
    _counter["n"] += 1
    n = _counter["n"]
    response = client.post(
        f"{API}/auth/register",
        json={"email": f"user{n}@example.com", "full_name": f"User {n}", "password": "Password123!"},
    )
    assert response.status_code == 201, response.text
    data = response.json()
    client.headers.update({"Authorization": f"Bearer {data['access_token']}"})
    return client, data


def make_user_ready(client) -> None:
    """Fill the demo profile so recommendations have data to work with."""
    client.put(
        f"{API}/users/profile",
        json={
            "college_name": "Test College",
            "degree": "B.Tech",
            "academic_year": 3,
            "graduation_year": 2027,
            "city": "Hyderabad",
            "state": "Telangana",
            "country": "India",
            "latitude": 17.385,
            "longitude": 78.4867,
            "preferred_radius_km": 50,
        },
    )
    taxonomy = client.get(f"{API}/meta/taxonomy").json()
    skills = {s["name"]: s["id"] for s in taxonomy["skills"]}
    interests = {i["name"]: i["id"] for i in taxonomy["interests"]}
    goals = {g["name"]: g["id"] for g in taxonomy["learning_goals"]}
    client.put(
        f"{API}/users/skills",
        json={
            "skills": [
                {"skill_id": skills["Python"], "proficiency": 3},
                {"skill_id": skills["Machine Learning"], "proficiency": 2},
            ]
        },
    )
    client.put(
        f"{API}/users/interests",
        json={
            "interest_ids": [interests["Artificial Intelligence"], interests["Machine Learning"]],
            "custom_interests": [],
        },
    )
    client.put(
        f"{API}/users/learning-goals",
        json={"goal_ids": [goals["Learn new technologies"], goals["Build projects"]]},
    )

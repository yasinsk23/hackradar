"""Development seed data for HackRadar: taxonomy and a demo student.

Run from backend/:  python scripts/seed.py

Events are NOT seeded here. Real opportunities come from the live discovery
engine (scripts/discover.py) or verified submissions. Any old sample events
(source_name == "seed") are removed when this script runs.
"""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.database import SessionLocal, create_schema  # noqa: E402
from app.discovery.pipeline import purge_sample_events  # noqa: E402
from app.models import (  # noqa: E402
    Event,
    EventCategory,
    Interest,
    LearningGoal,
    Notification,
    Skill,
    StudentLearningGoal,
    StudentSkill,
    User,
    UserInterest,
    UserProfile,
)
from app.security import hash_password  # noqa: E402

INTERESTS: dict[str, list[str]] = {
    "Programming": ["Python", "C", "C++", "Java", "JavaScript", "TypeScript", "Rust", "Go"],
    "Development": [
        "Frontend Development",
        "Backend Development",
        "Full-Stack Development",
        "Android Development",
        "iOS Development",
        "Game Development",
    ],
    "Artificial Intelligence": [
        "Artificial Intelligence",
        "Machine Learning",
        "Deep Learning",
        "Generative AI",
        "Natural Language Processing",
        "Computer Vision",
    ],
    "Data": ["Data Science", "Data Analytics", "Data Engineering", "Big Data"],
    "Infrastructure": ["Cloud Computing", "DevOps", "Cybersecurity", "Networking", "Database Systems"],
    "Emerging Technologies": [
        "Blockchain",
        "Web3",
        "Robotics",
        "Internet of Things",
        "Embedded Systems",
        "AR/VR",
    ],
}

SKILLS: dict[str, list[str]] = {
    "Programming": ["Python", "C", "C++", "Java", "JavaScript", "TypeScript", "Rust", "Go", "Kotlin", "Swift"],
    "Web": ["React", "Node.js", "Next.js", "Django", "FastAPI", "HTML/CSS"],
    "Mobile": ["Android Development", "iOS Development", "Flutter"],
    "AI/ML": [
        "Artificial Intelligence",
        "Machine Learning",
        "Deep Learning",
        "Generative AI",
        "Natural Language Processing",
        "Computer Vision",
        "TensorFlow",
        "PyTorch",
    ],
    "Data": ["Data Science", "Data Analytics", "Data Engineering", "Big Data", "PostgreSQL", "MySQL", "MongoDB"],
    "Infrastructure": [
        "Cloud Computing",
        "DevOps",
        "Cybersecurity",
        "Networking",
        "Docker",
        "Kubernetes",
        "Linux",
    ],
    "Emerging Tech": [
        "Blockchain",
        "Web3",
        "Robotics",
        "Internet of Things",
        "Embedded Systems",
        "Arduino",
    ],
    "Tools": ["Git"],
}

LEARNING_GOALS = [
    "Learn new technologies",
    "Improve programming skills",
    "Gain practical experience",
    "Build projects",
    "Win competitions",
    "Build a portfolio",
    "Network with developers",
    "Explore career paths",
    "Prepare for internships",
    "Improve problem-solving abilities",
]

CATEGORIES = {
    "ai-ml": "AI & Machine Learning",
    "web-dev": "Web Development",
    "mobile": "Mobile Development",
    "data": "Data Science",
    "cybersecurity": "Cybersecurity",
    "cloud-devops": "Cloud & DevOps",
    "blockchain-web3": "Blockchain & Web3",
    "robotics-iot": "Robotics & IoT",
    "game-dev": "Game Development",
    "competitive-programming": "Competitive Programming",
}


def seed_taxonomy(db: Session) -> None:
    for category, names in INTERESTS.items():
        for name in names:
            if db.scalar(select(Interest).where(Interest.name == name)) is None:
                db.add(Interest(name=name, category=category))
    for category, names in SKILLS.items():
        for name in names:
            if db.scalar(select(Skill).where(Skill.name == name)) is None:
                db.add(Skill(name=name, category=category))
    for name in LEARNING_GOALS:
        if db.scalar(select(LearningGoal).where(LearningGoal.name == name)) is None:
            db.add(LearningGoal(name=name))
    for slug, name in CATEGORIES.items():
        if db.scalar(select(EventCategory).where(EventCategory.slug == slug)) is None:
            db.add(EventCategory(slug=slug, name=name))
    db.commit()


def seed_demo_user(db: Session) -> User | None:
    email = "student@hackradar.dev"
    if db.scalar(select(User).where(User.email == email)) is not None:
        return None

    user = User(
        email=email,
        full_name="Demo Student",
        password_hash=hash_password("DemoPass123!"),
        role="student",
        email_verified=True,
    )
    user.profile = UserProfile(
        college_name="Demo Institute of Technology",
        degree="B.Tech",
        department="Computer Science and Engineering",
        academic_year=3,
        graduation_year=2027,
        city="Hyderabad",
        state="Telangana",
        country="India",
        latitude=17.3850,
        longitude=78.4867,
        preferred_radius_km=100,
        github_url="https://github.com/example",
        previous_hackathons=1,
        completed_projects=2,
    )

    skills = {
        "Python": 3,
        "JavaScript": 3,
        "React": 2,
        "Machine Learning": 2,
        "C++": 2,
        "PostgreSQL": 2,
    }
    for name, level in skills.items():
        skill = db.scalar(select(Skill).where(Skill.name == name))
        if skill is not None:
            user.student_skills.append(StudentSkill(skill_id=skill.id, proficiency=level))

    for name in ["Artificial Intelligence", "Machine Learning", "Data Science", "Web3", "Android Development", "Python"]:
        interest = db.scalar(select(Interest).where(Interest.name == name))
        if interest is not None:
            user.interests.append(UserInterest(interest_id=interest.id))

    for name in ["Learn new technologies", "Build projects", "Gain practical experience", "Win competitions"]:
        goal = db.scalar(select(LearningGoal).where(LearningGoal.name == name))
        if goal is not None:
            user.learning_goals.append(StudentLearningGoal(goal_id=goal.id))

    db.add(user)
    db.commit()
    db.refresh(user)

    deadline_events = db.scalars(
        select(Event).where(Event.registration_deadline.is_not(None)).order_by(Event.registration_deadline.asc()).limit(2)
    ).all()
    for event in deadline_events:
        db.add(
            Notification(
                user_id=user.id,
                event_id=event.id,
                notification_type="deadline_approaching",
                title="Registration closing soon",
                body=f"{event.title} closes for registration soon. Check the official page to apply.",
                sent_at=datetime.now(timezone.utc),
            )
        )
    db.commit()
    return user


def seed_all(db: Session) -> dict:
    seed_taxonomy(db)
    samples_purged = purge_sample_events(db)
    demo = seed_demo_user(db)
    return {"samples_purged": samples_purged, "demo_user_created": demo is not None}


def main() -> None:
    create_schema()
    with SessionLocal() as db:
        result = seed_all(db)
    print(f"Seed complete: {result}")
    print("Demo login: student@hackradar.dev / DemoPass123!")
    print("Next: run `python scripts/discover.py` to load live opportunities.")


if __name__ == "__main__":
    main()

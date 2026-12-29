"""Development seed data for HackRadar.

Run from backend/:  python scripts/seed.py

NOTE: The events created here are SAMPLE data for local development only.
They are not real listings and must never be shipped to production.
Production events must come from the discovery engine or verified submissions.
"""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.database import SessionLocal, create_schema  # noqa: E402
from app.models import (  # noqa: E402
    Event,
    EventCategory,
    EventCategoryLink,
    EventSource,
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


def _sample_events(now: datetime) -> list[dict]:
    """Sample events with dates relative to now (development only)."""
    return [
        {
            "title": "AI Fusion Hackathon 2027 (Sample)",
            "slug": "ai-fusion-hackathon-2027-sample",
            "organizer": "Hyderabad AI Collective (sample)",
            "event_type": "hackathon",
            "format": "offline",
            "city": "Hyderabad",
            "state": "Telangana",
            "country": "India",
            "lat": 17.3850,
            "lng": 78.4867,
            "venue": "T-Hub, Raidurg",
            "categories": ["ai-ml"],
            "required": ["Python", "Machine Learning"],
            "preferred": ["Deep Learning", "Data Science"],
            "level": "intermediate",
            "deadline": timedelta(days=5),
            "start": timedelta(days=12),
            "duration_days": 2,
            "fee": 0,
            "prize": 300000,
            "team": (2, 4),
            "eligibility": "Open to students in Telangana and Andhra Pradesh.",
            "rules": {"states": ["Telangana", "Andhra Pradesh"]},
            "outcomes": ["Machine Learning", "Deep Learning", "Data Science"],
            "verification": "verified_source",
            "url": "https://devfolio.co/",
            "desc": "A 36-hour applied AI hackathon for student teams to build working machine learning products with mentor support. Bring a laptop and your ideas.",
        },
        {
            "title": "National Web3 Builders Sprint (Sample)",
            "slug": "national-web3-builders-sprint-sample",
            "organizer": "Web3 Student Guild (sample)",
            "event_type": "hackathon",
            "format": "online",
            "country": "India",
            "categories": ["blockchain-web3", "web-dev"],
            "required": ["JavaScript", "TypeScript"],
            "preferred": ["Blockchain", "Web3", "React"],
            "level": "intermediate",
            "deadline": timedelta(days=2),
            "start": timedelta(days=9),
            "duration_days": 3,
            "fee": 0,
            "prize": 150000,
            "team": (1, 3),
            "eligibility": "Open to students in India.",
            "rules": {"countries": ["India"]},
            "outcomes": ["Web3", "Blockchain", "TypeScript"],
            "verification": "official_link_checked",
            "url": "https://devfolio.co/",
            "desc": "Build a decentralised application in a 72-hour online sprint. Workshops on smart contracts and front-end integration are included.",
        },
        {
            "title": "Python for Data Science Workshop (Sample)",
            "slug": "python-data-science-workshop-sample",
            "organizer": "Campus Open Learning (sample)",
            "event_type": "workshop",
            "format": "online",
            "country": "India",
            "categories": ["data", "ai-ml"],
            "required": [],
            "preferred": ["Python", "Data Science", "Data Analytics"],
            "level": "beginner",
            "deadline": timedelta(hours=20),
            "start": timedelta(days=3),
            "duration_days": 1,
            "fee": 0,
            "prize": None,
            "team": (1, 1),
            "eligibility": "No prior experience needed.",
            "rules": {},
            "outcomes": ["Python", "Data Science", "Data Analytics"],
            "verification": "verified_source",
            "url": "https://unstop.com/",
            "desc": "A hands-on beginner workshop. Learn to load, clean and visualise data with Python and pandas, then build your first small project.",
        },
        {
            "title": "CodeSprint Beginner Cup (Sample)",
            "slug": "codesprint-beginner-cup-sample",
            "organizer": "Campus Coding League (sample)",
            "event_type": "coding_competition",
            "format": "online",
            "country": "India",
            "categories": ["competitive-programming"],
            "required": ["C++"],
            "preferred": ["Python", "C"],
            "level": "beginner",
            "deadline": timedelta(days=1, hours=12),
            "start": timedelta(days=4),
            "duration_days": 1,
            "fee": 0,
            "prize": 50000,
            "team": (1, 1),
            "eligibility": "Individual participation. Open to all college students.",
            "rules": {},
            "outcomes": ["Improve problem-solving abilities"],
            "verification": "official_link_checked",
            "url": "https://codeforces.com/",
            "desc": "A 3-hour individual programming contest with basic data structures and algorithms problems designed for first and second year students.",
        },
        {
            "title": "Bengaluru Full-Stack Hack 2027 (Sample)",
            "slug": "bengaluru-fullstack-hack-2027-sample",
            "organizer": "Bengaluru Dev Circle (sample)",
            "event_type": "hackathon",
            "format": "offline",
            "city": "Bengaluru",
            "state": "Karnataka",
            "country": "India",
            "lat": 12.9716,
            "lng": 77.5946,
            "venue": "Innovation Hub, Koramangala",
            "categories": ["web-dev"],
            "required": ["React", "Node.js"],
            "preferred": ["TypeScript", "PostgreSQL", "Next.js"],
            "level": "intermediate",
            "deadline": timedelta(days=6),
            "start": timedelta(days=15),
            "duration_days": 2,
            "fee": 250,
            "prize": 200000,
            "team": (2, 4),
            "eligibility": "Open to undergraduate and postgraduate students.",
            "rules": {"degrees": ["B.Tech", "B.E.", "BCA", "MCA", "B.Sc"]},
            "outcomes": ["Full-Stack Development", "TypeScript", "PostgreSQL"],
            "verification": "verified_source",
            "url": "https://unstop.com/",
            "desc": "Build and ship a full-stack product in 36 hours. Mentors from product companies review architecture, design and deployment.",
        },
        {
            "title": "CyberShield Capture The Flag (Sample)",
            "slug": "cybershield-ctf-sample",
            "organizer": "CyberShield Student Chapter (sample)",
            "event_type": "coding_competition",
            "format": "online",
            "country": "India",
            "categories": ["cybersecurity"],
            "required": ["Networking", "Python"],
            "preferred": ["Cybersecurity", "Linux"],
            "level": "intermediate",
            "deadline": timedelta(days=4),
            "start": timedelta(days=8),
            "duration_days": 1,
            "fee": 100,
            "prize": 100000,
            "team": (1, 4),
            "eligibility": "Open to all college students.",
            "rules": {},
            "outcomes": ["Cybersecurity", "Networking"],
            "verification": "needs_review",
            "url": "https://unstop.com/",
            "desc": "A beginner-to-intermediate capture the flag contest covering web security, forensics and basic cryptography. Teams of up to four.",
        },
        {
            "title": "Vijayawada TechFest 2027 (Sample)",
            "slug": "vijayawada-techfest-2027-sample",
            "organizer": "Vijayawada Engineering College (sample)",
            "event_type": "tech_fest",
            "format": "offline",
            "city": "Vijayawada",
            "state": "Andhra Pradesh",
            "country": "India",
            "lat": 16.5062,
            "lng": 80.6480,
            "venue": "Main Campus Grounds",
            "categories": ["robotics-iot", "ai-ml"],
            "required": [],
            "preferred": ["Python", "Internet of Things", "Robotics"],
            "level": "any",
            "deadline": timedelta(days=2, hours=12),
            "start": timedelta(days=10),
            "duration_days": 2,
            "fee": 0,
            "prize": 100000,
            "team": (1, 4),
            "eligibility": "Open to all students.",
            "rules": {},
            "outcomes": ["Robotics", "Internet of Things", "Artificial Intelligence"],
            "verification": "verified_source",
            "url": "https://unstop.com/",
            "desc": "Two days of project expo, robotics races, coding events and guest talks from industry engineers. Free entry for students.",
        },
        {
            "title": "Cloud Native Bootcamp (Sample)",
            "slug": "cloud-native-bootcamp-sample",
            "organizer": "Cloud Learners Circle (sample)",
            "event_type": "bootcamp",
            "format": "online",
            "country": "India",
            "categories": ["cloud-devops"],
            "required": [],
            "preferred": ["Cloud Computing", "Docker", "DevOps"],
            "level": "beginner",
            "deadline": timedelta(days=8),
            "start": timedelta(days=18),
            "duration_days": 5,
            "fee": 499,
            "prize": None,
            "team": (1, 1),
            "eligibility": "Open to all students.",
            "rules": {},
            "outcomes": ["Cloud Computing", "Docker", "DevOps"],
            "verification": "official_link_checked",
            "url": "https://unstop.com/",
            "desc": "A five-day part-time bootcamp on containers, cloud deployment and CI pipelines. Daily labs and a capstone deployment project.",
        },
        {
            "title": "National Robotics Challenge (Sample)",
            "slug": "national-robotics-challenge-sample",
            "organizer": "India Robotics Forum (sample)",
            "event_type": "innovation_challenge",
            "format": "hybrid",
            "city": "Chennai",
            "state": "Tamil Nadu",
            "country": "India",
            "lat": 13.0827,
            "lng": 80.2707,
            "venue": "Chennai Trade Centre",
            "categories": ["robotics-iot"],
            "required": ["C++", "Embedded Systems"],
            "preferred": ["Robotics", "Internet of Things", "Arduino"],
            "level": "intermediate",
            "deadline": timedelta(days=25),
            "start": timedelta(days=35),
            "duration_days": 3,
            "fee": 0,
            "prize": 500000,
            "team": (2, 5),
            "eligibility": "Open to undergraduate engineering students.",
            "rules": {"degrees": ["B.Tech", "B.E."]},
            "outcomes": ["Robotics", "Embedded Systems", "Internet of Things"],
            "verification": "verified_source",
            "url": "https://unstop.com/",
            "desc": "Design and build an autonomous robot to complete a challenge course. Online qualifiers followed by an on-site final in Chennai.",
        },
        {
            "title": "Android Kickstart Workshop (Sample)",
            "slug": "android-kickstart-workshop-sample",
            "organizer": "Hyderabad Android Meetup (sample)",
            "event_type": "workshop",
            "format": "offline",
            "city": "Hyderabad",
            "state": "Telangana",
            "country": "India",
            "lat": 17.4435,
            "lng": 78.3772,
            "venue": "Hitech City Community Space",
            "categories": ["mobile"],
            "required": [],
            "preferred": ["Kotlin", "Android Development"],
            "level": "beginner",
            "deadline": timedelta(days=10),
            "start": timedelta(days=14),
            "duration_days": 1,
            "fee": 0,
            "prize": None,
            "team": (1, 1),
            "eligibility": "Open to all students. Bring a laptop.",
            "rules": {},
            "outcomes": ["Android Development", "Kotlin"],
            "verification": "verified_source",
            "url": "https://www.meetup.com/",
            "desc": "A one-day offline workshop on building your first Android app with Kotlin and Jetpack Compose. Hands-on lab with mentors.",
        },
        {
            "title": "Open Source Contribution Sprint (Sample)",
            "slug": "open-source-contribution-sprint-sample",
            "organizer": "OSS Student Network (sample)",
            "event_type": "innovation_challenge",
            "format": "online",
            "country": "India",
            "categories": ["web-dev"],
            "required": [],
            "preferred": ["JavaScript", "Python", "Git"],
            "level": "beginner",
            "deadline": timedelta(days=3),
            "start": timedelta(days=7),
            "duration_days": 2,
            "fee": 0,
            "prize": None,
            "team": (1, 2),
            "eligibility": "No prior open-source experience needed.",
            "rules": {},
            "outcomes": ["Git", "JavaScript", "Python"],
            "verification": "recently_revalidated",
            "url": "https://unstop.com/",
            "desc": "Make your first open-source pull request with maintainer guidance. Beginner issues are tagged for new contributors.",
        },
        {
            "title": "ML Research Paper Hackathon (Sample)",
            "slug": "ml-research-paper-hackathon-sample",
            "organizer": "AI Research Circle (sample)",
            "event_type": "hackathon",
            "format": "online",
            "country": "India",
            "categories": ["ai-ml", "data"],
            "required": ["Python", "Machine Learning", "Deep Learning"],
            "preferred": ["Natural Language Processing", "Computer Vision", "PyTorch"],
            "level": "advanced",
            "deadline": timedelta(days=15),
            "start": timedelta(days=25),
            "duration_days": 4,
            "fee": 0,
            "prize": 400000,
            "team": (2, 3),
            "eligibility": "Open to final-year students graduating in 2027 or later.",
            "rules": {
                "degrees": ["B.Tech", "B.E.", "M.Tech", "MCA", "M.Sc"],
                "min_graduation_year": 2027,
            },
            "outcomes": ["Deep Learning", "Natural Language Processing", "Computer Vision"],
            "verification": "official_link_checked",
            "url": "https://devpost.com/",
            "desc": "Reproduce a recent research paper and extend it. Teams submit a code repository, a short paper and a demo video.",
        },
        {
            "title": "Startup Weekend Hyderabad (Sample)",
            "slug": "startup-weekend-hyderabad-sample",
            "organizer": "Hyderabad Builders Community (sample)",
            "event_type": "hackathon",
            "format": "offline",
            "city": "Hyderabad",
            "state": "Telangana",
            "country": "India",
            "lat": 17.4065,
            "lng": 78.4772,
            "venue": "Innovation Campus, Gachibowli",
            "categories": ["web-dev", "ai-ml"],
            "required": [],
            "preferred": ["Full-Stack Development", "Python", "Next.js"],
            "level": "any",
            "deadline": timedelta(days=12),
            "start": timedelta(days=20),
            "duration_days": 3,
            "fee": 200,
            "prize": None,
            "team": (2, 4),
            "eligibility": "Open to all college students.",
            "rules": {},
            "outcomes": ["Build projects", "Full-Stack Development", "Network with developers"],
            "verification": "unverified",
            "url": "https://devfolio.co/",
            "desc": "Pitch an idea on Friday, build a product over the weekend and demo it to mentors and investors on Sunday.",
        },
        {
            "title": "Advanced AI Summit 2027 (Sample)",
            "slug": "advanced-ai-summit-2027-sample",
            "organizer": "Applied AI Society (sample)",
            "event_type": "conference",
            "format": "online",
            "country": "India",
            "categories": ["ai-ml"],
            "required": [],
            "preferred": ["Artificial Intelligence", "Generative AI"],
            "level": "advanced",
            "deadline": timedelta(days=30),
            "start": timedelta(days=40),
            "duration_days": 1,
            "fee": 0,
            "prize": None,
            "team": (1, 1),
            "eligibility": "Open to all students.",
            "rules": {},
            "outcomes": ["Generative AI", "Artificial Intelligence"],
            "verification": "needs_review",
            "url": "https://unstop.com/",
            "desc": "A single-day online conference with talks on large language models, evaluation and responsible AI.",
        },
    ]


def seed_events(db: Session, now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    category_by_slug = {c.slug: c for c in db.scalars(select(EventCategory)).all()}
    created = 0
    for item in _sample_events(now):
        if db.scalar(select(Event).where(Event.slug == item["slug"])) is not None:
            continue
        event = Event(
            title=item["title"],
            slug=item["slug"],
            description=item["desc"],
            organizer_name=item["organizer"],
            organizer_website=None,
            event_type=item["event_type"],
            format=item["format"],
            status="published",
            verification_status=item["verification"],
            registration_status="open",
            registration_url=item["url"],
            official_website=None,
            registration_start=now - timedelta(days=1),
            registration_deadline=now + item["deadline"],
            event_start=now + item["start"],
            event_end=now + item["start"] + timedelta(days=item["duration_days"]),
            timezone="Asia/Kolkata",
            venue_name=item.get("venue"),
            city=item.get("city"),
            state=item.get("state"),
            country=item.get("country", "India"),
            latitude=item.get("lat"),
            longitude=item.get("lng"),
            registration_fee=item["fee"],
            currency="INR",
            prize_pool=item["prize"],
            prize_currency="INR",
            min_team_size=item["team"][0],
            max_team_size=item["team"][1],
            eligibility=item["eligibility"],
            eligibility_rules=item["rules"],
            required_skills=item["required"],
            preferred_skills=item["preferred"],
            experience_level=item["level"],
            learning_outcomes=item["outcomes"],
            discovered_at=now - timedelta(days=2),
            last_verified_at=now - timedelta(hours=6) if item["verification"] != "unverified" else None,
        )
        event.categories = [
            EventCategoryLink(category_id=category_by_slug[slug].id)
            for slug in item["categories"]
            if slug in category_by_slug
        ]
        event.sources = [
            EventSource(
                source_name="seed",
                source_event_id=item["slug"],
                source_url="https://example.invalid/sample-events/" + item["slug"],
                source_type="seed",
                raw_data={"note": "Development sample data. Not a real listing."},
            )
        ]
        db.add(event)
        created += 1
    db.commit()
    return created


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
    events_created = seed_events(db)
    demo = seed_demo_user(db)
    return {"events_created": events_created, "demo_user_created": demo is not None}


def main() -> None:
    create_schema()
    with SessionLocal() as db:
        result = seed_all(db)
    print(f"Seed complete: {result}")
    print("Demo login: student@hackradar.dev / DemoPass123!")


if __name__ == "__main__":
    main()

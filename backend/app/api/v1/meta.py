from fastapi import APIRouter
from sqlalchemy import select

from app.deps import DbSession
from app.models import EventCategory, Interest, LearningGoal, Skill

router = APIRouter(prefix="/meta", tags=["meta"])


@router.get("/taxonomy")
def taxonomy(db: DbSession) -> dict:
    interests = db.scalars(select(Interest).order_by(Interest.category, Interest.name)).all()
    skills = db.scalars(select(Skill).order_by(Skill.category, Skill.name)).all()
    goals = db.scalars(select(LearningGoal).order_by(LearningGoal.name)).all()
    categories = db.scalars(select(EventCategory).order_by(EventCategory.name)).all()
    return {
        "interests": [{"id": str(i.id), "name": i.name, "category": i.category} for i in interests],
        "skills": [{"id": str(s.id), "name": s.name, "category": s.category} for s in skills],
        "learning_goals": [{"id": str(g.id), "name": g.name, "category": None} for g in goals],
        "categories": [{"id": str(c.id), "slug": c.slug, "name": c.name} for c in categories],
    }

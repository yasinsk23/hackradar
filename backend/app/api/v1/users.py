from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, func, select

from app.deps import CurrentUser, DbSession
from app.models import (
    Event,
    Interest,
    LearningGoal,
    SavedEvent,
    StudentLearningGoal,
    StudentSkill,
    Skill,
    UserInterest,
)
from app.recommendations.engine import build_student_context, score_event
from app.schemas.event import EventOut
from app.schemas.user import (
    InterestsUpdate,
    LearningGoalsUpdate,
    ProfileOut,
    ProfileUpdate,
    RecommendationPreferences,
    SkillsUpdate,
    StudentSkillOut,
    TaxonomyItem,
)
from app.services.serializers import event_to_out, student_skill_to_out

router = APIRouter(prefix="/users", tags=["users"])


def _completion(user) -> int:
    profile = user.profile
    checks = [
        bool(profile and profile.college_name),
        bool(profile and profile.degree),
        bool(profile and profile.academic_year),
        bool(profile and profile.graduation_year),
        bool(profile and profile.city),
        bool(profile and profile.state),
        len(user.student_skills) > 0,
        len(user.interests) > 0 or bool(profile and profile.custom_interests),
        len(user.learning_goals) > 0,
    ]
    return round(100 * sum(1 for c in checks if c) / len(checks))


def _profile_out(user) -> ProfileOut:
    profile = user.profile
    return ProfileOut(
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        college_name=profile.college_name,
        degree=profile.degree,
        department=profile.department,
        academic_year=profile.academic_year,
        graduation_year=profile.graduation_year,
        city=profile.city,
        state=profile.state,
        country=profile.country,
        latitude=profile.latitude,
        longitude=profile.longitude,
        preferred_radius_km=profile.preferred_radius_km,
        profile_visibility=profile.profile_visibility,
        github_url=profile.github_url,
        portfolio_url=profile.portfolio_url,
        previous_hackathons=profile.previous_hackathons,
        completed_projects=profile.completed_projects,
        custom_interests=list(profile.custom_interests or []),
        preferences=RecommendationPreferences(
            preferred_formats=list(profile.preferred_formats or ["online", "offline", "hybrid"]),
            preferred_categories=list(profile.preferred_categories or []),
            preferred_levels=list(profile.preferred_levels or ["beginner", "intermediate", "advanced"]),
            free_only=profile.free_only,
            preferred_team_mode=profile.preferred_team_mode,
            preferred_max_duration_days=profile.preferred_max_duration_days,
        ),
        skills=[student_skill_to_out(ss) for ss in user.student_skills if ss.skill is not None],
        interest_ids=[ui.interest_id for ui in user.interests],
        interest_names=[ui.interest.name for ui in user.interests if ui.interest is not None],
        goal_ids=[sg.goal_id for sg in user.learning_goals],
        goal_names=[sg.goal.name for sg in user.learning_goals if sg.goal is not None],
        completion_percent=_completion(user),
    )


@router.get("/profile", response_model=ProfileOut)
def get_profile(user: CurrentUser) -> ProfileOut:
    return _profile_out(user)


@router.put("/profile", response_model=ProfileOut)
def update_profile(payload: ProfileUpdate, user: CurrentUser, db: DbSession) -> ProfileOut:
    profile = user.profile
    if profile is None:
        from app.models import UserProfile

        profile = UserProfile(user_id=user.id)
        db.add(profile)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)
    db.commit()
    db.refresh(user)
    return _profile_out(user)


# ---- Skills ----


@router.get("/skills", response_model=list[StudentSkillOut])
def get_skills(user: CurrentUser) -> list[StudentSkillOut]:
    return [student_skill_to_out(ss) for ss in user.student_skills if ss.skill is not None]


@router.put("/skills", response_model=list[StudentSkillOut])
def update_skills(payload: SkillsUpdate, user: CurrentUser, db: DbSession) -> list[StudentSkillOut]:
    seen: set[UUID] = set()
    rows: list[StudentSkill] = []
    for item in payload.skills:
        skill = None
        if item.skill_id is not None:
            skill = db.get(Skill, item.skill_id)
        elif item.skill_name:
            name = item.skill_name.strip()
            if name:
                skill = db.scalar(select(Skill).where(func.lower(Skill.name) == name.lower()))
                if skill is None:
                    skill = Skill(name=name, category="Custom")
                    db.add(skill)
                    db.flush()
        if skill is None:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown skill")
        if skill.id in seen:
            continue
        seen.add(skill.id)
        rows.append(
            StudentSkill(
                user_id=user.id,
                skill_id=skill.id,
                proficiency=item.proficiency,
                years_experience=item.years_experience,
                projects=item.projects,
                experience_verified=False,
            )
        )
    db.execute(delete(StudentSkill).where(StudentSkill.user_id == user.id))
    db.add_all(rows)
    db.commit()

    result = db.scalars(
        select(StudentSkill).where(StudentSkill.user_id == user.id)
    ).all()
    # Ensure skill relationship is loaded for serialization.
    for ss in result:
        _ = ss.skill
    return [student_skill_to_out(ss) for ss in result]


# ---- Interests ----


@router.get("/interests")
def get_interests(user: CurrentUser) -> dict:
    return {
        "interests": [
            {"id": str(ui.interest_id), "name": ui.interest.name, "category": ui.interest.category}
            for ui in user.interests
            if ui.interest is not None
        ],
        "custom_interests": list(user.profile.custom_interests or []) if user.profile else [],
    }


@router.put("/interests")
def update_interests(payload: InterestsUpdate, user: CurrentUser, db: DbSession) -> dict:
    ids = list(dict.fromkeys(payload.interest_ids))
    found = db.scalars(select(Interest).where(Interest.id.in_(ids))).all() if ids else []
    if len(found) != len(ids):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown interest id")
    custom = [name.strip() for name in payload.custom_interests if name and name.strip()][:20]

    db.execute(delete(UserInterest).where(UserInterest.user_id == user.id))
    db.add_all([UserInterest(user_id=user.id, interest_id=i) for i in ids])
    if user.profile is not None:
        user.profile.custom_interests = custom
    db.commit()
    return {"interest_ids": [str(i) for i in ids], "custom_interests": custom}


# ---- Learning goals ----


@router.get("/learning-goals", response_model=list[TaxonomyItem])
def get_learning_goals(user: CurrentUser) -> list[TaxonomyItem]:
    return [
        TaxonomyItem(id=sg.goal_id, name=sg.goal.name, category=None)
        for sg in user.learning_goals
        if sg.goal is not None
    ]


@router.put("/learning-goals", response_model=list[TaxonomyItem])
def update_learning_goals(payload: LearningGoalsUpdate, user: CurrentUser, db: DbSession) -> list[TaxonomyItem]:
    ids = list(dict.fromkeys(payload.goal_ids))
    found = db.scalars(select(LearningGoal).where(LearningGoal.id.in_(ids))).all() if ids else []
    if len(found) != len(ids):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown goal id")
    db.execute(delete(StudentLearningGoal).where(StudentLearningGoal.user_id == user.id))
    db.add_all([StudentLearningGoal(user_id=user.id, goal_id=g) for g in ids])
    db.commit()
    return [TaxonomyItem(id=g.id, name=g.name, category=None) for g in found]


# ---- Recommendation preferences ----


@router.get("/recommendation-preferences", response_model=RecommendationPreferences)
def get_recommendation_preferences(user: CurrentUser) -> RecommendationPreferences:
    return _profile_out(user).preferences


@router.put("/recommendation-preferences", response_model=RecommendationPreferences)
def update_recommendation_preferences(
    payload: RecommendationPreferences, user: CurrentUser, db: DbSession
) -> RecommendationPreferences:
    profile = user.profile
    if profile is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Profile not found")
    profile.preferred_formats = payload.preferred_formats
    profile.preferred_categories = payload.preferred_categories
    profile.preferred_levels = payload.preferred_levels
    profile.free_only = payload.free_only
    profile.preferred_team_mode = payload.preferred_team_mode
    profile.preferred_max_duration_days = payload.preferred_max_duration_days
    db.commit()
    return payload


# ---- Saved events ----


@router.get("/saved-events", response_model=list[EventOut])
def list_saved_events(user: CurrentUser, db: DbSession) -> list[EventOut]:
    saved = db.scalars(
        select(SavedEvent)
        .where(SavedEvent.user_id == user.id)
        .order_by(SavedEvent.saved_at.desc())
    ).all()
    if not saved:
        return []
    event_ids = [s.event_id for s in saved]
    events = db.scalars(select(Event).where(Event.id.in_(event_ids), Event.deleted_at.is_(None))).all()
    by_id = {e.id: e for e in events}
    ctx = build_student_context(user)
    result: list[EventOut] = []
    for saved_row in saved:
        event = by_id.get(saved_row.event_id)
        if event is None:
            continue
        match = score_event(event, ctx) if event.status == "published" else None
        result.append(event_to_out(event, match=match, is_saved=True))
    return result


@router.post("/saved-events/{event_id}", status_code=status.HTTP_201_CREATED)
def save_event(event_id: UUID, user: CurrentUser, db: DbSession) -> dict:
    event = db.get(Event, event_id)
    if event is None or event.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    existing = db.get(SavedEvent, {"user_id": user.id, "event_id": event_id})
    if existing is None:
        db.add(SavedEvent(user_id=user.id, event_id=event_id))
        db.commit()
    return {"event_id": str(event_id), "saved": True}


@router.delete("/saved-events/{event_id}")
def unsave_event(event_id: UUID, user: CurrentUser, db: DbSession) -> dict:
    existing = db.get(SavedEvent, {"user_id": user.id, "event_id": event_id})
    if existing is not None:
        db.delete(existing)
        db.commit()
    return {"event_id": str(event_id), "saved": False}

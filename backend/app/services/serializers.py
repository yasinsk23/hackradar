from __future__ import annotations

from app.models import Event, StudentSkill
from app.recommendations.engine import PROFICIENCY_LABELS, MatchResult
from app.schemas.event import EventDetailOut, EventOut, EventSourceOut, MatchOut
from app.schemas.user import StudentSkillOut


def student_skill_to_out(ss: StudentSkill) -> StudentSkillOut:
    return StudentSkillOut(
        id=ss.id,
        skill_id=ss.skill_id,
        skill_name=ss.skill.name,
        category=ss.skill.category,
        proficiency=ss.proficiency,
        proficiency_label=PROFICIENCY_LABELS.get(ss.proficiency, "Beginner"),
        years_experience=ss.years_experience,
        projects=ss.projects or [],
        experience_verified=ss.experience_verified,
        updated_at=ss.updated_at,
    )


def event_to_out(
    event: Event,
    *,
    match: MatchResult | None = None,
    is_saved: bool = False,
    distance_km: float | None = None,
    include_sources: bool = False,
) -> EventOut:
    links = sorted(
        (link for link in event.categories if link.category is not None),
        key=lambda link: link.category.name,
    )
    data = dict(
        id=event.id,
        title=event.title,
        slug=event.slug,
        description=event.description,
        organizer_name=event.organizer_name,
        organizer_website=event.organizer_website,
        event_type=event.event_type,
        format=event.format,
        status=event.status,
        verification_status=event.verification_status,
        registration_status=event.registration_status,
        registration_url=event.registration_url,
        official_website=event.official_website,
        registration_start=event.registration_start,
        registration_deadline=event.registration_deadline,
        event_start=event.event_start,
        event_end=event.event_end,
        timezone=event.timezone,
        venue_name=event.venue_name,
        city=event.city,
        state=event.state,
        country=event.country,
        latitude=event.latitude,
        longitude=event.longitude,
        distance_km=round(distance_km, 1) if distance_km is not None else None,
        registration_fee=float(event.registration_fee or 0),
        currency=event.currency,
        prize_pool=float(event.prize_pool) if event.prize_pool is not None else None,
        prize_currency=event.prize_currency,
        min_team_size=event.min_team_size,
        max_team_size=event.max_team_size,
        eligibility=event.eligibility,
        required_skills=list(event.required_skills or []),
        preferred_skills=list(event.preferred_skills or []),
        experience_level=event.experience_level,
        learning_outcomes=list(event.learning_outcomes or []),
        banner_url=event.banner_url,
        categories=[link.category.slug for link in links],
        category_names=[link.category.name for link in links],
        discovered_at=event.discovered_at,
        last_verified_at=event.last_verified_at,
        last_updated_at=event.last_updated_at,
        is_saved=is_saved,
        match=MatchOut(**match.as_dict()) if match is not None else None,
    )
    if include_sources:
        return EventDetailOut(
            **data,
            sources=[
                EventSourceOut(
                    id=s.id,
                    source_name=s.source_name,
                    source_type=s.source_type,
                    source_url=s.source_url,
                    first_seen_at=s.first_seen_at,
                    last_seen_at=s.last_seen_at,
                )
                for s in event.sources
            ],
        )
    return EventOut(**data)

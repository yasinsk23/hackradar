from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field


class EventSourceOut(BaseModel):
    id: UUID
    source_name: str
    source_type: str
    source_url: str
    first_seen_at: datetime
    last_seen_at: datetime


class MatchBreakdown(BaseModel):
    interest_alignment: float
    skill_compatibility: float
    learning_potential: float
    experience_suitability: float
    eligibility_match: float
    location_availability: float
    preferences: float


class MatchOut(BaseModel):
    score: float = Field(ge=0, le=100)
    breakdown: MatchBreakdown
    weights: dict[str, float]
    recommendation_type: str
    explanations: list[str]
    eligibility: str  # eligible | not_eligible | unknown
    eligibility_reasons: list[str]


class EventOut(BaseModel):
    id: UUID
    title: str
    slug: str
    description: str
    organizer_name: str
    organizer_website: str | None = None
    event_type: str
    format: str
    status: str
    verification_status: str
    registration_status: str
    registration_url: str | None = None
    official_website: str | None = None
    registration_start: datetime | None = None
    registration_deadline: datetime | None = None
    event_start: datetime | None = None
    event_end: datetime | None = None
    timezone: str
    venue_name: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    distance_km: float | None = None
    registration_fee: float
    currency: str
    prize_pool: float | None = None
    prize_currency: str
    min_team_size: int | None = None
    max_team_size: int | None = None
    eligibility: str | None = None
    required_skills: list[str]
    preferred_skills: list[str]
    experience_level: str
    learning_outcomes: list[str]
    banner_url: str | None = None
    categories: list[str]
    category_names: list[str]
    discovered_at: datetime
    last_verified_at: datetime | None = None
    last_updated_at: datetime
    is_saved: bool = False
    match: MatchOut | None = None


class EventListOut(BaseModel):
    items: list[EventOut]
    total: int
    page: int
    page_size: int


class EventDetailOut(EventOut):
    sources: list[EventSourceOut] = Field(default_factory=list)


class DeadlineBucketsOut(BaseModel):
    closing_today: list[EventOut]
    closing_tomorrow: list[EventOut]
    closing_in_three_days: list[EventOut]
    closing_this_week: list[EventOut]
    opening_soon: list[EventOut]
    starting_soon: list[EventOut]


class RecommendationsOut(BaseModel):
    items: list[EventOut]
    generated_at: datetime


class FeedbackRequest(BaseModel):
    event_id: UUID
    feedback_type: str = Field(
        pattern="^(interested|not_interested|too_difficult|too_easy|not_relevant|not_eligible|already_registered|incorrect_info)$"
    )


class CategoryOut(BaseModel):
    slug: str
    name: str
    event_count: int

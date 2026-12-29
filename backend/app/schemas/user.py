from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ProfileUpdate(BaseModel):
    college_name: str | None = Field(default=None, max_length=200)
    degree: str | None = Field(default=None, max_length=120)
    department: str | None = Field(default=None, max_length=120)
    academic_year: int | None = Field(default=None, ge=1, le=8)
    graduation_year: int | None = Field(default=None, ge=2000, le=2100)
    city: str | None = Field(default=None, max_length=120)
    state: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=120)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    preferred_radius_km: int | None = Field(default=None, ge=1, le=5000)
    profile_visibility: str | None = Field(default=None, pattern="^(private|organizers|public)$")
    github_url: str | None = Field(default=None, max_length=300)
    portfolio_url: str | None = Field(default=None, max_length=300)
    previous_hackathons: int | None = Field(default=None, ge=0, le=1000)
    completed_projects: int | None = Field(default=None, ge=0, le=1000)


class RecommendationPreferences(BaseModel):
    preferred_formats: list[str] = Field(default_factory=lambda: ["online", "offline", "hybrid"])
    preferred_categories: list[str] = Field(default_factory=list)
    preferred_levels: list[str] = Field(default_factory=lambda: ["beginner", "intermediate", "advanced"])
    free_only: bool = False
    preferred_team_mode: str = Field(default="any", pattern="^(any|individual|team)$")
    preferred_max_duration_days: int | None = Field(default=None, ge=1, le=365)

    @field_validator("preferred_formats")
    @classmethod
    def check_formats(cls, value: list[str]) -> list[str]:
        allowed = {"online", "offline", "hybrid"}
        bad = set(value) - allowed
        if bad:
            raise ValueError(f"Unknown formats: {sorted(bad)}")
        return value

    @field_validator("preferred_levels")
    @classmethod
    def check_levels(cls, value: list[str]) -> list[str]:
        allowed = {"beginner", "intermediate", "advanced"}
        bad = set(value) - allowed
        if bad:
            raise ValueError(f"Unknown levels: {sorted(bad)}")
        return value


class SkillInput(BaseModel):
    skill_id: UUID | None = None
    skill_name: str | None = Field(default=None, max_length=120)
    proficiency: int = Field(ge=1, le=5)
    years_experience: float | None = Field(default=None, ge=0, le=60)
    projects: list[str] = Field(default_factory=list)


class SkillsUpdate(BaseModel):
    skills: list[SkillInput]


class StudentSkillOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    skill_id: UUID
    skill_name: str
    category: str
    proficiency: int
    proficiency_label: str
    years_experience: float | None
    projects: list[str]
    experience_verified: bool
    updated_at: datetime


class InterestsUpdate(BaseModel):
    interest_ids: list[UUID] = Field(default_factory=list)
    custom_interests: list[str] = Field(default_factory=list)


class LearningGoalsUpdate(BaseModel):
    goal_ids: list[UUID] = Field(default_factory=list)


class ProfileOut(BaseModel):
    user_id: UUID
    full_name: str
    email: str
    college_name: str | None = None
    degree: str | None = None
    department: str | None = None
    academic_year: int | None = None
    graduation_year: int | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    preferred_radius_km: int
    profile_visibility: str
    github_url: str | None = None
    portfolio_url: str | None = None
    previous_hackathons: int
    completed_projects: int
    custom_interests: list[str]
    preferences: RecommendationPreferences
    skills: list[StudentSkillOut]
    interest_ids: list[UUID]
    interest_names: list[str]
    goal_ids: list[UUID]
    goal_names: list[str]
    completion_percent: int


class TaxonomyItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    category: str | None = None

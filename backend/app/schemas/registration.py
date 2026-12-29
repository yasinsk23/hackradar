from datetime import datetime

from pydantic import BaseModel, Field


class RegistrationProfileBase(BaseModel):
    full_name: str | None = Field(default=None, max_length=200)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=30)
    college_name: str | None = Field(default=None, max_length=200)
    degree: str | None = Field(default=None, max_length=120)
    graduation_year: int | None = Field(default=None, ge=2000, le=2100)
    skills: list[str] = Field(default_factory=list)
    portfolio_url: str | None = Field(default=None, max_length=300)
    github_url: str | None = Field(default=None, max_length=300)


class RegistrationProfileIn(RegistrationProfileBase):
    approved_fields: list[str] = Field(default_factory=list)


class RegistrationProfileOut(RegistrationProfileBase):
    approved_fields: list[str]
    consent_updated_at: datetime | None = None


class RegistrationClickIn(BaseModel):
    destination_domain: str | None = Field(default=None, max_length=255)


class RegistrationClickOut(BaseModel):
    event_id: str
    registration_url: str
    destination_domain: str | None
    platform: str | None
    tracked: bool
    note: str


class RegistrationCapabilitiesOut(BaseModel):
    event_id: str
    registration_level: int
    direct_link_supported: bool
    autofill_supported: bool
    organizer_integration_supported: bool
    registration_status: str
    note: str

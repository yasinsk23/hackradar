"""Shared types for discovery source adapters."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Protocol


@dataclass
class RawEvent:
    """One opportunity exactly as found on a source, before normalization."""

    source_name: str
    source_event_id: str
    source_url: str
    title: str
    organizer_name: str
    event_type: str = "hackathon"
    format: str = "online"
    description: str = ""
    registration_url: str | None = None
    official_website: str | None = None
    organizer_website: str | None = None
    registration_start: datetime | None = None
    registration_deadline: datetime | None = None
    event_start: datetime | None = None
    event_end: datetime | None = None
    timezone: str = "UTC"
    venue_name: str | None = None
    city: str | None = None
    state: str | None = None
    country: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    registration_fee: float = 0.0
    currency: str = "USD"
    prize_pool: float | None = None
    prize_currency: str = "USD"
    min_team_size: int | None = None
    max_team_size: int | None = None
    eligibility: str | None = None
    eligibility_rules: dict = field(default_factory=dict)
    themes: list[str] = field(default_factory=list)
    banner_url: str | None = None
    raw: dict = field(default_factory=dict)


class SourceAdapter(Protocol):
    name: str
    display_name: str

    def fetch(self) -> list[RawEvent]: ...

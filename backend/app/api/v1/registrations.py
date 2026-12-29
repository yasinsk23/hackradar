from datetime import datetime, timezone
from urllib.parse import urlparse
from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.models import Event, RegistrationClick, RegistrationProfile
from app.schemas.registration import (
    RegistrationCapabilitiesOut,
    RegistrationClickIn,
    RegistrationClickOut,
    RegistrationProfileIn,
    RegistrationProfileOut,
)

router = APIRouter(prefix="/registrations", tags=["registrations"])

KNOWN_PLATFORMS = {
    "devfolio.co": "Devfolio",
    "unstop.com": "Unstop",
    "hackerearth.com": "HackerEarth",
    "devpost.com": "Devpost",
    "mlh.io": "Major League Hacking",
    "codeforces.com": "Codeforces",
    "hackerrank.com": "HackerRank",
    "meetup.com": "Meetup",
    "lu.ma": "Luma",
    "docs.google.com": "Google Forms",
    "forms.gle": "Google Forms",
}

APPROVABLE_FIELDS = [
    "full_name",
    "email",
    "phone",
    "college_name",
    "degree",
    "graduation_year",
    "skills",
    "portfolio_url",
    "github_url",
]


def _platform_for(host: str | None) -> str | None:
    if not host:
        return None
    host = host.lower().removeprefix("www.")
    for domain, name in KNOWN_PLATFORMS.items():
        if host == domain or host.endswith("." + domain):
            return name
    return None


def _get_event(db, event_id: UUID) -> Event:
    event = db.get(Event, event_id)
    if event is None or event.deleted_at is not None or event.status != "published":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    return event


@router.post("/{event_id}/click", response_model=RegistrationClickOut)
def track_registration_click(
    event_id: UUID, payload: RegistrationClickIn, user: CurrentUser, db: DbSession
) -> RegistrationClickOut:
    event = _get_event(db, event_id)
    if not event.registration_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This event has no official registration URL yet",
        )
    parsed = urlparse(event.registration_url)
    host = (parsed.hostname or "").lower() or None
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Registration URL is not valid")

    click = RegistrationClick(user_id=user.id, event_id=event.id, destination_domain=host)
    db.add(click)
    db.commit()
    return RegistrationClickOut(
        event_id=str(event.id),
        registration_url=event.registration_url,
        destination_domain=host,
        platform=_platform_for(host),
        tracked=True,
        note=(
            "You will be sent to the official registration page. "
            "A click does not confirm your registration - finish the steps on the official page."
        ),
    )


def _get_or_create(db, user_id) -> RegistrationProfile:
    row = db.scalar(select(RegistrationProfile).where(RegistrationProfile.user_id == user_id))
    if row is None:
        row = RegistrationProfile(user_id=user_id, approved_profile_fields={})
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


@router.get("/profile", response_model=RegistrationProfileOut)
def get_registration_profile(user: CurrentUser, db: DbSession) -> RegistrationProfileOut:
    row = _get_or_create(db, user.id)
    data = row.approved_profile_fields or {}
    return RegistrationProfileOut(
        full_name=data.get("full_name"),
        email=data.get("email"),
        phone=data.get("phone"),
        college_name=data.get("college_name"),
        degree=data.get("degree"),
        graduation_year=data.get("graduation_year"),
        skills=data.get("skills", []),
        portfolio_url=data.get("portfolio_url"),
        github_url=data.get("github_url"),
        approved_fields=[f for f in APPROVABLE_FIELDS if f in data],
        consent_updated_at=row.consent_updated_at,
    )


@router.put("/profile", response_model=RegistrationProfileOut)
def update_registration_profile(
    payload: RegistrationProfileIn, user: CurrentUser, db: DbSession
) -> RegistrationProfileOut:
    row = _get_or_create(db, user.id)
    values = payload.model_dump(exclude={"approved_fields"})
    approved = [f for f in payload.approved_fields if f in APPROVABLE_FIELDS]
    allowed = set(approved)
    # Store only the fields the user explicitly approved.
    row.approved_profile_fields = {k: v for k, v in values.items() if k in allowed}
    row.consent_updated_at = datetime.now(timezone.utc)
    db.commit()
    return get_registration_profile(user, db)


@router.get("/{event_id}/capabilities", response_model=RegistrationCapabilitiesOut)
def registration_capabilities(event_id: UUID, user: CurrentUser, db: DbSession) -> RegistrationCapabilitiesOut:
    event = _get_event(db, event_id)
    has_url = bool(event.registration_url)
    return RegistrationCapabilitiesOut(
        event_id=str(event.id),
        registration_level=1 if has_url else 0,
        direct_link_supported=has_url,
        autofill_supported=False,
        organizer_integration_supported=False,
        registration_status=event.registration_status,
        note=(
            "Direct official registration link. Autofill and organizer integrations are not enabled for this event."
            if has_url
            else "No official registration link is available for this event."
        ),
    )

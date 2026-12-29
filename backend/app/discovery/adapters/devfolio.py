"""Devfolio adapter: public hackathon listing API (https://api.devfolio.co/api/hackathons)."""

from __future__ import annotations

from app.discovery.base import RawEvent
from app.discovery.http import fetch_json
from app.discovery.normalize import clean_markdown, clean_text, normalize_country, parse_iso

API_URL = "https://api.devfolio.co/api/hackathons?filter=application_open&page={page}"
MAX_PAGES = 5


def _to_float(value: object) -> float | None:
    try:
        return float(value) if value is not None and value != "" else None
    except (TypeError, ValueError):
        return None


class DevfolioAdapter:
    name = "devfolio"
    display_name = "Devfolio"

    def fetch(self) -> list[RawEvent]:
        events: list[RawEvent] = []
        page = 1
        pages = 1
        while page <= min(pages, MAX_PAGES):
            data = fetch_json(API_URL.format(page=page))
            items = data.get("result") or []
            pages = int(data.get("pages") or 1)
            for item in items:
                if isinstance(item, dict):
                    raw = self.parse_item(item)
                    if raw is not None:
                        events.append(raw)
            if page >= pages or not items:
                break
            page += 1
        return events

    @staticmethod
    def parse_item(item: dict) -> RawEvent | None:
        name = (item.get("name") or "").strip()
        slug = (item.get("slug") or "").strip()
        if not name or not slug:
            return None
        setting = item.get("hackathon_setting") or {}
        subdomain = (setting.get("subdomain") or slug).strip()
        registration_url = f"https://{subdomain}.devfolio.co/"
        site = (setting.get("site") or "").strip() or None
        if site and not site.startswith(("http://", "https://")):
            site = f"https://{site}"

        is_online = bool(item.get("is_online"))
        is_hybrid = bool(setting.get("is_hybrid"))
        fmt = "hybrid" if is_hybrid else ("online" if is_online else "offline")
        online_only = fmt == "online"

        country = normalize_country(item.get("country"))
        city = (item.get("city") or "").strip() or None
        state = (item.get("state") or "").strip() or None
        latitude = _to_float(setting.get("location_latitude"))
        longitude = _to_float(setting.get("location_longitude"))
        if online_only:
            city = state = country = None
            latitude = longitude = None

        themes = [
            str(theme.get("name")).strip()
            for theme in item.get("themes") or []
            if isinstance(theme, dict) and theme.get("name")
        ]
        tagline = clean_text(item.get("tagline") or "", 300)
        description = clean_markdown(item.get("desc") or "")
        if not description:
            description = tagline or f"{name} is a hackathon listed on Devfolio."

        team_min = item.get("team_min")
        team_max = item.get("team_size")
        try:
            min_team = int(team_min) if team_min else None
            max_team = int(team_max) if team_max else None
        except (TypeError, ValueError):
            min_team = max_team = None

        currency = "INR" if country == "India" else "USD"
        return RawEvent(
            source_name="devfolio",
            source_event_id=str(item.get("uuid") or slug),
            source_url=f"https://devfolio.co/hackathons/{slug}",
            title=name,
            organizer_name="Devfolio community",
            event_type="hackathon",
            format=fmt,
            description=description,
            registration_url=registration_url,
            official_website=site or registration_url,
            organizer_website=site,
            registration_start=parse_iso(setting.get("reg_starts_at")),
            registration_deadline=parse_iso(setting.get("reg_ends_at")),
            event_start=parse_iso(item.get("starts_at")),
            event_end=parse_iso(item.get("ends_at")),
            timezone=(item.get("timezone") or "UTC").strip() or "UTC",
            city=city,
            state=state,
            country=country,
            latitude=latitude,
            longitude=longitude,
            currency=currency,
            prize_currency=currency,
            min_team_size=min_team,
            max_team_size=max_team,
            themes=themes,
            banner_url=(item.get("cover_img") or "").strip() or None,
            raw={
                "uuid": item.get("uuid"),
                "slug": slug,
                "subdomain": subdomain,
                "is_online": is_online,
                "is_hybrid": is_hybrid,
                "themes": themes,
                "tagline": tagline,
            },
        )

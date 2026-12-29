"""Devpost adapter: public hackathon listing API (https://devpost.com/api/hackathons)."""

from __future__ import annotations

import math

from app.discovery.base import RawEvent
from app.discovery.http import fetch_json
from app.discovery.normalize import parse_devpost_dates, parse_prize

API_URL = "https://devpost.com/api/hackathons?status%5B%5D=open&page={page}"
MAX_PAGES = 6


class DevpostAdapter:
    name = "devpost"
    display_name = "Devpost"

    def fetch(self) -> list[RawEvent]:
        events: list[RawEvent] = []
        page = 1
        total_pages = 1
        while page <= min(total_pages, MAX_PAGES):
            data = fetch_json(API_URL.format(page=page))
            hackathons = data.get("hackathons") or []
            meta = data.get("meta") or {}
            total = int(meta.get("total_count") or 0)
            per_page = int(meta.get("per_page") or len(hackathons) or 1)
            total_pages = max(1, math.ceil(total / per_page)) if total else 1
            for item in hackathons:
                if isinstance(item, dict):
                    raw = self.parse_item(item)
                    if raw is not None:
                        events.append(raw)
            if len(hackathons) < per_page:
                break
            page += 1
        return events

    @staticmethod
    def parse_item(item: dict) -> RawEvent | None:
        title = (item.get("title") or "").strip()
        url = (item.get("url") or "").strip()
        if not title or not url:
            return None
        organizer = (item.get("organization_name") or "").strip() or "Devpost community"
        themes = [
            str(theme.get("name")).strip()
            for theme in item.get("themes") or []
            if isinstance(theme, dict) and theme.get("name")
        ]
        location = ((item.get("displayed_location") or {}).get("location") or "Online").strip()
        online = location.lower() == "online"
        start, end = parse_devpost_dates(item.get("submission_period_dates"))
        prize = parse_prize(item.get("prize_amount"))
        thumb = (item.get("thumbnail_url") or "").strip()
        banner = f"https:{thumb}" if thumb.startswith("//") else (thumb or None)

        city = state = country = None
        if not online:
            parts = [part.strip() for part in location.split(",") if part.strip()]
            if parts:
                city = parts[0]
                if len(parts) >= 2:
                    state = parts[1] if len(parts) >= 3 else None
                    if len(parts) == 2 and len(parts[1]) == 2:
                        state = parts[1]
                if len(parts) >= 3:
                    country = parts[-1]

        theme_text = ", ".join(themes)
        description = f"{title} is a challenge on Devpost hosted by {organizer}."
        if theme_text:
            description += f" Themes: {theme_text}."
        description += " See the official page for rules, requirements and prizes."

        eligibility = (item.get("eligibility_requirement_invite_only_description") or "").strip() or None
        if item.get("invite_only") and not eligibility:
            eligibility = "Invite only. Check the official page for entry details."

        return RawEvent(
            source_name="devpost",
            source_event_id=str(item.get("id") or ""),
            source_url=url,
            title=title,
            organizer_name=organizer,
            event_type="hackathon",
            format="online" if online else "offline",
            description=description,
            registration_url=url,
            official_website=url,
            organizer_website="https://devpost.com",
            registration_deadline=end,
            event_start=start,
            event_end=end,
            timezone="UTC",
            city=city,
            state=state,
            country=country,
            prize_pool=prize,
            prize_currency="USD",
            eligibility=eligibility,
            themes=themes,
            banner_url=banner,
            raw={
                "id": item.get("id"),
                "url": url,
                "open_state": item.get("open_state"),
                "themes": themes,
                "submission_period_dates": item.get("submission_period_dates"),
                "organization_name": item.get("organization_name"),
            },
        )

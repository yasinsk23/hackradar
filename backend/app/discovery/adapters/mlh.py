"""Major League Hacking (MLH) adapter: parses the public events page (schema.org Event markup)."""

from __future__ import annotations

import html as html_lib
import re

from app.discovery.base import RawEvent
from app.discovery.http import fetch_text
from app.discovery.normalize import clean_text, normalize_country, parse_iso, slugify, strip_html

EVENTS_URL = "https://mlh.io/events"

_BLOCK_SPLIT = re.compile(r'(?=<a\s[^>]*itemType="https://schema\.org/Event")')
_HREF = re.compile(r'^<a\s[^>]*href="([^"]+)"')


def _meta(block: str, prop: str) -> str | None:
    match = re.search(rf'<meta\s+itemProp="{re.escape(prop)}"\s+content="([^"]*)"', block)
    if not match:
        match = re.search(rf'<meta\s+content="([^"]*)"\s+itemProp="{re.escape(prop)}"', block)
    return html_lib.unescape(match.group(1)) if match else None


class MlhAdapter:
    name = "mlh"
    display_name = "Major League Hacking"

    def fetch(self) -> list[RawEvent]:
        return self.parse(fetch_text(EVENTS_URL))

    @staticmethod
    def parse(page: str) -> list[RawEvent]:
        events: list[RawEvent] = []
        seen: set[str] = set()
        blocks = _BLOCK_SPLIT.split(page or "")
        for block in blocks[1:]:
            raw = MlhAdapter.parse_block(block)
            if raw is None or raw.source_event_id in seen:
                continue
            seen.add(raw.source_event_id)
            events.append(raw)
        return events

    @staticmethod
    def parse_block(block: str) -> RawEvent | None:
        name_match = re.search(r"<h4[^>]*>(.*?)</h4>", block, re.DOTALL)
        title = clean_text(strip_html(html_lib.unescape(name_match.group(1))), 200) if name_match else ""
        if not title:
            return None
        href_match = _HREF.match(block)
        url = (_meta(block, "url") or (html_lib.unescape(href_match.group(1)) if href_match else "")).strip()
        if not url.startswith(("http://", "https://")):
            return None
        # Drop tracking parameters from MLH referral links.
        url = url.split("?utm_")[0].strip()

        start = parse_iso(_meta(block, "startDate"))
        end = parse_iso(_meta(block, "endDate"))
        mode = (_meta(block, "eventAttendanceMode") or "").lower()
        if "online" in mode:
            fmt = "online"
        elif "mixed" in mode:
            fmt = "hybrid"
        else:
            fmt = "offline"

        city = clean_text(html_lib.unescape(_meta(block, "addressLocality") or ""), 120) or None
        state = clean_text(html_lib.unescape(_meta(block, "addressRegion") or ""), 120) or None
        country = normalize_country(html_lib.unescape(_meta(block, "addressCountry") or ""))
        if fmt == "online":
            city = state = country = None

        slug = slugify(title)
        day = start.date().isoformat() if start else "event"
        banner = (_meta(block, "image") or "").strip() or None
        description = (
            f"{title} is a student hackathon listed on Major League Hacking (MLH). "
            "Check the official event page for registration, venue and schedule."
        )
        return RawEvent(
            source_name="mlh",
            source_event_id=f"{slug}-{day}",
            source_url=url,
            title=title,
            organizer_name="MLH member event",
            event_type="hackathon",
            format=fmt,
            description=description,
            registration_url=url,
            official_website=url,
            organizer_website="https://mlh.io",
            event_start=start,
            event_end=end,
            timezone="UTC",
            city=city,
            state=state,
            country=country,
            eligibility="Open to students. Check the official event page for eligibility rules.",
            banner_url=banner,
            raw={
                "url": url,
                "attendance": mode,
                "is_accessible_for_free": _meta(block, "isAccessibleForFree"),
            },
        )

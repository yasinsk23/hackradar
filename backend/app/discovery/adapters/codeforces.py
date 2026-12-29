"""Codeforces adapter: public contests API (https://codeforces.com/api/contest.list)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.discovery.base import RawEvent
from app.discovery.http import FetchError, fetch_json

API_URL = "https://codeforces.com/api/contest.list?gym=false"

_KINDS = {
    "CF": "Codeforces round",
    "ICPC": "ICPC-style contest",
    "IOI": "IOI-style contest",
}


class CodeforcesAdapter:
    name = "codeforces"
    display_name = "Codeforces"

    def fetch(self) -> list[RawEvent]:
        data = fetch_json(API_URL)
        if data.get("status") != "OK":
            raise FetchError(f"Codeforces API error: {str(data.get('comment') or 'unknown')[:200]}")
        events: list[RawEvent] = []
        for contest in data.get("result") or []:
            if not isinstance(contest, dict):
                continue
            raw = self.parse_contest(contest)
            if raw is not None:
                events.append(raw)
        return events

    @staticmethod
    def parse_contest(contest: dict) -> RawEvent | None:
        if contest.get("phase") != "BEFORE":
            return None
        contest_id = contest.get("id")
        start_ts = contest.get("startTimeSeconds")
        title = (contest.get("name") or "").strip()
        if contest_id is None or not start_ts or not title:
            return None
        start = datetime.fromtimestamp(int(start_ts), tz=timezone.utc)
        duration = int(contest.get("durationSeconds") or 0)
        end = start + timedelta(seconds=duration) if duration > 0 else None
        hours = round(duration / 3600, 1) if duration > 0 else None
        kind = _KINDS.get(str(contest.get("type") or ""), "programming contest")
        url = f"https://codeforces.com/contests/{contest_id}"
        description = f"{title} is an online {kind} on Codeforces."
        if hours:
            description += f" Contest duration: {hours:g} hours."
        description += " Register on the official contest page."
        return RawEvent(
            source_name="codeforces",
            source_event_id=str(contest_id),
            source_url=url,
            title=title,
            organizer_name="Codeforces",
            event_type="coding_competition",
            format="online",
            description=description,
            registration_url=url,
            official_website=url,
            organizer_website="https://codeforces.com",
            registration_deadline=start,
            event_start=start,
            event_end=end,
            timezone="UTC",
            min_team_size=1,
            max_team_size=1,
            eligibility="Open to registered Codeforces users. Check the division rules on the contest page.",
            themes=["Competitive Programming"],
            raw={
                "id": contest_id,
                "type": contest.get("type"),
                "phase": contest.get("phase"),
                "durationSeconds": duration,
            },
        )

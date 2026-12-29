"""Normalization helpers used by the discovery pipeline and adapters."""

from __future__ import annotations

import re
import unicodedata
from datetime import datetime, timedelta, timezone

_MONTHS = {
    name: index
    for index, name in enumerate(
        ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"],
        start=1,
    )
}

ISO_COUNTRIES: dict[str, str] = {
    "AE": "United Arab Emirates",
    "AT": "Austria",
    "AU": "Australia",
    "BD": "Bangladesh",
    "BE": "Belgium",
    "BR": "Brazil",
    "CA": "Canada",
    "CH": "Switzerland",
    "CN": "China",
    "CZ": "Czechia",
    "DE": "Germany",
    "DK": "Denmark",
    "EG": "Egypt",
    "ES": "Spain",
    "FI": "Finland",
    "FR": "France",
    "GB": "United Kingdom",
    "GH": "Ghana",
    "ID": "Indonesia",
    "IE": "Ireland",
    "IL": "Israel",
    "IN": "India",
    "IT": "Italy",
    "JP": "Japan",
    "KE": "Kenya",
    "KR": "South Korea",
    "LK": "Sri Lanka",
    "MX": "Mexico",
    "MY": "Malaysia",
    "NG": "Nigeria",
    "NL": "Netherlands",
    "NO": "Norway",
    "NP": "Nepal",
    "NZ": "New Zealand",
    "PH": "Philippines",
    "PK": "Pakistan",
    "PL": "Poland",
    "PT": "Portugal",
    "RO": "Romania",
    "SA": "Saudi Arabia",
    "SE": "Sweden",
    "SG": "Singapore",
    "TH": "Thailand",
    "TR": "Turkey",
    "UA": "Ukraine",
    "US": "United States",
    "VN": "Vietnam",
    "ZA": "South Africa",
}

# (regex on lower-case text, category slug or None, skill names from the taxonomy)
TOPIC_RULES: list[tuple[str, str | None, tuple[str, ...]]] = [
    (r"\b(ai|artificial intelligence|machine learning|ml|deep learning|neural network)\b", "ai-ml", ("Artificial Intelligence", "Machine Learning")),
    (r"\b(generative ai|genai|llm|large language model|chatgpt|gpt|prompt engineering)\b", "ai-ml", ("Generative AI", "Artificial Intelligence")),
    (r"\b(nlp|natural language processing)\b", "ai-ml", ("Natural Language Processing",)),
    (r"\b(computer vision|opencv|image recognition)\b", "ai-ml", ("Computer Vision",)),
    (r"\b(pytorch|tensorflow)\b", "ai-ml", ()),
    (r"\b(web|frontend|front-end|full[- ]stack|website|html|css)\b", "web-dev", ("HTML/CSS",)),
    (r"\b(react|next\.?js)\b", "web-dev", ("React",)),
    (r"\b(node\.?js)\b", "web-dev", ("Node.js",)),
    (r"\b(django|fastapi|flask)\b", "web-dev", ()),
    (r"\b(android)\b", "mobile", ("Android Development",)),
    (r"\b(ios|swiftui|swift)\b", "mobile", ("iOS Development",)),
    (r"\b(flutter)\b", "mobile", ("Flutter",)),
    (r"\b(data science|data analytics|pandas|data analysis)\b", "data", ("Data Science", "Data Analytics")),
    (r"\b(data engineering|big data|spark|hadoop)\b", "data", ("Data Engineering", "Big Data")),
    (r"\b(postgres(ql)?|mysql|mongodb|sql|database)\b", "data", ("PostgreSQL",)),
    (r"\b(cyber|security|infosec|ctf|capture the flag|penetration)\b", "cybersecurity", ("Cybersecurity",)),
    (r"\b(networking)\b", "cybersecurity", ("Networking",)),
    (r"\b(cloud|aws|azure|gcp|google cloud)\b", "cloud-devops", ("Cloud Computing",)),
    (r"\b(devops|ci/cd|docker)\b", "cloud-devops", ("DevOps", "Docker")),
    (r"\b(kubernetes|k8s)\b", "cloud-devops", ("Kubernetes",)),
    (r"\b(linux)\b", "cloud-devops", ("Linux",)),
    (r"\b(blockchain|web3|ethereum|solana|smart contract|defi|nft)\b", "blockchain-web3", ("Blockchain", "Web3")),
    (r"\b(robot(ics)?|ros)\b", "robotics-iot", ("Robotics",)),
    (r"\b(iot|internet of things|arduino|raspberry pi|esp32|embedded|hardware)\b", "robotics-iot", ("Internet of Things", "Embedded Systems", "Arduino")),
    (r"\b(ar/vr|augmented reality|virtual reality|xr|metaverse)\b", "robotics-iot", ()),
    (r"\b(game dev(elopment)?|gamedev|unity|unreal)\b", "game-dev", ()),
    (r"\b(competitive programming|algorithm|data structures|leetcode)\b", "competitive-programming", ()),
    (r"\b(python)\b", None, ("Python",)),
    (r"\b(javascript|js)\b", None, ("JavaScript",)),
    (r"\b(typescript)\b", None, ("TypeScript",)),
    (r"\b(java)\b", None, ("Java",)),
    (r"\bc\+\+\b|\bcpp\b", None, ("C++",)),
    (r"\brust\b", None, ("Rust",)),
    (r"\bgolang\b", None, ("Go",)),
    (r"\bkotlin\b", None, ("Kotlin",)),
    (r"\b(git|open source|github)\b", None, ("Git",)),
]

# Platform theme names (Devpost, Devfolio) mapped to our category slugs.
THEME_CATEGORY_MAP: dict[str, str] = {
    "ai": "ai-ml",
    "machine learning/ai": "ai-ml",
    "artificial intelligence": "ai-ml",
    "ar/vr": "robotics-iot",
    "web": "web-dev",
    "databases": "data",
    "data science": "data",
    "gaming": "game-dev",
    "game development": "game-dev",
    "cybersecurity": "cybersecurity",
    "blockchain": "blockchain-web3",
    "crypto/blockchain": "blockchain-web3",
    "web3": "blockchain-web3",
    "mobile": "mobile",
    "robotics": "robotics-iot",
    "hardware": "robotics-iot",
    "iot": "robotics-iot",
    "cloud": "cloud-devops",
    "devops": "cloud-devops",
    "fintech": "other",
    "healthtech": "other",
    "education": "other",
    "social good": "other",
    "open ended": "other",
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def slugify(value: str, max_length: int = 70) -> str:
    value = unicodedata.normalize("NFKD", value or "").encode("ascii", "ignore").decode("ascii")
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value).strip("-").lower()
    return value[:max_length].strip("-") or "event"


def strip_html(value: str | None) -> str:
    return re.sub(r"<[^>]+>", "", value or "")


def clean_text(value: str | None, limit: int = 4000) -> str:
    if not value:
        return ""
    text = (value or "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()[:limit]


def clean_markdown(value: str | None, limit: int = 4000) -> str:
    """Turn simple markdown/HTML from source descriptions into plain text."""
    text = value or ""
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"[*_`#>]+", " ", text)
    return clean_text(text, limit)


def parse_iso(value: str | None) -> datetime | None:
    if not value or not isinstance(value, str):
        return None
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


_DATE_TOKEN = re.compile(r"([A-Za-z]{3})[a-z]*\s+(\d{1,2})(?:,\s*(\d{4}))?")
_DAY_RANGE = re.compile(r"([A-Za-z]{3})[a-z]*\s+(\d{1,2})\s*[-\u2013]\s*(\d{1,2})(?:,\s*(\d{4}))?\s*$")


def parse_devpost_dates(value: str | None) -> tuple[datetime | None, datetime | None]:
    """Parse Devpost's 'Nov 11, 2026 - Jan 11, 2027' or 'Dec 01 - 31, 2026'.

    Missing years are inferred from the other date. End dates are set to the end
    of the day (UTC) because sources only publish a calendar day.
    """
    if not value:
        return None, None
    # Same-month day range, e.g. "Dec 01 - 31, 2026".
    range_match = _DAY_RANGE.search(value)
    if range_match:
        month = _MONTHS.get(range_match.group(1).lower())
        year = int(range_match.group(4)) if range_match.group(4) else datetime.now(timezone.utc).year
        if month is not None:
            try:
                start = datetime(year, month, int(range_match.group(2)), tzinfo=timezone.utc)
                end = datetime(year, month, int(range_match.group(3)), 23, 59, 59, tzinfo=timezone.utc)
            except ValueError:
                return None, None
            return start, end
    tokens = _DATE_TOKEN.findall(value)
    if not tokens:
        return None, None
    parsed: list[tuple[int, int, int | None]] = []
    for month_name, day_text, year_text in tokens[:2]:
        month = _MONTHS.get(month_name.lower())
        if month is None:
            return None, None
        parsed.append((month, int(day_text), int(year_text) if year_text else None))

    if len(parsed) == 1:
        month, day, year = parsed[0]
        year = year or datetime.now(timezone.utc).year
        try:
            start = datetime(year, month, day, tzinfo=timezone.utc)
        except ValueError:
            return None, None
        return start, start.replace(hour=23, minute=59, second=59)

    (m1, d1, y1), (m2, d2, y2) = parsed
    if y1 is None and y2 is None:
        base_year = datetime.now(timezone.utc).year
        y1 = y2 = base_year
    elif y1 is None:
        y1 = y2
        if (m1, d1) > (m2, d2):
            y1 -= 1
    elif y2 is None:
        y2 = y1
        if (m2, d2) < (m1, d1):
            y2 += 1
    try:
        start = datetime(y1, m1, d1, tzinfo=timezone.utc)
        end = datetime(y2, m2, d2, 23, 59, 59, tzinfo=timezone.utc)
    except ValueError:
        return None, None
    if end < start:
        return None, None
    return start, end


def parse_prize(value: str | None) -> float | None:
    """Extract the first money amount from a string like '$<span>10,000</span>'."""
    if not value:
        return None
    text = strip_html(value)
    match = re.search(r"\d[\d,]*(?:\.\d+)?", text)
    if not match:
        return None
    try:
        amount = float(match.group(0).replace(",", ""))
    except ValueError:
        return None
    return amount if amount > 0 else None


def normalize_country(value: str | None) -> str | None:
    if not value:
        return None
    text = value.strip()
    if not text:
        return None
    if len(text) == 2:
        return ISO_COUNTRIES.get(text.upper(), text.upper())
    return text


def infer_topics(
    text: str, valid_skills: set[str], valid_categories: set[str]
) -> tuple[list[str], list[str]]:
    """Infer category slugs and skill names from free text using keyword rules."""
    lowered = (text or "").lower()
    categories: list[str] = []
    skills: list[str] = []
    for pattern, category, rule_skills in TOPIC_RULES:
        if not re.search(pattern, lowered):
            continue
        if category and category in valid_categories and category not in categories:
            categories.append(category)
        for skill in rule_skills:
            if skill in valid_skills and skill not in skills:
                skills.append(skill)
    return categories, skills


def themes_to_categories(themes: list[str], valid_categories: set[str]) -> list[str]:
    slugs: list[str] = []
    for theme in themes or []:
        key = re.sub(r"\s+", " ", (theme or "").strip().lower())
        if not key:
            continue
        slug = THEME_CATEGORY_MAP.get(key)
        if slug is None:
            inferred, _ = infer_topics(theme, set(), valid_categories)
            slug = inferred[0] if inferred else None
        if slug and slug in valid_categories and slug not in slugs:
            slugs.append(slug)
    return slugs


def infer_level(text: str) -> str:
    lowered = (text or "").lower()
    if re.search(
        r"\b(beginner|beginner[- ]friendly|first[- ]time|no (prior |coding )?experience|newbies|novice|high school)\b",
        lowered,
    ):
        return "beginner"
    if re.search(r"\b(advanced|expert|senior|research)\b", lowered):
        return "advanced"
    return "any"


def registration_status(
    now: datetime, deadline: datetime | None, start: datetime | None = None
) -> str:
    if deadline is not None:
        if deadline <= now:
            return "closed"
        if deadline - now <= timedelta(days=3):
            return "closing_soon"
    if start is not None and start > now:
        return "not_open"
    return "open"

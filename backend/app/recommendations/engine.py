"""Explainable rule-based recommendation engine (PRD section 6).

M = 0.25*I + 0.25*S + 0.15*L + 0.10*X + 0.10*E + 0.10*G + 0.05*P

All factors are normalized to 0..100. Mandatory eligibility is evaluated
separately and is never folded into the score.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from app.models import Event, RecommendationFeedback, User
from app.models.event import EventCategoryLink

WEIGHTS = {
    "interest_alignment": 0.25,
    "skill_compatibility": 0.25,
    "learning_potential": 0.15,
    "experience_suitability": 0.10,
    "eligibility_match": 0.10,
    "location_availability": 0.10,
    "preferences": 0.05,
}

PROFICIENCY_LABELS = {1: "Exploring", 2: "Beginner", 3: "Intermediate", 4: "Advanced", 5: "Expert"}

# Feedback types that remove an event from the feed, and score penalties for others.
EXCLUDING_FEEDBACK = {"not_interested", "not_eligible", "already_registered"}
PENALTIES = {
    "too_difficult": 15.0,
    "too_easy": 15.0,
    "not_relevant": 20.0,
    "incorrect_info": 25.0,
}
CATEGORY_FEEDBACK_DELTA = {
    "interested": 6.0,
    "not_interested": -8.0,
    "too_difficult": -5.0,
    "too_easy": -5.0,
    "not_relevant": -8.0,
}


def _norm(value: str | None) -> str:
    return (value or "").strip().lower()


def _contains_any(text: str, terms: list[str]) -> list[str]:
    lowered = text.lower()
    return [term for term in terms if term and _norm(term) in lowered]


def _event_category_slugs(event: Event) -> list[str]:
    return [link.category.slug for link in event.categories if link.category is not None]


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(d_lambda / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(min(1.0, a)))


@dataclass
class StudentContext:
    user: User
    skill_proficiencies: dict[str, int]  # lower-cased skill name -> 1..5
    interests: list[str]  # display names (selected + custom)
    goal_names: list[str]
    profile: object  # UserProfile

    @property
    def student_level(self) -> str | None:
        if not self.skill_proficiencies:
            return None
        avg = sum(self.skill_proficiencies.values()) / len(self.skill_proficiencies)
        if avg <= 2.0:
            return "beginner"
        if avg <= 3.5:
            return "intermediate"
        return "advanced"


@dataclass
class MatchResult:
    score: float
    breakdown: dict[str, float]
    recommendation_type: str
    explanations: list[str]
    eligibility: str  # eligible | not_eligible | unknown
    eligibility_reasons: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {
            "score": self.score,
            "breakdown": self.breakdown,
            "weights": WEIGHTS,
            "recommendation_type": self.recommendation_type,
            "explanations": self.explanations,
            "eligibility": self.eligibility,
            "eligibility_reasons": self.eligibility_reasons,
        }


def build_student_context(user: User) -> StudentContext:
    skills = {_norm(ss.skill.name): ss.proficiency for ss in user.student_skills if ss.skill is not None}
    interests = [ui.interest.name for ui in user.interests if ui.interest is not None]
    profile = user.profile
    if profile is not None:
        interests.extend(name for name in (profile.custom_interests or []) if name)
    # De-duplicate while keeping order.
    seen: set[str] = set()
    unique_interests = []
    for name in interests:
        key = _norm(name)
        if key and key not in seen:
            seen.add(key)
            unique_interests.append(name)
    goals = [sg.goal.name for sg in user.learning_goals if sg.goal is not None]
    return StudentContext(
        user=user,
        skill_proficiencies=skills,
        interests=unique_interests,
        goal_names=goals,
        profile=profile,
    )


# ---------------------------------------------------------------------------
# Mandatory eligibility (handled separately from the score)
# ---------------------------------------------------------------------------


def evaluate_eligibility(event: Event, ctx: StudentContext) -> tuple[str, list[str]]:
    rules = event.eligibility_rules or {}
    if not rules:
        return "unknown", ["No structured eligibility rules were published for this event."]

    profile = ctx.profile
    failures: list[str] = []
    unknowns: list[str] = []

    degrees = rules.get("degrees")
    if degrees:
        if profile and profile.degree:
            if not _contains_any(profile.degree, degrees):
                failures.append(f"Open to {', '.join(degrees)} students only. Your degree is {profile.degree}.")
        else:
            unknowns.append("Your degree is not set in your profile.")

    states = rules.get("states")
    if states:
        if profile and profile.state:
            if _norm(profile.state) not in {_norm(s) for s in states}:
                failures.append(f"Open to students in {', '.join(states)} only.")
        else:
            unknowns.append("Your state is not set in your profile.")

    countries = rules.get("countries")
    if countries:
        if profile and profile.country:
            if _norm(profile.country) not in {_norm(c) for c in countries}:
                failures.append(f"Open to students in {', '.join(countries)} only.")
        else:
            unknowns.append("Your country is not set in your profile.")

    min_year = rules.get("min_graduation_year")
    max_year = rules.get("max_graduation_year")
    if min_year is not None or max_year is not None:
        if profile and profile.graduation_year:
            year = profile.graduation_year
            if min_year is not None and year < min_year:
                failures.append(f"Graduating class of {min_year} or later required.")
            if max_year is not None and year > max_year:
                failures.append(f"Graduating class of {max_year} or earlier required.")
        else:
            unknowns.append("Your graduation year is not set in your profile.")

    if rules.get("min_age") is not None or rules.get("max_age") is not None:
        unknowns.append("Age restrictions exist and age is not collected in your profile.")

    if failures:
        return "not_eligible", failures + unknowns
    if unknowns:
        return "unknown", unknowns
    return "eligible", ["You meet the published eligibility rules."]


# ---------------------------------------------------------------------------
# Scoring factors
# ---------------------------------------------------------------------------


def _event_text(event: Event) -> str:
    parts = [
        event.title,
        event.description or "",
        event.organizer_name,
        " ".join(event.required_skills or []),
        " ".join(event.preferred_skills or []),
        " ".join(event.learning_outcomes or []),
        " ".join(link.category.name for link in event.categories if link.category),
    ]
    return " ".join(parts)


def _interest_alignment(event: Event, ctx: StudentContext) -> tuple[float, list[str]]:
    if not ctx.interests:
        return 50.0, []
    text = _event_text(event)
    matched = [name for name in ctx.interests if _norm(name) in text.lower()]
    if matched:
        # Matching a few relevant interests is a strong signal.
        raw = 100.0 * len(matched) / min(len(ctx.interests), 3)
        score = min(100.0, raw)
    else:
        score = 5.0
    return score, matched


def _skill_compatibility(event: Event, ctx: StudentContext) -> tuple[float, list[str], list[str]]:
    required = [s for s in (event.required_skills or []) if s]
    preferred = [s for s in (event.preferred_skills or []) if s]
    known = ctx.skill_proficiencies
    matched_known: list[str] = []
    missing: list[str] = []

    if required:
        total = 0.0
        for skill in required:
            level = known.get(_norm(skill))
            if level is None:
                missing.append(skill)
                continue
            matched_known.append(skill)
            # Partial credit even at low proficiency; full credit near required level.
            total += 0.45 + 0.55 * ((level - 1) / 4)
        score = 100.0 * total / len(required)
        return score, matched_known, missing

    if preferred:
        total = 0.0
        for skill in preferred:
            level = known.get(_norm(skill))
            if level is None:
                missing.append(skill)
                continue
            matched_known.append(skill)
            total += 0.45 + 0.55 * ((level - 1) / 4)
        base = 25.0 if matched_known else 10.0
        score = min(100.0, base + 75.0 * total / len(preferred))
        return score, matched_known, missing

    return 50.0, [], []


def _learning_potential(event: Event, ctx: StudentContext, missing_skills: list[str]) -> tuple[float, list[str]]:
    known = ctx.skill_proficiencies
    interest_keys = {_norm(i) for i in ctx.interests}
    goals = {_norm(g) for g in ctx.goal_names}
    wants_growth = any(
        key in goals
        for key in ("learn new technologies", "improve programming skills", "gain practical experience", "build projects", "build a portfolio")
    )
    event_skills = [s for s in (event.required_skills or []) + (event.preferred_skills or []) if s]
    to_learn: list[str] = []

    if event_skills:
        total = 0.0
        for skill in event_skills:
            key = _norm(skill)
            if key in known:
                total += 0.15
            elif key in interest_keys:
                total += 1.0
                to_learn.append(skill)
            elif wants_growth:
                total += 0.6
                to_learn.append(skill)
            else:
                total += 0.1
        # Outcomes that name the student's interests also count.
        outcomes = [o for o in (event.learning_outcomes or []) if _norm(o) in interest_keys]
        score = 100.0 * min(1.0, total / len(event_skills) + 0.25 * len(outcomes))
        return score, to_learn

    outcomes = event.learning_outcomes or []
    matched_outcomes = [o for o in outcomes if _norm(o) in interest_keys]
    if matched_outcomes:
        return 100.0, matched_outcomes
    if wants_growth:
        return 45.0, []
    return 25.0, []


def _experience_suitability(event: Event, ctx: StudentContext) -> tuple[float, str | None, bool]:
    level = _norm(event.experience_level) or "any"
    student = ctx.student_level
    if level == "any" or level == "":
        return 100.0, None, False
    if student is None:
        return (70.0 if level == "beginner" else 50.0), (f"{level.capitalize()}-friendly" if level == "beginner" else None), False
    rank = {"beginner": 1, "intermediate": 2, "advanced": 3}
    diff = rank[level] - rank[student]
    if diff == 0:
        return 100.0, f"Suitable for your current experience level ({student}).", False
    if diff == -1:
        return 85.0, "Comfortable fit; you may already know much of the basics.", False
    if diff == 1:
        goals = {_norm(g) for g in ctx.goal_names}
        wants_challenge = any(k in goals for k in ("win competitions", "improve programming skills", "learn new technologies", "build a portfolio"))
        return (70.0 if wants_challenge else 50.0), "Stretch opportunity to grow beyond your current level.", True
    return 30.0, None, True


def _location_availability(event: Event, ctx: StudentContext) -> tuple[float, list[str]]:
    profile = ctx.profile
    explanations: list[str] = []
    fmt = _norm(event.format)

    if fmt == "online":
        return 100.0, ["Online event - you can join from anywhere."]

    radius = profile.preferred_radius_km if profile else 50
    lat = profile.latitude if profile else None
    lng = profile.longitude if profile else None

    if lat is not None and lng is not None and event.latitude is not None and event.longitude is not None:
        distance = haversine_km(lat, lng, event.latitude, event.longitude)
        if distance <= radius:
            explanations.append(f"Located within your preferred travel radius ({round(distance)} km away).")
            return 100.0 - 40.0 * (distance / max(radius, 1)), explanations
        over = distance - radius
        score = max(0.0, 60.0 - 60.0 * (over / max(radius, 1)))
        return score, explanations

    if profile and profile.city and event.city and _norm(profile.city) == _norm(event.city):
        return 100.0, [f"In your city ({event.city})."]
    if profile and profile.state and event.state and _norm(profile.state) == _norm(event.state):
        return 80.0, [f"In your state ({event.state})."]
    if profile and profile.country and event.country and _norm(profile.country) == _norm(event.country):
        return 60.0, [f"In your country ({event.country})."]
    if not profile or not (profile.city or profile.state):
        return 50.0, []
    return 15.0, []


def _preferences(event: Event, ctx: StudentContext) -> tuple[float, list[str]]:
    profile = ctx.profile
    if profile is None:
        return 50.0, []
    checks_total = 0
    checks_passed = 0

    formats = profile.preferred_formats or []
    if formats:
        checks_total += 1
        checks_passed += 1 if _norm(event.format) in {_norm(f) for f in formats} else 0

    if profile.free_only:
        checks_total += 1
        checks_passed += 1 if float(event.registration_fee or 0) == 0 else 0

    team_mode = _norm(profile.preferred_team_mode or "any")
    if team_mode == "individual":
        checks_total += 1
        checks_passed += 1 if (event.min_team_size or 1) <= 1 else 0
    elif team_mode == "team":
        checks_total += 1
        checks_passed += 1 if (event.max_team_size or 1) >= 2 else 0

    pref_categories = profile.preferred_categories or []
    if pref_categories:
        checks_total += 1
        slugs = set(_event_category_slugs(event))
        checks_passed += 1 if slugs & set(pref_categories) else 0

    pref_levels = profile.preferred_levels or []
    if pref_levels and _norm(event.experience_level) in {"beginner", "intermediate", "advanced"}:
        checks_total += 1
        checks_passed += 1 if _norm(event.experience_level) in {_norm(l) for l in pref_levels} else 0

    max_days = profile.preferred_max_duration_days
    if max_days and event.event_start and event.event_end:
        checks_total += 1
        duration = (event.event_end - event.event_start).total_seconds() / 86400
        checks_passed += 1 if duration <= max_days else 0

    if checks_total == 0:
        return 100.0, []
    return 100.0 * checks_passed / checks_total, []


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def score_event(event: Event, ctx: StudentContext) -> MatchResult:
    explanations: list[str] = []

    i_score, matched_interests = _interest_alignment(event, ctx)
    s_score, matched_skills, missing_skills = _skill_compatibility(event, ctx)
    l_score, to_learn = _learning_potential(event, ctx, missing_skills)
    x_score, experience_note, is_stretch = _experience_suitability(event, ctx)
    eligibility, eligibility_reasons = evaluate_eligibility(event, ctx)
    g_score, location_notes = _location_availability(event, ctx)
    p_score, _ = _preferences(event, ctx)

    if eligibility == "eligible":
        e_score = 100.0
    elif eligibility == "unknown":
        e_score = 50.0
    else:
        e_score = 0.0

    if matched_interests:
        explanations.append(f"Aligns with your {', '.join(matched_interests[:3])} interests.")
    if matched_skills:
        explanations.append(f"Matches your {', '.join(matched_skills[:4])} skills.")
    if experience_note:
        explanations.append(experience_note)
    if to_learn:
        explanations.append(f"Helps you develop {', '.join(to_learn[:3])} skills.")
    explanations.extend(location_notes)
    if _norm(event.experience_level) == "beginner" and (ctx.student_level in (None, "beginner")):
        explanations.append("Beginner-friendly participation is available.")
    if event.registration_deadline:
        deadline = event.registration_deadline
        if deadline.tzinfo is None:
            deadline = deadline.replace(tzinfo=timezone.utc)
        days_left = (deadline - datetime.now(timezone.utc)).total_seconds() / 86400
        if 0 <= days_left <= 7:
            explanations.append("Registration closes soon.")
    if eligibility == "unknown" and eligibility_reasons:
        explanations.append("Eligibility needs confirmation: " + eligibility_reasons[0])
    if not explanations:
        explanations.append("Relevant technology opportunity based on your profile.")

    breakdown = {
        "interest_alignment": round(i_score, 1),
        "skill_compatibility": round(s_score, 1),
        "learning_potential": round(l_score, 1),
        "experience_suitability": round(x_score, 1),
        "eligibility_match": round(e_score, 1),
        "location_availability": round(g_score, 1),
        "preferences": round(p_score, 1),
    }
    total = sum(WEIGHTS[key] * breakdown[key] for key in WEIGHTS)
    total = round(max(0.0, min(100.0, total)), 1)

    # Recommendation category (PRD 6.2)
    closing_soon = False
    if event.registration_deadline:
        dl = event.registration_deadline
        if dl.tzinfo is None:
            dl = dl.replace(tzinfo=timezone.utc)
        closing_soon = 0 <= (dl - datetime.now(timezone.utc)).total_seconds() <= 7 * 86400

    is_nearby = _norm(event.format) in {"offline", "hybrid"} and g_score >= 85.0
    if closing_soon and total >= 65.0 and i_score >= 50.0:
        rec_type = "high_priority"
    elif s_score >= 60.0 and i_score >= 50.0:
        rec_type = "best_skill_match"
    elif l_score >= 60.0 and to_learn:
        rec_type = "skill_growth"
    elif is_stretch:
        rec_type = "stretch"
    elif is_nearby:
        rec_type = "nearby"
    else:
        rec_type = "general"

    return MatchResult(
        score=total,
        breakdown=breakdown,
        recommendation_type=rec_type,
        explanations=explanations,
        eligibility=eligibility,
        eligibility_reasons=eligibility_reasons,
    )


def feedback_adjustments(user: User, events: list[Event], feedback_rows: list[RecommendationFeedback]) -> dict:
    """Apply simple feedback-based ranking adjustments (PRD 6.6).

    Returns {"excluded": set[event_id], "deltas": dict[event_id, float]}.
    Ignored events are never treated as disliked.
    """
    excluded: set = set()
    deltas: dict = {}
    by_event = {fb.event_id: fb.feedback_type for fb in feedback_rows}
    category_profiles: dict = {}
    # Categories of events the user gave feedback on.
    for event in events:
        fb = by_event.get(event.id)
        if fb is None:
            continue
        if fb in EXCLUDING_FEEDBACK:
            excluded.add(event.id)
            continue
        if fb == "interested":
            deltas[event.id] = deltas.get(event.id, 0.0) + 5.0
        elif fb in PENALTIES:
            deltas[event.id] = deltas.get(event.id, 0.0) - PENALTIES[fb]
        delta = CATEGORY_FEEDBACK_DELTA.get(fb)
        if delta:
            for slug in _event_category_slugs(event):
                category_profiles.setdefault(slug, []).append(delta)
    category_delta = {slug: sum(values) / len(values) for slug, values in category_profiles.items()}
    for event in events:
        if event.id in excluded:
            continue
        slugs = _event_category_slugs(event)
        extra = sum(category_delta.get(slug, 0.0) for slug in slugs)
        extra = max(-10.0, min(10.0, extra))
        if extra:
            deltas[event.id] = deltas.get(event.id, 0.0) + extra
    return {"excluded": excluded, "deltas": deltas}

from tests.conftest import make_user_ready

API = "/api/v1"


def test_profile_update_and_completion(registered_client):
    client, _ = registered_client
    r = client.put(
        f"{API}/users/profile",
        json={"college_name": "Test College", "degree": "B.Tech", "city": "Hyderabad"},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["college_name"] == "Test College"
    assert body["completion_percent"] > 0


def test_skills_interests_and_goals(registered_client):
    client, _ = registered_client
    taxonomy = client.get(f"{API}/meta/taxonomy").json()
    skills = {s["name"]: s["id"] for s in taxonomy["skills"]}
    interests = {i["name"]: i["id"] for i in taxonomy["interests"]}
    goals = {g["name"]: g["id"] for g in taxonomy["learning_goals"]}

    # Skills: update, custom skill creation, validation
    r = client.put(
        f"{API}/users/skills",
        json={
            "skills": [
                {"skill_id": skills["Python"], "proficiency": 3},
                {"skill_name": "My Custom Skill", "proficiency": 5},
            ]
        },
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body) == 2
    python = next(s for s in body if s["skill_name"] == "Python")
    assert python["proficiency_label"] == "Intermediate"
    assert python["experience_verified"] is False

    r = client.put(f"{API}/users/skills", json={"skills": [{"skill_id": skills["Python"], "proficiency": 9}]})
    assert r.status_code == 422

    # Replace skills
    r = client.put(f"{API}/users/skills", json={"skills": [{"skill_id": skills["Python"], "proficiency": 2}]})
    assert r.status_code == 200
    assert len(r.json()) == 1

    # Interests with custom entry
    r = client.put(
        f"{API}/users/interests",
        json={"interest_ids": [interests["Artificial Intelligence"]], "custom_interests": ["Space Tech"]},
    )
    assert r.status_code == 200
    body = client.get(f"{API}/users/interests").json()
    assert body["custom_interests"] == ["Space Tech"]
    assert len(body["interests"]) == 1

    # Unknown interest id
    r = client.put(
        f"{API}/users/interests",
        json={"interest_ids": ["00000000-0000-0000-0000-000000000000"], "custom_interests": []},
    )
    assert r.status_code == 422

    # Goals
    r = client.put(f"{API}/users/learning-goals", json={"goal_ids": [goals["Build projects"]]})
    assert r.status_code == 200
    assert [g["name"] for g in r.json()] == ["Build projects"]


def test_recommendation_preferences_and_reset(registered_client):
    client, _ = registered_client
    r = client.put(
        f"{API}/users/recommendation-preferences",
        json={
            "preferred_formats": ["online"],
            "preferred_categories": ["ai-ml"],
            "preferred_levels": ["beginner"],
            "free_only": True,
            "preferred_team_mode": "individual",
            "preferred_max_duration_days": 2,
        },
    )
    assert r.status_code == 200
    assert client.get(f"{API}/users/recommendation-preferences").json()["preferred_formats"] == ["online"]

    r = client.put(f"{API}/users/recommendation-preferences", json={"preferred_formats": ["telepathy"]})
    assert r.status_code == 422

    r = client.put(
        f"{API}/users/recommendation-preferences",
        json={"preferred_formats": ["online", "offline", "hybrid"], "preferred_levels": ["beginner", "intermediate", "advanced"]},
    )
    assert r.status_code == 200


def test_full_profile_completion(registered_client):
    client, _ = registered_client
    make_user_ready(client)
    body = client.get(f"{API}/users/profile").json()
    assert body["completion_percent"] == 100
    assert body["goal_names"]
    assert body["interest_names"]


def test_saved_events(registered_client):
    client, _ = registered_client
    events = client.get(f"{API}/events").json()["items"]
    event_id = events[0]["id"]

    r = client.post(f"{API}/users/saved-events/{event_id}")
    assert r.status_code == 201
    saved = client.get(f"{API}/users/saved-events").json()
    assert len(saved) == 1
    assert saved[0]["is_saved"] is True

    # Idempotent save
    assert client.post(f"{API}/users/saved-events/{event_id}").status_code == 201
    assert len(client.get(f"{API}/users/saved-events").json()) == 1

    r = client.delete(f"{API}/users/saved-events/{event_id}")
    assert r.status_code == 200
    assert client.get(f"{API}/users/saved-events").json() == []


def test_saved_events_requires_auth(client):
    assert client.get(f"{API}/users/saved-events").status_code == 401

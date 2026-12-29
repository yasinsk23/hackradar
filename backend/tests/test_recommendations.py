from tests.conftest import make_user_ready

API = "/api/v1"


def test_recommendations_are_scored_and_explained(registered_client):
    client, _ = registered_client
    make_user_ready(client)

    r = client.get(f"{API}/events/recommended")
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert items
    scores = [e["match"]["score"] for e in items]
    assert scores == sorted(scores, reverse=True)
    assert all(0 <= s <= 100 for s in scores)

    top = items[0]
    assert top["slug"] == "ai-builders-hackathon"
    match = top["match"]
    assert set(match["weights"].keys()) == {
        "interest_alignment",
        "skill_compatibility",
        "learning_potential",
        "experience_suitability",
        "eligibility_match",
        "location_availability",
        "preferences",
    }
    assert abs(sum(match["weights"].values()) - 1.0) < 1e-9
    for factor in match["breakdown"].values():
        assert 0 <= factor <= 100
    # Weighted score check
    expected = sum(match["weights"][k] * v for k, v in match["breakdown"].items())
    assert abs(expected - match["score"]) <= 0.2
    assert match["explanations"]
    assert any("interest" in e.lower() or "Python" in e for e in match["explanations"])


def test_eligibility_failure_excludes_from_recommendations(registered_client):
    client, _ = registered_client
    make_user_ready(client)

    # Student is from Telangana, so the Kerala-only event is not eligible.
    r = client.get(f"{API}/events/restricted-advanced-ai-conference/match")
    assert r.status_code == 200, r.text
    match = r.json()
    assert match["eligibility"] == "not_eligible"
    assert match["eligibility_reasons"]
    assert match["breakdown"]["eligibility_match"] == 0

    items = client.get(f"{API}/events/recommended").json()["items"]
    assert "restricted-advanced-ai-conference" not in [e["slug"] for e in items]


def test_unknown_eligibility_is_labelled_unknown(registered_client):
    client, _ = registered_client
    make_user_ready(client)
    match = client.get(f"{API}/events/ai-builders-hackathon/match").json()
    assert match["eligibility"] == "unknown"


def test_feedback_changes_recommendations(registered_client):
    client, _ = registered_client
    make_user_ready(client)

    top = client.get(f"{API}/events/recommended").json()["items"][0]
    r = client.post(
        f"{API}/recommendations/feedback",
        json={"event_id": top["id"], "feedback_type": "not_interested"},
    )
    assert r.status_code == 201
    items = client.get(f"{API}/events/recommended").json()["items"]
    assert top["id"] not in [e["id"] for e in items]

    r = client.post(
        f"{API}/recommendations/feedback",
        json={"event_id": top["id"], "feedback_type": "invalid_type"},
    )
    assert r.status_code == 422


def test_online_event_location_factor_is_full(registered_client):
    client, _ = registered_client
    make_user_ready(client)
    match = client.get(f"{API}/events/online-python-workshop/match").json()
    assert match["breakdown"]["location_availability"] == 100
    assert any("Online" in e for e in match["explanations"])


def test_recommendations_require_auth(client):
    assert client.get(f"{API}/events/recommended").status_code == 401

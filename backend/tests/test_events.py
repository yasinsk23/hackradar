API = "/api/v1"


def test_list_events_excludes_past_and_supports_search(client):
    r = client.get(f"{API}/events", params={"page_size": 50})
    assert r.status_code == 200
    body = r.json()
    titles = [e["title"] for e in body["items"]]
    assert "Past Hackathon" not in titles
    assert "AI Builders Hackathon" in titles
    assert body["total"] >= 4

    r = client.get(f"{API}/events", params={"q": "python"})
    titles = [e["title"] for e in r.json()["items"]]
    assert titles == ["Online Python Workshop"]

    r = client.get(f"{API}/events", params={"q": "hyderabad", "category": "ai-ml"})
    assert [e["slug"] for e in r.json()["items"]] == ["ai-builders-hackathon"]

    r = client.get(f"{API}/events", params={"format": "online", "event_type": "workshop"})
    assert [e["slug"] for e in r.json()["items"]] == ["online-python-workshop"]

    r = client.get(f"{API}/events", params={"city": "Bengaluru"})
    assert [e["slug"] for e in r.json()["items"]] == ["bengaluru-cloud-meetup"]

    r = client.get(f"{API}/events", params={"level": "beginner", "free": "true"})
    assert "online-python-workshop" in [e["slug"] for e in r.json()["items"]]


def test_event_pagination(client):
    r = client.get(f"{API}/events", params={"page": 1, "page_size": 2})
    body = r.json()
    assert len(body["items"]) == 2
    assert body["page_size"] == 2
    r2 = client.get(f"{API}/events", params={"page": 2, "page_size": 2})
    assert {e["id"] for e in body["items"]}.isdisjoint({e["id"] for e in r2.json()["items"]})


def test_event_detail_by_slug_and_id(client):
    r = client.get(f"{API}/events/ai-builders-hackathon")
    assert r.status_code == 200
    body = r.json()
    assert body["title"] == "AI Builders Hackathon"
    assert body["sources"] and body["sources"][0]["source_name"] == "test"
    assert body["match"] is None

    r = client.get(f"{API}/events/{body['id']}")
    assert r.status_code == 200
    assert r.json()["slug"] == "ai-builders-hackathon"

    assert client.get(f"{API}/events/does-not-exist").status_code == 404
    # Published past events stay reachable by direct link (for saved events and history).
    assert client.get(f"{API}/events/past-hackathon").status_code == 200


def test_nearby_requires_location(client):
    r = client.get(f"{API}/events/nearby")
    assert r.status_code == 400

    r = client.get(f"{API}/events/nearby", params={"lat": 17.385, "lng": 78.4867, "radius_km": 25})
    assert r.status_code == 200
    items = r.json()
    slugs = [e["slug"] for e in items]
    assert "ai-builders-hackathon" in slugs
    assert "bengaluru-cloud-meetup" not in slugs
    assert "online-python-workshop" not in slugs
    ai = next(e for e in items if e["slug"] == "ai-builders-hackathon")
    assert ai["distance_km"] < 25


def test_deadlines_radar(client):
    r = client.get(f"{API}/events/deadlines")
    assert r.status_code == 200
    body = r.json()
    assert "ai-builders-hackathon" in [e["slug"] for e in body["closing_today"]]
    assert "restricted-advanced-ai-conference" in [e["slug"] for e in body["closing_this_week"]]
    assert body["closing_tomorrow"] == []
    assert body["starting_soon"] == []


def test_categories_and_upcoming(client):
    r = client.get(f"{API}/events/categories")
    assert r.status_code == 200
    cats = {c["slug"]: c for c in r.json()}
    assert cats["ai-ml"]["event_count"] >= 1

    r = client.get(f"{API}/events/upcoming")
    assert r.status_code == 200
    starts = [e["event_start"] for e in r.json()]
    assert starts == sorted(starts)

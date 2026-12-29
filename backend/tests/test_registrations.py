API = "/api/v1"


def _event(client, slug="ai-builders-hackathon"):
    return client.get(f"{API}/events/{slug}").json()


def test_registration_click_tracking(registered_client):
    client, _ = registered_client
    event = _event(client)

    r = client.post(f"{API}/registrations/{event['id']}/click", json={})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["destination_domain"] == "devfolio.co"
    assert body["platform"] == "Devfolio"
    assert body["registration_url"] == "https://devfolio.co/test-event"
    assert body["tracked"] is True
    assert "does not confirm" in body["note"]


def test_registration_capabilities_are_honest(registered_client):
    client, _ = registered_client
    event = _event(client)
    r = client.get(f"{API}/registrations/{event['id']}/capabilities")
    assert r.status_code == 200
    body = r.json()
    assert body["registration_level"] == 1
    assert body["direct_link_supported"] is True
    assert body["autofill_supported"] is False
    assert body["organizer_integration_supported"] is False


def test_registration_profile_requires_approved_fields(registered_client):
    client, _ = registered_client
    r = client.get(f"{API}/registrations/profile")
    assert r.status_code == 200
    assert r.json()["approved_fields"] == []

    r = client.put(
        f"{API}/registrations/profile",
        json={
            "full_name": "User 1",
            "email": "user@example.com",
            "phone": "9999999999",
            "college_name": "Test College",
            "degree": "B.Tech",
            "graduation_year": 2027,
            "skills": ["Python"],
            "approved_fields": ["full_name", "email", "college_name", "not_a_field"],
        },
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert sorted(body["approved_fields"]) == ["college_name", "email", "full_name"]
    assert body["phone"] is None  # not approved, not stored
    assert body["consent_updated_at"] is not None

    # Persisted
    again = client.get(f"{API}/registrations/profile").json()
    assert again["full_name"] == "User 1"
    assert again["phone"] is None

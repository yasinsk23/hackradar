API = "/api/v1"


def test_register_login_me_and_refresh(client):
    payload = {"email": "Alice@Example.com", "full_name": "Alice", "password": "Password123!"}
    r = client.post(f"{API}/auth/register", json=payload)
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["user"]["email"] == "alice@example.com"
    assert data["user"]["role"] == "student"
    assert data["access_token"] and data["refresh_token"]
    assert "password" not in r.text.lower() or "password_hash" not in r.text

    # Duplicate email is rejected
    r = client.post(f"{API}/auth/register", json=payload)
    assert r.status_code == 409

    # Wrong password
    r = client.post(f"{API}/auth/login", json={"email": "alice@example.com", "password": "wrong"})
    assert r.status_code == 401

    # Login
    r = client.post(f"{API}/auth/login", json={"email": "alice@example.com", "password": "Password123!"})
    assert r.status_code == 200
    tokens = r.json()

    # /me requires auth and returns the current user
    assert client.get(f"{API}/auth/me").status_code == 401
    r = client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert r.status_code == 200
    assert r.json()["full_name"] == "Alice"

    # Access token cannot be used as refresh token
    r = client.post(f"{API}/auth/refresh", json={"refresh_token": tokens["access_token"]})
    assert r.status_code == 401

    # Refresh issues a new pair
    r = client.post(f"{API}/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 200
    assert r.json()["access_token"]


def test_register_validation(client):
    r = client.post(f"{API}/auth/register", json={"email": "bad", "full_name": "X", "password": "Password123!"})
    assert r.status_code == 422
    r = client.post(f"{API}/auth/register", json={"email": "x@example.com", "full_name": "X", "password": "short"})
    assert r.status_code == 422


def test_new_user_has_empty_profile(registered_client):
    client, data = registered_client
    r = client.get(f"{API}/users/profile")
    assert r.status_code == 200
    body = r.json()
    assert body["skills"] == []
    assert body["interest_ids"] == []
    assert body["completion_percent"] == 0

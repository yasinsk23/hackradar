from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from app.api.v1 import notifications as notifications_api
from app.database import SessionLocal
from app.models import EventReminder

API = "/api/v1"


def test_push_public_key_and_subscribe(client):
    r = client.get(f"{API}/push/public-key")
    assert r.status_code == 200
    assert r.json()["public_key"]

    payload = {
        "endpoint": "https://push.example.com/sub/abc",
        "keys": {"p256dh": "p256dh-key-value", "auth": "auth-value"},
    }
    assert client.post(f"{API}/push/subscribe", json=payload).status_code == 401

    client, _ = _register(client)
    r = client.post(f"{API}/push/subscribe", json=payload)
    assert r.status_code == 201, r.text
    r = client.post(f"{API}/push/unsubscribe", json={"endpoint": payload["endpoint"]})
    assert r.status_code == 200 and r.json()["subscribed"] is False


def test_create_list_and_delete_reminder(registered_client):
    client, _ = registered_client
    event = client.get(f"{API}/events").json()["items"][0]

    r = client.post(f"{API}/notifications/reminders/{event['id']}")
    assert r.status_code == 201, r.text
    reminder = r.json()
    assert reminder["event_id"] == event["id"]
    # Duplicate create returns the same reminder.
    assert client.post(f"{API}/notifications/reminders/{event['id']}").json()["id"] == reminder["id"]

    listed = client.get(f"{API}/notifications/reminders").json()
    assert [row["event_id"] for row in listed] == [event["id"]]

    r = client.delete(f"{API}/notifications/reminders/{event['id']}")
    assert r.status_code == 200 and r.json()["reminding"] is False
    assert client.get(f"{API}/notifications/reminders").json() == []


def test_due_reminder_creates_notification_and_push(registered_client, monkeypatch):
    client, _ = registered_client
    user_id = client.get(f"{API}/auth/me").json()["id"]
    event = client.get(f"{API}/events").json()["items"][0]

    sent_calls = []
    monkeypatch.setattr(
        "app.services.push.send_push_to_user",
        lambda db, user_id, title, body, url="/notifications": sent_calls.append(title) or 1,
    )

    with SessionLocal() as db:
        db.add(
            EventReminder(
                user_id=UUID(user_id),
                event_id=UUID(event["id"]),
                remind_at=datetime.now(timezone.utc) - timedelta(minutes=1),
            )
        )
        db.commit()
        delivered = notifications_api.deliver_due_reminders(db)

    assert delivered == 1
    assert len(sent_calls) == 1
    items = client.get(f"{API}/notifications").json()
    assert any(n["notification_type"] == "deadline_reminder" and n["event_id"] == event["id"] for n in items)

    with SessionLocal() as db:
        assert notifications_api.deliver_due_reminders(db) == 0


def _register(client):
    email = f"push-{uuid4().hex[:8]}@example.com"
    response = client.post(
        f"{API}/auth/register",
        json={"email": email, "full_name": "Push User", "password": "Password123!"},
    )
    assert response.status_code == 201, response.text
    data = response.json()
    client.headers.update({"Authorization": f"Bearer {data['access_token']}"})
    return client, data

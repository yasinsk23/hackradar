from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.deps import CurrentUser, DbSession
from app.services import push as push_service

router = APIRouter(prefix="/push", tags=["push"])


class PushKeys(BaseModel):
    p256dh: str = Field(min_length=10, max_length=255)
    auth: str = Field(min_length=4, max_length=255)


class PushSubscriptionIn(BaseModel):
    endpoint: str = Field(min_length=10, max_length=1000)
    keys: PushKeys


class PushUnsubscribeIn(BaseModel):
    endpoint: str = Field(min_length=10, max_length=1000)


@router.get("/public-key")
def public_key() -> dict:
    return {"public_key": push_service.get_vapid()["public_key"]}


@router.post("/subscribe", status_code=status.HTTP_201_CREATED)
def subscribe(payload: PushSubscriptionIn, user: CurrentUser, db: DbSession) -> dict:
    if not payload.endpoint.startswith("https://"):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid push endpoint")
    row = push_service.save_subscription(db, user.id, payload.endpoint, payload.keys.p256dh, payload.keys.auth)
    return {"id": str(row.id), "subscribed": True}


@router.post("/unsubscribe")
def unsubscribe(payload: PushUnsubscribeIn, user: CurrentUser, db: DbSession) -> dict:
    push_service.remove_subscription(db, user.id, payload.endpoint)
    return {"subscribed": False}


@router.post("/test")
def test_push(user: CurrentUser, db: DbSession) -> dict:
    sent = push_service.send_push_to_user(
        db,
        user.id,
        "HackRadar reminders are on",
        "You will get a browser reminder before registration deadlines close.",
        url="/notifications",
    )
    if sent == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No browser is subscribed to reminders yet. Turn on reminders first.",
        )
    return {"sent": sent}

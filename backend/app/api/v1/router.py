from fastapi import APIRouter

from app.api.v1 import auth, events, meta, notifications, push, recommendations, registrations, users

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(events.router)
api_router.include_router(recommendations.router)
api_router.include_router(registrations.router)
api_router.include_router(notifications.router)
api_router.include_router(push.router)
api_router.include_router(meta.router)

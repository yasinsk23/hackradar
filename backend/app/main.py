import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.notifications import deliver_due_reminders
from app.api.v1.router import api_router
from app.config import settings
from app.database import SessionLocal, create_schema
from app.discovery.pipeline import run_discovery

logger = logging.getLogger("hackradar")

_STAT_KEYS = ("discovered", "updated", "unchanged", "attached", "rejected", "link_checked", "needs_review")


def _reminder_loop(stop_event: threading.Event) -> None:
    """Deliver deadline reminders (in-app notification + browser push) when they are due."""
    while not stop_event.is_set():
        try:
            with SessionLocal() as db:
                sent = deliver_due_reminders(db)
            if sent:
                logger.info("Sent %s deadline reminder(s)", sent)
        except Exception:
            logger.exception("Reminder delivery failed")
        stop_event.wait(max(5, settings.reminder_check_seconds))


def _discovery_loop(stop_event: threading.Event) -> None:
    """Refresh real opportunities from live sources on startup and then at a fixed interval."""
    while not stop_event.is_set():
        try:
            with SessionLocal() as db:
                stats = run_discovery(
                    db,
                    check_links=settings.discovery_link_checks,
                    max_link_checks=settings.discovery_max_link_checks,
                    log=None,
                )
            logger.info("Discovery refresh done: %s", {key: stats[key] for key in _STAT_KEYS})
            for error in stats["errors"]:
                logger.warning("Discovery source error: %s", error)
        except Exception:
            logger.exception("Discovery refresh failed")
        stop_event.wait(max(1, settings.discovery_interval_minutes) * 60)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.auto_create_schema:
        create_schema()
    stop_event = threading.Event()
    threads: list[threading.Thread] = []
    if settings.discovery_auto_refresh:
        threads.append(
            threading.Thread(
                target=_discovery_loop,
                args=(stop_event,),
                name="hackradar-discovery",
                daemon=True,
            )
        )
    threads.append(
        threading.Thread(
            target=_reminder_loop,
            args=(stop_event,),
            name="hackradar-reminders",
            daemon=True,
        )
    )
    for thread in threads:
        thread.start()
    yield
    stop_event.set()
    for thread in threads:
        thread.join(timeout=3)


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="HackRadar - student opportunity discovery and intelligence platform API.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.api_v1_prefix)


@app.get("/health", tags=["health"])
def health() -> dict:
    return {"status": "ok", "environment": settings.environment}

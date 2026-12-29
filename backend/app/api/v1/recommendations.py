from fastapi import APIRouter, HTTPException, status

from app.deps import CurrentUser, DbSession
from app.models import Event, RecommendationFeedback
from app.schemas.event import FeedbackRequest

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
def submit_feedback(payload: FeedbackRequest, user: CurrentUser, db: DbSession) -> dict:
    event = db.get(Event, payload.event_id)
    if event is None or event.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    row = RecommendationFeedback(
        user_id=user.id,
        event_id=payload.event_id,
        feedback_type=payload.feedback_type,
    )
    db.add(row)
    db.commit()
    return {"detail": "Feedback recorded", "feedback_type": payload.feedback_type}

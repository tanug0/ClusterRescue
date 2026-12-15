"""Downtime recovery dashboard endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models.factory import User
from app.schemas.admin import RecoveryDashboardOut
from app.services.dashboard_service import build_recovery_dashboard

router = APIRouter(prefix="/dashboard", tags=["Recovery Dashboard"])


@router.get("/recovery", response_model=RecoveryDashboardOut)
def get_recovery_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RecoveryDashboardOut:
    """Return DB-derived downtime recovery metrics and active pipeline status."""
    data = build_recovery_dashboard(db, current_user)
    db.commit()
    return RecoveryDashboardOut(**data)

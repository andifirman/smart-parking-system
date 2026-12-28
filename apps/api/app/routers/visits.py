from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.core.security import Identity, current_identity
from apps.api.app.db.session import get_db
from apps.api.app.models.visit import ParkingVisit
from apps.api.app.schemas.visit import (
    EntrySimulation,
    VisitPublic,
    VisitQueue,
    VisitView,
)
from apps.api.app.services import entry_service, visit_queue

router = APIRouter(prefix="/api/visits", tags=["Parking visits"])


@router.get("")
def list_visits(
    view: VisitView = "open",
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> VisitQueue:
    return visit_queue.list_visits(db, view, offset, limit)


@router.get("/{visit_id}", response_model=VisitPublic)
def get_visit(
    visit_id: UUID,
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    visit = db.get(ParkingVisit, visit_id)
    if visit is None:
        raise HTTPException(404, "Parking visit not found.")
    return entry_service.public_visit(db, visit)


@router.post("/{visit_id}/simulate-entry")
def simulate_entry(
    visit_id: UUID,
    body: EntrySimulation,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> VisitPublic:
    if get_settings().production:
        raise HTTPException(404, "Not found")
    return entry_service.simulate_entry(db, visit_id, body, identity.user)

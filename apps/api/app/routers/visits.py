from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.core.security import Identity, current_identity
from apps.api.app.db.session import get_db
from apps.api.app.models.visit import ParkingVisit
from apps.api.app.schemas.visit import EntrySimulation, VisitPublic
from apps.api.app.services import entry_service

router = APIRouter(prefix="/api/visits", tags=["Parking visits"])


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

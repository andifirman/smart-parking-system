from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from apps.api.app.core.security import Identity, admin_reader, admin_writer
from apps.api.app.db.session import get_db, retention_read_lock
from apps.api.app.models.plate_attempt import EvidenceRetentionChange
from apps.api.app.schemas.operations import RetentionPolicy
from apps.api.app.services.retention import policy

router = APIRouter(prefix="/api/admin/evidence-retention", tags=["Evidence"])


@router.get("", dependencies=[Depends(admin_reader)])
def get_policy(db: Session = Depends(get_db)) -> RetentionPolicy:
    return policy(db)


@router.put("")
def update_policy(
    body: RetentionPolicy,
    identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
) -> RetentionPolicy:
    retention_read_lock(db)
    current = policy(db)
    if current.version != body.version:
        raise HTTPException(
            409, "Retention changed. Reopen settings and check the current period."
        )
    if current.days == body.days:
        return current
    change = EvidenceRetentionChange(
        version=current.version + 1, days=body.days, actor_id=identity.user.id
    )
    db.add(change)
    result = RetentionPolicy.model_validate(change)
    db.commit()
    return result

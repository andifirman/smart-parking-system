from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from apps.api.app.core.security import Identity, admin_reader, admin_writer
from apps.api.app.db.session import get_db
from apps.api.app.models.membership_config import (
    MembershipConfiguration,
    MembershipConfigurationChange,
)
from apps.api.app.schemas.membership_config import (
    MembershipConfigurationChanges,
    MembershipConfigurationPublic,
    MembershipConfigurationUpdate,
    MembershipSettings,
)
from apps.api.app.services.membership_config_service import save_configuration

router = APIRouter(prefix="/membership", tags=["Membership configuration"])


@router.get("", response_model=MembershipSettings)
def membership_settings(
    _identity: Identity = Depends(admin_reader), db: Session = Depends(get_db)
):
    return {"configuration": db.get(MembershipConfiguration, 1)}


@router.put("", response_model=MembershipConfigurationPublic)
def update_membership_settings(
    body: MembershipConfigurationUpdate,
    identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    configuration = save_configuration(db, body, identity.user)
    result = MembershipConfigurationPublic.model_validate(configuration)
    db.commit()
    return result


@router.get("/changes", response_model=MembershipConfigurationChanges)
def membership_changes(
    offset: int = Query(default=0, ge=0, le=2_147_483_647),
    limit: int = Query(default=25, ge=1, le=100),
    _identity: Identity = Depends(admin_reader),
    db: Session = Depends(get_db),
):
    items = db.scalars(
        select(MembershipConfigurationChange)
        .order_by(MembershipConfigurationChange.version.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return {
        "items": items,
        "total": db.scalar(
            select(func.count()).select_from(MembershipConfigurationChange)
        ),
        "offset": offset,
        "limit": limit,
    }

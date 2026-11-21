from fastapi import HTTPException
from sqlalchemy.orm import Session

from apps.api.app.models.auth import User
from apps.api.app.models.membership_config import (
    MembershipConfiguration,
    MembershipConfigurationChange,
)
from apps.api.app.schemas.membership_config import (
    MembershipBenefit,
    MembershipConfigurationInput,
    MembershipConfigurationUpdate,
)


def apply_membership_benefit(regular_rupiah: int, benefit: MembershipBenefit) -> int:
    if type(regular_rupiah) is not int or regular_rupiah < 0:
        raise ValueError("The regular charge must be nonnegative whole rupiah.")
    if benefit.benefit_type == "free":
        return 0
    if benefit.benefit_type == "fixed":
        return max(0, regular_rupiah - benefit.benefit_value)
    # Round the final payable amount upward without floating-point money.
    return (regular_rupiah * (100 - benefit.benefit_value) + 99) // 100


def save_configuration(
    db: Session, body: MembershipConfigurationUpdate, actor: User
) -> MembershipConfiguration:
    current = db.get(MembershipConfiguration, 1)
    if (current.version if current else 0) != body.expected_version:
        raise HTTPException(
            409,
            "Membership settings changed since you opened them. Reload settings and try again.",
        )
    terms = body.model_dump(exclude={"expected_version"})
    if current is not None:
        if terms == MembershipConfigurationInput.model_validate(current).model_dump():
            return current
        for field, value in terms.items():
            setattr(current, field, value)
        current.version += 1
        current.updated_by = actor.id
    else:
        current = MembershipConfiguration(**terms, updated_by=actor.id)
        db.add(current)
    db.flush()
    db.add(
        MembershipConfigurationChange(
            version=current.version,
            **terms,
            actor_id=actor.id,
            actor_name=actor.display_name,
        )
    )
    return current

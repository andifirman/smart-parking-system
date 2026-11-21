from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class MembershipBenefit(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)
    benefit_type: Literal["free", "fixed", "percentage"]
    benefit_value: Annotated[int, Field(strict=True, ge=0, le=2_147_483_647)] | None = (
        None
    )

    @model_validator(mode="after")
    def validate_benefit(self):
        if self.benefit_type == "free":
            if self.benefit_value is not None:
                raise ValueError("Free parking must not include a discount value.")
        elif self.benefit_value is None:
            raise ValueError("Enter the discount amount or percentage.")
        elif self.benefit_type == "percentage" and self.benefit_value > 100:
            raise ValueError("Percentage discounts must be between 0 and 100.")
        return self


class MembershipConfigurationInput(MembershipBenefit):
    fee_rupiah: Annotated[int, Field(strict=True, ge=0, le=2_147_483_647)]
    validity_days: Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)]


class MembershipConfigurationUpdate(MembershipConfigurationInput):
    expected_version: Annotated[int, Field(strict=True, ge=0, le=2_147_483_647)]


class MembershipConfigurationPublic(MembershipConfigurationInput):
    version: int
    updated_by: UUID
    created_at: datetime
    updated_at: datetime


class MembershipSettings(BaseModel):
    configuration: MembershipConfigurationPublic | None


class MembershipConfigurationChangePublic(MembershipConfigurationInput):
    version: int
    actor_id: UUID
    actor_name: str
    created_at: datetime


class MembershipConfigurationChanges(BaseModel):
    items: list[MembershipConfigurationChangePublic]
    total: int
    offset: int
    limit: int

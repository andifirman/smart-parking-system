from datetime import date, timedelta
from hashlib import sha256
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.app.models.auth import User
from apps.api.app.models.membership import (
    Membership,
    MembershipPayment,
    MembershipStatusChange,
)
from apps.api.app.models.membership_config import MembershipConfiguration
from apps.api.app.models.vehicle import Vehicle
from apps.api.app.schemas.membership import (
    MembershipEnrollment,
    MembershipLookup,
    MembershipPaymentInput,
    MembershipPublic,
    MembershipQuote,
    MembershipRenewal,
    MembershipStatusInput,
)
from apps.api.app.schemas.membership_config import MembershipBenefit
from apps.api.app.schemas.vehicle import VehicleInput, VehicleUpdate
from apps.api.app.services.auth_service import now
from apps.api.app.services import vehicle_service

JAKARTA = ZoneInfo("Asia/Jakarta")


def today() -> date:
    return now().astimezone(JAKARTA).date()


def is_eligible(member: Membership, day: date) -> bool:
    return not member.suspended and member.start_date <= day <= member.expires_on


def public_membership(member: Membership, day: date) -> MembershipPublic:
    eligible = is_eligible(member, day)
    return MembershipPublic(
        id=member.id,
        vehicle=member.vehicle,
        version=member.version,
        start_date=member.start_date,
        expires_on=member.expires_on,
        suspended=member.suspended,
        status="suspended" if member.suspended else "active" if eligible else "expired",
        eligible=eligible,
        created_at=member.created_at,
        updated_at=member.updated_at,
    )


def find_membership(db: Session, member_id: UUID) -> Membership:
    member = db.get(Membership, member_id)
    if member is None:
        raise HTTPException(404, "Membership not found.")
    return member


def payment_period(member: Membership | None, days: int, day: date) -> MembershipQuote:
    try:
        extending = member is not None and member.expires_on >= day
        period_start = member.expires_on + timedelta(days=1) if extending else day
        return MembershipQuote(
            period_start=period_start,
            period_end=period_start + timedelta(days=days - 1),
            membership_start=member.start_date if extending else day,
        )
    except (OverflowError, ValueError):
        raise HTTPException(
            409,
            "The configured validity period exceeds calendar limits. Ask an admin to correct it.",
        ) from None


def lookup(db: Session, vehicle: Vehicle | None, plate: str) -> MembershipLookup:
    day = today()
    member = (
        db.scalar(select(Membership).where(Membership.vehicle_id == vehicle.id))
        if vehicle
        else None
    )
    configuration = db.get(MembershipConfiguration, 1)
    public = public_membership(member, day) if member else None
    quote, unavailable = None, None
    if configuration:
        try:
            quote = payment_period(member, configuration.validity_days, day)
        except HTTPException as error:
            unavailable = error.detail
    else:
        unavailable = (
            "Membership is not configured. Ask an admin to save settings in Pricing."
        )
    return MembershipLookup(
        plate=plate,
        server_date=day,
        vehicle=vehicle,
        membership=public,
        configuration=configuration,
        benefit=MembershipBenefit.model_validate(configuration)
        if public and public.eligible and configuration
        else None,
        quote=quote,
        unavailable_reason=unavailable,
    )


def payment_fingerprint(operation: str, body: MembershipPaymentInput) -> str:
    return sha256(f"{operation}:{body.model_dump_json()}".encode()).hexdigest()


def replay_payment(
    db: Session, operation: str, body: MembershipPaymentInput, actor: User
) -> MembershipPayment | None:
    previous = db.scalar(
        select(MembershipPayment).where(MembershipPayment.request_id == body.request_id)
    )
    if previous and (
        previous.actor_id != actor.id
        or previous.request_hash != payment_fingerprint(operation, body)
    ):
        raise HTTPException(
            409,
            "This payment reference belongs to another request. Review payment history before continuing.",
        )
    return previous


def checked_configuration(
    db: Session, body: MembershipPaymentInput, day: date
) -> MembershipConfiguration:
    configuration = db.get(MembershipConfiguration, 1)
    if configuration is None:
        raise HTTPException(
            409,
            "Membership is not configured. Ask an admin to save settings in Pricing.",
        )
    if configuration.version != body.expected_configuration_version:
        raise HTTPException(
            409,
            "Membership pricing changed. Refresh details and confirm the new fee before recording payment.",
        )
    if body.quote_date != day:
        raise HTTPException(
            409,
            "The payment day changed in Jakarta. Refresh details before recording payment.",
        )
    return configuration


def record_payment(
    db: Session,
    member: Membership,
    body: MembershipPaymentInput,
    actor: User,
    configuration: MembershipConfiguration,
    period: MembershipQuote,
    action: str,
    previous_expiry: date | None,
    paid_at,
) -> MembershipPayment:
    vehicle = member.vehicle
    receipt = MembershipPayment(
        request_id=body.request_id,
        request_hash=payment_fingerprint(
            f"{action}:{member.id}" if action == "renewal" else action, body
        ),
        membership_id=member.id,
        action=action,
        amount_rupiah=configuration.fee_rupiah,
        method="cash" if configuration.fee_rupiah else "no_payment_required",
        validity_days=configuration.validity_days,
        configuration_version=configuration.version,
        benefit_type=configuration.benefit_type,
        benefit_value=configuration.benefit_value,
        period_start=period.period_start,
        period_end=period.period_end,
        previous_expiry=previous_expiry,
        plate=vehicle.plate,
        customer_name=vehicle.customer_name,
        actor_id=actor.id,
        actor_name=actor.display_name,
        paid_at=paid_at,
    )
    db.add(receipt)
    db.flush()
    return receipt


def enroll(db: Session, body: MembershipEnrollment, actor: User) -> MembershipPayment:
    replay = replay_payment(db, "enrollment", body, actor)
    if replay:
        return replay
    paid_at = now()
    day = paid_at.astimezone(JAKARTA).date()
    configuration = checked_configuration(db, body, day)
    period = payment_period(None, configuration.validity_days, day)
    vehicle = db.scalar(select(Vehicle).where(Vehicle.plate == body.plate))
    if vehicle:
        if db.scalar(select(Membership.id).where(Membership.vehicle_id == vehicle.id)):
            raise HTTPException(
                409,
                "This vehicle already has a membership. Refresh details and use renewal.",
            )
        if vehicle.version != body.expected_vehicle_version:
            raise HTTPException(
                409, "The vehicle record changed. Refresh details before enrollment."
            )
        vehicle_service.update_vehicle(
            db,
            vehicle,
            VehicleUpdate(
                customer_name=body.customer_name, expected_version=vehicle.version
            ),
            actor,
        )
    else:
        if body.expected_vehicle_version is not None:
            raise HTTPException(
                409, "The vehicle record changed. Refresh details before enrollment."
            )
        vehicle = vehicle_service.register_vehicle(
            db, VehicleInput(plate=body.plate, customer_name=body.customer_name), actor
        )
    member = Membership(
        vehicle=vehicle,
        start_date=day,
        expires_on=period.period_end,
        created_by=actor.id,
        updated_by=actor.id,
    )
    db.add(member)
    db.flush()
    return record_payment(
        db, member, body, actor, configuration, period, "enrollment", None, paid_at
    )


def renew(
    db: Session, member_id: UUID, body: MembershipRenewal, actor: User
) -> MembershipPayment:
    replay = replay_payment(db, f"renewal:{member_id}", body, actor)
    if replay:
        return replay
    member = find_membership(db, member_id)
    if member.version != body.expected_version:
        raise HTTPException(
            409,
            "This membership changed. Refresh details before recording another payment.",
        )
    if member.vehicle.version != body.expected_vehicle_version:
        raise HTTPException(
            409, "The vehicle record changed. Refresh details before recording payment."
        )
    if not member.vehicle.customer_name:
        raise HTTPException(
            409, "Add a customer name in Vehicles before renewing this membership."
        )
    paid_at = now()
    day = paid_at.astimezone(JAKARTA).date()
    configuration = checked_configuration(db, body, day)
    period = payment_period(member, configuration.validity_days, day)
    previous_expiry = member.expires_on
    member.start_date, member.expires_on = period.membership_start, period.period_end
    member.version += 1
    member.updated_by = actor.id
    db.flush()
    return record_payment(
        db,
        member,
        body,
        actor,
        configuration,
        period,
        "renewal",
        previous_expiry,
        paid_at,
    )


def change_status(
    db: Session, member: Membership, body: MembershipStatusInput, actor: User
) -> Membership:
    if member.version != body.expected_version:
        raise HTTPException(
            409, "This membership changed. Refresh details and try again."
        )
    if member.suspended != body.suspended:
        member.suspended = body.suspended
        member.version += 1
        member.updated_by = actor.id
        db.add(
            MembershipStatusChange(
                membership_id=member.id,
                version=member.version,
                suspended=member.suspended,
                reason=body.reason,
                actor_id=actor.id,
                actor_name=actor.display_name,
            )
        )
        db.flush()
    return member

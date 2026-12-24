from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import func, inspect, select
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from apps.api.app.models.auth import User
from apps.api.app.models.plate_attempt import PlateAttempt
from apps.api.app.models.vehicle import Vehicle, VehicleChange
from apps.api.app.models.visit import ParkingCheckout, ParkingVisit, VisitEvent
from apps.api.app.schemas.visit import (
    AuthorizeEntry,
    EntrySnapshot,
    SettlementCommand,
    VisitCommand,
)
from apps.api.app.services.visit_service import apply_command
from conftest import sign_in
from test_memberships import configure, enroll
from test_pricing import create_rate, rate_body, select_default
from test_vehicles import make_operator

START = datetime(2025, 1, 1, tzinfo=timezone.utc)


def authorize(plate="b 123-aa"):
    return AuthorizeEntry(
        plate=plate,
        lane="entry-1",
        attempt_id=uuid4(),
        request_id=uuid4(),
        occurred_at=START,
    )


def reserve_for_test(db, body, actor_id):
    checkout = db.get(ParkingCheckout, body.checkout_id)
    db.add(
        PlateAttempt(
            id=body.exit_attempt_id,
            actor_id=actor_id,
            direction="exit",
            lane="exit-1",
            status="VERIFIED",
            plate=db.get(ParkingVisit, body.visit_id).plate,
            source="MANUAL",
            reads=[],
        )
    )
    db.flush()
    checkout.cash_report_attempt_id = body.exit_attempt_id
    checkout.cash_reported_at = checkout.confirmed_at
    checkout.cash_attempt_id = body.exit_attempt_id
    checkout.cash_reference = body.request_id
    checkout.status = "payment_pending"
    db.flush()


def change(event, action):
    if action == "settle_checkout":
        return SettlementCommand(
            request_id=uuid4(),
            visit_id=event.visit_id,
            expected_version=event.version,
            checkout_id=event.request_id,
            exit_attempt_id=uuid4(),
            occurred_at=event.occurred_at + timedelta(seconds=1),
            amount_rupiah=5000,
            cash_received=True,
        )
    return VisitCommand(
        request_id=uuid4(),
        visit_id=event.visit_id,
        expected_version=event.version,
        occurred_at=event.occurred_at + timedelta(seconds=1),
        command=action,
        entry_snapshot=EntrySnapshot(
            rate={**rate_body(), "id": uuid4(), "version": 1},
            registered_vehicle_id=None,
            membership=None,
            benefit=None,
        )
        if action == "confirm_entry"
        else None,
        reason="Verified reversal" if action.startswith("cancel") else None,
    )


@pytest.fixture
def run(database, admin_client):
    assert select_default(admin_client, create_rate(admin_client)).status_code == 200
    engine, actor_id = database

    def execute(body, barrier=None):
        with Session(engine, expire_on_commit=False) as db, db.begin():
            actor = db.get(User, actor_id)
            if barrier:
                barrier.wait(timeout=5)
            return apply_command(db, body, actor)

    return execute


def conflict(run, body):
    with pytest.raises(HTTPException) as exc:
        run(body)
    assert exc.value.status_code == 409


def test_transition_matrix_audit_and_terminal_reentry(run, database, admin_client):
    allowed = {
        "PENDING_ENTRY": {"confirm_entry": "ACTIVE", "cancel_entry": "CANCELLED"},
        "ACTIVE": {"confirm_checkout": "CHECKOUT_PENDING"},
        "CHECKOUT_PENDING": {
            "cancel_checkout": "ACTIVE",
            "settle_checkout": "AWAITING_DEPARTURE",
        },
        "AWAITING_DEPARTURE": {"confirm_departure": "COMPLETED"},
        "COMPLETED": {},
        "CANCELLED": {},
    }
    actions = {action for choices in allowed.values() for action in choices}
    seen = set()
    for path in [
        ["cancel_entry"],
        [
            "confirm_entry",
            "confirm_checkout",
            "cancel_checkout",
            "confirm_checkout",
            "settle_checkout",
            "confirm_departure",
        ],
    ]:
        first = authorize()
        event = run(first)
        assert event.previous_state is None and event.state == "PENDING_ENTRY"
        url = f"/api/visits/{event.visit_id}"
        pending = admin_client.get(url).json()
        assert pending["plate"] == "B123AA" and pending["vehicle_id"] is None
        for action in [*path, None]:
            choices = allowed[event.state]
            seen.add(event.state)
            for invalid in actions - choices.keys():
                conflict(run, change(event, invalid))
            if not action:
                break
            conflict(run, authorize("B123AA"))
            body = change(event, action)
            if action == "settle_checkout":
                with Session(database[0]) as db, db.begin():
                    reserve_for_test(db, body, database[1])
            previous = event
            event = run(body)
            assert event.previous_state == previous.state
            assert (
                event.state == choices[action] and event.version == previous.version + 1
            )
            assert event.reason == body.reason and event.actor_id == database[1]
            assert event.occurred_at == body.occurred_at < event.recorded_at
        with Session(database[0]) as db:
            events = db.scalars(
                select(VisitEvent)
                .where(VisitEvent.visit_id == event.visit_id)
                .order_by(VisitEvent.version)
            ).all()
            assert [e.command for e in events] == ["authorize_entry", *path]
            visit = db.get(ParkingVisit, event.visit_id)
            if event.state == "CANCELLED":
                assert visit.vehicle_id is None and db.scalar(select(Vehicle)) is None
            else:
                assert visit.vehicle_id == db.scalar(select(Vehicle.id))
                assert visit.entered_at == events[1].occurred_at
                assert visit.departed_at == event.occurred_at
        assert run(first).state == "PENDING_ENTRY"
        conflict(run, first.model_copy(update={"request_id": uuid4()}))
    assert seen == allowed.keys()
    assert run(authorize()).state == "PENDING_ENTRY"


def test_replay_stale_version_and_actor(run, database):
    first = run(authorize())
    passage = change(first, "confirm_entry")
    active = run(passage)
    checkout = run(change(active, "confirm_checkout"))
    resumed = run(change(checkout, "cancel_checkout"))
    run(change(resumed, "confirm_checkout"))
    replay = run(passage)
    assert (replay.version, replay.state, replay.recorded_at) == (
        2,
        "ACTIVE",
        active.recorded_at,
    )
    conflict(run, change(checkout, "settle_checkout"))
    conflict(run, passage.model_copy(update={"command": "confirm_checkout"}))
    conflict(run, passage.model_copy(update={"visit_id": uuid4()}))
    conflict(run, passage.model_copy(update={"reason": "changed"}))
    make_operator(database)
    with Session(database[0]) as db:
        operator = db.scalar(select(User).where(User.role == "operator"))
        with pytest.raises(HTTPException) as exc:
            apply_command(db, passage, operator)
        assert exc.value.status_code == 409
        operator.active = False
        with pytest.raises(HTTPException) as exc:
            apply_command(db, passage, operator)
        assert exc.value.status_code == 403


def test_failed_business_transaction_rolls_back_visit_vehicle_and_event(run, database):
    first = run(authorize())
    body = change(first, "confirm_entry")
    engine, actor_id = database
    with pytest.raises(RuntimeError, match="abort"), Session(engine) as db, db.begin():
        apply_command(db, body, db.get(User, actor_id))
        raise RuntimeError("abort")
    with Session(engine) as db:
        assert db.get(ParkingVisit, first.visit_id).state == "PENDING_ENTRY"
        assert db.get(VisitEvent, body.request_id) is None
        assert (
            db.scalar(select(Vehicle)) is None
            and db.scalar(select(VehicleChange)) is None
        )
    assert run(body).version == 2


def race(run, *bodies):
    barrier = Barrier(len(bodies))

    def submit(body):
        try:
            return run(body, barrier)
        except HTTPException as error:
            assert error.status_code == 409
            return None

    with ThreadPoolExecutor(len(bodies)) as pool:
        return [event for event in pool.map(submit, bodies) if event]


def test_concurrent_normalized_plate_same_reference_and_competing_changes(
    run, database
):
    (first,) = race(run, authorize(), authorize("B123AA"))
    body = change(first, "confirm_entry")
    a, b = race(run, body, body)
    assert a.recorded_at == b.recorded_at and a.version == b.version == 2
    checkout = run(change(a, "confirm_checkout"))
    payment = change(checkout, "settle_checkout")
    conflict(run, payment)
    with Session(database[0]) as db, db.begin():
        reserve_for_test(db, payment, database[1])
    (winner,) = race(run, change(checkout, "cancel_checkout"), payment)
    assert winner.state == "AWAITING_DEPARTURE"
    with Session(database[0]) as db:
        for table, count in [
            (ParkingVisit, 1),
            (VisitEvent, 4),
            (Vehicle, 1),
            (VehicleChange, 1),
        ]:
            assert db.scalar(select(func.count()).select_from(table)) == count


def test_concurrent_authorization_replay_and_session_independence(run, admin_client):
    body = authorize()
    a, b = race(run, body, body)
    assert a.visit_id == b.visit_id
    url = f"/api/visits/{a.visit_id}"
    assert admin_client.post("/api/auth/logout").status_code == 200
    assert admin_client.get(url).status_code == 401
    sign_in(admin_client)
    assert admin_client.get(url).json()["attempt_id"] == str(body.attempt_id)
    assert admin_client.get(f"/api/visits/{uuid4()}").status_code == 404
    assert admin_client.post(url, json={"state": "COMPLETED"}).status_code == 405


def test_open_vehicle_identity_survives_plate_correction(run, admin_client):
    vehicle = admin_client.post("/api/vehicles", json={"plate": "B123AA"}).json()
    first = run(authorize())
    assert (
        admin_client.get(f"/api/visits/{first.visit_id}").json()["vehicle_id"]
        == vehicle["id"]
    )
    run(authorize("B987ZZ"))
    url = f"/api/vehicles/{vehicle['id']}"
    correction = {"expected_version": 1, "reason": "Verified plate"}
    assert (
        admin_client.patch(url, json={**correction, "plate": "B987ZZ"}).status_code
        == 409
    )
    assert (
        admin_client.patch(url, json={**correction, "plate": "B456AA"}).status_code
        == 200
    )
    conflict(run, authorize("B456AA"))
    conflict(run, change(first, "confirm_entry"))
    assert (
        admin_client.post("/api/vehicles", json={"plate": "B123AA"}).status_code == 409
    )
    run(change(first, "cancel_entry"))
    assert run(authorize("B456AA")).state == "PENDING_ENTRY"


def test_database_enforces_both_identities_during_concurrent_writes(
    database, admin_client
):
    engine, _ = database
    vehicle = admin_client.post("/api/vehicles", json={"plate": "B123AA"}).json()
    barrier = Barrier(2)

    def insert(plate):
        try:
            with engine.begin() as conn:
                barrier.wait(timeout=5)
                conn.execute(
                    ParkingVisit.__table__.insert().values(
                        attempt_id=uuid4(),
                        lane="entry",
                        plate=plate,
                        vehicle_id=vehicle["id"],
                        state="PENDING_ENTRY",
                        version=1,
                    )
                )
        except IntegrityError as exc:
            return exc.orig.diag.constraint_name
        return "created"

    with ThreadPoolExecutor(2) as pool:
        assert set(pool.map(insert, ["B123AA", "B456AA"])) == {
            "created",
            "uq_open_visit_vehicle",
        }

    with Session(engine) as db:
        plate = db.scalar(select(ParkingVisit.plate))
    for bad_plate, state, constraint in [
        (plate, "PENDING_ENTRY", "uq_open_visit_plate"),
        ("b 123", "PENDING_ENTRY", "valid_visit_plate"),
        ("B999", "ACTIVE", "visit_confirmed_entry"),
        ("B999", "INVALID", "valid_visit_state"),
    ]:
        with pytest.raises(IntegrityError) as exc, Session(engine) as db, db.begin():
            db.add(
                ParkingVisit(
                    attempt_id=uuid4(),
                    lane="entry",
                    plate=bad_plate,
                    state=state,
                    version=1,
                )
            )
        assert exc.value.orig.diag.constraint_name == constraint


def test_missing_rate_and_invalid_command_data(database):
    with Session(database[0]) as db:
        with pytest.raises(HTTPException) as exc:
            apply_command(db, authorize(), db.get(User, database[1]))
        assert exc.value.status_code == 409
        assert db.scalar(select(ParkingVisit)) is None
    for fields in [
        {"lane": " "},
        {"plate": "B@123"},
        {"occurred_at": "2026-01-01"},
        {"state": "ACTIVE"},
    ]:
        with pytest.raises(ValidationError):
            AuthorizeEntry.model_validate({**authorize().model_dump(), **fields})
    for action in ["cancel_entry", "cancel_checkout", "complete", "authorize_entry"]:
        with pytest.raises(ValidationError):
            VisitCommand(
                request_id=uuid4(),
                visit_id=uuid4(),
                occurred_at=START,
                expected_version=1,
                command=action,
                reason=" ",
            )


def test_reject_out_of_order_and_future_occurrences(run):
    first = run(authorize())
    body = change(first, "confirm_entry")
    for invalid in [
        START - timedelta(seconds=1),
        datetime.now(timezone.utc) + timedelta(days=1),
    ]:
        conflict(run, body.model_copy(update={"occurred_at": invalid}))
    assert run(body).version == 2


def test_visit_migration_round_trip_preserves_staff_vehicle_rate_membership_and_receipt(
    database, admin_client
):
    config = Config("alembic.ini")
    configure(admin_client)
    payment = enroll(admin_client)
    rate = create_rate(admin_client)
    assert select_default(admin_client, rate).status_code == 200
    detail_url = f"/api/memberships/{payment['membership_id']}"
    details = admin_client.get(detail_url).json()
    for target in ["42c365c27a8a", "head"]:
        if target == "head":
            command.upgrade(config, target)
            command.check(config)
        else:
            command.downgrade(config, target)
        tables = inspect(database[0]).get_table_names()
        for table in ["parking_visits", "parking_visit_events"]:
            assert (table in tables) == (target == "head")
        assert admin_client.get(detail_url).json() == details
        assert admin_client.get(detail_url + "/payments").json()["items"] == [payment]
        assert admin_client.get("/api/pricing/default").json()["id"] == rate["id"]


def test_downgrade_cannot_erase_visit_history(run, admin_client):
    first = authorize()
    event = run(first)
    with pytest.raises(DBAPIError, match="Cannot drop parking visit history"):
        command.downgrade(Config("alembic.ini"), "42c365c27a8a")
    assert admin_client.get(f"/api/visits/{event.visit_id}").status_code == 200
    assert run(first).recorded_at == event.recorded_at

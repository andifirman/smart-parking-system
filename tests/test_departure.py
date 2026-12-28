from datetime import datetime, timedelta
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import func, select
from sqlalchemy.exc import DBAPIError, SQLAlchemyError
from sqlalchemy.orm import Session

from apps.api.app.models.vehicle import Vehicle
from apps.api.app.models.visit import ParkingSettlement, ParkingVisit, VisitEvent
from apps.api.app.services import operations
from conftest import sign_in
from test_checkout import (
    START,
    cash_request,
    clock as clock,
    race_requests,
    setup_visit,
)
from test_entry import manual
from test_exit import enter, exit_check
from test_memberships import configure, enroll
from test_vehicles import make_operator


def paid_exit(client, clock, free=False):
    if free:
        configure(client)
        enroll(client)
    _, url, body = setup_visit(client)
    clock(minutes=119)
    saved = client.post(url, json=body).json()
    if not free:
        cash = cash_request(body, saved)
        client.post(url + "/reserve", json=cash).raise_for_status()
        clock(minutes=121)
        saved = client.post(
            url + "/settle", json={**cash, "cash_received": True}
        ).json()
    assert saved["state"] == "AWAITING_DEPARTURE"
    return (
        url.removesuffix("checkout") + "simulate-departure",
        {
            **body,
            "settlement_id": saved["receipt"]["request_id"],
            "expected_version": saved["version"],
        },
        saved,
    )


def event(target, outcome):
    return {
        **target,
        "request_id": str(uuid4()),
        "outcome": outcome,
        "verified_position": {
            "opened": "same_vehicle_waiting",
            "passed": "departed",
        }.get(outcome),
    }


@pytest.mark.parametrize("free", [True, False])
def test_paid_fault_retry_timeout_passage_and_reentry(
    admin_client, clock, database, free
):
    client = admin_client
    url, target, paid = paid_exit(client, clock, free)
    receipt = paid["receipt"]
    assert receipt["amount_rupiah"] == (0 if free else 10000)
    assert client.post(url, json=event(target, "passed")).status_code == 409
    for outcome in ("fault", "opened", "timeout", "opened"):
        body = event(target, outcome)
        saved = client.post(url, json=body).json()
        assert saved["event"]["command"] == "exit_" + outcome
        assert saved["action"] == "verify_settlement" and saved["simulation_enabled"]
        assert saved["visit"]["state"] == "AWAITING_DEPARTURE"
        assert saved["visit"]["actual_microseconds"] is None
        assert saved["receipt"] == receipt and saved["checkout"] == paid["checkout"]
        assert not saved["can_cancel"]
        assert client.post(url, json=body).json() == saved
        assert client.post(url, json=event(target, outcome)).status_code == 409
        target["expected_version"] += 1
        if outcome == "fault":
            another, request = exit_check(client)
            assert client.post(another, json=request).json() == saved
            for bad in [{"verified_position": None}, {"verified_position": "departed"}]:
                assert (
                    client.post(
                        url, json={**event(target, "opened"), **bad}
                    ).status_code
                    == 422
                )
            assert (
                client.post(
                    url, json={**event(target, "opened"), "settlement_id": str(uuid4())}
                ).status_code
                == 409
            )
            url = another.removesuffix("exit") + "simulate-departure"

    entry, auth = manual(client)
    assert client.post(entry, json=auth).status_code == 409
    clock(minutes=123, microseconds=1)
    passed = event(target, "passed")
    result = client.post(url, json=passed).json()
    visit = result["visit"]
    assert result["action"] == "completed" and visit["state"] == "COMPLETED"
    assert result["entry_attempt"] == saved["entry_attempt"]
    assert result["entry_attempt"]["id"] == visit["attempt_id"]
    assert result["receipt"] == receipt and result["checkout"] == paid["checkout"]
    assert result["checkout"]["billable_microseconds"] == 119 * 60_000_000
    assert visit["actual_microseconds"] == 123 * 60_000_000 + 1
    assert datetime.fromisoformat(visit["departed_at"]) == START + timedelta(
        minutes=123, microseconds=1
    )
    assert client.get("/api/visits/" + visit["id"]).json() == visit
    assert client.post(url, json=passed).json() == result
    assert client.post(url, json=body).json() == result
    assert client.post(url, json=event(target, "passed")).status_code == 409
    assert client.post(url, json={**passed, "expected_version": 1}).status_code == 409
    new_visit = enter(client)
    assert new_visit["id"] != visit["id"] and new_visit["state"] == "ACTIVE"
    assert client.post(url, json=passed).json() == result
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(ParkingSettlement)) == 1
        events = db.scalars(
            select(VisitEvent)
            .where(VisitEvent.visit_id == UUID(visit["id"]))
            .order_by(VisitEvent.version)
        ).all()
        assert [e.command for e in events[4:]] == [
            "exit_fault",
            "exit_opened",
            "exit_timeout",
            "exit_opened",
            "confirm_departure",
        ]
        assert str(events[-1].exit_attempt_id) == url.split("/")[3]
        assert events[-1].actor_id == database[1]
    with pytest.raises(DBAPIError, match="exception reviews"):
        command.downgrade(Config("alembic.ini"), "98af3126ad07")


def test_downgrade_protects_departure_evidence_without_reviews(admin_client, clock):
    url, target, _ = paid_exit(admin_client, clock)
    admin_client.post(url, json=event(target, "opened")).raise_for_status()
    with pytest.raises(DBAPIError, match="exit evidence"):
        command.downgrade(Config("alembic.ini"), "54d8256bf423")


def test_unpaid_checkout_cannot_open_exit(admin_client, clock):
    _, url, body = setup_visit(admin_client)
    clock(minutes=1)
    checkout = admin_client.post(url, json=body).json()
    assert checkout["state"] == "CHECKOUT_PENDING"
    target = {
        **body,
        "expected_version": checkout["version"],
        "settlement_id": checkout["checkout"]["id"],
    }
    departure = url.removesuffix("checkout") + "simulate-departure"
    assert admin_client.post(departure, json=event(target, "opened")).status_code == 409


def test_departure_requires_current_identity_payment_and_development(
    admin_client, clock, database, monkeypatch
):
    client = admin_client
    url, target, _ = paid_exit(client, clock)
    body = event(target, "opened")
    for bad in [
        {"departed_at": START.isoformat()},
        {"lane": "exit-2"},
        {"verified_position": True},
        {"outcome": "completed"},
    ]:
        assert client.post(url, json={**body, **bad}).status_code == 422
    for bad in [
        {"plate": "B1"},
        {"visit_id": str(uuid4())},
        {"expected_version": 2},
        {"request_id": target["settlement_id"]},
    ]:
        assert client.post(url, json={**body, **bad}).status_code == 409
    assert (
        client.post(url, json=body, headers={"X-CSRF-Token": "wrong"}).status_code
        == 403
    )
    with monkeypatch.context() as patch:
        patch.setattr(
            operations, "get_settings", lambda: SimpleNamespace(production=True)
        )
        assert client.post(url, json=body).status_code == 404
        check, read = exit_check(client)
        assert not client.post(check, json=read).json()["simulation_enabled"]
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.post(url, json=body).status_code == 404
    sign_in(client)
    with Session(database[0]) as db, db.begin():
        db.scalar(select(Vehicle)).plate = "B555AA"
    assert client.post(url, json=body).status_code == 409
    with Session(database[0]) as db:
        assert db.scalar(select(ParkingVisit.version)) == target["expected_version"]


def test_verified_departure_after_timeout_races_retry_and_rolls_back_on_failure(
    admin_client, clock, database, monkeypatch
):
    client = admin_client
    url, target, _ = paid_exit(client, clock)
    timeout = client.post(url, json=event(target, "timeout")).json()
    target["expected_version"] = timeout["visit"]["version"]
    passed = event(target, "passed")

    def fail(db):
        raise SQLAlchemyError("commit failed")

    with monkeypatch.context() as patch:
        patch.setattr(Session, "commit", fail)
        assert client.post(url, json=passed).status_code == 503
    with Session(database[0]) as db:
        assert db.get(VisitEvent, UUID(passed["request_id"])) is None
        assert db.scalar(select(ParkingVisit.state)) == "AWAITING_DEPARTURE"
        assert db.scalar(select(ParkingSettlement)) is not None
    other, _ = exit_check(client)
    responses = race_requests(
        client,
        [url, other.removesuffix("exit") + "simulate-departure"],
        [passed, event(target, "opened")],
    )
    assert sorted(r.status_code for r in responses) == [200, 409]
    if responses[1].status_code == 200:
        target["expected_version"] += 1
        passed = event(target, "passed")
    results = race_requests(client, [url, url], [passed, passed])
    assert results[0].json() == results[1].json()
    assert results[0].json()["visit"]["state"] == "COMPLETED"
    with Session(database[0]) as db:
        assert (
            len(
                db.scalars(
                    select(VisitEvent).where(VisitEvent.command == "confirm_departure")
                ).all()
            )
            == 1
        )

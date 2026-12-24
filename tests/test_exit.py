from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.auth import User
from apps.api.app.models.vehicle import Vehicle
from apps.api.app.models.visit import ParkingVisit, VisitEvent
from apps.api.app.services.visit_service import apply_command
from conftest import sign_in
from test_api import FakeRecognition
from test_entry_passage import authorize, simulation
from test_operations import IMAGE
from test_pricing import create_rate, select_default
from test_vehicles import make_operator, register
from test_visits import change, reserve_for_test


@pytest.fixture
def client(admin_client):
    select_default(admin_client, create_rate(admin_client)).raise_for_status()
    return admin_client


def enter(client):
    url, _ = authorize(client)
    result = client.post(url + "/simulate-entry", json=simulation())
    result.raise_for_status()
    return result.json()


def exit_check(client, plate="B1497LK"):
    url = f"/api/operations/{uuid4()}"
    client.post(
        url + "/review",
        json={
            "direction": "exit",
            "expected_reads": 0,
            "decision": "verified" if plate else "unverifiable",
            "plate": plate,
        },
    ).raise_for_status()
    return url + "/exit", {
        "direction": "exit",
        "lane": "exit-1",
        "plate": plate or "B1497LK",
    }


def advance(database, visit, action):
    with Session(database[0]) as db, db.begin():
        event = db.scalar(
            select(VisitEvent)
            .where(VisitEvent.visit_id == UUID(visit["id"]))
            .order_by(VisitEvent.version.desc())
        )
        command = change(event, action).model_copy(
            update={"occurred_at": event.occurred_at}
        )
        if action == "settle_checkout":
            reserve_for_test(db, command, database[1])
        return str(apply_command(db, command, db.get(User, database[1])).request_id)


def test_same_exit_follows_current_visit_without_rebilling_or_reusing_an_old_read(
    client, database
):
    vehicle = register(client, customer_name="Ayu").json()
    active = enter(client)
    make_operator(database)
    sign_in(client, "operator@example.com")
    url, body = exit_check(client, "b 1497-lk")
    match = client.post(url, json=body).json()
    assert match["action"] == "checkout" and match["visit"] == active
    assert (
        match["customer_name"] == "Ayu"
        and match["visit"]["vehicle_id"] == vehicle["id"]
    )
    assert match["entry_attempt"]["source"] == "MANUAL"
    checkout = advance(database, active, "confirm_checkout")
    resume = client.post(url, json=body).json()
    assert resume["action"] == "resume_checkout"
    assert resume["event"]["request_id"] == checkout
    paid = advance(database, active, "settle_checkout")
    settled = client.post(url, json=body).json()
    assert settled["action"] == "verify_settlement"
    assert settled["event"]["request_id"] == paid
    assert settled["visit"]["state"] == "AWAITING_DEPARTURE"
    again, request = exit_check(client)
    assert client.post(again, json=request).json() == settled
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(VisitEvent)) == 4
        assert db.scalar(select(func.count()).select_from(ParkingVisit)) == 1
    advance(database, active, "confirm_departure")
    assert client.post(url, json=body).json()["action"] == "unmatched"
    newer = enter(client)
    assert client.post(again, json=request).json()["visit"] is None
    fresh, new_request = exit_check(client)
    assert client.post(fresh, json=new_request).json()["visit"] == newer


def test_unmatched_pending_and_cancelled_hold_without_creating_facts(client, database):
    url, body = exit_check(client)
    assert client.post(url, json=body).json()["action"] == "unmatched"
    with Session(database[0]) as db:
        assert db.scalar(select(ParkingVisit)) is db.scalar(select(Vehicle)) is None
    visit, _ = authorize(client)
    timeout = simulation("timeout")
    client.post(visit + "/simulate-entry", json=timeout).raise_for_status()
    url, body = exit_check(client)
    pending = client.post(url, json=body).json()
    assert (
        pending["action"] == "recover_entry"
        and pending["visit"]["entry_review"] == timeout
    )
    client.post(
        visit + "/simulate-entry", json=simulation("reversed")
    ).raise_for_status()
    assert client.post(url, json=body).json()["action"] == "unmatched"
    with Session(database[0]) as db:
        assert db.scalar(select(Vehicle)) is None
        assert db.scalar(select(func.count()).select_from(VisitEvent)) == 2


def test_wrong_camera_plate_can_be_corrected_then_revalidated(client, monkeypatch):
    monkeypatch.setattr(main, "get_anpr_service", FakeRecognition)

    def capture(direction):
        url = f"/api/operations/{uuid4()}"
        client.post(
            url + f"/capture?direction={direction}&expected_reads=0", files=IMAGE
        ).raise_for_status()
        return url

    def correct(url, direction):
        client.post(
            url + "/review",
            json={
                "expected_reads": 1,
                "direction": direction,
                "decision": "verified",
                "plate": "B1497LA",
            },
        ).raise_for_status()

    entry = capture("entry")
    correct(entry, "entry")
    visit = client.post(
        entry + "/entry",
        json={
            "lane": "entry-1",
            "direction": "entry",
            "plate": "B1497LA",
            "request_id": str(uuid4()),
        },
    ).json()
    client.post(
        f"/api/visits/{visit['visit_id']}/simulate-entry", json=simulation()
    ).raise_for_status()
    url = capture("exit")
    body = {"lane": "exit-1", "direction": "exit", "plate": "B1497LK"}
    assert client.post(url + "/exit", json=body).json()["action"] == "unmatched"
    correct(url, "exit")
    assert client.post(url + "/exit", json=body).status_code == 409
    matched = client.post(url + "/exit", json={**body, "plate": "B1497LA"}).json()
    assert matched["action"] == "checkout"
    assert matched["entry_attempt"]["source"] == "CORRECTED"
    assert matched["entry_attempt"]["reads"][0][0]["plate_text"] == "B1497LK"
    assert matched["visit"]["plate"] == "B1497LA"


def test_registration_disagreement_holds_both_plates(client):
    visit = enter(client)
    client.patch(
        f"/api/vehicles/{visit['vehicle_id']}",
        json={"plate": "B2", "expected_version": 1, "reason": "Verified correction"},
    ).raise_for_status()
    for plate in ("B2", "B1497LK"):
        url, body = exit_check(client, plate)
        match = client.post(url, json=body).json()
        assert match["action"] == "ambiguous"
        assert (
            match["visit"]["plate"] == "B1497LK" and match["registered_plate"] == "B2"
        )


def test_missing_terms_require_review(client, database):
    active = enter(client)
    url, body = exit_check(client)
    with Session(database[0]) as db, db.begin():
        db.get(ParkingVisit, UUID(active["id"])).entry_snapshot = None
    assert client.post(url, json=body).json()["action"] == "review_history"
    checkout = {
        **body,
        "request_id": str(uuid4()),
        "visit_id": active["id"],
        "expected_version": active["version"],
    }
    assert (
        client.post(url.removesuffix("exit") + "checkout", json=checkout).status_code
        == 409
    )


def test_unproven_settlement_requires_review(client, database):
    active = enter(client)
    url, body = exit_check(client)
    advance(database, active, "confirm_checkout")
    # Simulate a pre-migration settled visit without a parking receipt.
    with Session(database[0]) as db, db.begin():
        visit = db.get(ParkingVisit, UUID(active["id"]))
        visit.state = "AWAITING_DEPARTURE"
        event = db.scalar(select(VisitEvent).where(VisitEvent.version == visit.version))
        event.command = "settle_checkout"
        event.previous_state = "CHECKOUT_PENDING"
        event.state = visit.state
    held = client.post(url, json=body).json()
    assert held["event"] is None and held["action"] == "review_history"


def test_match_requires_verified_exit_actor_lane_and_plate(client, database):
    _, entry = authorize(client)
    url, body = exit_check(client)
    for invalid in [
        {"direction": "entry"},
        {"lane": "exit-2"},
        {"plate": "B@"},
        {"visit_id": entry["visit_id"]},
        {"action": "checkout"},
    ]:
        assert client.post(url, json={**body, **invalid}).status_code == 422
    assert (
        client.post(
            f"/api/operations/{entry['attempt_id']}/exit", json=body
        ).status_code
        == 409
    )
    assert client.post(url, json={**body, "plate": "B3"}).status_code == 409
    held, _ = exit_check(client, None)
    assert client.post(held, json=body).status_code == 409
    assert (
        client.post(url, json=body, headers={"X-CSRF-Token": "bad"}).status_code == 403
    )
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.post(url, json=body).status_code == 404
    client.post("/api/auth/logout").raise_for_status()
    assert client.post(url, json=body).status_code == 401


def test_recheck_discards_cancelled_checkout_reference(client, database):
    visit = enter(client)
    url, body = exit_check(client)
    first = advance(database, visit, "confirm_checkout")
    assert client.post(url, json=body).json()["event"]["request_id"] == first
    advance(database, visit, "cancel_checkout")
    reopened = client.post(url, json=body).json()
    assert reopened["action"] == "checkout" and reopened["event"] is None
    second = advance(database, visit, "confirm_checkout")
    assert second != first
    assert client.post(url, json=body).json()["event"]["request_id"] == second

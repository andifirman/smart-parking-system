from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.auth import User
from apps.api.app.models.membership import Membership
from apps.api.app.models.membership_config import MembershipConfiguration
from apps.api.app.models.vehicle import Vehicle
from apps.api.app.models.visit import ParkingVisit, VisitEvent
from apps.api.app.services import membership_service
from apps.api.app.services.visit_service import apply_command
from conftest import sign_in
from test_api import FakeRecognition
from test_memberships import configure, enroll
from test_operations import IMAGE
from test_pricing import create_rate, select_default
from test_vehicles import make_operator
from test_visits import change, reserve_for_test


def manual(client, plate="B1497LK", direction="entry"):
    url = f"/api/operations/{uuid4()}"
    review = client.post(
        url + "/review",
        json={
            "direction": direction,
            "decision": "verified" if plate else "unverifiable",
            "expected_reads": 0,
            "plate": plate,
        },
    )
    assert review.status_code == 200, review.text
    return url + "/entry", {
        "plate": plate or "B1497LK",
        "direction": "entry",
        "lane": "entry-1",
        "request_id": str(uuid4()),
    }


@pytest.fixture
def client(admin_client):
    assert select_default(admin_client, create_rate(admin_client)).status_code == 200
    return admin_client


def test_entry_waits_for_default_and_never_registers_unknown_plate(
    admin_client, database
):
    url, body = manual(admin_client, "b 1497-lk")
    rate = create_rate(admin_client)
    blocked = admin_client.post(url, json=body)
    assert blocked.status_code == 409 and "default" in blocked.json()["detail"]
    with Session(database[0]) as db:
        assert db.scalar(select(ParkingVisit)) is None
    assert select_default(admin_client, rate).status_code == 200
    result = admin_client.post(url, json=body).json()
    assert result["opening_authorized"] and result["plate"] == "B1497LK"
    assert result["entry_pricing"] == "regular"
    with Session(database[0]) as db:
        visit = db.get(ParkingVisit, UUID(result["visit_id"]))
        assert visit.state == "PENDING_ENTRY" and visit.lane == "entry-1"
        assert str(visit.attempt_id) == result["attempt_id"]
        assert visit.vehicle_id is None and visit.entered_at is None
        assert db.scalar(select(Vehicle)) is None


@pytest.mark.parametrize("status", ["nonmember", "active", "suspended", "expired"])
def test_registered_vehicle_pricing(client, database, status, monkeypatch):
    if status == "nonmember":
        client.post("/api/vehicles", json={"plate": "B1497LK"}).raise_for_status()
    else:
        configure(client)
        payment = enroll(client)
        if status == "suspended":
            client.patch(
                f"/api/memberships/{payment['membership_id']}/status",
                json={"expected_version": 1, "suspended": True},
            ).raise_for_status()
        if status == "expired":
            after = membership_service.today() + timedelta(days=46)
            monkeypatch.setattr(membership_service, "today", lambda: after)
    url, body = manual(client)
    result = client.post(url, json=body).json()
    assert result["entry_pricing"] == ("member" if status == "active" else "regular")
    with Session(database[0]) as db:
        assert (
            db.scalar(select(ParkingVisit.vehicle_id))
            == db.scalar(select(Vehicle.id))
            is not None
        )
        db.execute(delete(MembershipConfiguration))
        db.commit()
    assert client.post(url, json=body).json() == {**result, "opening_authorized": False}


def test_missing_eligible_member_terms_requires_review(client, database):
    configure(client)
    enroll(client)
    with Session(database[0]) as db, db.begin():
        db.execute(delete(MembershipConfiguration))
    url, body = manual(client)
    reply = client.post(url, json=body)
    assert reply.status_code == 409 and "benefit" in reply.json()["detail"]
    with Session(database[0]) as db:
        assert db.scalar(select(ParkingVisit)) is None
        assert db.scalar(select(Membership)) is not None
    url, body = manual(client, "B2")
    assert client.post(url, json=body).json()["entry_pricing"] == "regular"


def test_bound_to_verified_attempt_and_final_plate(client, database, monkeypatch):
    monkeypatch.setattr(main, "get_anpr_service", FakeRecognition)
    url = f"/api/operations/{uuid4()}"
    capture = client.post(
        url + "/capture?direction=entry&expected_reads=0", files=IMAGE
    )
    assert capture.json()["attempt"]["status"] == "READY"
    review = {
        "direction": "entry",
        "expected_reads": 1,
        "decision": "verified",
        "plate": "D999",
    }
    client.post(url + "/review", json=review).raise_for_status()
    body = {
        "request_id": str(uuid4()),
        "lane": "entry-1",
        "plate": "B1497LK",
        "direction": "entry",
    }
    assert client.post(url + "/entry", json=body).status_code == 409
    body["plate"] = "D999"
    for invalid in [
        {"direction": "exit"},
        {"lane": "entry-2"},
        {"plate": "#bad"},
        {"opening_authorized": True},
    ]:
        assert client.post(url + "/entry", json={**body, **invalid}).status_code == 422
    assert (
        client.post(
            url + "/entry", json=body, headers={"X-CSRF-Token": "wrong"}
        ).status_code
        == 403
    )
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.post(url + "/entry", json=body).status_code == 404
    sign_in(client)
    assert client.post(url + "/entry", json=body).json()["plate"] == "D999"
    for target, invalid in [manual(client, "B12", "exit"), manual(client, None)]:
        assert client.post(target, json=invalid).status_code == 409


def test_anpr_authorization_seals_read_and_rejects_changed_reference(
    client, monkeypatch
):
    monkeypatch.setattr(main, "get_anpr_service", FakeRecognition)
    url = f"/api/operations/{uuid4()}"
    client.post(
        url + "/capture?direction=entry&expected_reads=0", files=IMAGE
    ).raise_for_status()
    body = {
        "request_id": str(uuid4()),
        "lane": "entry-1",
        "plate": "B1497LK",
        "direction": "entry",
    }
    original = client.post(url + "/entry", json=body).json()
    assert original["opening_authorized"]
    assert (
        client.post(
            url + "/review",
            json={
                "direction": "entry",
                "expected_reads": 1,
                "decision": "verified",
                "plate": "B2",
            },
        ).status_code
        == 409
    )
    other, other_body = manual(client, "B2")
    assert (
        client.post(
            other, json={**other_body, "request_id": body["request_id"]}
        ).status_code
        == 409
    )
    assert (
        client.post(
            url + "/entry", json={**body, "request_id": str(uuid4())}
        ).status_code
        == 409
    )
    assert client.post(url + "/entry", json=body).json() == {
        **original,
        "opening_authorized": False,
    }


@pytest.mark.parametrize("same_request", [True, False])
def test_two_browser_sessions_only_one_opening(client, database, same_request):
    first = manual(client)
    second = first if same_request else manual(client, "b-1497 lk")
    barrier = Barrier(2)

    def send(browser, params):
        url, body = params
        barrier.wait(timeout=5)
        return browser.post(url, json=body)

    with (
        TestClient(main.app, headers={"Origin": "http://testserver"}) as other,
        ThreadPoolExecutor(2) as pool,
    ):
        sign_in(other)
        replies = list(pool.map(send, [client, other], [first, second]))
    assert sorted(r.status_code for r in replies) == (
        [200, 200] if same_request else [200, 409]
    )
    assert sum(r.json().get("opening_authorized", False) for r in replies) == 1
    if same_request:
        assert replies[0].json()["visit_id"] == replies[1].json()["visit_id"]
    with Session(database[0]) as db:
        for table in (ParkingVisit, VisitEvent):
            assert db.scalar(select(func.count()).select_from(table)) == 1


def test_entry_conflicts_in_all_open_states_and_replay_after_departure(
    client, database
):
    first, body = manual(client)
    original = client.post(first, json=body).json()
    other, request = manual(client)
    for action in (
        "confirm_entry",
        "confirm_checkout",
        "settle_checkout",
        "confirm_departure",
    ):
        assert client.post(other, json=request).status_code == 409
        with Session(database[0]) as db, db.begin():
            latest = db.scalar(select(VisitEvent).order_by(VisitEvent.version.desc()))
            command = change(latest, action).model_copy(
                update={"occurred_at": latest.occurred_at}
            )
            if action == "settle_checkout":
                reserve_for_test(db, command, database[1])
            apply_command(db, command, db.get(User, database[1]))
    assert client.post(first, json=body).json() == {
        **original,
        "opening_authorized": False,
    }
    assert client.post(other, json=request).json()["opening_authorized"]


def test_commit_failure_never_grants_entry(client, database, monkeypatch):
    url, body = manual(client)

    def fail(_):
        raise SQLAlchemyError("commit failed")

    with monkeypatch.context() as patch:
        patch.setattr(Session, "commit", fail)
        failed = client.post(url, json=body)
        assert failed.status_code == 503 and "opening_authorized" not in failed.json()
    with Session(database[0]) as db:
        assert (
            db.scalar(select(ParkingVisit)) is None
            and db.scalar(select(VisitEvent)) is None
        )
    assert client.post(url, json=body).json()["opening_authorized"]


def test_entry_pricing_migration_preserves_existing_visits_and_protects_new_results(
    client, database
):
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import text
    from sqlalchemy.exc import DBAPIError

    config = Config("alembic.ini")
    command.downgrade(config, "c590183ce0c5")
    legacy_id = uuid4()
    with database[0].begin() as conn:
        conn.execute(
            text(
                "INSERT INTO parking_visits (id, attempt_id, lane, plate, state, version) "
                "VALUES (:id, :attempt, 'entry-1', 'A1', 'PENDING_ENTRY', 1)"
            ),
            {"id": legacy_id, "attempt": uuid4()},
        )
    command.upgrade(config, "head")
    with Session(database[0]) as db:
        existing = db.get(ParkingVisit, legacy_id)
        assert existing.plate == "A1" and existing.entry_pricing is None
    url, body = manual(client)
    result = client.post(url, json=body).json()
    with pytest.raises(DBAPIError, match="entry pricing"):
        command.downgrade(config, "c590183ce0c5")
    assert client.post(url, json=body).json() == {**result, "opening_authorized": False}

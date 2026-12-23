from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from threading import Barrier
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, literal, select
from sqlalchemy.exc import DBAPIError, SQLAlchemyError
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.membership_config import MembershipConfiguration
from apps.api.app.models.vehicle import Vehicle, VehicleChange
from apps.api.app.models.visit import EntryObservation, ParkingVisit, VisitEvent
from apps.api.app.routers import visits
from apps.api.app.services import entry_service, membership_service, operations
from conftest import sign_in
from test_entry import manual
from test_memberships import configure, enroll, renewal_body
from test_pricing import create_rate, select_default
from test_vehicles import make_operator


@pytest.fixture
def client(admin_client):
    select_default(admin_client, create_rate(admin_client)).raise_for_status()
    return admin_client


def authorize(client):
    path, body = manual(client)
    result = client.post(path, json=body).json()
    assert result["opening_authorized"] and result["simulation_enabled"]
    return f"/api/visits/{result['visit_id']}", result


def simulation(outcome="passed"):
    return {"expected_version": 1, "request_id": str(uuid4()), "outcome": outcome}


def test_timeout_requires_review_reversal_cancels_without_registration(
    client, database
):
    url, _ = authorize(client)
    route = url + "/simulate-entry"
    timeout = simulation("timeout")
    pending = client.post(route, json=timeout).json()
    assert pending == client.get(url).json() == client.post(route, json=timeout).json()
    assert pending["entry_review"] == timeout and pending["state"] == "PENDING_ENTRY"
    assert pending["version"] == 1 and pending["entered_at"] is None
    assert client.post(route, json={**timeout, "outcome": "passed"}).status_code == 409
    reverse = simulation("reversed")
    cancelled = client.post(route, json=reverse).json()
    assert cancelled == client.post(route, json=reverse).json()
    assert cancelled["state"] == "CANCELLED" and cancelled["entry_review"] is None
    assert (
        cancelled["entry_snapshot"]
        is cancelled["entered_at"]
        is cancelled["vehicle_id"]
        is None
    )
    assert client.post(route, json=simulation()).status_code == 409
    with Session(database[0]) as db:
        assert db.scalar(select(Vehicle)) is None
        assert "reversed" in db.get(VisitEvent, UUID(reverse["request_id"])).reason
        assert db.scalar(select(func.count()).select_from(VisitEvent)) == 2
    with pytest.raises(DBAPIError, match="entry evidence"):
        command.downgrade(Config("alembic.ini"), "189c18a4280c")
    assert client.get(url).json() == cancelled
    authorize(client)


def test_simulation_access_and_server_owned_fields(client, database, monkeypatch):
    url, entry = authorize(client)
    route = url + "/simulate-entry"
    body = simulation()
    for bad in (
        {"occurred_at": "2026-05-01T00:00:00Z"},
        {"entry_snapshot": {}},
        {"outcome": "active"},
        {"expected_version": True},
    ):
        assert client.post(route, json={**body, **bad}).status_code == 422
    for stale in ({"expected_version": 2}, {"request_id": entry["request_id"]}):
        assert client.post(route, json={**body, **stale}).status_code == 409
    assert (
        client.post(route, json=body, headers={"X-CSRF-Token": "bad"}).status_code
        == 403
    )
    with monkeypatch.context() as patch:
        for module in (operations, visits):
            patch.setattr(
                module, "get_settings", lambda: SimpleNamespace(production=True)
            )
        assert client.post(route, json=body).status_code == 404
        path, request = manual(client, "B2")
        assert not client.post(path, json=request).json()["simulation_enabled"]
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.post(route, json=body).status_code == 404
    client.post("/api/auth/logout").raise_for_status()
    assert client.post(route, json=body).status_code == 401
    with Session(database[0]) as db:
        assert db.scalar(select(EntryObservation)) is None


@pytest.mark.parametrize("outcome", ["passed", "reversed"])
def test_two_browsers_one_effect(client, database, outcome):
    url, _ = authorize(client)
    body = simulation()
    barrier = Barrier(2)

    def send(browser, data):
        barrier.wait(timeout=5)
        return browser.post(url + "/simulate-entry", json=data)

    with (
        TestClient(main.app, headers={"Origin": "http://testserver"}) as other,
        ThreadPoolExecutor(2) as pool,
    ):
        sign_in(other)
        same = outcome == "passed"
        replies = list(
            pool.map(
                send, [client, other], [body, body if same else simulation(outcome)]
            )
        )
    assert sorted(r.status_code for r in replies) == (
        [200, 200] if same else [200, 409]
    )
    if same:
        assert replies[0].json() == replies[1].json()
    result = client.get(url).json()
    assert result["version"] == 2 and result["state"] in ("ACTIVE", "CANCELLED")
    assert client.post(url + "/simulate-entry", json=simulation()).status_code == 409
    with Session(database[0]) as db:
        for table, count in [
            (Vehicle, int(result["state"] == "ACTIVE")),
            (VisitEvent, 2),
            (EntryObservation, 1),
        ]:
            assert db.scalar(select(func.count()).select_from(table)) == count


def test_rollback_recovers_original_time_and_rate_once(client, database, monkeypatch):
    url, _ = authorize(client)
    route = url + "/simulate-entry"
    body = simulation()
    commit = Session.commit

    def fail_activation(db):
        if db.get(VisitEvent, UUID(body["request_id"])):
            raise SQLAlchemyError("activation failed")
        commit(db)

    with monkeypatch.context() as patch:
        patch.setattr(Session, "commit", fail_activation)
        assert client.post(route, json=body).status_code == 503
    with Session(database[0]) as db:
        visit = db.scalar(select(ParkingVisit))
        assert (
            visit.state == "PENDING_ENTRY"
            and visit.entry_snapshot is visit.entered_at is None
        )
        assert db.scalar(select(Vehicle)) is db.scalar(select(VehicleChange)) is None
        assert db.get(VisitEvent, UUID(body["request_id"])) is None
        instant = db.scalar(select(EntryObservation.occurred_at))
    assert client.get(url).json()["entry_review"] == body
    assert client.post(route, json=simulation("reversed")).status_code == 409
    previous = client.get("/api/pricing/default").json()
    select_default(
        client, create_rate(client, amount_rupiah=8700), previous["id"]
    ).raise_for_status()
    result = client.post(route, json=body).json()
    assert result == client.post(route, json=body).json()
    assert datetime.fromisoformat(result["entered_at"]) == instant
    assert result["entry_snapshot"]["rate"]["id"] == previous["id"]
    assert result["entry_snapshot"]["rate"]["amount_rupiah"] == 5000
    assert result["vehicle_id"] and result["state"] == "ACTIVE"


@pytest.mark.parametrize(
    "scenario", ["midnight", "renew", "suspend", "before_midnight"]
)
def test_jakarta_passage_freezes_effective_terms(client, monkeypatch, scenario):
    instant = datetime.fromisoformat("2025-01-01T16:59:55Z")
    monkeypatch.setattr(operations, "now", lambda: instant)
    monkeypatch.setattr(membership_service, "now", lambda: instant)
    monkeypatch.setattr(
        entry_service,
        "func",
        SimpleNamespace(statement_timestamp=lambda: literal(instant)),
    )
    configure(client, days=1)
    payment = enroll(client)
    member_id = payment["membership_id"]
    member_url = f"/api/memberships/{member_id}"
    vehicle = client.get(member_url).json()["vehicle"]
    url, entry = authorize(client)
    assert entry["entry_pricing"] == "member"
    instant = datetime.fromisoformat(
        "2025-01-01T16:59:59Z"
        if scenario == "before_midnight"
        else "2025-01-01T17:00:00Z"
    )
    if scenario in ("renew", "suspend"):
        client.post(
            member_url + "/renew", json=renewal_body(client, member_id)
        ).raise_for_status()
    if scenario == "suspend":
        client.patch(
            member_url + "/status", json={"expected_version": 2, "suspended": True}
        ).raise_for_status()
    configure(client, version=1, benefit_type="percentage", benefit_value=35)
    previous = client.get("/api/pricing/default").json()
    rate = create_rate(client, amount_rupiah=7500)
    select_default(client, rate, previous["id"]).raise_for_status()
    body = simulation()
    passage_time = instant
    if scenario == "before_midnight":

        def unavailable(*args):
            raise SQLAlchemyError("activation unavailable")

        with monkeypatch.context() as patch:
            patch.setattr(entry_service, "apply_command", unavailable)
            assert client.post(url + "/simulate-entry", json=body).status_code == 503
        instant = datetime.fromisoformat("2025-01-01T17:00:03Z")
        configure(client, version=2)
        client.patch(
            member_url + "/status", json={"expected_version": 1, "suspended": True}
        ).raise_for_status()
    active = client.post(url + "/simulate-entry", json=body).json()
    assert active["state"] == "ACTIVE" and active["vehicle_id"] == vehicle["id"]
    assert datetime.fromisoformat(active["entered_at"]) == passage_time
    terms = active["entry_snapshot"]
    assert terms["rate"]["amount_rupiah"] == 7500 and terms["rate"]["id"] == rate["id"]
    eligible = scenario in ("renew", "before_midnight")
    assert terms["membership"]["eligible"] == eligible
    assert terms["membership"]["suspended"] == (scenario == "suspend")
    assert terms["benefit"] == (
        {"benefit_type": "percentage", "benefit_value": 35, "version": 2}
        if eligible
        else None
    )
    instant = datetime.fromisoformat("2025-01-02T17:00:00Z")
    if scenario != "before_midnight":
        configure(client, version=2)
    client.post(
        member_url + "/renew", json=renewal_body(client, member_id)
    ).raise_for_status()
    if scenario == "renew":
        client.patch(
            member_url + "/status", json={"expected_version": 3, "suspended": True}
        ).raise_for_status()
    select_default(
        client, create_rate(client, amount_rupiah=3000), rate["id"]
    ).raise_for_status()
    assert (
        client.get(url).json()
        == active
        == client.post(url + "/simulate-entry", json=body).json()
    )
    assert client.get(member_url + "/payments").json()["items"][-1] == payment


def test_missing_terms_never_fall_back_to_new_configuration(client, database):
    configure(client)
    enroll(client)
    url, _ = authorize(client)
    with Session(database[0]) as db, db.begin():
        db.execute(delete(MembershipConfiguration))
    body = simulation()
    assert client.post(url + "/simulate-entry", json=body).status_code == 409
    assert client.get(url).json()["entry_review"] == body
    assert client.post(url + "/simulate-entry", json=simulation()).status_code == 409
    assert client.get(url).json()["state"] == "PENDING_ENTRY"

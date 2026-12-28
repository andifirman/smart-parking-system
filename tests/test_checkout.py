from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, literal, select
from sqlalchemy.exc import DBAPIError, SQLAlchemyError
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.auth import AuthSession
from apps.api.app.models.visit import (
    ParkingCheckout,
    ParkingSettlement,
    ParkingVisit,
    VisitEvent,
)
from apps.api.app.services import entry_service, membership_service, operations
from conftest import sign_in
from test_exit import advance, enter, exit_check
from test_memberships import configure, enroll
from test_pricing import create_rate, select_default
from test_vehicles import make_operator

START = datetime.fromisoformat("2025-01-01T08:00:00+07:00")


@pytest.fixture
def clock(monkeypatch):
    instant = START
    monkeypatch.setattr(operations, "now", lambda: instant)
    monkeypatch.setattr(membership_service, "now", lambda: instant)
    monkeypatch.setattr(
        entry_service,
        "func",
        SimpleNamespace(statement_timestamp=lambda: literal(instant)),
    )

    def move(**elapsed):
        nonlocal instant
        instant = START + timedelta(**elapsed)

    return move


def setup_visit(client, **terms):
    rate = create_rate(client, **{"duration_value": 1, **terms})
    select_default(client, rate).raise_for_status()
    visit = enter(client)
    url, body = exit_check(client)
    return (
        visit,
        url.removesuffix("exit") + "checkout",
        {
            **body,
            "visit_id": visit["id"],
            "expected_version": visit["version"],
            "request_id": str(uuid4()),
        },
    )


def cancellation(body, confirmed):
    return {
        **body,
        "request_id": str(uuid4()),
        "checkout_id": confirmed["checkout"]["id"],
        "expected_version": confirmed["version"],
        "unpaid_confirmed": True,
        "reason": "Vehicle remains parked",
    }


def test_frozen_bill_cancel_and_reprice_from_original_entry(
    admin_client, clock, database
):
    client = admin_client
    visit, url, body = setup_visit(client)
    clock(minutes=119)
    first = client.post(url, json=body).json()
    quote = first["checkout"]
    assert first["state"] == "CHECKOUT_PENDING" and quote["payable_rupiah"] == 10000
    assert datetime.fromisoformat(quote["confirmed_at"]) == START + timedelta(
        minutes=119
    )
    assert quote["billable_microseconds"] == 119 * 60 * 1000000
    clock(minutes=121)
    another, read = exit_check(client)
    resumed = client.post(another, json=read).json()
    assert resumed["checkout"] == quote and resumed["can_cancel"]
    assert client.post(url, json=body).json() == first
    cancel = cancellation(body, first)
    result = client.post(url + "/cancel", json=cancel).json()
    assert result["state"] == "ACTIVE" and result["checkout"] == quote
    current = client.get(f"/api/visits/{visit['id']}").json()
    assert current == {**visit, "version": result["version"]}
    clock(minutes=123)
    replacement = {
        **body,
        "request_id": str(uuid4()),
        "expected_version": current["version"],
    }
    second = client.post(url, json=replacement).json()
    assert second["checkout"]["payable_rupiah"] == 15000
    assert second["checkout"]["id"] != quote["id"]
    assert client.post(url, json=body).json() == first
    assert client.post(url + "/cancel", json=cancel).json() == result
    for bad in [
        {"request_id": str(uuid4())},
        {"reason": "changed"},
        {"request_id": str(uuid4()), "expected_version": second["version"]},
    ]:
        assert client.post(url + "/cancel", json={**cancel, **bad}).status_code == 409
    assert client.post(another, json=read).json()["checkout"] == second["checkout"]
    with Session(database[0]) as db:
        old = db.get(ParkingCheckout, UUID(quote["id"]))
        assert old.status == "cancelled" and old.cancellation_id == UUID(
            cancel["request_id"]
        )
        event = db.get(VisitEvent, old.cancellation_id)
        assert event.reason == cancel["reason"] and event.actor_id == database[1]
        assert db.scalar(select(func.count()).select_from(ParkingCheckout)) == 2
    with pytest.raises(DBAPIError, match="checkout history"):
        command.downgrade(Config("alembic.ini"), "067b4ebd5626")


@pytest.mark.parametrize(
    "elapsed,regular",
    [
        ({}, 5000),
        ({"hours": 1}, 5000),
        ({"hours": 1, "microseconds": 1}, 10000),
        ({"hours": 2}, 10000),
    ],
)
def test_started_blocks(admin_client, clock, elapsed, regular):
    _, url, body = setup_visit(admin_client)
    clock(**elapsed)
    quote = admin_client.post(url, json=body).json()["checkout"]
    assert quote["regular_rupiah"] == quote["payable_rupiah"] == regular
    assert quote["discount_rupiah"] == 0


@pytest.mark.parametrize(
    "benefit,value,payable",
    [
        ("free", None, 0),
        ("fixed", 2500, 7501),
        ("fixed", 12000, 0),
        ("percentage", 10, 9001),
    ],
)
def test_flat_and_original_member_terms(admin_client, clock, benefit, value, payable):
    client = admin_client
    configure(client, benefit_type=benefit, benefit_value=value)
    payment = enroll(client)
    visit, url, body = setup_visit(
        client,
        pricing_type="flat",
        duration_value=None,
        duration_unit=None,
        amount_rupiah=10001,
    )
    configure(client, version=1, benefit_type="percentage", benefit_value=75)
    client.patch(
        f"/api/memberships/{payment['membership_id']}/status",
        json={"expected_version": 1, "suspended": True},
    ).raise_for_status()
    select_default(
        client,
        create_rate(client, amount_rupiah=8000),
        visit["entry_snapshot"]["rate"]["id"],
    ).raise_for_status()
    clock(days=50)
    saved = client.post(url, json=body).json()
    bill = saved["checkout"]
    assert bill["regular_rupiah"] == 10001
    assert (
        bill["discount_rupiah"] == 10001 - payable and bill["payable_rupiah"] == payable
    )
    if not payable:
        assert saved["state"] == "AWAITING_DEPARTURE" and saved["opening_authorized"]
        receipt = saved["receipt"]
        assert (
            receipt["method"] == "NO_PAYMENT_REQUIRED" and receipt["amount_rupiah"] == 0
        )
        assert (
            receipt["checkout_id"] == bill["id"] and receipt["visit_id"] == visit["id"]
        )
        assert client.post(url, json=body).json() == {
            **saved,
            "opening_authorized": False,
        }
        check, read = exit_check(client)
        assert client.post(check, json=read).json()["receipt"] == receipt
        assert (
            client.post(url + "/cancel", json=cancellation(body, saved)).status_code
            == 409
        )


def test_rejects_forged_terms_and_unverified_or_uncertain_cancellation(
    admin_client, clock, database
):
    client = admin_client
    visit, url, body = setup_visit(client)
    for invalid in [
        {"confirmed_at": START.isoformat()},
        {"payable_rupiah": 1},
        {"expected_version": True},
        {"direction": "entry"},
    ]:
        assert client.post(url, json={**body, **invalid}).status_code == 422
    for bad in [{"expected_version": 10}, {"visit_id": str(uuid4())}, {"plate": "B2"}]:
        assert client.post(url, json={**body, **bad}).status_code == 409
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.post(url, json=body).status_code == 404
    sign_in(client)
    assert (
        client.post(url, json=body, headers={"X-CSRF-Token": "wrong"}).status_code
        == 403
    )
    saved = client.post(url, json=body).json()
    cancel = cancellation(body, saved)
    for invalid in [
        {"unpaid_confirmed": False},
        {"unpaid_confirmed": 1},
        {"reason": " "},
        {"reason": None},
    ]:
        assert (
            client.post(url + "/cancel", json={**cancel, **invalid}).status_code == 422
        )
    with Session(database[0]) as db, db.begin():
        db.get(ParkingCheckout, UUID(cancel["checkout_id"])).status = "payment_pending"
    assert client.post(url + "/cancel", json=cancel).status_code == 409
    check, read = exit_check(client)
    assert not client.post(check, json=read).json()["can_cancel"]
    advance(database, visit, "settle_checkout")
    assert client.post(url + "/cancel", json=cancel).status_code == 409


def race_requests(admin_client, urls, bodies):
    barrier = Barrier(2)

    def send(client, path, request):
        barrier.wait(timeout=5)
        return client.post(path, json=request)

    with (
        TestClient(main.app, headers={"Origin": "http://testserver"}) as second,
        ThreadPoolExecutor(2) as pool,
    ):
        sign_in(second)
        return list(
            pool.map(
                send,
                [admin_client, second],
                urls,
                bodies,
            )
        )


@pytest.mark.parametrize("replay", [True, False])
def test_concurrent_confirmation(admin_client, clock, database, replay):
    _, url, body = setup_visit(admin_client)
    other, _ = exit_check(admin_client)
    results = race_requests(
        admin_client,
        [url, url if replay else other.removesuffix("exit") + "checkout"],
        [body, body if replay else {**body, "request_id": str(uuid4())}],
    )
    assert sorted(r.status_code for r in results) == (
        [200, 200] if replay else [200, 409]
    )
    if replay:
        assert results[0].json() == results[1].json()
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(ParkingCheckout)) == 1
        assert db.scalar(select(func.count()).select_from(VisitEvent)) == 3


def test_failed_commit_leaves_no_quote_or_transition(
    admin_client, clock, database, monkeypatch
):
    _, url, body = setup_visit(admin_client)

    def fail(db):
        raise SQLAlchemyError("commit failed")

    with monkeypatch.context() as patch:
        patch.setattr(Session, "commit", fail)
        assert admin_client.post(url, json=body).status_code == 503
    with Session(database[0]) as db:
        assert db.scalar(select(ParkingCheckout)) is None
        assert db.scalar(select(ParkingVisit.state)) == "ACTIVE"
        assert db.get(VisitEvent, UUID(body["request_id"])) is None
    assert admin_client.post(url, json=body).status_code == 200


def cash_request(body, saved):
    return {
        **body,
        "request_id": str(uuid4()),
        "checkout_id": saved["checkout"]["id"],
        "expected_version": saved["version"],
        "amount_rupiah": saved["checkout"]["payable_rupiah"],
    }


def test_cash_requires_full_server_amount_verified_actor_and_original_reference(
    admin_client, clock, database
):
    client = admin_client
    visit, url, body = setup_visit(client)
    frozen = client.post(url, json=body).json()
    assert not frozen["opening_authorized"] and frozen["receipt"] is None
    cash = cash_request(body, frozen)
    confirm = {**cash, "cash_received": True}
    reserve, settle = url + "/reserve", url + "/settle"
    assert (
        client.post(
            url, json={k: v for k, v in cash.items() if k != "amount_rupiah"}
        ).status_code
        == 409
    )
    assert client.post(settle, json=confirm).status_code == 409
    for bad in [
        {"amount_rupiah": 1},
        {"request_id": body["request_id"]},
        {"checkout_id": str(uuid4())},
    ]:
        assert client.post(reserve, json={**cash, **bad}).status_code == 409
    for _ in range(2):
        assert client.post(reserve, json=cash).json() == cash
    for bad in [
        {"cash_received": False},
        {"cash_received": 1},
        {"amount_rupiah": "5000"},
        {"amount_rupiah": 0},
        {"actor_id": str(uuid4())},
    ]:
        assert client.post(settle, json={**confirm, **bad}).status_code == 422
    for bad in [
        {"amount_rupiah": 4999},
        {"amount_rupiah": 5001},
        {"request_id": str(uuid4())},
        {"checkout_id": str(uuid4())},
        {"expected_version": 2},
    ]:
        assert client.post(settle, json={**confirm, **bad}).status_code == 409
    assert (
        client.post(settle, json=confirm, headers={"X-CSRF-Token": "wrong"}).status_code
        == 403
    )
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.post(settle, json=confirm).status_code == 404
    other, read = exit_check(client)
    on_hold = client.post(other, json=read).json()
    assert not on_hold["can_cancel"] and not on_hold["cash_reference"]
    assert (
        client.post(
            other.removesuffix("exit") + "checkout/settle", json=confirm
        ).status_code
        == 409
    )
    sign_in(client)
    clock(hours=3)
    result = client.post(settle, json=confirm).json()
    assert result["state"] == "AWAITING_DEPARTURE" and result["opening_authorized"]
    receipt = result["receipt"]
    assert (
        receipt["request_id"] == cash["request_id"] and receipt["amount_rupiah"] == 5000
    )
    assert receipt["actor_id"] == str(database[1]) and receipt["method"] == "CASH"
    assert (
        receipt["plate"] == visit["plate"]
        and receipt["checkout_id"] == frozen["checkout"]["id"]
    )
    assert client.post(settle, json=confirm).json() == {
        **result,
        "opening_authorized": False,
    }
    assert client.post(settle, json={**confirm, "amount_rupiah": 1}).status_code == 409
    assert (
        client.post(reserve, json={**cash, "request_id": str(uuid4())}).status_code
        == 409
    )
    with Session(database[0]) as db:
        event = db.get(VisitEvent, UUID(receipt["request_id"]))
        assert event.command == "settle_checkout" and event.state == result["state"]
        assert event.occurred_at == datetime.fromisoformat(receipt["settled_at"])
    for delete in [False, True]:
        with (
            pytest.raises(DBAPIError, match="immutable"),
            Session(database[0]) as db,
            db.begin(),
        ):
            row = db.get(ParkingSettlement, UUID(receipt["request_id"]))
            if delete:
                db.delete(row)
            else:
                row.amount_rupiah = 1
    with pytest.raises(DBAPIError, match="cash reports"):
        command.downgrade(Config("alembic.ini"), "be35274cbfa5")


@pytest.mark.parametrize("cancel", [False, True])
def test_two_terminals_single_collection_and_settlement(
    admin_client, clock, database, cancel
):
    _, url, body = setup_visit(admin_client)
    saved = admin_client.post(url, json=body).json()
    second, _ = exit_check(admin_client)
    urls = [url, second.removesuffix("exit") + "checkout"]
    cash = [cash_request(body, saved) for _ in urls]
    reservations = race_requests(admin_client, [u + "/reserve" for u in urls], cash)
    assert sorted(r.status_code for r in reservations) == [200, 409]
    winner = next(i for i, r in enumerate(reservations) if r.status_code == 200)
    settle = urls[winner] + "/settle"
    confirm = {**cash[winner], "cash_received": True}
    results = race_requests(
        admin_client,
        [settle, urls[1 - winner] + "/cancel" if cancel else settle],
        [confirm, cancellation(body, saved) if cancel else confirm],
    )
    assert [r.status_code for r in results] == [200, 409 if cancel else 200]
    assert sum(r.json().get("opening_authorized", False) for r in results) == 1
    if not cancel:
        assert results[0].json()["receipt"] == results[1].json()["receipt"]
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(ParkingSettlement)) == 1
        assert db.scalar(select(func.count()).select_from(VisitEvent)) == 4
        assert db.scalar(select(ParkingVisit.state)) == "AWAITING_DEPARTURE"


@pytest.mark.parametrize("free", [False, True])
def test_failed_settlement_commit_grants_nothing_and_retries_once(
    admin_client, clock, database, monkeypatch, free
):
    client = admin_client
    if free:
        configure(client)
        enroll(client)
    _, url, body = setup_visit(client)
    if not free:
        cash = cash_request(body, client.post(url, json=body).json())
        client.post(url + "/reserve", json=cash).raise_for_status()
        body = {**cash, "cash_received": True}
        url += "/settle"

    def fail(db):
        raise SQLAlchemyError("commit failed")

    with monkeypatch.context() as patch:
        patch.setattr(Session, "commit", fail)
        failed = client.post(url, json=body)
        assert failed.status_code == 503 and "opening_authorized" not in failed.json()
    with Session(database[0]) as db:
        assert db.scalar(select(ParkingSettlement)) is None
        assert db.get(VisitEvent, UUID(body["request_id"])) is None
        assert db.scalar(select(ParkingVisit.state)) == (
            "ACTIVE" if free else "CHECKOUT_PENDING"
        )
        assert db.scalar(select(ParkingCheckout.status)) == (
            None if free else "payment_pending"
        )
    assert client.post(url, json=body).json()["opening_authorized"]
    assert not client.post(url, json=body).json()["opening_authorized"]


def test_confirm_existing_zero_checkout_preserves_original_quote(
    admin_client, clock, database
):
    client = admin_client
    configure(client)
    enroll(client)
    visit, url, body = setup_visit(client)
    checkout_id = advance(database, visit, "confirm_checkout")
    clock(days=2)
    resume = {**body, "expected_version": 3, "checkout_id": checkout_id}
    saved = client.post(url, json=resume).json()
    assert (
        saved["opening_authorized"]
        and saved["receipt"]["method"] == "NO_PAYMENT_REQUIRED"
    )
    assert (
        saved["checkout"]["id"] == checkout_id
        and saved["checkout"]["billable_microseconds"] == 0
    )
    assert client.post(url, json=resume).json() == {
        **saved,
        "opening_authorized": False,
    }


REVIEW = "/api/operations/cash-review"


@pytest.mark.parametrize("reported", [False, True])
def test_cash_handover_after_failure_reconciles_original_reference(
    admin_client, database, clock, monkeypatch, reported
):
    client = admin_client
    _, url, body = setup_visit(client)
    saved = client.post(url, json=body).json()
    cash = cash_request(body, saved)
    check = REVIEW + "?checkout_id=" + cash["checkout_id"]
    assert client.get(REVIEW).json() == {"status": "clear"}
    client.post(url + "/reserve", json=cash).raise_for_status()
    assert client.get(REVIEW).json() == {"status": "reserved"}
    original = {**cash, "cash_received": True}
    if reported:
        commit = Session.commit

        def fail_after_report(db):
            if db.scalar(select(ParkingSettlement.request_id)):
                raise SQLAlchemyError("receipt unavailable")
            commit(db)

        with monkeypatch.context() as patch:
            patch.setattr(Session, "commit", fail_after_report)
            assert client.post(url + "/settle", json=original).status_code == 503
        with Session(database[0]) as db:
            checkout = db.get(ParkingCheckout, UUID(cash["checkout_id"]))
            assert checkout.cash_reported_at == START
            assert str(checkout.cash_report_attempt_id) == url.split("/")[3]
            assert db.scalar(select(ParkingSettlement)) is None
            assert db.get(VisitEvent, UUID(cash["request_id"])) is None
    status = "reported" if reported else "reserved"
    assert client.get(check).json() == {"status": status}
    with Session(database[0]) as db:
        session = db.scalars(select(AuthSession)).one()
        session.expires_at = datetime.now(session.expires_at.tzinfo) - timedelta(
            seconds=1
        )
        db.commit()
    assert client.get(check).status_code == 401
    make_operator(database)
    identity = sign_in(client, "operator@example.com")
    assert client.post(url + "/settle", json=original).status_code == 404
    lookup, read = exit_check(client)
    other = lookup.removesuffix("exit") + "checkout"
    current = client.post(lookup, json=read).json()
    assert current["cash_status"] == status and not current["can_cancel"]
    assert not current["cash_reference"] and not current["receipt"]
    assert (
        client.post(other + "/reserve", json=cash_request(body, saved)).status_code
        == 409
    )
    assert (
        client.post(other + "/cancel", json=cancellation(body, saved)).status_code
        == 409
    )
    assert client.post(other + "/settle", json=original).status_code == 409

    reconcile = other + "/reconcile"
    proof = {**original, "reason": "Counted the full payment with the cashier"}
    reference = proof.pop("request_id")
    for bad in [{"cash_received": False}, {"reason": " "}, {"request_id": reference}]:
        assert client.post(reconcile, json={**proof, **bad}).status_code == 422
    for bad in [
        {"amount_rupiah": 1},
        {"checkout_id": str(uuid4())},
        {"expected_version": 2},
    ]:
        assert client.post(reconcile, json={**proof, **bad}).status_code == 409
    assert client.get(check).json() == {"status": status}
    clock(minutes=2)
    result = client.post(reconcile, json=proof).json()
    assert result["state"] == "AWAITING_DEPARTURE" and not result["opening_authorized"]
    assert result["receipt"]["request_id"] == reference
    assert result["receipt"]["actor_id"] == identity["user"]["id"]
    assert client.post(reconcile, json=proof).json() == result
    assert (
        client.post(reconcile, json={**proof, "reason": "changed"}).status_code == 409
    )
    assert client.get(check).json() == {"status": "settled"}
    assert client.get(REVIEW).json() == {"status": "clear"}
    sign_in(client)
    assert client.post(url + "/settle", json=original).status_code == 409
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(ParkingSettlement)) == 1
        assert db.get(VisitEvent, UUID(reference)).reason == proof["reason"]
        checkout = db.get(ParkingCheckout, UUID(cash["checkout_id"]))
        assert checkout.cash_reported_at == (
            START if reported else START + timedelta(minutes=2)
        )
        assert str(checkout.cash_attempt_id) == url.split("/")[3]


def test_lost_commit_response_is_resolved_without_new_collection(
    admin_client, clock, database, monkeypatch
):
    client = admin_client
    _, url, body = setup_visit(client)
    saved = client.post(url, json=body).json()
    cash = cash_request(body, saved)
    client.post(url + "/reserve", json=cash).raise_for_status()
    confirm = {**cash, "cash_received": True}
    commit = Session.commit

    def lose_response(db):
        paid = db.scalar(select(ParkingSettlement.request_id))
        commit(db)
        if paid:
            raise SQLAlchemyError("response lost after commit")

    with monkeypatch.context() as patch:
        patch.setattr(Session, "commit", lose_response)
        assert client.post(url + "/settle", json=confirm).status_code == 503
    assert client.get(REVIEW + "?checkout_id=" + cash["checkout_id"]).json() == {
        "status": "settled"
    }
    retry = client.post(url + "/settle", json=confirm).json()
    assert not retry["opening_authorized"]
    lookup, read = exit_check(client)
    matched = client.post(lookup, json=read).json()
    assert matched["receipt"] == retry["receipt"] and not matched["can_cancel"]
    assert matched["receipt"]["request_id"] == cash["request_id"]
    assert not matched["cash_reference"] and not matched["cash_status"]
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(ParkingSettlement)) == 1


def test_cash_review_requires_staff_session(anonymous):
    assert anonymous.get(REVIEW).status_code == 401


def test_stale_payment_cannot_settle_replacement_at_same_price(
    admin_client, clock, database
):
    """A delayed terminal must not apply a cancelled quote to a new checkout."""
    client = admin_client
    _, url, body = setup_visit(client)
    original = client.post(url, json=body).json()
    stale = cash_request(body, original)
    cancelled = client.post(url + "/cancel", json=cancellation(body, original)).json()
    replacement = client.post(
        url,
        json={
            **body,
            "request_id": str(uuid4()),
            "expected_version": cancelled["version"],
        },
    ).json()
    current = cash_request(body, replacement)
    assert current["amount_rupiah"] == stale["amount_rupiah"]
    assert current["checkout_id"] != stale["checkout_id"]
    client.post(url + "/reserve", json=current).raise_for_status()
    for old in [stale, {**current, "checkout_id": stale["checkout_id"]}]:
        assert (
            client.post(
                url + "/settle", json={**old, "cash_received": True}
            ).status_code
            == 409
        )
    with Session(database[0]) as db:
        assert db.scalar(select(ParkingSettlement)) is None
        assert (
            db.get(ParkingCheckout, UUID(current["checkout_id"])).cash_reported_at
            is None
        )
    paid = client.post(url + "/settle", json={**current, "cash_received": True}).json()
    assert paid["receipt"]["checkout_id"] == current["checkout_id"]
    assert paid["receipt"]["request_id"] == current["request_id"]

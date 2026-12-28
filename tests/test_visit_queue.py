from uuid import UUID

from sqlalchemy.orm import Session

from apps.api.app.models.vehicle import Vehicle
from apps.api.app.models.visit import ParkingCheckout
from conftest import sign_in
from test_checkout import cancellation, cash_request, clock as clock, setup_visit
from test_departure import event, paid_exit
from test_entry import manual
from test_entry_passage import simulation
from test_exit import exit_check
from test_vehicles import make_operator


def queue(client, view="open", **params):
    response = client.get("/api/visits", params={"view": view, **params})
    response.raise_for_status()
    assert response.headers["cache-control"] == "no-store"
    return response.json()


def test_private_visit_queue_validates_filters(anonymous, database):
    assert anonymous.get("/api/visits").status_code == 401
    make_operator(database)
    sign_in(anonymous, "operator@example.com")
    assert queue(anonymous) == {
        "inside": 0,
        "pending_entry": 0,
        "items": [],
        "has_more": False,
    }
    for params in [{"view": "anything"}, {"offset": -1}, {"limit": 101}]:
        assert anonymous.get("/api/visits", params=params).status_code == 422


def test_queue_tracks_pending_passage_cash_and_unidentified_exit(
    admin_client, database, clock
):
    client = admin_client
    active, url, body = setup_visit(client)
    path, auth = manual(client, "D14AA")
    pending = client.post(path, json=auth).json()
    simulate = f"/api/visits/{pending['visit_id']}/simulate-entry"
    client.post(simulate, json=simulation("timeout")).raise_for_status()
    result = queue(client)
    assert (result["inside"], result["pending_entry"]) == (1, 1)
    assert len(result["items"]) == 2
    assert queue(client, "inside")["items"][0]["id"] == active["id"]
    page = queue(client, limit=1)
    assert page["has_more"]
    assert page["items"] + queue(client, limit=1, offset=1)["items"] == result["items"]
    assert queue(client, "pending")["items"] == queue(client, "exceptions")["items"]
    assert queue(client, "pending")["items"][0]["issue"] == "entry_timeout"
    client.post(simulate, json=simulation("reversed")).raise_for_status()
    assert queue(client)["pending_entry"] == 0
    assert queue(client, "history")["items"][0]["state"] == "CANCELLED"
    assert not queue(client, "exceptions")["items"]
    exit_check(client, None)
    (held,) = queue(client, "exceptions")["items"]
    assert held["state"] == "HELD" and held["lane"] == "exit-1" and not held["plate"]

    clock(minutes=20)
    saved = client.post(url, json=body).json()
    (checkout,) = queue(client, "checkout")["items"]
    assert checkout["lane"] == "exit-1"
    assert checkout["amount_rupiah"] == 5000 and checkout["settlement"] is None
    assert checkout["entry_source"] == checkout["exit_source"] == "MANUAL"
    assert queue(client)["inside"] == 1
    cash = cash_request(body, saved)
    client.post(url + "/reserve", json=cash).raise_for_status()
    make_operator(database)
    sign_in(client, "operator@example.com")
    (row,) = queue(client)["items"]
    assert row["issue"] == "cash_reserved"
    assert "cash_reference" not in row and "entry_snapshot" not in row
    assert row in queue(client, "exceptions")["items"]
    with Session(database[0]) as db, db.begin():
        bill = db.get(ParkingCheckout, UUID(saved["checkout"]["id"]))
        bill.cash_reported_at = bill.confirmed_at
        bill.cash_report_attempt_id = bill.cash_attempt_id
    assert queue(client)["items"][0]["issue"] == "cash_reported"


def test_queue_shows_settlement_through_timeout_and_history(admin_client, clock):
    client = admin_client
    url, target, _ = paid_exit(client, clock, free=True)
    (row,) = queue(client, "departure")["items"]
    assert row["settlement"] == "NO_PAYMENT_REQUIRED" and row["amount_rupiah"] == 0
    assert row["settled_at"] and not row["issue"]
    assert queue(client)["inside"] == 1
    for outcome in ("fault", "opened", "timeout", "passed"):
        client.post(url, json=event(target, outcome)).raise_for_status()
        target["expected_version"] += 1
        if outcome in ("fault", "timeout"):
            (exception,) = queue(client, "exceptions")["items"]
            assert exception["issue"] == "exit_" + outcome
            assert exception["settled_at"] == row["settled_at"]
        else:
            assert not queue(client, "exceptions")["items"]
        if outcome == "opened":
            assert queue(client)["items"][0]["barrier_opened"]
    assert queue(client)["inside"] == 0 and not queue(client)["items"]
    (completed,) = queue(client, "history")["items"]
    assert completed["state"] == "COMPLETED" and completed["departed_at"]
    assert completed["entry_source"] == completed["exit_source"] == "MANUAL"
    assert completed["settlement"] == row["settlement"]


def test_cancelled_quote_disappears_and_changed_registration_requires_review(
    admin_client, database, clock
):
    visit, url, body = setup_visit(admin_client)
    clock(minutes=5)
    saved = admin_client.post(url, json=body).json()
    admin_client.post(
        url + "/cancel", json=cancellation(body, saved)
    ).raise_for_status()
    (row,) = queue(admin_client)["items"]
    assert row["state"] == "ACTIVE" and row["amount_rupiah"] is None
    assert row["exit_source"] is None and not row["issue"]
    with Session(database[0]) as db, db.begin():
        db.get(Vehicle, UUID(visit["vehicle_id"])).plate = "D148AA"
    (conflict,) = queue(admin_client, "exceptions")["items"]
    assert conflict["plate"] == visit["plate"] and conflict["issue"] == "identity"

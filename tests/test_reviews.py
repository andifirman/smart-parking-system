from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from apps.api.app.models.visit import (
    EntryObservation,
    ParkingSettlement,
    ParkingVisit,
    ReviewEvent,
    VisitEvent,
)
from apps.api.app.services import entry_service
from conftest import sign_in
from test_checkout import clock as clock
from test_departure import event, paid_exit
from test_entry import manual
from test_entry_passage import authorize, simulation
from test_exit import enter, exit_check
from test_operations import attempt as attempt
from test_pricing import create_rate, select_default
from test_vehicles import make_operator
from test_visit_queue import queue


def prepare(client):
    select_default(client, create_rate(client)).raise_for_status()


def decision(client, path, action, **changes):
    detail = client.get(path)
    detail.raise_for_status()
    return dict(
        revision=detail.json()["revision"],
        action=action,
        reason="Checked the lane log with the second operator",
        verified=True,
        **changes,
    )


def test_duplicate_entry_escalation_persists_and_only_admin_can_close_read(
    admin_client, database
):
    client = admin_client
    prepare(client)
    active = enter(client)
    url, body = manual(client)
    path = "/api/reviews/attempt/" + url.split("/")[3]
    for _ in range(2):
        assert client.post(url, json=body).status_code == 409
    (row,) = queue(client, "exceptions")["items"]
    assert row["issue"] == "duplicate_entry" and row["plate"] == body["plate"]
    assert active["id"][:8] in client.get(path).json()["evidence"]
    make_operator(database)
    sign_in(client, "operator@example.com")
    hold = decision(client, path, "escalate")
    assert client.post(path, json={**hold, "reason": "  "}).status_code == 422
    assert (
        client.post(path, json=hold, headers={"X-CSRF-Token": "invalid"}).status_code
        == 403
    )
    record = client.post(path, json=hold).json()["record"]
    assert record["actor_name"] == "Operator" and record["after"] == "ADMIN_HOLD"
    assert client.post(path, json=hold).status_code == 409
    assert queue(client, "exceptions")["items"][0]["issue"] == "escalated"
    release = decision(client, path, "release")
    assert client.post(path, json=release).status_code == 403
    sign_in(client)
    assert client.post(url, json=body).status_code == 409
    assert client.post(path, json=release).json()["record"]["outcome"] == "dismissed"
    assert not queue(client, "exceptions")["items"]
    assert client.post(url, json=body).status_code == 409
    assert client.get("/api/visits/" + active["id"]).json() == active
    assert [e["outcome"] for e in client.get(path).json()["history"]] == [
        "dismissed",
        "escalated",
        "duplicate_entry",
    ]


def test_unmatched_exit_correction_requires_revalidation_and_preserves_original(
    admin_client, database
):
    client = admin_client
    prepare(client)
    active = enter(client)
    url, body = exit_check(client, "D151AA")
    assert client.post(url, json=body).json()["action"] == "unmatched"
    (row,) = queue(client, "exceptions")["items"]
    assert row["issue"] == "unmatched_exit" and row["exit_source"] == "MANUAL"
    path = "/api/reviews/attempt/" + row["id"]
    correction = decision(client, path, "correct", plate=active["plate"])
    assert client.post(path, json={**correction, "verified": False}).status_code == 422
    assert client.post(path, json={**correction, "plate": "Z"}).status_code == 422
    result = client.post(path, json=correction).json()
    assert (
        result["record"]["before"] == "D151AA"
        and result["record"]["after"] == active["plate"]
    )
    assert client.get(path).json()["plate"] == "D151AA"
    assert client.post(path, json=correction).status_code == 409
    assert client.post(url, json=body).status_code == 409
    corrected = result["corrected"]
    assert corrected["id"] != row["id"] and not queue(client, "exceptions")["items"]
    response = client.post(
        "/api/operations/" + corrected["id"] + "/exit",
        json={**body, "plate": active["plate"]},
    )
    assert response.json()["action"] == "checkout"
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(ParkingVisit)) == 1
        assert db.scalar(select(ParkingSettlement)) is None


def test_timeout_hold_blocks_old_commands_and_cannot_invent_entry(admin_client):
    client = admin_client
    prepare(client)
    visit, entry = authorize(client)
    path = "/api/reviews/visit/" + entry["visit_id"]
    route = visit + "/simulate-entry"
    stale = decision(client, path, "no_entry")
    client.post(route, json=simulation("timeout")).raise_for_status()
    assert client.post(path, json=stale).status_code == 409
    assert client.post(path, json=decision(client, path, "recover")).status_code == 409
    assert (
        client.post(
            path, json=decision(client, path, "no_entry", entered_at="2025-01-01")
        ).status_code
        == 422
    )
    client.post(path, json=decision(client, path, "escalate")).raise_for_status()
    assert client.post(route, json=simulation()).status_code == 409
    client.post(path, json=decision(client, path, "release")).raise_for_status()
    result = client.post(path, json=decision(client, path, "no_entry")).json()
    assert result["record"]["after"] == "CANCELLED"
    assert client.get(visit).json()["entered_at"] is None
    assert not queue(client, "exceptions")["items"]


def test_recovery_after_failed_commit_uses_original_terms_and_observer(
    admin_client, database, monkeypatch
):
    client = admin_client
    prepare(client)
    visit, entry = authorize(client)
    path = "/api/reviews/visit/" + entry["visit_id"]
    observed = simulation()

    def fail(*args):
        raise SQLAlchemyError("offline")

    with monkeypatch.context() as patch:
        patch.setattr(entry_service, "apply_command", fail)
        assert client.post(visit + "/simulate-entry", json=observed).status_code == 503
    with Session(database[0]) as db:
        evidence = db.get(EntryObservation, UUID(observed["request_id"]))
        original = evidence.occurred_at
        snapshot = evidence.snapshot
    select_default(
        client, create_rate(client, amount_rupiah=8900), snapshot["rate"]["id"]
    ).raise_for_status()
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.get(path).json()["saved_terms"] == snapshot
    recover = decision(client, path, "recover")
    assert client.post(path, json={**recover, "verified": False}).status_code == 422
    result = client.post(path, json=recover).json()
    assert (
        result["record"]["outcome"] == "recovered"
        and result["record"]["actor_name"] == "Operator"
    )
    assert (
        result["record"]["evidence_id"] == observed["request_id"]
        and "opening_authorized" not in result
    )
    assert client.post(path, json=recover).status_code == 409
    with Session(database[0]) as db:
        saved = db.get(ParkingVisit, UUID(entry["visit_id"]))
        assert saved.entered_at == original and saved.entry_snapshot == snapshot
        assert db.get(VisitEvent, UUID(observed["request_id"])).actor_id == database[1]
        assert db.scalar(select(func.count()).select_from(ReviewEvent)) == 1
    assert not queue(client, "exceptions")["items"]


def test_exit_timeout_admin_hold_preserves_paid_receipt(admin_client, clock, database):
    client = admin_client
    url, target, paid = paid_exit(client, clock)
    timeout = client.post(url, json=event(target, "timeout")).json()
    target["expected_version"] = timeout["visit"]["version"]
    path = "/api/reviews/visit/" + target["visit_id"]
    client.post(path, json=decision(client, path, "escalate")).raise_for_status()
    assert client.post(url, json=event(target, "opened")).status_code == 409
    assert client.post(url, json=event(target, "passed")).status_code == 409
    assert client.post(path, json=decision(client, path, "no_entry")).status_code == 409
    assert (
        client.post(
            path, json=decision(client, path, "release", amount_rupiah=0)
        ).status_code
        == 422
    )
    client.post(path, json=decision(client, path, "release")).raise_for_status()
    assert queue(client, "exceptions")["items"][0]["issue"] == "exit_timeout"
    departed = client.post(url, json=event(target, "passed")).json()
    assert departed["receipt"] == paid["receipt"]
    assert client.delete(path).status_code == 405
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(ParkingSettlement)) == 1


def test_corrected_read_is_audited_and_original_ocr_survives(attempt, admin_client):
    capture, _ = attempt
    original = capture(("B159AA", "REVIEW"), direction="exit").json()["attempt"]
    path = "/api/reviews/attempt/" + original["id"]
    body = decision(admin_client, path, "correct", plate="B151AA")
    changed = admin_client.post(path, json=body).json()["corrected"]
    assert changed["source"] == "CORRECTED" and changed["reads"] == original["reads"]
    assert admin_client.get(path).json()["attempt"] == original
    assert not queue(admin_client, "exceptions")["items"]
    (reviewed,) = queue(admin_client, "reviewed")["items"]
    assert reviewed["id"] == original["id"] and reviewed["state"] == "REVIEWED"
    assert (
        capture(("B159AA", "ACCEPT"), count=1, same=True, direction="exit").status_code
        == 409
    )

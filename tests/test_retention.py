from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from threading import Event
from uuid import UUID

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from apps.api.app.models.plate_attempt import CaptureEvidence, EvidenceRetentionChange
from apps.api.app.models.visit import (
    ParkingSettlement,
    ParkingVisit,
    ReviewEvent,
    VisitEvent,
)
from apps.api.app.routers import reviews
from apps.api.app.services import evidence, retention
from conftest import sign_in
from test_entry_passage import simulation
from test_evidence import admit, completed_photos
from test_operations import attempt as attempt
from test_reviews import decision, prepare
from test_vehicles import make_operator
from test_visit_queue import queue

POLICY = "/api/admin/evidence-retention"
MONTH = timedelta(days=30)


def test_admin_only_versioned_policy(anonymous, database):
    client = anonymous
    assert client.get(POLICY).status_code == 401
    make_operator(database)
    sign_in(client, "operator@example.com")
    body = dict(days=7, version=0)
    assert (
        client.get(POLICY).status_code
        == client.put(POLICY, json=body).status_code
        == 403
    )
    sign_in(client)
    assert client.get(POLICY).json() == dict(days=30, version=0)
    assert (
        client.put(POLICY, json=body, headers={"X-CSRF-Token": "bad"}).status_code
        == 403
    )
    for invalid in [0, -1, True, 1.5, "5", 36501]:
        assert client.put(POLICY, json={**body, "days": invalid}).status_code == 422
    saved = client.put(POLICY, json=body).json()
    assert saved == dict(days=7, version=1)
    assert client.put(POLICY, json=body).status_code == 409
    assert client.put(POLICY, json=saved).json() == saved
    assert client.get(POLICY).json() == saved
    with Session(database[0]) as db:
        assert db.scalars(select(EvidenceRetentionChange)).one().actor_id == database[1]
    with pytest.raises(DBAPIError, match="Cannot discard evidence retention"):
        command.downgrade(Config("alembic.ini"), "9f0d81e23b46")


def cleanup_at(database, monkeypatch, instant):
    monkeypatch.setattr(retention, "now", lambda: instant)
    retention.run_cleanup(database[0])


def test_departure_exact_boundary_missing_and_retry(
    admin_client, database, monkeypatch
):
    client = admin_client
    visit, url, paid, _ = completed_photos(client, monkeypatch)
    review = "/api/reviews/visit/" + visit
    hold = decision(client, review, "escalate")
    with Session(database[0]) as db:
        end = db.get(ParkingVisit, UUID(visit)).departed_at
        entry = db.get(ParkingVisit, UUID(visit)).attempt_id
        missing = db.scalar(
            select(CaptureEvidence).where(CaptureEvidence.attempt_id == entry)
        )
        (evidence.directory() / f"{missing.id.hex}.evidence").unlink()
    cleanup_at(database, monkeypatch, end + MONTH - timedelta(microseconds=1))
    assert client.get(url).json()["status"] == "AVAILABLE"
    (file,) = evidence.directory().iterdir()
    with monkeypatch.context() as patch:

        def fail(*args, **kwargs):
            raise PermissionError()

        patch.setattr(Path, "unlink", fail)
        cleanup_at(database, patch, end + MONTH)
    assert file.exists()
    expired = client.get(url).json()
    assert (
        expired["status"] == "EXPIRED"
        and not expired["images"]
        and not expired["missing_reason"]
    )
    assert datetime.fromisoformat(expired["expired_at"]) == end + MONTH
    assert client.get(f"{review}/images/{entry}").json()["status"] == "MISSING"
    assert client.post(review, json=hold).status_code == 409
    client.put(POLICY, json={"version": 0, "days": 60}).raise_for_status()
    for _ in range(2):
        cleanup_at(database, monkeypatch, end + MONTH + timedelta(seconds=1))
    assert not file.exists() and client.get(url).json() == expired
    with Session(database[0]) as db, db.begin():
        assert evidence.reconcile(db, remove_orphans=True) == (1, 0)
        assert (
            db.scalar(select(ParkingSettlement)).amount_rupiah
            == paid["receipt"]["amount_rupiah"]
        )
        assert db.get(ParkingVisit, UUID(visit)).state == "COMPLETED"
        assert (
            db.scalar(
                select(VisitEvent).where(VisitEvent.command == "confirm_departure")
            ).occurred_at
            == end
        )


def cancelled(client, attempt):
    prepare(client)
    capture, _ = attempt
    read = capture(("B17", "ACCEPT")).json()["attempt"]
    visit = admit(client, read)
    client.post(
        f"/api/visits/{visit}/simulate-entry", json=simulation("reversed")
    ).raise_for_status()
    return "/api/reviews/visit/" + visit


def test_concurrent_hold_protects_cancelled_visit_until_release(
    admin_client, attempt, database, monkeypatch
):
    client = admin_client
    review = cancelled(client, attempt)
    hold = decision(client, review, "escalate")
    original = reviews.record_review
    locked, release = Event(), Event()

    def paused(*args, **kwargs):
        saved = original(*args, **kwargs)
        locked.set()
        assert release.wait(5)
        return saved

    monkeypatch.setattr(reviews, "record_review", paused)
    end = datetime.fromisoformat(client.get(review).json()["evidence_time"])
    monkeypatch.setattr(retention, "now", lambda: end + MONTH)
    with ThreadPoolExecutor(2) as pool:
        request = pool.submit(client.post, review, json=hold)
        assert locked.wait(5)
        cleanup = pool.submit(retention.run_cleanup, database[0])
        try:
            with pytest.raises(TimeoutError):
                cleanup.result(timeout=0.15)
        finally:
            release.set()
        request.result().raise_for_status()
        cleanup.result()
    assert queue(client, "exceptions")["items"][0]["issue"] == "escalated"
    assert list(evidence.directory().iterdir())
    client.post(review, json=decision(client, review, "release")).raise_for_status()
    assert not queue(client, "exceptions")["items"]
    cleanup_at(database, monkeypatch, end + MONTH - timedelta(microseconds=1))
    assert list(evidence.directory().iterdir())
    cleanup_at(database, monkeypatch, end + MONTH)
    assert not list(evidence.directory().iterdir())
    assert len(client.get(review).json()["history"]) == 2


def test_standalone_resolution_and_changed_period(
    admin_client, attempt, database, monkeypatch
):
    client = admin_client
    capture, _ = attempt
    original = capture(("B17", "REVIEW"), direction="exit").json()["attempt"]
    path = "/api/reviews/attempt/" + original["id"]
    url = path + "/images/" + original["id"]
    late = retention.now() + MONTH * 10
    cleanup_at(database, monkeypatch, late)
    client.post(path, json=decision(client, path, "escalate")).raise_for_status()
    cleanup_at(database, monkeypatch, late)
    assert client.get(url).json()["status"] == "AVAILABLE"
    result = client.post(path, json=decision(client, path, "release")).json()
    closed = datetime.fromisoformat(result["record"]["recorded_at"])
    client.put(POLICY, json=dict(days=5, version=0)).raise_for_status()
    cleanup_at(database, monkeypatch, closed + timedelta(days=5, microseconds=-1))
    assert client.get(url).json()["status"] == "AVAILABLE"
    cleanup_at(database, monkeypatch, closed + timedelta(days=5))
    assert client.get(url).json()["status"] == "EXPIRED"
    with Session(database[0]) as db:
        assert len(db.scalars(select(ReviewEvent)).all()) == 2


def test_corrected_capture_protected_by_open_visit_and_unresolved_duplicate(
    admin_client, attempt, database, monkeypatch
):
    client = admin_client
    prepare(client)
    capture, _ = attempt
    original = capture(("B17", "REVIEW")).json()["attempt"]
    path = "/api/reviews/attempt/" + original["id"]
    corrected = client.post(
        path, json=decision(client, path, "correct", plate="B18")
    ).json()["corrected"]
    visit = admit(client, corrected)
    future = retention.now() + MONTH * 2
    cleanup_at(database, monkeypatch, future)
    url = f"/api/reviews/visit/{visit}/images/{corrected['id']}"
    assert client.get(url).json()["status"] == "AVAILABLE"
    from test_entry import manual

    entry, body = manual(client, "B18")
    assert client.post(entry, json=body).status_code == 409
    client.post(
        f"/api/visits/{visit}/simulate-entry", json=simulation("reversed")
    ).raise_for_status()
    cleanup_at(database, monkeypatch, future)
    assert client.get(url).json()["status"] == "AVAILABLE"
    duplicate = "/api/reviews/attempt/" + entry.split("/")[3]
    for action in ("escalate", "release"):
        client.post(
            duplicate, json=decision(client, duplicate, action)
        ).raise_for_status()
    cleanup_at(database, monkeypatch, future)
    assert client.get(url).json()["status"] == "EXPIRED"

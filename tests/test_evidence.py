import base64
import errno
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.plate_attempt import CaptureEvidence
from apps.api.app.models.visit import ParkingSettlement, ParkingVisit
from apps.api.app.services import evidence
from conftest import sign_in
from test_api import FakeRecognition
from test_checkout import cash_request
from test_departure import event
from test_entry_passage import simulation
from test_operations import IMAGE, attempt as attempt
from test_reviews import decision, prepare
from test_vehicles import make_operator


def admit(client, attempt):
    response = client.post(
        f"/api/operations/{attempt['id']}/entry",
        json={
            "direction": "entry",
            "plate": attempt["plate"],
            "lane": "entry-1",
            "request_id": str(uuid4()),
        },
    )
    response.raise_for_status()
    return response.json()["visit_id"]


def test_private_scoped_images_preserve_corrected_read_and_discard_retries(
    admin_client, attempt, database, monkeypatch
):
    client = admin_client
    prepare(client)
    capture, review = attempt
    capture().raise_for_status()
    capture(("D161A", "REVIEW"), count=1, same=True).raise_for_status()
    saved = capture(("D162A", "ACCEPT"), count=2, same=True).json()["attempt"]
    root = evidence.directory()
    assert len(list(root.iterdir())) == 2
    changed = review("D161A", count=3).json()
    assert changed["reads"] == saved["reads"]
    (file,) = root.iterdir()
    assert "D161" not in file.name
    assert not root.stat().st_mode & 0o077
    assert not file.stat().st_mode & 0o077
    visit = admit(client, changed)
    path = f"/api/reviews/visit/{visit}"
    url = path + "/images/" + changed["id"]
    response = client.get(url)
    assert response.headers["cache-control"] == "no-store"
    assert str(root) not in response.text and file.stem not in response.text
    data = response.json()
    assert data["frame"] == 2 and data["reads"] == saved["reads"][1]
    assert base64.b64decode(data["images"]["vehicle_base64"]) == b"frame"
    assert data["images"]["crops_base64"] == ["AA=="]
    assert client.get(f"/assets/{file.name}").status_code == 404
    assert (
        client.get(
            f"/api/reviews/attempt/{saved['id']}/images/{saved['id']}"
        ).status_code
        == 404
    )
    assert client.get(f"{path}/images/{uuid4()}").status_code == 404
    monkeypatch.setattr(main, "get_anpr_service", FakeRecognition)
    client.post("/api/anpr", files=IMAGE).raise_for_status()
    assert list(root.iterdir()) == [file]
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.get(url).json() == data
    client.post(path, json=decision(client, path, "escalate")).raise_for_status()
    assert client.get(url).status_code == 403
    assert not client.get(path).json()["photo_attempts"]
    sign_in(client)
    assert client.get(url).json() == data
    client.post("/api/auth/logout").raise_for_status()
    assert client.get(url).status_code == 401
    with pytest.raises(DBAPIError, match="Cannot discard private capture evidence"):
        command.downgrade(Config("alembic.ini"), "61f721db3e6a")


def test_exception_reuses_selected_photo_without_copying_or_mixing_visits(
    admin_client, attempt, database
):
    client = admin_client
    prepare(client)
    capture, _ = attempt
    original = capture(("D1", "REVIEW")).json()["attempt"]
    path = "/api/reviews/attempt/" + original["id"]
    before = client.get(path + "/images/" + original["id"]).json()
    corrected = client.post(
        path, json=decision(client, path, "correct", plate="D16")
    ).json()["corrected"]
    visit = admit(client, corrected)
    review = f"/api/reviews/visit/{visit}"
    assert client.get(review + "/images/" + original["id"]).status_code == 404
    assert client.get(review + "/images/" + corrected["id"]).json() == {
        **before,
        "plate": "D16",
        "source": "CORRECTED",
    }
    assert before["reads"][0]["plate_text"] == "D1"
    assert corrected["source"] == "CORRECTED" and corrected["plate"] == "D16"
    assert len(list(evidence.directory().iterdir())) == 1
    make_operator(database)
    sign_in(client, "operator@example.com")
    assert client.get(path + "/images/" + original["id"]).status_code == 403
    assert client.get(review + "/images/" + corrected["id"]).status_code == 200


def test_failed_storage_records_reason_and_never_writes_to_public_assets(
    attempt, monkeypatch
):
    capture, _ = attempt
    monkeypatch.setenv("EVIDENCE_DIR", str(main.WEB_ROOT / "assets"))
    first = capture().json()
    assert "access denied" in first["storage_warning"]


def test_disk_full_does_not_lose_the_read(admin_client, attempt, database, monkeypatch):
    capture, _ = attempt

    def full(_):
        raise OSError(errno.ENOSPC, "sensitive disk information")

    monkeypatch.setattr(evidence.os, "fsync", full)
    saved = capture(("B16", "REVIEW")).json()
    assert not list(evidence.directory().iterdir())
    assert "full" in saved["storage_warning"] and "sensitive" not in str(saved)
    aid = saved["attempt"]["id"]
    preview = admin_client.get(f"/api/reviews/attempt/{aid}/images/{aid}").json()
    assert (
        preview["missing_reason"] == saved["storage_warning"]
        and preview["images"] is None
    )
    with Session(database[0]) as db:
        row = db.scalar(select(CaptureEvidence))
        assert row.missing_reason == saved["storage_warning"] and row.checksum is None


def completed_photos(admin_client, monkeypatch):
    client = admin_client
    prepare(client)
    monkeypatch.setattr(main, "get_anpr_service", FakeRecognition)

    def camera(direction):
        result = client.post(
            f"/api/operations/{uuid4()}/capture?direction={direction}&expected_reads=0",
            files=IMAGE,
        )
        result.raise_for_status()
        return result.json()["attempt"]

    entry = camera("entry")
    visit = admit(client, entry)
    active = client.post(
        f"/api/visits/{visit}/simulate-entry", json=simulation()
    ).json()
    exit_read = camera("exit")
    url = f"/api/operations/{exit_read['id']}"
    target = dict(
        visit_id=visit,
        direction="exit",
        lane="exit-1",
        plate=entry["plate"],
        request_id=str(uuid4()),
        expected_version=active["version"],
    )
    review = f"/api/reviews/visit/{visit}"
    photo = review + "/images/" + exit_read["id"]
    assert client.get(photo).status_code == 404
    bill = client.post(url + "/checkout", json=target).json()
    cash = cash_request(target, bill)
    client.post(url + "/checkout/reserve", json=cash).raise_for_status()
    paid = client.post(
        url + "/checkout/settle", json={**cash, "cash_received": True}
    ).json()
    target.update(
        expected_version=paid["version"], settlement_id=paid["receipt"]["request_id"]
    )
    for outcome in ["opened", "passed"]:
        result = client.post(url + "/simulate-departure", json=event(target, outcome))
        result.raise_for_status()
        target["expected_version"] += 1
    assert client.get(review).json()["photo_attempts"] == [entry["id"], exit_read["id"]]
    return visit, photo, paid, exit_read


def test_reconciliation_preserves_completed_visit_and_receipt(
    admin_client, database, monkeypatch
):
    client = admin_client
    visit, photo, paid, exit_read = completed_photos(client, monkeypatch)
    original = client.get(photo).json()
    assert original["direction"] == "exit" and original["images"]
    root = evidence.directory()
    with Session(database[0]) as db:
        key = db.scalar(
            select(CaptureEvidence.id).where(
                CaptureEvidence.attempt_id == UUID(exit_read["id"])
            )
        )
    file = root / f"{key.hex}.evidence"
    content = file.read_bytes()
    file.write_bytes(b"damaged")
    damaged = client.get(photo).json()
    assert "damaged" in damaged["missing_reason"] and damaged["images"] is None
    file.unlink()
    orphan = root / f"{uuid4().hex}.evidence"
    partial = root / f"{uuid4().hex}.part"
    unrelated = root / "other.evidence"
    for path in [orphan, partial, unrelated]:
        path.touch()
    with Session(database[0]) as db, db.begin():
        assert evidence.reconcile(db, remove_orphans=False) == (1, 2)
        assert orphan.exists() and partial.exists()
    with Session(database[0]) as db, db.begin():
        assert "missing" in db.get(CaptureEvidence, key).missing_reason
        assert evidence.reconcile(db, remove_orphans=True) == (1, 2)
        assert not orphan.exists() and not partial.exists() and unrelated.exists()
        assert db.get(ParkingVisit, UUID(visit)).state == "COMPLETED"
        assert (
            db.scalar(select(ParkingSettlement)).amount_rupiah
            == paid["receipt"]["amount_rupiah"]
        )
    file.write_bytes(content)
    with Session(database[0]) as db, db.begin():
        assert evidence.reconcile(db, remove_orphans=True) == (0, 0)
    assert client.get(photo).json() == original


def test_retry_commit_failure_keeps_previous_frame_and_reconciles_staged_file(
    admin_client, attempt, database, monkeypatch
):
    from sqlalchemy.exc import SQLAlchemyError

    capture, _ = attempt
    original = capture().json()["attempt"]["id"]
    root = evidence.directory()
    (file,) = root.iterdir()
    with monkeypatch.context() as patch:

        def unavailable(_):
            raise SQLAlchemyError("Commit failed")

        patch.setattr(Session, "commit", unavailable)
        assert capture(("D161A", "ACCEPT"), count=1, same=True).status_code == 503
    with Session(database[0]) as db, db.begin():
        assert evidence.reconcile(db, remove_orphans=True) == (0, 1)
    assert list(root.iterdir()) == [file]
    assert (
        admin_client.get(f"/api/reviews/attempt/{original}/images/{original}").json()[
            "frame"
        ]
        == 1
    )

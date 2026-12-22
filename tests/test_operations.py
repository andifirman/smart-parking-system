from concurrent.futures import ThreadPoolExecutor
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.plate_attempt import PlateAttempt
from apps.api.app.models.visit import ParkingVisit
from conftest import sign_in
from test_api import RESULT, FakeRecognition
from test_vehicles import make_operator

IMAGE = {"image": ("frame.jpg", b"frame", "image/jpeg")}


@pytest.fixture
def attempt(admin_client, monkeypatch):
    class Recognition:
        def analyze_bytes(self, _image):
            return self.result

    model = Recognition()
    monkeypatch.setattr(main, "get_anpr_service", lambda: model)
    url = f"/api/operations/{uuid4()}"

    def capture(*detections, count=0, same=False, direction="entry"):
        model.result = {
            **RESULT,
            "detection_count": len(detections),
            "detections": [
                {
                    **RESULT["detections"][0],
                    "index": i,
                    "plate_text": plate,
                    "status": status,
                }
                for i, (plate, status) in enumerate(detections)
            ],
        }
        return admin_client.post(
            url + "/capture",
            files=IMAGE,
            params={
                "direction": direction,
                "expected_reads": count,
                "same_vehicle": same,
            },
        )

    def review(plate=None, count=0, direction="entry", **extra):
        return admin_client.post(
            url + "/review",
            json={
                "decision": "verified" if plate is not None else "unverifiable",
                "plate": plate,
                "expected_reads": count,
                "direction": direction,
                **extra,
            },
        )

    return capture, review


def test_accept_and_correction_preserve_original_without_images_or_admission(
    attempt, database
):
    capture, review = attempt
    accepted = capture(("B123", "ACCEPT")).json()["attempt"]
    assert (accepted["plate"], accepted["source"], accepted["status"]) == (
        "B123",
        "ANPR",
        "READY",
    )
    assert capture(("B456", "ACCEPT"), count=1, same=True).status_code == 409
    corrected = review("b 124-a", count=1).json()
    assert corrected["source"] == "CORRECTED" and corrected["plate"] == "B124A"
    assert corrected["reads"] == accepted["reads"]
    assert review("B124A", count=1).json() == corrected
    assert review("B125", count=1).status_code == 409
    with Session(database[0]) as db:
        row = db.get(PlateAttempt, UUID(accepted["id"]))
        assert row.actor_id == database[1] and row.lane == "entry-1"
        assert row.reads[0][0]["plate_text"] == "B123"
        assert "base64" not in str(row.reads)
        assert db.scalar(select(ParkingVisit)) is None


def test_retry_limit_same_vehicle_and_stale_read_guard(attempt):
    capture, review = attempt
    assert capture().json()["attempt"]["status"] == "RETRY"
    assert capture(("A1", "ACCEPT"), count=1).status_code == 409
    assert capture(count=1, same=True, direction="exit").status_code == 409
    assert (
        capture(("A1", "REJECT"), count=1, same=True).json()["attempt"]["status"]
        == "RETRY"
    )
    assert review("B1", count=1).status_code == 409
    assert (
        capture(("A1", "REVIEW"), count=2, same=True).json()["attempt"]["status"]
        == "REVIEW"
    )
    assert capture(count=3, same=True).status_code == 422
    assert review("A1", count=3).json()["status"] == "VERIFIED"


@pytest.mark.parametrize(
    "first,second,status",
    [
        ([], [("B1", "ACCEPT")], "READY"),
        ([("B1", "REVIEW")], [("B2", "ACCEPT")], "REVIEW"),
        ([], [("B2", "ACCEPT"), ("B3", "ACCEPT")], "REVIEW"),
        ([], [("INVALID", "ACCEPT")], "RETRY"),
    ],
)
def test_ambiguous_reads_cannot_advance_automatically(attempt, first, second, status):
    capture, _ = attempt
    capture(*first)
    result = capture(*second, count=1, same=True).json()["attempt"]
    assert result["status"] == status
    assert (result["plate"] is not None) == (status == "READY")


@pytest.mark.parametrize("direction,status", [("entry", "DENIED"), ("exit", "HELD")])
def test_unverifiable_is_final(attempt, direction, status):
    _, review = attempt
    assert review(direction=direction).json()["status"] == status
    assert review("B1", direction=direction).status_code == 409


def test_manual_plate_requires_verification_and_cannot_spoof_anpr(
    attempt, admin_client, database
):
    _, review = attempt
    assert review(decision="verified").status_code == 422
    assert review("B!123").status_code == 422
    assert review("B1", source="ANPR").status_code == 422
    assert review("B1", decision="unverifiable").status_code == 422
    make_operator(database)
    sign_in(admin_client, "operator@example.com")
    result = review("b-12 aa").json()
    assert result["source"] == "MANUAL" and result["plate"] == "B12AA"
    sign_in(admin_client)
    assert review("B12AA").status_code == 409


def test_competing_reviews_have_one_winner(attempt):
    _, review = attempt
    with ThreadPoolExecutor(2) as pool:
        responses = list(pool.map(review, ["A1", "A2"]))
    assert sorted(response.status_code for response in responses) == [200, 409]


def test_auth_csrf_and_diagnostic_isolation(anonymous, database, monkeypatch):
    url = f"/api/operations/{uuid4()}/capture?direction=entry&expected_reads=0"
    assert anonymous.post(url, files=IMAGE).status_code == 401
    sign_in(anonymous)
    monkeypatch.setattr(main, "get_anpr_service", lambda: None)
    assert (
        anonymous.post(url, files=IMAGE, headers={"X-CSRF-Token": "wrong"}).status_code
        == 403
    )

    monkeypatch.setattr(main, "get_anpr_service", FakeRecognition)
    assert anonymous.post("/api/anpr", files=IMAGE).status_code == 200
    with Session(database[0]) as db:
        assert db.scalar(select(PlateAttempt)) is None


def test_session_revoked_during_inference_does_not_save_results(
    admin_client, database, monkeypatch
):
    from apps.api.app.services.auth_service import revoke_sessions

    class ExpiringRecognition(FakeRecognition):
        def analyze_bytes(self, content):
            with Session(database[0]) as db, db.begin():
                revoke_sessions(db, database[1])
            return super().analyze_bytes(content)

    monkeypatch.setattr(main, "get_anpr_service", ExpiringRecognition)
    url = f"/api/operations/{uuid4()}/capture?direction=entry&expected_reads=0"
    assert admin_client.post(url, files=IMAGE).status_code == 401
    with Session(database[0]) as db:
        assert db.scalar(select(PlateAttempt)) is None


def test_downgrade_preserves_reviews(attempt):
    from alembic import command
    from alembic.config import Config
    from sqlalchemy.exc import DBAPIError

    _, review = attempt
    saved = review("B123").json()
    with pytest.raises(DBAPIError, match="Cannot drop plate review history"):
        command.downgrade(Config("alembic.ini"), "649967aceb26")
    assert review("B123").json() == saved

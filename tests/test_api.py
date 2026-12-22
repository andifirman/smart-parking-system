import asyncio
import re
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
from threading import Event
from time import sleep

import httpx
import pytest
from fastapi.testclient import TestClient

from apps.api.app import main
from apps.api.app.services.sensor_service import SensorService
from conftest import sign_in


RESULT = {
    "detections": [{
        "index": 1, "plate_text": "B1497LK", "status": "ACCEPT",
        "detection_confidence": 0.95, "ocr_confidence": 0.96,
        "ocr_latency_ms": 12.5, "ocr_variant": "original",
        "geometry_method": "bounding_box", "ocr_candidates": [],
        "bounding_box": [1, 2, 30, 20], "crop_image_base64": "AA==",
    }],
    "detection_count": 1, "processing_ms": 25.0,
    "image_width": 100, "image_height": 100,
    "annotated_image_base64": "AA==",
    "devices": {"detector": "cpu", "recognizer": "cpu"},
}


class FakeRecognition:
    devices = RESULT["devices"]

    def analyze_bytes(self, _content):
        return RESULT


@pytest.fixture
def client(monkeypatch, database):
    sensor = SensorService(port=None)
    monkeypatch.setattr(main, "get_sensor_service", lambda: sensor)
    monkeypatch.setattr(main, "get_anpr_service", FakeRecognition)
    monkeypatch.setenv("APP_ENV", "development")
    with TestClient(main.app, headers={"Origin": "http://testserver"}) as connection:
        sign_in(connection)
        yield connection


def test_api_returns_typed_recognition_and_health(client):
    response = client.post("/api/anpr", files={"image": ("car.jpg", b"sample", "image/jpeg")})
    assert response.status_code == 200
    assert response.json() == RESULT
    assert client.get("/health").json()["models_loaded"] is True
    schema = main.app.openapi()
    assert schema["paths"]["/api/anpr"]["post"]["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith("AnprResult")


@pytest.mark.parametrize("content,mime,status", [
    (b"sample", "text/plain", 415),
    (b"", "image/jpeg", 400),
    (b"x" * (main.MAX_UPLOAD_BYTES + 1), "image/png", 413),
])
def test_api_validates_uploads_before_inference(client, monkeypatch, content, mime, status):
    def unexpected():
        pytest.fail("Invalid upload reached the model loader")
    monkeypatch.setattr(main, "get_anpr_service", unexpected)
    assert client.post("/api/anpr", files={"image": ("car", content, mime)}).status_code == status


def test_api_requires_image_field(client):
    assert client.post("/api/anpr").status_code == 422


@pytest.mark.parametrize("failure,status", [
    (FileNotFoundError("Detector missing"), 503),
    (ValueError("The uploaded file is not a readable image."), 400),
])
def test_api_preserves_recognition_errors(client, monkeypatch, failure, status):
    def unavailable():
        raise failure
    monkeypatch.setattr(main, "get_anpr_service", unavailable)
    response = client.post("/api/anpr", files={"image": ("car.jpg", b"invalid", "image/jpeg")})
    assert response.status_code == status
    assert response.json()["detail"] == str(failure)
    assert client.get("/health").json() == {"status": "degraded", "models_loaded": False, "detail": str(failure)}


def test_simulation_only_works_in_development(client, monkeypatch):
    assert client.get("/api/sensor/status").json()["event_id"] == 0
    assert client.post("/api/sensor/simulate").json()["event_id"] == 1
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("APP_ORIGIN", "https://testserver")
    client.headers["Origin"] = "https://testserver"
    assert client.post("/api/sensor/simulate").status_code == 404
    assert client.get("/api/sensor/status").json()["event_id"] == 1


def test_frontend_can_be_missing_without_breaking_api(client, monkeypatch, tmp_path):
    monkeypatch.setattr(main, "WEB_ROOT", tmp_path)
    assert client.get("/").status_code == 503
    assert client.get("/api/sensor/status").status_code == 200
    assert client.get("/api/unknown").status_code == 404
    (tmp_path / "index.html").write_text("<!doctype html><title>Inspection</title>")
    assert "<title>Inspection</title>" in client.get("/").text


def test_model_initialization_is_serialized(monkeypatch):
    calls = []
    instance = object()

    @lru_cache(maxsize=1)
    def load():
        calls.append(True)
        sleep(0.03)
        return instance

    monkeypatch.setattr(main, "_load_anpr_service", load)
    with ThreadPoolExecutor(max_workers=4) as pool:
        services = list(pool.map(lambda _: main.get_anpr_service(), range(4)))
    assert len(calls) == 1
    assert all(service is instance for service in services)


def test_sensor_remains_responsive_during_inference(monkeypatch, database):
    started, release = Event(), Event()

    class SlowRecognition(FakeRecognition):
        def analyze_bytes(self, content):
            started.set()
            assert release.wait(timeout=5)
            return super().analyze_bytes(content)

    monkeypatch.setattr(main, "get_anpr_service", SlowRecognition)
    monkeypatch.setattr(main, "get_sensor_service", lambda: SensorService(port=None))

    async def scenario():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app), base_url="http://testserver", headers={"Origin": "http://testserver"}) as connection:
            login = await connection.post("/api/auth/login", json={"email": "admin@example.com", "password": "correct horse battery staple"})
            connection.headers["X-CSRF-Token"] = login.json()["csrf_token"]
            recognition = asyncio.create_task(connection.post("/api/anpr", files={"image": ("car.jpg", b"sample", "image/jpeg")}))
            try:
                assert await asyncio.to_thread(started.wait, 3)
                response = await asyncio.wait_for(connection.get("/api/sensor/status"), timeout=1)
                assert response.status_code == 200
                assert not recognition.done()
            finally:
                release.set()
                assert (await recognition).status_code == 200

    asyncio.run(scenario())


def test_production_build_is_served_when_available(client):
    built_index = Path(__file__).resolve().parents[1] / "apps/web/dist/index.html"
    if not built_index.is_file():
        pytest.skip("Run npm run build to exercise production frontend serving")
    for path in ["/login", "/invite", "/reset-password", "/account", "/users", "/operations"]:
        assert client.get(path).status_code == 200
    response = client.get("/")
    assert response.status_code == 200
    assert '<div id="root"></div>' in response.text
    assets = re.findall(r'(?:src|href)="(/assets/[^"]+)"', response.text)
    assert assets
    for asset in assets:
        assert client.get(asset).status_code == 200

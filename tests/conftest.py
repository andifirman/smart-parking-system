"""API tests use isolated schemas in TEST_DATABASE_URL, never application tables."""

import os
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.db.session import account_write_lock, engine_for
from apps.api.app.services.auth_service import bootstrap_admin
from apps.api.app.services.sensor_service import SensorService

PASSWORD = "correct horse battery staple"


@pytest.fixture(scope="session")
def test_database_url():
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set TEST_DATABASE_URL to run PostgreSQL API integration tests.")
    parsed = make_url(url).set(drivername="postgresql+psycopg")
    schema = "parking_test_" + uuid4().hex
    engine = create_engine(parsed)
    with engine.begin() as connection:
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    isolated = parsed.update_query_dict(
        {"options": f"-csearch_path={schema}"}
    ).render_as_string(hide_password=False)
    try:
        yield isolated
    finally:
        for cached in [engine_for(isolated)]:
            cached.dispose()
        with engine.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        engine.dispose()


@pytest.fixture
def database(monkeypatch, test_database_url, tmp_path):
    monkeypatch.setenv("EVIDENCE_DIR", str(tmp_path / "evidence"))
    monkeypatch.setenv("DATABASE_URL", test_database_url)
    monkeypatch.setenv("APP_ORIGIN", "http://testserver")
    monkeypatch.setenv("APP_ENV", "development")
    command.upgrade(Config("alembic.ini"), "head")
    engine = engine_for(test_database_url)
    with engine.begin() as connection:
        connection.execute(
            text(
                "TRUNCATE password_resets, invitations, auth_sessions, auth_throttles, users CASCADE"
            )
        )
    with Session(engine) as db:
        account_write_lock(db)
        admin = bootstrap_admin(db, "admin@example.com", "Admin", PASSWORD)
        db.commit()
        admin_id = admin.id
    return engine, admin_id


def sign_in(client, email="admin@example.com", password=PASSWORD):
    response = client.post(
        "/api/auth/login", json={"email": email, "password": password}
    )
    assert response.status_code == 200, response.text
    client.headers["X-CSRF-Token"] = response.json()["csrf_token"]
    return response.json()


@pytest.fixture
def anonymous(database, monkeypatch):
    sensor = SensorService(port=None)
    monkeypatch.setattr(main, "get_sensor_service", lambda: sensor)
    with TestClient(main.app, headers={"Origin": "http://testserver"}) as client:
        yield client


@pytest.fixture
def admin_client(anonymous):
    sign_in(anonymous)
    return anonymous

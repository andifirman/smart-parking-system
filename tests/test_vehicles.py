from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.auth import User
from apps.api.app.models.vehicle import Vehicle, VehicleChange
from conftest import sign_in


def register(client, plate="B 1497-LK", customer_name=None):
    return client.post(
        "/api/vehicles", json={"plate": plate, "customer_name": customer_name}
    )


def make_operator(database):
    with Session(database[0]) as db:
        admin = db.get(User, database[1])
        db.add(
            User(
                email="operator@example.com",
                display_name="Operator",
                role="operator",
                active=True,
                password_hash=admin.password_hash,
            )
        )
        db.commit()


def test_vehicle_registration_normalizes_and_persists_audit(admin_client, database):
    response = register(admin_client, customer_name="  Ayu  ")
    assert response.status_code == 201
    vehicle = response.json()
    assert vehicle["plate"] == "B1497LK"
    assert vehicle["customer_name"] == "Ayu"
    assert vehicle["version"] == 1
    assert vehicle["created_by"] == str(database[1])
    assert admin_client.get(f"/api/vehicles/{vehicle['id']}").json() == vehicle
    history = admin_client.get(f"/api/vehicles/{vehicle['id']}/changes").json()
    assert history["total"] == 1
    change = history["items"][0]
    assert change["action"] == "registered" and change["actor_name"] == "Admin"
    assert change["old_plate"] is None and change["new_plate"] == "B1497LK"
    assert change["new_customer_name"] == "Ayu"
    assert "password_hash" not in str(history)


def test_regular_vehicle_can_have_no_customer_name(admin_client):
    response = register(admin_client, customer_name="   ")
    assert response.status_code == 201
    assert response.json()["customer_name"] is None


@pytest.mark.parametrize(
    "plate",
    ["", "   ", "ABC", "123456", "B 12345 AB", "B@123AB", "ß123AB", "A" * 33, None],
)
def test_invalid_plate_is_rejected(admin_client, plate):
    assert register(admin_client, plate).status_code == 422
    assert admin_client.get("/api/vehicles").json()["total"] == 0


def test_vehicle_fields_reject_control_characters_and_unknown_fields(admin_client):
    assert register(admin_client, customer_name="Ayu\x00").status_code == 422
    assert register(admin_client, customer_name="x" * 101).status_code == 422
    assert (
        admin_client.post(
            "/api/vehicles", json={"plate": "B123AA", "membership": "free"}
        ).status_code
        == 422
    )


def test_duplicate_normalized_plate_returns_conflict(admin_client, database):
    assert register(admin_client).status_code == 201
    assert register(admin_client, "b1497lk").status_code == 409
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(Vehicle)) == 1
        assert db.scalar(select(func.count()).select_from(VehicleChange)) == 1


def test_vehicle_search_pagination_and_literal_wildcards(admin_client):
    register(admin_client, "B123AA", "Ayu")
    register(admin_client, "D234BB", "Budi")
    register(admin_client, "F345CC")
    assert (
        admin_client.get("/api/vehicles", params={"q": "b 123 aa"}).json()["items"][0][
            "customer_name"
        ]
        == "Ayu"
    )
    assert admin_client.get("/api/vehicles", params={"q": "buDI"}).json()["total"] == 1
    assert admin_client.get("/api/vehicles", params={"q": "%"}).json()["total"] == 0
    first = admin_client.get("/api/vehicles", params={"limit": 2}).json()
    last = admin_client.get("/api/vehicles", params={"limit": 2, "offset": 2}).json()
    assert first["total"] == last["total"] == 3
    assert len(first["items"]) == 2 and len(last["items"]) == 1
    assert not {v["id"] for v in first["items"]}.intersection(
        v["id"] for v in last["items"]
    )
    for params in [{"limit": 101}, {"offset": -1}, {"q": "x" * 101}]:
        assert admin_client.get("/api/vehicles", params=params).status_code == 422


def test_admin_plate_correction_retains_stable_id_and_complete_history(admin_client):
    vehicle = register(admin_client, customer_name="Ayu").json()
    url = f"/api/vehicles/{vehicle['id']}"
    assert (
        admin_client.patch(
            url, json={"plate": "B1498LK", "expected_version": 1}
        ).status_code
        == 400
    )
    corrected = admin_client.patch(
        url,
        json={
            "plate": "B 1498 LK",
            "expected_version": 1,
            "reason": "Corrected registration typo",
        },
    ).json()
    assert corrected["id"] == vehicle["id"] and corrected["version"] == 2
    assert corrected["plate"] == "B1498LK" and corrected["customer_name"] == "Ayu"
    updated = admin_client.patch(
        url, json={"customer_name": "Ayu Putri", "expected_version": 2}
    ).json()
    assert updated["version"] == 3
    history = admin_client.get(url + "/changes").json()
    correction = next(c for c in history["items"] if c["reason"])
    assert correction["old_plate"] == "B1497LK" and correction["new_plate"] == "B1498LK"
    assert correction["reason"] == "Corrected registration typo"
    original = next(c for c in history["items"] if c["action"] == "registered")
    assert original["new_plate"] == "B1497LK" and original["new_customer_name"] == "Ayu"
    assert history["total"] == 3
    assert admin_client.get(url + "/changes", params={"limit": 2, "offset": 2}).json()[
        "items"
    ] == [original]


def test_stale_updates_duplicates_null_plates_and_noops(admin_client):
    one = register(admin_client).json()
    register(admin_client, "D123AA")
    url = f"/api/vehicles/{one['id']}"
    assert (
        admin_client.patch(url, json={"plate": None, "expected_version": 1}).status_code
        == 422
    )
    assert admin_client.patch(url, json={"expected_version": 1}).status_code == 422
    assert (
        admin_client.patch(
            url, json={"customer_name": "Ayu", "expected_version": True}
        ).status_code
        == 422
    )
    assert (
        admin_client.patch(
            url, json={"plate": "D123AA", "expected_version": 1, "reason": "typo"}
        ).status_code
        == 409
    )
    assert (
        admin_client.patch(
            url, json={"customer_name": "Ayu", "expected_version": 1}
        ).status_code
        == 200
    )
    assert (
        admin_client.patch(
            url, json={"customer_name": "Budi", "expected_version": 1}
        ).status_code
        == 409
    )
    noop = admin_client.patch(url, json={"customer_name": "Ayu", "expected_version": 2})
    assert noop.status_code == 200 and noop.json()["version"] == 2
    assert admin_client.get(url + "/changes").json()["total"] == 2


def test_operator_can_register_and_edit_name_but_not_correct_plate(
    admin_client, database
):
    make_operator(database)
    sign_in(admin_client, "operator@example.com")
    vehicle = register(admin_client, customer_name="Ayu").json()
    url = f"/api/vehicles/{vehicle['id']}"
    assert admin_client.get("/api/vehicles").status_code == 200
    assert (
        admin_client.patch(
            url, json={"plate": "B123AA", "expected_version": 1, "reason": "typo"}
        ).status_code
        == 403
    )
    edited = admin_client.patch(
        url, json={"customer_name": "Ayu Putri", "expected_version": 1}
    )
    assert edited.status_code == 200
    assert (
        admin_client.get(url + "/changes").json()["items"][0]["actor_name"]
        == "Operator"
    )


def test_vehicle_endpoints_require_auth_csrf_and_do_not_allow_deletion(
    anonymous, admin_client
):
    # This fixture shares the same client, so explicitly remove its session first.
    admin_client.cookies.clear()
    for path in [
        "/api/vehicles",
        f"/api/vehicles/{uuid4()}",
        f"/api/vehicles/{uuid4()}/changes",
    ]:
        assert anonymous.get(path).status_code == 401
    assert register(anonymous).status_code == 401
    sign_in(admin_client)
    vehicle = register(admin_client).json()
    del admin_client.headers["X-CSRF-Token"]
    assert register(admin_client, "D123AA").status_code == 403
    assert admin_client.delete(f"/api/vehicles/{vehicle['id']}").status_code == 405
    assert admin_client.get(f"/api/vehicles/{uuid4()}").status_code == 404


def test_concurrent_registration_has_one_record_and_one_audit_event(
    admin_client, database
):
    def attempt(_):
        with TestClient(
            main.app, headers={"Origin": "http://testserver"}
        ) as connection:
            sign_in(connection)
            return register(connection).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, range(2))) == [201, 409]
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(Vehicle)) == 1
        assert db.scalar(select(func.count()).select_from(VehicleChange)) == 1


def test_vehicle_migration_is_additive_and_reversible(database):
    config = Config("alembic.ini")
    command.check(config)
    command.downgrade(config, "e004c033d153")
    assert "users" in inspect(database[0]).get_table_names()
    assert "vehicles" not in inspect(database[0]).get_table_names()
    command.upgrade(config, "head")
    with Session(database[0]) as db:
        assert db.get(User, database[1])
        assert db.scalar(select(func.count()).select_from(Vehicle)) == 0


def test_concurrent_edits_keep_one_update_and_reject_the_stale_writer(admin_client):
    vehicle = register(admin_client).json()
    url = f"/api/vehicles/{vehicle['id']}"

    def attempt(name):
        with TestClient(main.app, headers={"Origin": "http://testserver"}) as client:
            sign_in(client)
            return client.patch(
                url, json={"customer_name": name, "expected_version": 1}
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, ["Ayu", "Budi"])) == [200, 409]
    saved = admin_client.get(url).json()
    assert saved["version"] == 2 and saved["customer_name"] in {"Ayu", "Budi"}
    assert admin_client.get(url + "/changes").json()["total"] == 2

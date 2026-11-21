from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.auth import User
from apps.api.app.models.pricing import ParkingRate, ParkingRateChange
from apps.api.app.schemas.pricing import ParkingRateTerms
from apps.api.app.services.pricing_service import calculate_parking_charge
from conftest import sign_in


def rate_body(**overrides):
    return {
        "name": "Regular",
        "pricing_type": "duration",
        "amount_rupiah": 5000,
        "duration_value": 6,
        "duration_unit": "hours",
        **overrides,
    }


def create_rate(client, **overrides):
    result = client.post("/api/pricing", json=rate_body(**overrides))
    assert result.status_code == 201, result.text
    return result.json()


def select_default(client, rate, previous=None):
    return client.put(
        "/api/pricing/default",
        json={
            "rate_id": rate["id"],
            "expected_version": rate["version"],
            "expected_default_id": previous,
        },
    )


@pytest.mark.parametrize(
    "elapsed,amount",
    [
        (timedelta(), 5000),
        (timedelta(hours=5), 5000),
        (timedelta(hours=6), 5000),
        (timedelta(hours=6, microseconds=1), 10000),
        (timedelta(hours=7), 10000),
        (timedelta(hours=12), 10000),
        (timedelta(hours=12, microseconds=1), 15000),
        (timedelta(days=400), 8000000),
    ],
)
def test_started_blocks_and_exact_boundaries(elapsed, amount):
    terms = ParkingRateTerms.model_validate(
        {k: v for k, v in rate_body().items() if k != "name"}
    )
    assert calculate_parking_charge(terms, elapsed) == amount


def test_arbitrary_minutes_flat_zero_and_negative_duration():
    terms = ParkingRateTerms(
        pricing_type="duration",
        amount_rupiah=1001,
        duration_value=17,
        duration_unit="minutes",
    )
    assert calculate_parking_charge(terms, timedelta(minutes=17)) == 1001
    assert (
        calculate_parking_charge(terms, timedelta(minutes=17, microseconds=1)) == 2002
    )
    flat = ParkingRateTerms(pricing_type="flat", amount_rupiah=12345)
    assert calculate_parking_charge(flat, timedelta()) == 12345
    assert calculate_parking_charge(flat, timedelta(days=400)) == 12345
    assert (
        calculate_parking_charge(
            ParkingRateTerms(pricing_type="flat", amount_rupiah=0), timedelta(days=1)
        )
        == 0
    )
    with pytest.raises(ValueError, match="negative"):
        calculate_parking_charge(terms, timedelta(microseconds=-1))
    with pytest.raises(ValueError, match="negative"):
        calculate_parking_charge(flat, timedelta(seconds=-1))


def test_no_default_is_explicit_and_creating_a_rule_does_not_select_it(admin_client):
    assert admin_client.get("/api/pricing").json() == {
        "items": [],
        "default_rate": None,
        "total": 0,
        "offset": 0,
        "limit": 25,
    }
    assert admin_client.get("/api/pricing/default").status_code == 409
    rate = create_rate(admin_client, name="  Regular  ")
    assert rate["name"] == "Regular" and not rate["is_default"]
    assert admin_client.get("/api/pricing/default").status_code == 409
    assert select_default(admin_client, rate).status_code == 200
    assert admin_client.get("/api/pricing/default").json()["id"] == rate["id"]


@pytest.mark.parametrize(
    "invalid",
    [
        {"amount_rupiah": -1},
        {"amount_rupiah": 5000.5},
        {"amount_rupiah": True},
        {"amount_rupiah": "5000"},
        {"amount_rupiah": 2147483648},
        {"duration_value": 0},
        {"duration_value": -1},
        {"duration_value": 1.5},
        {"duration_value": True},
        {"duration_value": None},
        {"duration_unit": None},
        {"duration_unit": "days"},
        {"pricing_type": "hourly"},
        {"pricing_type": "flat"},
        {"name": "   "},
        {"name": "x" * 101},
        {"name": "Bad\x00Name"},
        {"tenant_id": "anything"},
    ],
)
def test_invalid_pricing_is_rejected_without_audit_or_configuration(
    admin_client, database, invalid
):
    assert (
        admin_client.post("/api/pricing", json=rate_body(**invalid)).status_code == 422
    )
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(ParkingRate)) == 0
        assert db.scalar(select(func.count()).select_from(ParkingRateChange)) == 0


def test_editing_default_preserves_prior_terms_and_actor(admin_client):
    rate = create_rate(admin_client)
    assert select_default(admin_client, rate).status_code == 200
    snapshot = ParkingRateTerms.model_validate(
        {
            k: rate[k]
            for k in [
                "pricing_type",
                "amount_rupiah",
                "duration_value",
                "duration_unit",
            ]
        }
    )
    updated = admin_client.put(
        f"/api/pricing/{rate['id']}",
        json=rate_body(
            amount_rupiah=7000,
            duration_value=35,
            duration_unit="minutes",
            expected_version=1,
        ),
    )
    assert updated.status_code == 200
    assert updated.json()["version"] == 2 and updated.json()["is_default"]
    assert admin_client.get("/api/pricing/default").json()["amount_rupiah"] == 7000
    assert calculate_parking_charge(snapshot, timedelta(hours=7)) == 10000
    history = admin_client.get(f"/api/pricing/{rate['id']}/changes").json()
    assert history["total"] == 3
    assert {c["actor_name"] for c in history["items"]} == {"Admin"}
    original = next(c for c in history["items"] if c["action"] == "created")
    assert original["amount_rupiah"] == 5000 and original["duration_value"] == 6
    change = next(c for c in history["items"] if c["action"] == "updated")
    assert change["amount_rupiah"] == 7000 and change["version"] == 2
    assert admin_client.delete(f"/api/pricing/{rate['id']}").status_code == 405
    assert (
        admin_client.put(f"/api/pricing/{rate['id']}/changes", json={}).status_code
        == 405
    )


def test_flat_switch_noop_stale_edits_and_stale_default_selection(admin_client):
    rate = create_rate(admin_client)
    url = f"/api/pricing/{rate['id']}"
    assert (
        admin_client.put(url, json=rate_body(expected_version=1)).json()["version"] == 1
    )
    changed = admin_client.put(
        url,
        json=rate_body(
            pricing_type="flat",
            amount_rupiah=10000,
            duration_value=None,
            duration_unit=None,
            expected_version=1,
        ),
    ).json()
    assert changed["version"] == 2 and changed["duration_unit"] is None
    assert admin_client.put(url, json=rate_body(expected_version=1)).status_code == 409
    assert select_default(admin_client, rate).status_code == 409
    assert select_default(admin_client, changed).status_code == 200
    second = create_rate(admin_client, name="Alternative", duration_value=11)
    assert select_default(admin_client, second).status_code == 409
    assert select_default(admin_client, second, rate["id"]).status_code == 200
    assert select_default(admin_client, second, second["id"]).status_code == 200
    history = admin_client.get(f"/api/pricing/{second['id']}/changes").json()
    assert history["total"] == 2
    selected = next(c for c in history["items"] if c["action"] == "default_selected")
    assert selected["previous_default_id"] == rate["id"]


def test_pricing_permissions_origin_and_csrf(admin_client, database):
    rate = create_rate(admin_client)
    select_default(admin_client, rate)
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
    sign_in(admin_client, "operator@example.com")
    assert admin_client.get("/api/pricing/default").status_code == 200
    assert admin_client.get("/api/pricing").status_code == 403
    assert admin_client.get(f"/api/pricing/{rate['id']}/changes").status_code == 403
    assert admin_client.post("/api/pricing", json=rate_body()).status_code == 403
    assert (
        admin_client.put(
            f"/api/pricing/{rate['id']}", json=rate_body(expected_version=1)
        ).status_code
        == 403
    )
    assert select_default(admin_client, rate, rate["id"]).status_code == 403
    sign_in(admin_client)
    assert (
        admin_client.post(
            "/api/pricing",
            json=rate_body(),
            headers={"Origin": "https://untrusted.example"},
        ).status_code
        == 403
    )
    del admin_client.headers["X-CSRF-Token"]
    assert admin_client.post("/api/pricing", json=rate_body()).status_code == 403
    admin_client.cookies.clear()
    assert admin_client.get("/api/pricing").status_code == 401
    assert admin_client.get("/api/pricing/default").status_code == 401
    assert admin_client.post("/api/pricing", json=rate_body()).status_code == 401


def test_pricing_pagination_missing_rules_and_version_validation(admin_client):
    rates = [
        create_rate(admin_client, name=f"Rate {i}", duration_value=i + 1)
        for i in range(3)
    ]
    select_default(admin_client, rates[0])
    first = admin_client.get("/api/pricing?limit=2").json()
    last = admin_client.get("/api/pricing?limit=2&offset=2").json()
    assert len(first["items"]) == 2 and len(last["items"]) == 1
    assert first["total"] == last["total"] == 3
    assert first["default_rate"]["id"] == rates[0]["id"]
    assert not {r["id"] for r in first["items"]}.intersection(
        r["id"] for r in last["items"]
    )
    url = f"/api/pricing/{rates[0]['id']}/changes"
    assert admin_client.get(url + "?limit=1&offset=1").json()["total"] == 2
    for path in ["/api/pricing?limit=101", url + "?offset=-1"]:
        assert admin_client.get(path).status_code == 422
    assert admin_client.get(f"/api/pricing/{uuid4()}/changes").status_code == 404
    assert (
        admin_client.put(
            f"/api/pricing/{uuid4()}", json=rate_body(expected_version=1)
        ).status_code
        == 404
    )
    assert (
        admin_client.put(
            f"/api/pricing/{rates[0]['id']}", json=rate_body(expected_version=True)
        ).status_code
        == 422
    )


def test_concurrent_default_selection_and_database_uniqueness(admin_client, database):
    rates = [create_rate(admin_client, name=name) for name in ["First", "Second"]]

    def attempt(rate):
        with TestClient(main.app, headers={"Origin": "http://testserver"}) as client:
            sign_in(client)
            return select_default(client, rate).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, rates)) == [200, 409]
    with Session(database[0]) as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(ParkingRate)
                .where(ParkingRate.is_default.is_(True))
            )
            == 1
        )
        loser = db.scalar(select(ParkingRate).where(ParkingRate.is_default.is_(False)))
        loser.is_default = True
        with pytest.raises(IntegrityError):
            db.commit()


def test_concurrent_pricing_edits_preserve_one_winner_and_original_terms(admin_client):
    rate = create_rate(admin_client)

    def attempt(amount):
        with TestClient(main.app, headers={"Origin": "http://testserver"}) as client:
            sign_in(client)
            return client.put(
                f"/api/pricing/{rate['id']}",
                json=rate_body(amount_rupiah=amount, expected_version=1),
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, [10000, 20000])) == [200, 409]
    history = admin_client.get(f"/api/pricing/{rate['id']}/changes").json()
    assert history["total"] == 2
    assert sorted(c["version"] for c in history["items"]) == [1, 2]


def test_pricing_migration_preserves_existing_users_and_vehicles(
    admin_client, database
):
    vehicle = admin_client.post("/api/vehicles", json={"plate": "B123AA"}).json()
    config = Config("alembic.ini")
    command.check(config)
    command.downgrade(config, "336fb7ec53cc")
    assert "parking_rates" not in inspect(database[0]).get_table_names()
    command.upgrade(config, "head")
    assert admin_client.get(f"/api/vehicles/{vehicle['id']}").status_code == 200
    assert admin_client.get("/api/pricing").json()["total"] == 0

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.auth import User
from apps.api.app.models.membership_config import (
    MembershipConfiguration,
    MembershipConfigurationChange,
)
from apps.api.app.schemas.membership_config import (
    MembershipBenefit,
    MembershipConfigurationInput,
)
from apps.api.app.schemas.pricing import ParkingRateTerms
from apps.api.app.services.membership_config_service import apply_membership_benefit
from apps.api.app.services.pricing_service import calculate_parking_charge
from conftest import sign_in

URL = "/api/pricing/membership"


def configuration(**overrides):
    return {
        "fee_rupiah": 100000,
        "validity_days": 45,
        "benefit_type": "free",
        "benefit_value": None,
        "expected_version": 0,
        **overrides,
    }


@pytest.mark.parametrize(
    "kind,value,regular,payable",
    [
        ("free", None, 10001, 0),
        ("free", None, 0, 0),
        ("fixed", 5000, 10001, 5001),
        ("fixed", 5000, 2000, 0),
        ("fixed", 5000, 5000, 0),
        ("fixed", 0, 10001, 10001),
        ("percentage", 10, 10001, 9001),
        ("percentage", 10, 10000, 9000),
        ("percentage", 0, 10001, 10001),
        ("percentage", 100, 10001, 0),
        ("percentage", 99, 1, 1),
        ("percentage", 50, 0, 0),
        ("percentage", 10, 9007199254740991, 8106479329266892),
    ],
)
def test_benefits_floor_and_round_the_final_whole_rupiah(kind, value, regular, payable):
    benefit = MembershipBenefit(benefit_type=kind, benefit_value=value)
    assert apply_membership_benefit(regular, benefit) == payable


def test_discount_is_applied_once_to_the_visit_total_and_invalid_money_is_rejected():
    regular = calculate_parking_charge(
        ParkingRateTerms(
            pricing_type="duration",
            amount_rupiah=5000,
            duration_value=6,
            duration_unit="hours",
        ),
        timedelta(hours=7),
    )
    assert regular == 10000
    benefit = MembershipBenefit(benefit_type="fixed", benefit_value=5000)
    assert apply_membership_benefit(regular, benefit) == 5000
    for invalid in [-1, 0.5, True]:
        with pytest.raises(ValueError, match="whole rupiah"):
            apply_membership_benefit(invalid, benefit)


def test_unconfigured_settings_and_history_are_explicit(admin_client):
    assert admin_client.get(URL).json() == {"configuration": None}
    assert admin_client.get(URL + "/changes").json() == {
        "items": [],
        "total": 0,
        "offset": 0,
        "limit": 25,
    }
    response = admin_client.put(URL, json=configuration())
    assert response.status_code == 200, response.text
    assert response.json()["version"] == 1
    assert admin_client.get(URL).json()["configuration"] == response.json()


@pytest.mark.parametrize(
    "invalid",
    [
        {"fee_rupiah": -1},
        {"fee_rupiah": 1.5},
        {"fee_rupiah": True},
        {"fee_rupiah": "1000"},
        {"fee_rupiah": 2147483648},
        {"validity_days": 0},
        {"validity_days": -1},
        {"validity_days": 1.5},
        {"validity_days": True},
        {"validity_days": 2147483648},
        {"benefit_type": "package"},
        {"benefit_value": 0},
        {"benefit_type": "fixed"},
        {"benefit_type": "fixed", "benefit_value": -1},
        {"benefit_type": "fixed", "benefit_value": 1.5},
        {"benefit_type": "percentage", "benefit_value": 101},
        {"benefit_type": "percentage", "benefit_value": 10.5},
        {"benefit_type": "percentage", "benefit_value": True},
        {"expected_version": True},
        {"expected_version": -1},
        {"vehicle_id": "anything"},
        {"package": "monthly"},
    ],
)
def test_invalid_configuration_cannot_create_settings_or_history(
    admin_client, database, invalid
):
    assert admin_client.put(URL, json=configuration(**invalid)).status_code == 422
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(MembershipConfiguration)) == 0
        assert (
            db.scalar(select(func.count()).select_from(MembershipConfigurationChange))
            == 0
        )


def test_changes_retain_original_fee_days_benefit_and_actor(admin_client, database):
    first = admin_client.put(
        URL, json=configuration(benefit_type="percentage", benefit_value=10)
    ).json()
    saved_terms = MembershipConfigurationInput.model_validate(
        {
            key: first[key]
            for key in ["fee_rupiah", "validity_days", "benefit_type", "benefit_value"]
        }
    )
    changed = admin_client.put(
        URL,
        json=configuration(
            fee_rupiah=200000,
            validity_days=17,
            benefit_type="fixed",
            benefit_value=5000,
            expected_version=1,
        ),
    )
    assert changed.status_code == 200
    assert changed.json()["version"] == 2
    history = admin_client.get(URL + "/changes").json()
    assert [item["version"] for item in history["items"]] == [2, 1]
    original = history["items"][1]
    assert original["fee_rupiah"] == 100000 and original["validity_days"] == 45
    assert original["benefit_type"] == "percentage" and original["benefit_value"] == 10
    assert (
        original["actor_id"] == str(database[1]) and original["actor_name"] == "Admin"
    )
    assert original["created_at"]
    assert saved_terms.fee_rupiah == 100000 and saved_terms.validity_days == 45
    assert apply_membership_benefit(10001, saved_terms) == 9001
    assert admin_client.get(URL + "/changes?offset=1&limit=1").json()["items"] == [
        original
    ]
    assert admin_client.delete(URL).status_code == 405
    assert admin_client.put(URL + "/changes", json={}).status_code == 405


def test_noops_stale_versions_and_switching_back_to_free(admin_client):
    assert admin_client.put(URL, json=configuration()).status_code == 200
    assert (
        admin_client.put(URL, json=configuration(expected_version=1)).json()["version"]
        == 1
    )
    assert admin_client.get(URL + "/changes").json()["total"] == 1
    assert admin_client.put(URL, json=configuration(fee_rupiah=1)).status_code == 409
    assert (
        admin_client.put(
            URL,
            json=configuration(
                benefit_type="percentage", benefit_value=100, expected_version=1
            ),
        ).status_code
        == 200
    )
    assert (
        admin_client.put(
            URL, json=configuration(fee_rupiah=0, validity_days=1, expected_version=2)
        ).json()["version"]
        == 3
    )
    assert admin_client.get(URL).json()["configuration"]["benefit_value"] is None


def test_permissions_csrf_origin_and_pagination(admin_client, database):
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
    assert admin_client.get(URL).status_code == 403
    assert admin_client.get(URL + "/changes").status_code == 403
    assert admin_client.put(URL, json=configuration()).status_code == 403
    sign_in(admin_client)
    assert (
        admin_client.put(
            URL, json=configuration(), headers={"Origin": "https://untrusted.example"}
        ).status_code
        == 403
    )
    assert admin_client.get(URL + "/changes?limit=101").status_code == 422
    assert admin_client.get(URL + "/changes?offset=2147483648").status_code == 422
    del admin_client.headers["X-CSRF-Token"]
    assert admin_client.put(URL, json=configuration()).status_code == 403
    admin_client.cookies.clear()
    for path in [URL, URL + "/changes"]:
        assert admin_client.get(path).status_code == 401
    assert admin_client.put(URL, json=configuration()).status_code == 401


@pytest.mark.parametrize("initial", [True, False])
def test_competing_writers_create_one_configuration_and_one_winning_version(
    admin_client, database, initial
):
    if not initial:
        assert admin_client.put(URL, json=configuration()).status_code == 200

    def attempt(fee):
        with TestClient(main.app, headers={"Origin": "http://testserver"}) as client:
            sign_in(client)
            return client.put(
                URL,
                json=configuration(
                    fee_rupiah=fee, expected_version=0 if initial else 1
                ),
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, [110000, 120000])) == [200, 409]
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(MembershipConfiguration)) == 1
        assert db.scalar(
            select(func.count()).select_from(MembershipConfigurationChange)
        ) == (1 if initial else 2)
        db.add(
            MembershipConfiguration(
                id=2,
                fee_rupiah=0,
                validity_days=1,
                benefit_type="free",
                benefit_value=None,
                updated_by=database[1],
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()


def test_migration_is_additive_and_reversible_with_preserved_pricing(
    admin_client, database
):
    rate = admin_client.post(
        "/api/pricing",
        json={"name": "Regular", "pricing_type": "flat", "amount_rupiah": 5000},
    ).json()
    config = Config("alembic.ini")
    command.check(config)
    command.downgrade(config, "5172b1bcef4c")
    assert "membership_configuration" not in inspect(database[0]).get_table_names()
    command.upgrade(config, "head")
    assert admin_client.get("/api/pricing").json()["items"][0]["id"] == rate["id"]
    assert admin_client.get(URL).json()["configuration"] is None

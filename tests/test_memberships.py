from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, inspect, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.models.auth import User
from apps.api.app.models.membership import Membership, MembershipPayment
from apps.api.app.models.vehicle import Vehicle, VehicleChange
from apps.api.app.services import membership_service as service
from conftest import sign_in

URL = "/api/memberships"


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    instant = [datetime(2026, 11, 21, 3, tzinfo=timezone.utc)]
    monkeypatch.setattr(service, "now", lambda: instant[0])

    def move(value):
        instant[0] = datetime.fromisoformat(value)

    return move


def configure(client, fee=100000, days=45, version=0, **benefit):
    response = client.put(
        "/api/pricing/membership",
        json={
            "fee_rupiah": fee,
            "validity_days": days,
            "benefit_type": "free",
            "benefit_value": None,
            "expected_version": version,
            **benefit,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()


def enrollment_body(client, plate="B1497LK", name="Ayu"):
    details = client.get(URL + "/lookup", params={"plate": plate}).json()
    return {
        "plate": plate,
        "customer_name": name,
        "request_id": str(uuid4()),
        "expected_vehicle_version": details["vehicle"]["version"]
        if details["vehicle"]
        else None,
        "expected_configuration_version": details["configuration"]["version"],
        "quote_date": details["server_date"],
        "payment_confirmed": True,
    }


def enroll(client, plate="B1497LK", name="Ayu"):
    response = client.post(URL, json=enrollment_body(client, plate, name))
    assert response.status_code == 200, response.text
    return response.json()


def renewal_body(client, member_id):
    details = client.get(f"{URL}/{member_id}").json()
    return {
        "request_id": str(uuid4()),
        "expected_version": details["membership"]["version"],
        "expected_vehicle_version": details["vehicle"]["version"],
        "expected_configuration_version": details["configuration"]["version"],
        "quote_date": details["server_date"],
        "payment_confirmed": True,
    }


def test_missing_configuration_and_regular_visitor_have_no_benefit(admin_client):
    missing = admin_client.get(URL + "/lookup?plate=b%201497-lk").json()
    assert missing["vehicle"] is None and missing["membership"] is None
    assert missing["benefit"] is None and missing["quote"] is None
    assert missing["unavailable_reason"]
    assert admin_client.get(URL + "/lookup?plate=B@123AA").status_code == 422
    admin_client.post("/api/vehicles", json={"plate": "B123AA"})
    assert admin_client.get(URL + "/lookup?plate=B123AA").json()["membership"] is None


def test_enrollment_is_full_cash_with_purchased_terms_and_one_vehicle(
    admin_client, database
):
    configure(admin_client)
    payment = enroll(admin_client, "b 1497-lk", "  Ayu  ")
    assert payment["amount_rupiah"] == 100000 and payment["method"] == "cash"
    assert payment["plate"] == "B1497LK" and payment["customer_name"] == "Ayu"
    assert (
        payment["period_start"] == "2026-11-21"
        and payment["period_end"] == "2027-01-04"
    )
    assert payment["configuration_version"] == 1 and payment["actor_name"] == "Admin"
    details = admin_client.get(f"{URL}/{payment['membership_id']}").json()
    assert (
        details["membership"]["eligible"]
        and details["membership"]["status"] == "active"
    )
    assert details["benefit"]["benefit_type"] == "free"
    assert admin_client.get(f"{URL}/{payment['membership_id']}/payments").json()[
        "items"
    ] == [payment]
    assert "request_hash" not in payment
    with Session(database[0]) as db:
        for model in [Membership, MembershipPayment, Vehicle, VehicleChange]:
            assert db.scalar(select(func.count()).select_from(model)) == 1


def test_jakarta_midnight_and_inclusive_day_one(admin_client, clock):
    configure(admin_client, days=2)
    clock("2026-11-20T16:59:59+00:00")
    payment = enroll(admin_client)
    assert (
        payment["period_start"] == "2026-11-20"
        and payment["period_end"] == "2026-11-21"
    )
    url = f"{URL}/{payment['membership_id']}"
    clock("2026-11-21T16:59:59.999999+00:00")
    assert admin_client.get(url).json()["membership"]["eligible"]
    clock("2026-11-21T17:00:00+00:00")
    details = admin_client.get(url).json()
    assert details["server_date"] == "2026-11-22"
    assert details["membership"]["status"] == "expired" and details["benefit"] is None


def test_active_and_expired_renewals_and_current_shared_benefit(admin_client, clock):
    configure(admin_client, days=2)
    original = enroll(admin_client)
    member_id = original["membership_id"]
    configure(
        admin_client,
        fee=120000,
        days=3,
        version=1,
        benefit_type="percentage",
        benefit_value=10,
    )
    assert (
        admin_client.get(f"{URL}/{member_id}").json()["benefit"]["benefit_value"] == 10
    )
    renewal = admin_client.post(
        f"{URL}/{member_id}/renew", json=renewal_body(admin_client, member_id)
    ).json()
    assert (
        renewal["amount_rupiah"] == 120000 and renewal["period_start"] == "2026-11-23"
    )
    assert (
        renewal["period_end"] == "2026-11-25"
        and renewal["previous_expiry"] == "2026-11-22"
    )
    clock("2026-12-01T00:00:00+00:00")
    expired = admin_client.post(
        f"{URL}/{member_id}/renew", json=renewal_body(admin_client, member_id)
    ).json()
    assert (
        expired["period_start"] == "2026-12-01"
        and expired["period_end"] == "2026-12-03"
    )
    details = admin_client.get(f"{URL}/{member_id}").json()["membership"]
    assert details["start_date"] == "2026-12-01" and details["eligible"]
    history = admin_client.get(f"{URL}/{member_id}/payments").json()
    assert next(p for p in history["items"] if p["id"] == original["id"]) == original


def test_suspension_does_not_pause_expiry_or_clear_on_renewal(admin_client, clock):
    configure(admin_client, days=1)
    member_id = enroll(admin_client)["membership_id"]
    url = f"{URL}/{member_id}"
    suspended = admin_client.patch(
        url + "/status",
        json={"suspended": True, "expected_version": 1, "reason": "Manual hold"},
    )
    assert suspended.status_code == 200 and suspended.json()["suspended"]
    assert admin_client.get(url).json()["benefit"] is None
    renewed = admin_client.post(
        url + "/renew", json=renewal_body(admin_client, member_id)
    )
    assert renewed.status_code == 200
    details = admin_client.get(url).json()["membership"]
    assert (
        details["suspended"]
        and not details["eligible"]
        and details["expires_on"] == "2026-11-22"
    )
    clock("2026-11-23T00:00:00+00:00")
    resumed = admin_client.patch(
        url + "/status",
        json={"suspended": False, "expected_version": 3, "reason": None},
    )
    assert resumed.status_code == 200 and resumed.json()["status"] == "expired"
    history = admin_client.get(url + "/changes").json()
    assert [c["suspended"] for c in history["items"]] == [False, True]
    assert history["items"][1]["reason"] == "Manual hold"
    assert (
        admin_client.patch(
            url + "/status", json={"suspended": False, "expected_version": 4}
        ).json()["version"]
        == 4
    )
    assert admin_client.get(url + "/changes").json()["total"] == 2


def test_existing_vehicle_link_and_name_history_survive_plate_corrections(admin_client):
    configure(admin_client)
    vehicle = admin_client.post("/api/vehicles", json={"plate": "B1497LK"}).json()
    payment = enroll(admin_client)
    details = admin_client.get(f"{URL}/{payment['membership_id']}").json()
    assert (
        details["vehicle"]["id"] == vehicle["id"] and details["vehicle"]["version"] == 2
    )
    url = f"/api/vehicles/{vehicle['id']}"
    assert (
        admin_client.patch(
            url, json={"customer_name": None, "expected_version": 2}
        ).status_code
        == 400
    )
    assert (
        admin_client.patch(
            url,
            json={
                "plate": "B1498LK",
                "expected_version": 2,
                "reason": "Corrected physical plate",
            },
        ).status_code
        == 200
    )
    corrected = admin_client.get(URL + "/lookup?plate=B1498LK").json()
    assert corrected["membership"]["id"] == payment["membership_id"]
    assert (
        admin_client.get(f"{URL}/{payment['membership_id']}/payments").json()["items"][
            0
        ]["plate"]
        == "B1497LK"
    )


@pytest.mark.parametrize(
    "invalid",
    [
        {"customer_name": " "},
        {"customer_name": None},
        {"payment_confirmed": False},
        {"payment_confirmed": 1},
        {"amount_rupiah": 1},
        {"method": "card"},
        {"start_date": "2020-01-01"},
        {"expected_configuration_version": True},
    ],
)
def test_invalid_enrollment_cannot_create_membership_or_payment(
    admin_client, database, invalid
):
    configure(admin_client)
    body = enrollment_body(admin_client)
    assert admin_client.post(URL, json={**body, **invalid}).status_code == 422
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(Membership)) == 0
        assert db.scalar(select(func.count()).select_from(MembershipPayment)) == 0


def test_stale_pricing_vehicle_quote_day_and_membership_versions(admin_client, clock):
    configure(admin_client, days=2)
    body = enrollment_body(admin_client)
    configure(admin_client, fee=120000, days=2, version=1)
    assert admin_client.post(URL, json=body).status_code == 409
    body = enrollment_body(admin_client)
    clock("2026-11-22T00:00:00+00:00")
    assert admin_client.post(URL, json=body).status_code == 409
    body = enrollment_body(admin_client)
    admin_client.post("/api/vehicles", json={"plate": "B1497LK"})
    assert admin_client.post(URL, json=body).status_code == 409
    payment = enroll(admin_client)
    renewal = renewal_body(admin_client, payment["membership_id"])
    assert (
        admin_client.post(
            f"{URL}/{payment['membership_id']}/renew", json=renewal
        ).status_code
        == 200
    )
    assert (
        admin_client.post(
            f"{URL}/{payment['membership_id']}/renew",
            json={**renewal, "request_id": str(uuid4())},
        ).status_code
        == 409
    )


def test_replays_return_the_original_receipt_even_after_settings_or_day_changes(
    admin_client, clock
):
    configure(admin_client)
    body = enrollment_body(admin_client)
    first = admin_client.post(URL, json=body).json()
    configure(admin_client, fee=200000, days=30, version=1)
    clock("2026-11-22T00:00:00+00:00")
    assert admin_client.post(URL, json=body).json() == first
    assert (
        admin_client.post(URL, json={**body, "customer_name": "Budi"}).status_code
        == 409
    )
    renewal = renewal_body(admin_client, first["membership_id"])
    renewed = admin_client.post(
        f"{URL}/{first['membership_id']}/renew", json=renewal
    ).json()
    assert (
        admin_client.post(f"{URL}/{first['membership_id']}/renew", json=renewal).json()
        == renewed
    )
    assert (
        admin_client.get(f"{URL}/{first['membership_id']}/payments").json()["total"]
        == 2
    )


@pytest.mark.parametrize("same_reference", [True, False])
def test_competing_enrollments_create_one_member_and_payment(
    admin_client, database, same_reference
):
    configure(admin_client)
    body = enrollment_body(admin_client)

    def attempt(index):
        with TestClient(main.app, headers={"Origin": "http://testserver"}) as client:
            sign_in(client)
            return client.post(
                URL,
                json={
                    **body,
                    "request_id": body["request_id"]
                    if same_reference
                    else str(uuid4()),
                },
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, range(2))) == (
            [200, 200] if same_reference else [200, 409]
        )
    with Session(database[0]) as db:
        for model in [Membership, MembershipPayment]:
            assert db.scalar(select(func.count()).select_from(model)) == 1


@pytest.mark.parametrize("same_reference", [True, False])
def test_competing_renewals_and_suspension_cannot_overwrite_each_other(
    admin_client, same_reference
):
    configure(admin_client)
    member_id = enroll(admin_client)["membership_id"]
    body = renewal_body(admin_client, member_id)

    def attempt(index):
        with TestClient(main.app, headers={"Origin": "http://testserver"}) as client:
            sign_in(client)
            return client.post(
                f"{URL}/{member_id}/renew",
                json={
                    **body,
                    "request_id": body["request_id"]
                    if same_reference
                    else str(uuid4()),
                },
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, range(2))) == (
            [200, 200] if same_reference else [200, 409]
        )
    assert (
        admin_client.patch(
            f"{URL}/{member_id}/status", json={"suspended": True, "expected_version": 1}
        ).status_code
        == 409
    )
    assert admin_client.get(f"{URL}/{member_id}/payments").json()["total"] == 2


def test_failed_transaction_rolls_back_vehicle_member_and_receipt(
    admin_client, database, monkeypatch
):
    configure(admin_client)
    body = enrollment_body(admin_client)
    original = service.record_payment

    def fail(*args, **kwargs):
        original(*args, **kwargs)
        raise SQLAlchemyError("simulated failure")

    monkeypatch.setattr(service, "record_payment", fail)
    assert admin_client.post(URL, json=body).status_code == 503
    with Session(database[0]) as db:
        for model in [Vehicle, VehicleChange, Membership, MembershipPayment]:
            assert db.scalar(select(func.count()).select_from(model)) == 0
    monkeypatch.setattr(service, "record_payment", original)
    assert admin_client.post(URL, json=body).status_code == 200


def test_zero_fee_and_impossible_calendar_period(admin_client):
    configure(admin_client, fee=0, days=1)
    receipt = enroll(admin_client)
    assert receipt["amount_rupiah"] == 0 and receipt["method"] == "no_payment_required"
    configure(admin_client, days=2147483647, version=1)
    details = admin_client.get(URL + "/lookup?plate=D123AA").json()
    assert details["quote"] is None and "calendar" in details["unavailable_reason"]
    assert (
        admin_client.post(URL, json=enrollment_body(admin_client, "D123AA")).status_code
        == 409
    )


def test_operator_permissions_immutable_receipts_and_protected_endpoints(
    admin_client, database
):
    configure(admin_client)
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
    admin_body = enrollment_body(admin_client)
    original = admin_client.post(URL, json=admin_body).json()
    sign_in(admin_client, "operator@example.com")
    assert admin_client.post(URL, json=admin_body).status_code == 409
    payment = enroll(admin_client, "D123AA", "Budi")
    member_id = payment["membership_id"]
    assert payment["actor_name"] == "Operator"
    assert (
        admin_client.post(
            f"{URL}/{member_id}/renew", json=renewal_body(admin_client, member_id)
        ).status_code
        == 200
    )
    assert (
        admin_client.patch(
            f"{URL}/{member_id}/status", json={"suspended": True, "expected_version": 2}
        ).status_code
        == 403
    )
    assert admin_client.delete(f"{URL}/{member_id}").status_code == 405
    assert admin_client.patch(f"{URL}/{member_id}/payments", json={}).status_code == 405
    body = enrollment_body(admin_client, "F123AA")
    assert (
        admin_client.post(
            URL, json=body, headers={"Origin": "https://untrusted.example"}
        ).status_code
        == 403
    )
    del admin_client.headers["X-CSRF-Token"]
    assert admin_client.post(URL, json=body).status_code == 403
    admin_client.cookies.clear()
    for path in [
        URL,
        URL + "/lookup?plate=B123AA",
        f"{URL}/{member_id}",
        f"{URL}/{member_id}/payments",
        f"{URL}/{member_id}/changes",
    ]:
        assert admin_client.get(path).status_code == 401
    assert admin_client.post(URL, json=body).status_code == 401
    assert original["membership_id"] != member_id


def test_search_filters_and_history_pagination(admin_client, clock):
    configure(admin_client, days=1)
    first = enroll(admin_client)
    clock("2026-11-22T03:00:00+00:00")
    second = enroll(admin_client, "D123AA", "Budi")
    third = enroll(admin_client, "F123AA", "Citra")
    admin_client.patch(
        f"{URL}/{third['membership_id']}/status",
        json={"suspended": True, "expected_version": 1},
    )
    for status in ["active", "expired", "suspended"]:
        assert admin_client.get(URL, params={"status": status}).json()["total"] == 1
    assert admin_client.get(URL, params={"q": "b 1497 lk"}).json()["total"] == 1
    assert (
        admin_client.get(URL, params={"q": "buDI"}).json()["items"][0]["id"]
        == second["membership_id"]
    )
    assert admin_client.get(URL, params={"q": "%"}).json()["total"] == 0
    assert (
        len(admin_client.get(URL, params={"offset": 2, "limit": 2}).json()["items"])
        == 1
    )
    admin_client.post(
        f"{URL}/{first['membership_id']}/renew",
        json=renewal_body(admin_client, first["membership_id"]),
    )
    assert (
        admin_client.get(
            f"{URL}/{first['membership_id']}/payments?offset=1&limit=1"
        ).json()["total"]
        == 2
    )
    payments = f"{URL}/{first['membership_id']}/payments"
    for dates, expected in [
        ({"from_date": "2026-11-22"}, 1),
        ({"to_date": "2026-11-21"}, 1),
        ({"from_date": "2026-11-23"}, 0),
        ({"from_date": "2026-11-21", "to_date": "2026-11-22"}, 2),
    ]:
        assert admin_client.get(payments, params=dates).json()["total"] == expected
    assert (
        admin_client.get(
            payments, params={"from_date": "2026-11-22", "to_date": "2026-11-21"}
        ).status_code
        == 422
    )
    clock("2026-11-22T17:00:00+00:00")
    admin_client.post(
        f"{URL}/{first['membership_id']}/renew",
        json=renewal_body(admin_client, first["membership_id"]),
    )
    assert (
        admin_client.get(
            payments, params={"from_date": "2026-11-23", "to_date": "2026-11-23"}
        ).json()["total"]
        == 1
    )
    assert (
        admin_client.get(payments, params={"to_date": "9999-12-31"}).json()["total"]
        == 3
    )
    assert admin_client.get(URL + "?limit=101").status_code == 422
    assert admin_client.get(f"{URL}/{uuid4()}").status_code == 404


def test_membership_migration_preserves_existing_vehicle_pricing_and_configuration(
    admin_client, database
):
    configure(admin_client)
    vehicle = admin_client.post("/api/vehicles", json={"plate": "B123AA"}).json()
    config = Config("alembic.ini")
    command.check(config)
    command.downgrade(config, "777cab2cd695")
    assert "memberships" not in inspect(database[0]).get_table_names()
    command.upgrade(config, "head")
    assert admin_client.get(f"/api/vehicles/{vehicle['id']}").status_code == 200
    assert (
        admin_client.get("/api/pricing/membership").json()["configuration"][
            "fee_rupiah"
        ]
        == 100000
    )
    assert admin_client.get(URL).json()["total"] == 0


def test_renewal_rejects_unreviewed_vehicle_changes_and_bad_status_reason(admin_client):
    configure(admin_client)
    member_id = enroll(admin_client)["membership_id"]
    details = admin_client.get(f"{URL}/{member_id}").json()
    body = renewal_body(admin_client, member_id)
    assert (
        admin_client.patch(
            f"/api/vehicles/{details['vehicle']['id']}",
            json={"customer_name": "Ayu Putri", "expected_version": 1},
        ).status_code
        == 200
    )
    assert admin_client.post(f"{URL}/{member_id}/renew", json=body).status_code == 409
    assert admin_client.get(f"{URL}/{member_id}/payments").json()["total"] == 1
    assert (
        admin_client.patch(
            f"{URL}/{member_id}/status",
            json={"suspended": True, "expected_version": 1, "reason": "bad\x00reason"},
        ).status_code
        == 422
    )
    assert (
        admin_client.get(f"{URL}/{member_id}").json()["membership"]["suspended"]
        is False
    )

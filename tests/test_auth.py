from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from apps.api.app import main
from apps.api.app.core.config import get_settings
from apps.api.app.db.session import account_write_lock
from apps.api.app.models.auth import (
    AuthSession,
    AuthThrottle,
    Invitation,
    PasswordReset,
    User,
)
from apps.api.app.services import auth_service as service
from conftest import PASSWORD, sign_in


def token(link):
    return parse_qs(urlsplit(link).fragment)["token"][0]


def invite(client, email="operator@example.com", role="operator"):
    response = client.post(
        "/api/admin/invitations", json={"email": email, "role": role}
    )
    assert response.status_code == 201, response.text
    return token(response.json()["url"])


def accept(client, value):
    return client.post(
        "/api/auth/accept-invitation",
        json={"token": value, "display_name": "Operator", "password": PASSWORD},
    )


def operator(client):
    value = invite(client)
    assert accept(client, value).status_code == 201
    sign_in(client, "operator@example.com")
    return client


def test_bootstrap_and_password_storage(database):
    engine, admin_id = database
    with Session(engine) as db:
        admin = db.get(User, admin_id)
        assert admin.role == "admin" and admin.active
        assert admin.password_hash.startswith("$argon2id$")
        assert PASSWORD not in admin.password_hash
        account_write_lock(db)
        with pytest.raises(HTTPException, match="409"):
            service.bootstrap_admin(db, "second@example.com", "Second", PASSWORD)


def test_public_surface_and_unauthorized_endpoints(anonymous):
    assert anonymous.get("/health/live").json() == {"status": "ok"}
    for path in [
        "/health",
        "/api/sensor/status",
        "/api/admin/users",
        "/api/admin/invitations",
        "/api/auth/session",
    ]:
        assert anonymous.get(path).status_code == 401
    assert (
        anonymous.post(
            "/api/anpr", files={"image": ("car.jpg", b"x", "image/jpeg")}
        ).status_code
        == 401
    )
    assert anonymous.post("/api/sensor/simulate").status_code == 401
    assert anonymous.post("/api/auth/register", json={}).status_code == 404
    assert anonymous.get("/api/unknown").status_code == 404


def test_login_cookie_logout_and_csrf(anonymous, database):
    response = anonymous.post(
        "/api/auth/login", json={"email": "ADMIN@EXAMPLE.COM", "password": PASSWORD}
    )
    assert response.status_code == 200
    cookie = response.headers["set-cookie"].lower()
    assert (
        "httponly" in cookie and "samesite=lax" in cookie and "max-age=43200" in cookie
    )
    assert response.headers["cache-control"] == "no-store"
    session = response.json()
    assert (
        anonymous.get("/api/auth/session").json()["user"]["email"]
        == "admin@example.com"
    )
    raw = anonymous.cookies.get(service.COOKIE_NAME)
    with Session(database[0]) as db:
        stored = db.scalar(select(AuthSession))
        assert stored.token_hash == service.digest(raw) and stored.token_hash != raw
    assert anonymous.post("/api/auth/logout").status_code == 403
    anonymous.headers["X-CSRF-Token"] = session["csrf_token"]
    assert anonymous.post("/api/auth/logout").status_code == 200
    anonymous.cookies.set(service.COOKIE_NAME, raw)
    assert anonymous.get("/api/auth/session").status_code == 401


def test_origin_checks_apply_before_login_and_invitation_mutations(anonymous):
    anonymous.headers["Origin"] = "https://evil.example"
    assert (
        anonymous.post(
            "/api/auth/login", json={"email": "admin@example.com", "password": PASSWORD}
        ).status_code
        == 403
    )
    assert anonymous.post("/api/auth/accept-invitation", json={}).status_code == 403
    del anonymous.headers["Origin"]
    assert anonymous.post("/api/auth/login", json={}).status_code == 403


def test_cookie_is_secure_in_production(anonymous, monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("APP_ORIGIN", "https://testserver")
    anonymous.headers["Origin"] = "https://testserver"
    response = anonymous.post(
        "/api/auth/login", json={"email": "admin@example.com", "password": PASSWORD}
    )
    assert response.status_code == 200
    assert "Secure" in response.headers["set-cookie"]


def test_settings_reject_missing_origin_and_http_production(monkeypatch):
    monkeypatch.delenv("APP_ORIGIN", raising=False)
    with pytest.raises(RuntimeError, match="APP_ORIGIN"):
        get_settings()
    monkeypatch.setenv("APP_ORIGIN", "http://localhost:8000")
    monkeypatch.setenv("APP_ENV", "production")
    with pytest.raises(RuntimeError, match="HTTPS"):
        get_settings()


def test_session_expiration(admin_client, database):
    with Session(database[0]) as db:
        session = db.scalar(select(AuthSession))
        session.expires_at = service.now() - timedelta(seconds=1)
        db.commit()
    assert admin_client.get("/api/auth/session").status_code == 401
    assert admin_client.get("/api/sensor/status").status_code == 401


@pytest.mark.parametrize("email", ["missing@example.com", "admin@example.com"])
def test_generic_login_errors_and_email_throttling(anonymous, database, email):
    for _ in range(5):
        response = anonymous.post(
            "/api/auth/login", json={"email": email, "password": "wrong password"}
        )
        assert response.status_code == 401
        assert response.json()["detail"] == "Email or password is incorrect."
    assert (
        anonymous.post(
            "/api/auth/login", json={"email": email, "password": PASSWORD}
        ).status_code
        == 429
    )
    with Session(database[0]) as db:
        for item in db.scalars(select(AuthThrottle)):
            item.expires_at = service.now() - timedelta(seconds=1)
        db.commit()
    assert (
        anonymous.post(
            "/api/auth/login", json={"email": email, "password": "wrong"}
        ).status_code
        == 401
    )


def test_ip_limit_spans_accounts(anonymous):
    for index in range(20):
        assert (
            anonymous.post(
                "/api/auth/login",
                json={"email": f"missing{index}@example.com", "password": "wrong"},
            ).status_code
            == 401
        )
    assert (
        anonymous.post(
            "/api/auth/login", json={"email": "admin@example.com", "password": PASSWORD}
        ).status_code
        == 429
    )


def test_invitation_lifecycle_and_contract(admin_client, database):
    value = invite(admin_client, "Mixed.Case@EXAMPLE.com")
    preview = admin_client.post("/api/auth/invitation-preview", json={"token": value})
    assert preview.json()["email"] == "mixed.case@example.com"
    assert (
        admin_client.get(f"/api/auth/accept-invitation?token={value}").status_code
        == 405
    )
    with Session(database[0]) as db:
        record = db.scalar(select(Invitation))
        assert record.token_hash == service.digest(value)
        assert record.consumed_at is None
    assert accept(admin_client, value).status_code == 201
    assert accept(admin_client, value).status_code == 400
    assert (
        admin_client.post(
            "/api/admin/invitations", json={"email": "mixed.case@example.com"}
        ).status_code
        == 409
    )
    users = admin_client.get("/api/admin/users").json()
    assert len(users) == 2 and all("password_hash" not in item for item in users)
    assert admin_client.get("/api/admin/invitations").json()[0]["consumed_at"]


def test_replacement_revocation_and_expired_invites(admin_client, database):
    first = invite(admin_client)
    second = invite(admin_client)
    assert accept(admin_client, first).status_code == 400
    records = admin_client.get("/api/admin/invitations").json()
    pending = next(item for item in records if item["revoked_at"] is None)
    assert (
        admin_client.delete(f"/api/admin/invitations/{pending['id']}").status_code
        == 200
    )
    assert accept(admin_client, second).status_code == 400
    third = invite(admin_client)
    with Session(database[0]) as db:
        item = db.scalar(
            select(Invitation).where(Invitation.token_hash == service.digest(third))
        )
        item.expires_at = service.now() - timedelta(seconds=1)
        db.commit()
    assert accept(admin_client, third).status_code == 400


def test_operator_cannot_manage_users_or_invites(admin_client):
    client = operator(admin_client)
    for path in ["/api/admin/users", "/api/admin/invitations"]:
        assert client.get(path).status_code == 403
    assert (
        client.post(
            "/api/admin/invitations", json={"email": "other@example.com"}
        ).status_code
        == 403
    )
    user_id = client.get("/api/auth/session").json()["user"]["id"]
    assert (
        client.patch(
            f"/api/admin/users/{user_id}", json={"role": "admin", "active": True}
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/admin/users/{user_id}/reset-link", json={}).status_code
        == 403
    )
    assert client.get("/api/sensor/status").status_code == 200


def test_last_admin_cannot_be_disabled_or_demoted(admin_client, database):
    user_id = database[1]
    for body in [
        {"role": "admin", "active": False},
        {"role": "operator", "active": True},
    ]:
        assert (
            admin_client.patch(f"/api/admin/users/{user_id}", json=body).status_code
            == 409
        )
    assert admin_client.get("/api/auth/session").status_code == 200


def test_deactivation_and_role_change_revoke_sessions(admin_client):
    assert accept(admin_client, invite(admin_client)).status_code == 201
    user = next(
        item
        for item in admin_client.get("/api/admin/users").json()
        if item["role"] == "operator"
    )
    with TestClient(main.app, headers={"Origin": "http://testserver"}) as other:
        sign_in(other, user["email"])
        for body in [
            {"role": "admin", "active": True},
            {"role": "admin", "active": False},
        ]:
            assert (
                admin_client.patch(
                    f"/api/admin/users/{user['id']}", json=body
                ).status_code
                == 200
            )
            assert other.get("/api/auth/session").status_code == 401
            if body["active"]:
                sign_in(other, user["email"])
        assert (
            other.post(
                "/api/auth/login", json={"email": user["email"], "password": PASSWORD}
            ).status_code
            == 401
        )
        assert (
            admin_client.post(
                f"/api/admin/users/{user['id']}/reset-link", json={}
            ).status_code
            == 409
        )
        assert (
            admin_client.patch(
                f"/api/admin/users/{user['id']}",
                json={"role": "operator", "active": True},
            ).status_code
            == 200
        )
        sign_in(other, user["email"])


def test_reset_replacement_expiry_and_single_use(admin_client, database):
    user_id = database[1]
    first = token(
        admin_client.post(f"/api/admin/users/{user_id}/reset-link", json={}).json()[
            "url"
        ]
    )
    second = token(
        admin_client.post(f"/api/admin/users/{user_id}/reset-link", json={}).json()[
            "url"
        ]
    )
    assert (
        admin_client.post("/api/auth/reset-preview", json={"token": first}).status_code
        == 400
    )
    assert (
        admin_client.post("/api/auth/reset-preview", json={"token": second}).json()[
            "email"
        ]
        == "admin@example.com"
    )
    with Session(database[0]) as db:
        reset = db.scalar(select(PasswordReset))
        assert reset.token_hash == service.digest(second)
        reset.expires_at = service.now() - timedelta(seconds=1)
        db.commit()
    assert (
        admin_client.post(
            "/api/auth/reset-password", json={"token": second, "password": PASSWORD}
        ).status_code
        == 400
    )
    third = token(
        admin_client.post(f"/api/admin/users/{user_id}/reset-link", json={}).json()[
            "url"
        ]
    )
    body = {"token": third, "password": "a different long passphrase"}
    assert admin_client.post("/api/auth/reset-password", json=body).status_code == 200
    assert admin_client.post("/api/auth/reset-password", json=body).status_code == 400
    assert admin_client.get("/api/auth/session").status_code == 401
    sign_in(admin_client, password=body["password"])


def test_password_change_requires_current_password_and_revokes_all_sessions(
    admin_client,
):
    with TestClient(main.app, headers={"Origin": "http://testserver"}) as other:
        sign_in(other)
        assert (
            admin_client.post(
                "/api/auth/password",
                json={
                    "current_password": "bad",
                    "password": "new long account password",
                },
            ).status_code
            == 400
        )
        assert (
            admin_client.post(
                "/api/auth/password",
                json={
                    "current_password": PASSWORD,
                    "password": "new long account password",
                },
            ).status_code
            == 200
        )
        assert other.get("/api/auth/session").status_code == 401
        sign_in(admin_client, password="new long account password")


def test_concurrent_invitation_acceptance_only_creates_one_account(
    admin_client, database
):
    value = invite(admin_client)

    def attempt(_):
        with TestClient(
            main.app, headers={"Origin": "http://testserver"}
        ) as connection:
            return accept(connection, value).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, range(2))) == [201, 400]
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 2


def test_concurrent_admin_demotion_preserves_one_active_admin(admin_client, database):
    assert (
        accept(
            admin_client, invite(admin_client, "second@example.com", "admin")
        ).status_code
        == 201
    )
    users = admin_client.get("/api/admin/users").json()

    def demote(user):
        with TestClient(
            main.app, headers={"Origin": "http://testserver"}
        ) as connection:
            sign_in(connection, user["email"])
            return connection.patch(
                f"/api/admin/users/{user['id']}",
                json={"role": "operator", "active": True},
            ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(demote, users)) == [200, 409]
    with Session(database[0]) as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(User)
                .where(User.role == "admin", User.active.is_(True))
            )
            == 1
        )


def test_migration_round_trip_and_drift(database):
    from alembic import command
    from alembic.config import Config

    config = Config("alembic.ini")
    command.check(config)
    command.downgrade(config, "base")
    command.upgrade(config, "head")
    with Session(database[0]) as db:
        assert db.scalar(select(func.count()).select_from(User)) == 0


def test_cli_recovery_and_validation_do_not_echo_passwords(
    database, monkeypatch, capsys
):
    from apps.api.app import manage

    monkeypatch.setattr("sys.argv", ["manage", "reset-password"])
    monkeypatch.setattr("builtins.input", lambda _prompt: "admin@example.com")
    monkeypatch.setattr(manage, "getpass", lambda _prompt: "a recovered long password")
    manage.main()
    with Session(database[0]) as db:
        user = db.get(User, database[1])
        assert service.password_hasher.verify(
            "a recovered long password", user.password_hash
        )
    secret = "too-short"
    monkeypatch.setattr(manage, "getpass", lambda _prompt: secret)
    with pytest.raises(SystemExit):
        manage.main()
    assert secret not in capsys.readouterr().err


def test_disabled_account_cannot_redeem_earlier_reset_link(admin_client):
    assert accept(admin_client, invite(admin_client)).status_code == 201
    user = next(
        user
        for user in admin_client.get("/api/admin/users").json()
        if user["role"] == "operator"
    )
    link = admin_client.post(
        f"/api/admin/users/{user['id']}/reset-link", json={}
    ).json()["url"]
    value = token(link)
    assert (
        admin_client.patch(
            f"/api/admin/users/{user['id']}", json={"role": "operator", "active": False}
        ).status_code
        == 200
    )
    assert (
        admin_client.post(
            "/api/auth/reset-password", json={"token": value, "password": PASSWORD}
        ).status_code
        == 400
    )


def test_invitation_validates_role_password_and_name(admin_client):
    assert (
        admin_client.post(
            "/api/admin/invitations", json={"email": "new@example.com", "role": "owner"}
        ).status_code
        == 422
    )
    value = invite(admin_client)
    for name, password in [
        ("Operator", "short"),
        (" ", PASSWORD),
        ("Operator", "x" * 129),
    ]:
        assert (
            admin_client.post(
                "/api/auth/accept-invitation",
                json={"token": value, "display_name": name, "password": password},
            ).status_code
            == 422
        )
    assert accept(admin_client, value).status_code == 201

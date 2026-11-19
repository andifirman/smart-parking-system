"""Account transitions run inside one transaction with the account write lock."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from pwdlib import PasswordHash
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from apps.api.app.models.auth import (
    AuthSession,
    AuthThrottle,
    Invitation,
    PasswordReset,
    User,
)

password_hasher = PasswordHash.recommended()
DUMMY_HASH = password_hasher.hash(secrets.token_urlsafe(32))
COOKIE_NAME = "parking_session"


def now():
    return datetime.now(timezone.utc)


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def revoke_sessions(db: Session, user_id):
    db.execute(delete(AuthSession).where(AuthSession.user_id == user_id))


def throttle_keys(email: str, ip: str):
    return [("email:" + digest(email), 5), ("ip:" + digest(ip), 20)]


def check_throttle(db: Session, keys):
    for key, limit in keys:
        entry = db.get(AuthThrottle, key)
        if entry and entry.expires_at > now() and entry.failures >= limit:
            raise HTTPException(
                429,
                "Too many attempts. Try again in 15 minutes.",
                headers={"Retry-After": "900"},
            )


def record_failure(db: Session, keys):
    db.execute(delete(AuthThrottle).where(AuthThrottle.expires_at <= now()))
    for key, _ in keys:
        entry = db.get(AuthThrottle, key)
        if entry is None:
            db.add(
                AuthThrottle(
                    key=key, failures=1, expires_at=now() + timedelta(minutes=15)
                )
            )
        else:
            entry.failures += 1
    db.commit()


def authenticate(db: Session, email: str, password: str, ip: str) -> User:
    keys = throttle_keys(email, ip)
    check_throttle(db, keys)
    user = db.scalar(select(User).where(User.email == email))
    valid = password_hasher.verify(password, user.password_hash if user else DUMMY_HASH)
    if not user or not user.active or not valid:
        record_failure(db, keys)
        raise HTTPException(401, "Email or password is incorrect.")
    # Successful sign-in clears this email's failure window, not other clients' IP limits.
    db.execute(delete(AuthThrottle).where(AuthThrottle.key == keys[0][0]))
    return user


def create_session(db: Session, user: User):
    token = secrets.token_urlsafe(32)
    session = AuthSession(
        token_hash=digest(token),
        user_id=user.id,
        csrf_token=secrets.token_urlsafe(32),
        expires_at=now() + timedelta(hours=12),
    )
    db.execute(delete(AuthSession).where(AuthSession.expires_at <= now()))
    db.add(session)
    db.flush()
    return token, session


def valid_invitation(db: Session, token: str) -> Invitation:
    invite = db.scalar(
        select(Invitation)
        .where(Invitation.token_hash == digest(token))
        .with_for_update()
    )
    if (
        not invite
        or invite.consumed_at
        or invite.revoked_at
        or invite.expires_at <= now()
    ):
        raise HTTPException(
            400, "This invitation is invalid or expired. Ask an admin for a new link."
        )
    return invite


def issue_invitation(db: Session, email: str, role: str, admin_id):
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(409, "An account already exists for this email.")
    for old in db.scalars(
        select(Invitation).where(
            Invitation.email == email,
            Invitation.consumed_at.is_(None),
            Invitation.revoked_at.is_(None),
        )
    ):
        old.revoked_at = now()
    token = secrets.token_urlsafe(32)
    invite = Invitation(
        email=email,
        role=role,
        token_hash=digest(token),
        created_by=admin_id,
        expires_at=now() + timedelta(hours=72),
    )
    db.add(invite)
    db.flush()
    return token, invite


def accept_invitation(db: Session, token: str, display_name: str, password: str):
    invite = valid_invitation(db, token)
    if db.scalar(select(User.id).where(User.email == invite.email)):
        raise HTTPException(409, "An account already exists for this email.")
    user = User(
        email=invite.email,
        display_name=display_name,
        password_hash=password_hasher.hash(password),
        role=invite.role,
        active=True,
    )
    db.add(user)
    invite.consumed_at = now()
    db.flush()
    return user


def valid_reset(db: Session, token: str):
    reset = db.scalar(
        select(PasswordReset)
        .where(PasswordReset.token_hash == digest(token))
        .with_for_update()
    )
    user = db.get(User, reset.user_id) if reset else None
    if not reset or reset.expires_at <= now() or not user or not user.active:
        raise HTTPException(
            400, "This reset link is invalid or expired. Ask an admin for a new link."
        )
    return reset, user


def set_password(db: Session, user: User, password: str):
    user.password_hash = password_hasher.hash(password)
    revoke_sessions(db, user.id)
    db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))


def update_user(db: Session, user: User, role: str, active: bool):
    if user.role == "admin" and user.active and (role != "admin" or not active):
        admins = list(
            db.scalars(
                select(User.id).where(User.role == "admin", User.active.is_(True))
            )
        )
        if len(admins) <= 1:
            raise HTTPException(409, "Keep at least one active admin.")
    if role != user.role or active != user.active:
        revoke_sessions(db, user.id)
        db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
        user.role, user.active = role, active


def bootstrap_admin(db: Session, email: str, display_name: str, password: str):
    if db.scalar(select(User.id).limit(1)):
        raise HTTPException(
            409, "Initial admin creation is only available before any accounts exist."
        )
    user = User(
        email=email,
        display_name=display_name,
        password_hash=password_hasher.hash(password),
        role="admin",
        active=True,
    )
    db.add(user)
    db.flush()
    return user

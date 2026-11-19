from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Role = Literal["admin", "operator"]
Password = Annotated[str, Field(min_length=15, max_length=128)]
Token = Annotated[str, Field(min_length=40, max_length=100)]


class EmailInput(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class LoginInput(EmailInput):
    password: Annotated[str, Field(min_length=1, max_length=128)]


class InviteInput(EmailInput):
    role: Role = "operator"


class TokenInput(BaseModel):
    token: Token


class AccountCredentials(BaseModel):
    display_name: Annotated[str, Field(min_length=1, max_length=100)]
    password: Password

    @field_validator("display_name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Enter a display name.")
        return value.strip()


class AcceptInvitation(AccountCredentials, TokenInput):
    pass


class ResetPassword(TokenInput):
    password: Password


class ChangePassword(BaseModel):
    current_password: Annotated[str, Field(min_length=1, max_length=128)]
    password: Password


class UserUpdate(BaseModel):
    role: Role
    active: bool


class UserPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    email: str
    display_name: str
    role: Role
    active: bool
    created_at: datetime
    updated_at: datetime


class SessionPublic(BaseModel):
    user: UserPublic
    csrf_token: str
    expires_at: datetime


class InvitationPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    email: str
    role: Role
    created_at: datetime
    expires_at: datetime
    consumed_at: datetime | None
    revoked_at: datetime | None


class InvitationPreview(BaseModel):
    email: str
    role: Role
    expires_at: datetime


class ResetPreview(BaseModel):
    email: str
    expires_at: datetime


class LinkPublic(BaseModel):
    url: str
    expires_at: datetime


class Message(BaseModel):
    detail: str


class Liveness(BaseModel):
    status: Literal["ok"] = "ok"

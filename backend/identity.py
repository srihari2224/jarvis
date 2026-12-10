"""X-User-Id identity: a random per-browser ID the frontend sends on every
request (see frontend/API.md "Headers"). No JWT, no host role — anyone can
upload to either scope. Accepted simplification for the hackathon demo.
"""
from dataclasses import dataclass

from fastapi import Header

from backend.errors import IdentityRequired

GLOBAL_SCOPE = "global"
USER_SCOPE_PREFIX = "user:"


def user_scope(user_id: str) -> str:
    return f"{USER_SCOPE_PREFIX}{user_id}"


@dataclass(frozen=True)
class Identity:
    user_id: str

    @property
    def scope(self) -> str:
        return user_scope(self.user_id)


def require_identity(x_user_id: str | None = Header(default=None)) -> Identity:
    if not x_user_id or not x_user_id.strip():
        raise IdentityRequired("The X-User-Id header is required.")
    return Identity(user_id=x_user_id.strip())

from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from researchiq.config import settings

scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Identity:
    # Stable principal from the verified JWT `sub` claim; callers never supply it.
    subject: str
    role: str


def current_identity(token: HTTPAuthorizationCredentials | None = Depends(scheme)) -> Identity:
    if token is None:
        raise HTTPException(401, "Authentication required.", headers={"WWW-Authenticate": "Bearer"})
    try:
        claims = jwt.decode(token.credentials, settings.jwt_secret, algorithms=["HS256"],
                            issuer=settings.jwt_issuer, audience=settings.jwt_audience)
        subject = claims.get("sub")
        if not isinstance(subject, str) or not subject.strip():
            raise ValueError("subject missing")
        return Identity(subject.strip(), str(claims.get("role", "user")))
    except (jwt.PyJWTError, ValueError):
        raise HTTPException(401, "Invalid authentication credentials.", headers={"WWW-Authenticate": "Bearer"})


def current_user(identity: Identity = Depends(current_identity)) -> Identity:
    if identity.role != "user":
        raise HTTPException(403, "User access required.")
    return identity


def current_host(identity: Identity = Depends(current_identity)) -> Identity:
    if identity.role != "host":
        raise HTTPException(403, "Host access required.")
    return identity

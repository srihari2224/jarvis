"""Health check. Reports startup problems (missing env vars, failed schema
init) rather than only liveness, so a misconfigured deployment is
diagnosable from the URL instead of only from the logs.
"""
from fastapi import APIRouter, Request

router = APIRouter(tags=["health"])


@router.get("/health")
async def health(request: Request) -> dict:
    startup_error = getattr(request.app.state, "startup_error", None)
    if startup_error:
        return {"status": "degraded", "detail": startup_error}
    return {"status": "ok"}

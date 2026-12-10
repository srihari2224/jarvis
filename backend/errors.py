"""Domain exceptions, mapped to HTTP responses in the API layer.

Keeping these as plain exceptions (rather than raising HTTPException deep in
ingestion/retrieval code) keeps those modules framework-agnostic and testable.
"""


class ResearchIQError(Exception):
    """Base class for all domain errors."""

    http_status: int = 400

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class UnsupportedFileType(ResearchIQError):
    http_status = 415


class FileTooLarge(ResearchIQError):
    http_status = 413


class EmptyOrUnreadablePDF(ResearchIQError):
    http_status = 422


class IdentityRequired(ResearchIQError):
    http_status = 401


class PaperNotFound(ResearchIQError):
    http_status = 404


class InvalidRequest(ResearchIQError):
    http_status = 400

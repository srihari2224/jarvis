"""Logging setup.

Rule: never log uploaded document content, extracted text, generated
markdown, question text, or API keys. Log identifiers (paper_id, user scope,
chunk counts, status) only.
"""
import logging
import sys


def configure_logging(level: int = logging.INFO) -> None:
    root = logging.getLogger()
    if root.handlers:
        return  # already configured (e.g. under a test runner)

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(
        logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s")
    )
    root.addHandler(handler)
    root.setLevel(level)

    # Quiet noisy third-party loggers that might otherwise echo request bodies.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("uvicorn.access").setLevel(logging.INFO)

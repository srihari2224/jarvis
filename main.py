from fastapi import FastAPI

from researchiq.api import router

app = FastAPI(title="ResearchIQ API", version="0.1.0")
app.include_router(router)

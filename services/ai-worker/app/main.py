from fastapi import FastAPI

from .config import settings

app = FastAPI(title="Vaani AI worker", version="0.1.0")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "vaani-ai-worker", "worker_id": settings.worker_id}

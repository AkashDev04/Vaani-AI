import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    mongodb_uri: str = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017/vaani")
    storage_dir: str = os.getenv("STORAGE_DIR", "./storage")
    worker_id: str = os.getenv("WORKER_ID", "local-worker")
    hf_token: str | None = os.getenv("HF_TOKEN")  # needed for pyannote (phase 3)
    gemini_api_key: str | None = os.getenv("GEMINI_API_KEY")  # needed for notes (phase 4)


settings = Settings()

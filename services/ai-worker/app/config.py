import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[3]
load_dotenv(REPO_ROOT / ".env")


@dataclass(frozen=True)
class Settings:
    mongodb_uri: str = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017/vaani")
    # Relative paths resolve from the repo root so the API and worker share one folder.
    storage_dir: Path = (REPO_ROOT / os.getenv("STORAGE_DIR", "./storage")).resolve()
    worker_id: str = os.getenv("WORKER_ID", "local-worker")
    # Provisional default until the RTX 2050 benchmark (scripts/benchmark_asr.py) picks the real one.
    whisper_model: str = os.getenv("WHISPER_MODEL", "small")
    whisper_device: str = os.getenv("WHISPER_DEVICE", "auto")  # auto | cuda | cpu
    whisper_compute_type: str = os.getenv("WHISPER_COMPUTE_TYPE", "auto")
    whisper_multilingual: bool = os.getenv("WHISPER_MULTILINGUAL", "0") == "1"
    diarization_device: str = os.getenv("DIARIZATION_DEVICE", "auto")  # auto | cuda | cpu
    # Model names and free-tier availability change: check https://aistudio.google.com/rate-limit for your key.
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    notes_max_chars: int = int(os.getenv("NOTES_MAX_CHARS", "250000"))
    max_duration_min: int = int(os.getenv("MAX_DURATION_MIN", "180"))
    poll_seconds: float = float(os.getenv("POLL_SECONDS", "3"))
    stale_lock_minutes: int = int(os.getenv("STALE_LOCK_MINUTES", "15"))
    hf_token: str | None = os.getenv("HF_TOKEN")  # phase 3
    gemini_api_key: str | None = os.getenv("GEMINI_API_KEY")  # phase 4


settings = Settings()

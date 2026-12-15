"""Polling worker. Run from services/ai-worker:  python -m app.worker"""
import logging
import time

from pymongo import MongoClient

from .asr import PermanentError, Transcriber
from .diarize import Diarizer
from .llm import LLM
from .notes import generate_notes
from .config import settings
from .jobs import claim_next, mark_failed
from .pipeline import process

log = logging.getLogger("vaani.worker")


def run_once(db, transcriber: Transcriber, diarizer: Diarizer | None = None, llm: LLM | None = None) -> bool:
    job = claim_next(db, settings.worker_id, settings.stale_lock_minutes)
    if job is None:
        return False
    log.info("job %s started (attempt %s)", job["_id"], job["attempts"])
    try:
        if job["type"] == "generate_notes":
            generate_notes(db, job, llm, settings.notes_max_chars, settings.gemini_model)
        else:
            process(db, job, transcriber, settings.storage_dir, settings.max_duration_min * 60, diarizer)
        log.info("job %s done", job["_id"])
    except PermanentError as e:
        log.warning("job %s failed permanently: %s", job["_id"], e)
        mark_failed(db, job, str(e), permanent=True)
    except Exception as e:  # noqa: BLE001 - any other error is retried up to maxAttempts
        log.exception("job %s failed", job["_id"])
        mark_failed(db, job, f"{type(e).__name__}: {e}")
    return True


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    from .asr import FasterWhisperTranscriber

    db = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=8000).get_default_database()
    log.info("loading model %s (device=%s)", settings.whisper_model, settings.whisper_device)
    transcriber = FasterWhisperTranscriber(settings.whisper_model, settings.whisper_device,
                                           settings.whisper_compute_type, settings.whisper_multilingual)
    diarizer = None
    if settings.hf_token:
        try:
            from .diarize import PyannoteDiarizer

            diarizer = PyannoteDiarizer(settings.hf_token, settings.diarization_device)
            log.info("speaker detection on (%s)", diarizer.device)
        except Exception as e:  # noqa: BLE001 - transcription still works without it
            log.warning("speaker detection unavailable: %s", e)
    else:
        log.warning("HF_TOKEN not set: transcripts will have no speaker labels")
    llm = None
    if settings.gemini_api_key:
        try:
            from .llm import GeminiLLM

            llm = GeminiLLM(settings.gemini_api_key, settings.gemini_model)
            log.info("AI notes on (%s)", settings.gemini_model)
        except Exception as e:  # noqa: BLE001
            log.warning("AI notes unavailable: %s", e)
    else:
        log.warning("GEMINI_API_KEY not set: notes generation will fail until it is")
    log.info("ready on %s/%s; polling every %ss", transcriber.device, transcriber.compute_type, settings.poll_seconds)
    try:
        while True:
            if not run_once(db, transcriber, diarizer, llm):
                time.sleep(settings.poll_seconds)
    except KeyboardInterrupt:
        log.info("stopped")


if __name__ == "__main__":
    main()

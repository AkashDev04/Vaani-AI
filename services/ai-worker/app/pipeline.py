from pathlib import Path

from .asr import PermanentError, Transcriber
from .jobs import mark_succeeded, set_progress


def safe_join(root: Path, key: str) -> Path:
    p = (root / key).resolve()
    if root.resolve() not in p.parents:
        raise PermanentError("Invalid audio location")
    return p


def process(db, job, transcriber: Transcriber, storage_root: Path, max_duration_sec: float) -> None:
    where = {"_id": job["conversationId"], "userId": job["userId"]}
    convo = db.conversations.find_one(where)
    if not convo or not convo.get("audioKey"):
        raise PermanentError("The conversation or its audio no longer exists")
    path = safe_join(storage_root, convo["audioKey"])
    if not path.exists():
        raise PermanentError("The audio file is missing from storage")

    db.conversations.update_one(where, {"$set": {"status": "processing"}})
    language = (job.get("params") or {}).get("language", "auto")
    result = transcriber.transcribe(path, language, max_duration_sec, lambda p: set_progress(db, job, p))

    seg_scope = {"conversationId": job["conversationId"], "userId": job["userId"]}
    db.segments.delete_many(seg_scope)  # idempotent: a retry replaces earlier output
    if result.segments:
        db.segments.insert_many([
            {**seg_scope, "idx": i, "startSec": s.start, "endSec": s.end, "text": s.text,
             "language": s.language, "confidence": s.confidence}
            for i, s in enumerate(result.segments)
        ])
    db.conversations.update_one(where, {"$set": {
        "status": "ready", "durationSec": round(result.duration, 2), "languages": [result.language],
    }})
    mark_succeeded(db, job)

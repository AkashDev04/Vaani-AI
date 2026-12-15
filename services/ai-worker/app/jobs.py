from datetime import datetime, timedelta, timezone

from pymongo import ReturnDocument


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)  # naive UTC, as pymongo returns by default


def claim_next(db, worker_id: str, stale_minutes: int = 15):
    """Atomically claims the oldest queued job (or one whose worker went silent)."""
    while True:
        now = utcnow()
        job = db.jobs.find_one_and_update(
            {"$and": [
                {"type": {"$in": ["transcribe", "generate_notes"]}},
                {"$or": [
                    {"status": "queued"},
                    {"status": "running", "lockedAt": {"$lt": now - timedelta(minutes=stale_minutes)}},
                ]},
                {"$or": [{"runAfter": {"$exists": False}}, {"runAfter": None}, {"runAfter": {"$lte": now}}]},
            ]},
            {"$set": {"status": "running", "lockedBy": worker_id, "lockedAt": now, "error": None, "runAfter": None},
             "$inc": {"attempts": 1}},
            sort=[("createdAt", 1)], return_document=ReturnDocument.AFTER,
        )
        if job is None:
            return None
        if job["attempts"] > job.get("maxAttempts", 3):
            mark_failed(db, job, "Gave up after too many attempts", permanent=True)
            continue
        return job


def set_progress(db, job, pct: int) -> None:
    db.jobs.update_one({"_id": job["_id"]}, {"$set": {"progress": pct, "lockedAt": utcnow()}})


def set_stage(db, job, stage: str) -> None:
    db.jobs.update_one({"_id": job["_id"]}, {"$set": {"stage": stage, "lockedAt": utcnow()}})


def mark_succeeded(db, job) -> None:
    db.jobs.update_one({"_id": job["_id"]}, {"$set": {"status": "succeeded", "progress": 100, "lockedBy": None}})


def mark_failed(db, job, message: str, permanent: bool = False) -> None:
    """Retries (back to queued) until maxAttempts, then fails the job.

    Transcription failures also fail the conversation. Notes failures never do: the transcript is still fine,
    only `notesStatus` changes. Notes retries wait (20 s x attempt) because LLM rate limits need time to clear.
    """
    message = message[:300]
    retry = not permanent and job["attempts"] < job.get("maxAttempts", 3)
    fields = {"status": "queued" if retry else "failed", "error": message, "lockedBy": None}
    if retry and job["type"] == "generate_notes":
        fields["runAfter"] = utcnow() + timedelta(seconds=20 * job["attempts"])
    db.jobs.update_one({"_id": job["_id"]}, {"$set": fields})
    where = {"_id": job["conversationId"], "userId": job["userId"]}
    if job["type"] == "generate_notes":
        db.conversations.update_one(where, {"$set": {"notesStatus": "queued" if retry else "failed", "notesError": message}})
    else:
        db.conversations.update_one(where, {"$set": {"status": "queued" if retry else "failed"}})

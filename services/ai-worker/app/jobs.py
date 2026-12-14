from datetime import datetime, timedelta, timezone

from pymongo import ReturnDocument


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)  # naive UTC, as pymongo returns by default


def claim_next(db, worker_id: str, stale_minutes: int = 15):
    """Atomically claims the oldest queued job (or one whose worker went silent)."""
    while True:
        now = utcnow()
        job = db.jobs.find_one_and_update(
            {"type": "transcribe", "$or": [
                {"status": "queued"},
                {"status": "running", "lockedAt": {"$lt": now - timedelta(minutes=stale_minutes)}},
            ]},
            {"$set": {"status": "running", "lockedBy": worker_id, "lockedAt": now, "error": None},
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
    """Retries (back to queued) until maxAttempts, then fails the job and the conversation."""
    message = message[:300]
    retry = not permanent and job["attempts"] < job.get("maxAttempts", 3)
    db.jobs.update_one({"_id": job["_id"]},
                       {"$set": {"status": "queued" if retry else "failed", "error": message, "lockedBy": None}})
    db.conversations.update_one({"_id": job["conversationId"], "userId": job["userId"]},
                                {"$set": {"status": "queued" if retry else "failed"}})

import mongomock
import pytest
from bson import ObjectId

from app.asr import Result, Seg


@pytest.fixture
def db():
    return mongomock.MongoClient().vaani


class FakeTranscriber:
    def __init__(self, duration=60.0, fail_times=0, error=None):
        self.duration, self.fail_times, self.error, self.calls = duration, fail_times, error, 0

    def transcribe(self, path, language, max_duration_sec, on_progress):
        self.calls += 1
        if self.calls <= self.fail_times:
            raise RuntimeError("CUDA out of memory")
        if self.duration > max_duration_sec:
            from app.asr import PermanentError
            raise PermanentError("too long")
        on_progress(50)
        return Result("mr", self.duration, [Seg(0.0, 2.5, "नमस्कार, आजची बैठक सुरू करूया", "mr", 0.9),
                                            Seg(2.5, 5.0, "Let's start with the budget", "mr", 0.8)])


@pytest.fixture
def make_job(db, tmp_path):
    def _make(**job_over):
        uid, cid = ObjectId(), ObjectId()
        (tmp_path / "u").mkdir(exist_ok=True)
        (tmp_path / "u" / "c.wav").write_bytes(b"RIFF....WAVE")
        db.conversations.insert_one({"_id": cid, "userId": uid, "status": "queued", "audioKey": "u/c.wav"})
        job = {"userId": uid, "conversationId": cid, "type": "transcribe", "status": "queued", "attempts": 0,
               "maxAttempts": 3, "params": {"language": "auto"}, "progress": 0, "createdAt": __import__("datetime").datetime(2026, 1, 1)}
        job.update(job_over)
        db.jobs.insert_one(job)
        return job
    return _make

import mongomock
import pytest
from bson import ObjectId

from app.asr import Result, Seg, Word
from app.diarize import Turn


@pytest.fixture
def db():
    return mongomock.MongoClient().vaani


class FakeTranscriber:
    def __init__(self, duration=60.0, fail_times=0, error=None):
        self.duration, self.fail_times, self.error, self.calls = duration, fail_times, error, 0

    def transcribe(self, path, language, max_duration_sec, on_progress, words=False):
        self.calls += 1
        if self.calls <= self.fail_times:
            raise RuntimeError("CUDA out of memory")
        if self.duration > max_duration_sec:
            from app.asr import PermanentError
            raise PermanentError("too long")
        on_progress(50)
        # Second segment contains a speaker change after "start" (see FakeDiarizer).
        w2 = [Word(2.5, 3.0, " Let's"), Word(3.0, 3.5, " start"), Word(3.5, 4.0, " with"), Word(4.0, 4.5, " the"), Word(4.5, 5.0, " budget")]
        return Result("mr", self.duration, [
            Seg(0.0, 2.5, "नमस्कार, आजची बैठक सुरू करूया", "mr", 0.9, [Word(0.0, 0.5, " नमस्कार,"), Word(0.5, 1.0, " आजची"), Word(1.0, 1.5, " बैठक"), Word(1.5, 2.0, " सुरू"), Word(2.0, 2.5, " करूया")] if words else None),
            Seg(2.5, 5.0, "Let's start with the budget", "mr", 0.8, w2 if words else None)])


class FakeDiarizer:
    def __init__(self, fail=None, turns=None):
        self.fail, self.calls, self.expected = fail, 0, None
        self.turns = turns if turns is not None else [Turn(0.0, 3.4, "SPEAKER_01"), Turn(3.4, 5.0, "SPEAKER_00")]

    def diarize(self, path, expected_speakers=None):
        self.calls, self.expected = self.calls + 1, expected_speakers
        if self.fail:
            raise self.fail
        return self.turns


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

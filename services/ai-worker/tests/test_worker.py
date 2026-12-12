from datetime import datetime, timedelta

from app import worker
from app.config import settings
from app.jobs import claim_next, utcnow
from app.metrics import cer, wer
from conftest import FakeTranscriber



def run(db, tr, tmp_path, monkeypatch):
    object.__setattr__(settings, "storage_dir", tmp_path)
    return worker.run_once(db, tr)


def test_success_writes_segments_and_marks_ready(db, make_job, tmp_path, monkeypatch):
    job = make_job()
    assert run(db, FakeTranscriber(), tmp_path, monkeypatch)
    convo = db.conversations.find_one({"_id": job["conversationId"]})
    assert convo["status"] == "ready" and convo["durationSec"] == 60.0 and convo["languages"] == ["mr"]
    segs = list(db.segments.find({"conversationId": job["conversationId"]}).sort("idx", 1))
    assert [s["idx"] for s in segs] == [0, 1] and segs[0]["text"].startswith("नमस्कार")
    assert db.jobs.find_one({"_id": job["_id"]})["status"] == "succeeded"


def test_no_job_returns_false(db, tmp_path, monkeypatch):
    assert run(db, FakeTranscriber(), tmp_path, monkeypatch) is False


def test_transient_error_is_retried_then_succeeds(db, make_job, tmp_path, monkeypatch):
    job = make_job()
    tr = FakeTranscriber(fail_times=1)
    run(db, tr, tmp_path, monkeypatch)
    assert db.jobs.find_one({"_id": job["_id"]})["status"] == "queued"  # retry scheduled
    assert db.conversations.find_one({"_id": job["conversationId"]})["status"] == "queued"
    run(db, tr, tmp_path, monkeypatch)
    assert db.conversations.find_one({"_id": job["conversationId"]})["status"] == "ready"
    assert db.segments.count_documents({"conversationId": job["conversationId"]}) == 2  # no duplicates


def test_fails_for_good_after_max_attempts(db, make_job, tmp_path, monkeypatch):
    job = make_job()
    tr = FakeTranscriber(fail_times=99)
    for _ in range(3):
        run(db, tr, tmp_path, monkeypatch)
    j = db.jobs.find_one({"_id": job["_id"]})
    assert j["status"] == "failed" and "out of memory" in j["error"]
    assert db.conversations.find_one({"_id": job["conversationId"]})["status"] == "failed"
    assert run(db, tr, tmp_path, monkeypatch) is False  # failed jobs are not picked up again


def test_too_long_audio_fails_without_retry(db, make_job, tmp_path, monkeypatch):
    job = make_job()
    tr = FakeTranscriber(duration=99999)
    run(db, tr, tmp_path, monkeypatch)
    assert db.jobs.find_one({"_id": job["_id"]})["status"] == "failed" and tr.calls == 1


def test_missing_audio_or_conversation_fails_permanently(db, make_job, tmp_path, monkeypatch):
    job = make_job()
    (tmp_path / "u" / "c.wav").unlink()
    run(db, FakeTranscriber(), tmp_path, monkeypatch)
    assert db.jobs.find_one({"_id": job["_id"]})["status"] == "failed"


def test_path_traversal_in_audio_key_is_rejected(db, make_job, tmp_path, monkeypatch):
    job = make_job()
    db.conversations.update_one({"_id": job["conversationId"]}, {"$set": {"audioKey": "../../etc/passwd"}})
    run(db, FakeTranscriber(), tmp_path, monkeypatch)
    assert db.jobs.find_one({"_id": job["_id"]})["status"] == "failed"


def test_stale_running_job_is_reclaimed_but_fresh_one_is_not(db, make_job):
    make_job(status="running", lockedAt=utcnow() - timedelta(minutes=60), attempts=1)
    assert claim_next(db, "w2", 15) is not None
    db.jobs.delete_many({})
    make_job(status="running", lockedAt=utcnow(), attempts=1)
    assert claim_next(db, "w2", 15) is None


def test_claims_oldest_first_and_only_once(db, make_job):
    make_job(createdAt=datetime(2026, 1, 2))
    older = make_job(createdAt=datetime(2026, 1, 1))
    assert claim_next(db, "w1")["_id"] == older["_id"]
    assert claim_next(db, "w2")["_id"] != older["_id"]
    assert claim_next(db, "w3") is None


def test_wer_and_cer_handle_indic_text():
    assert wer("मी उद्या येईन", "मी उद्या येईन") == 0
    assert round(wer("मी उद्या येईन", "मी आज येईन"), 2) == 0.33
    assert wer("Hello, World!", "hello world") == 0  # punctuation and case ignored
    assert 0 < cer("ಕನ್ನಡ ಮಾತು", "ಕನ್ನಡ ಮಾತ") < 0.5

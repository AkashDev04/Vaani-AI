from app.asr import Seg, Word
from app import worker
from app.config import settings
from app.diarize import Turn, speaker_at, speaker_roster, split_by_speaker
from conftest import FakeDiarizer, FakeTranscriber


def words(*tokens, start=0.0, step=0.5):
    return [Word(start + i * step, start + (i + 1) * step, t) for i, t in enumerate(tokens)]


def test_speaker_at_prefers_overlap_then_nearest_within_tolerance():
    turns = [Turn(0, 10, "A"), Turn(10, 20, "B")]
    assert speaker_at(8, 14, turns) == "B"  # 2s overlap with A vs 4s with B
    assert speaker_at(8, 11, turns) == "A"
    assert speaker_at(12, 18, turns) == "B"
    gap = [Turn(0, 5, "A"), Turn(7, 9, "B")]
    assert speaker_at(5.2, 5.6, gap) == "A"  # inside a 2s silence gap, nearest within 1s
    assert speaker_at(30, 31, gap) is None  # too far from anyone


def test_segment_without_words_gets_majority_speaker():
    seg = Seg(0, 10, "x", "en", None)
    assert split_by_speaker(seg, [Turn(0, 3, "A"), Turn(3, 10, "B")])[0].speaker == "B"


def test_segment_is_split_where_the_speaker_changes():
    ws = words(" yes", " agreed", " thanks", " ok", " next", " item")  # 0-3s
    seg = Seg(0, 3, "yes agreed thanks ok next item", "en", 0.9, ws)
    out = split_by_speaker(seg, [Turn(0, 1.5, "A"), Turn(1.5, 3, "B")])
    assert [(o.speaker, o.text) for o in out] == [("A", "yes agreed thanks"), ("B", "ok next item")]
    assert out[0].start == 0 and out[1].end == 3 and out[0].confidence == 0.9


def test_single_word_flicker_does_not_create_a_new_segment():
    ws = words(" one", " two", " three", " four", " five", " six")
    seg = Seg(0, 3, "x", "en", None, ws)
    out = split_by_speaker(seg, [Turn(0, 1.5, "A"), Turn(1.5, 2.0, "B"), Turn(2.0, 3, "A")])
    assert len(out) == 1 and out[0].speaker == "A"


def test_leading_single_word_is_absorbed_and_gaps_inherit_speaker():
    ws = words(" hi", " there", " friend", " how", " are", " you")
    out = split_by_speaker(Seg(0, 3, "x", "en", None, ws), [Turn(0, 0.5, "A"), Turn(0.5, 3, "B")])
    assert len(out) == 1 and out[0].speaker == "B"
    out = split_by_speaker(Seg(0, 3, "x", "en", None, ws), [Turn(1.0, 3, "A")])  # words before the first turn
    assert len(out) == 1 and out[0].speaker == "A"


def test_roster_orders_by_first_appearance_and_uses_durations():
    segs = [Seg(10, 12, "b", "en", None, None, "S1"), Seg(0, 4, "a", "en", None, None, "S0"), Seg(4, 10, "c", "en", None, None, "S0"),
            Seg(12, 13, "d", "en", None, None, None)]
    r = speaker_roster(segs)
    assert [x["speakerId"] for x in r] == ["S0", "S1"] and r[0]["label"] == "Speaker 1"
    assert r[0]["speakingSec"] == 10.0 and r[0]["segmentCount"] == 2 and r[1]["speakingSec"] == 2.0


def run(db, tmp_path, tr, diarizer):
    object.__setattr__(settings, "storage_dir", tmp_path)
    return worker.run_once(db, tr, diarizer)


def test_pipeline_saves_speakers_and_splits_segments(db, make_job, tmp_path):
    job = make_job(params={"language": "auto", "expectedSpeakers": 2})
    d = FakeDiarizer()
    run(db, tmp_path, FakeTranscriber(), d)
    assert d.expected == 2
    c = db.conversations.find_one({"_id": job["conversationId"]})
    assert c["status"] == "ready" and c["diarizationStatus"] == "done" and "diarizationError" not in c
    segs = list(db.segments.find({"conversationId": job["conversationId"]}).sort("idx", 1))
    assert [(s["speakerId"], s["text"]) for s in segs] == [
        ("SPEAKER_01", "नमस्कार, आजची बैठक सुरू करूया"), ("SPEAKER_01", "Let's start"), ("SPEAKER_00", "with the budget")]
    assert [s["label"] for s in c["speakers"]] == ["Speaker 1", "Speaker 2"] and c["speakers"][0]["speakerId"] == "SPEAKER_01"


def test_diarization_failure_keeps_the_transcript(db, make_job, tmp_path):
    job = make_job()
    run(db, tmp_path, FakeTranscriber(), FakeDiarizer(fail=RuntimeError("CUDA out of memory")))
    c = db.conversations.find_one({"_id": job["conversationId"]})
    assert c["status"] == "ready" and c["diarizationStatus"] == "failed" and "out of memory" in c["diarizationError"]
    segs = list(db.segments.find({"conversationId": job["conversationId"]}))
    assert len(segs) == 2 and all("speakerId" not in s for s in segs)
    assert db.jobs.find_one({"_id": job["_id"]})["status"] == "succeeded"


def test_without_a_diarizer_diarization_is_skipped_with_a_reason(db, make_job, tmp_path):
    job = make_job()
    run(db, tmp_path, FakeTranscriber(), None)
    c = db.conversations.find_one({"_id": job["conversationId"]})
    assert c["status"] == "ready" and c["diarizationStatus"] == "skipped" and "HF_TOKEN" in c["diarizationError"] and c["speakers"] == []


def test_silent_audio_with_no_turns_is_done_with_no_speakers(db, make_job, tmp_path):
    job = make_job()
    run(db, tmp_path, FakeTranscriber(), FakeDiarizer(turns=[]))
    c = db.conversations.find_one({"_id": job["conversationId"]})
    assert c["diarizationStatus"] == "done" and c["speakers"] == []

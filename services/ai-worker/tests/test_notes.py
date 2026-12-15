from datetime import datetime, timedelta

import pytest
from bson import ObjectId

from app import worker
from app.config import settings
from app.jobs import utcnow
from app.notes import Line, chunk, clean, supported
from conftest import FakeTranscriber

TEXTS = ["Let's ship the beta on Friday.", "I'll send the report to the client tomorrow.",
         "We should maybe switch to Postgres later.", "Okay, we agreed: launch with the current database.",
         "Who owns the invoice template?"]
SPEAKERS = ["Priya", "Speaker 2"]
WHEN = datetime(2026, 12, 1)


def lines():
    who = ["Priya", "Speaker 2", "Priya", "Speaker 2", "Priya"]
    return [Line(i, ObjectId(), i * 5.0, t, who[i]) for i, t in enumerate(TEXTS)]


def good():
    return {
        "summary": {"text": "They planned the beta launch.", "evidence": [0, 3]},
        "topics": [{"text": "Launch timing", "evidence": [0]}],
        "takeaways": [{"text": "Launch with the current database", "evidence": [3]}],
        "decisions": [
            {"text": "Launch with the current database", "state": "agreed", "proposedBy": "Speaker 2", "quote": "we agreed: launch with the current database", "evidence": [3]},
            {"text": "Switch to Postgres", "state": "agreed", "quote": "We should maybe switch to Postgres later", "evidence": [2]},
        ],
        "tasks": [{"title": "Send the report to the client", "assignee": "Speaker 2", "priority": "high", "dueText": "tomorrow",
                   "dueDate": "2026-12-02", "quote": "I'll send the report to the client tomorrow", "evidence": [1]}],
        "questions": [{"text": "Who owns the invoice template?", "evidence": [4]}],
        "followUps": [], "quotes": [{"text": "Who owns the invoice template?", "speaker": "Priya", "evidence": [4]}],
    }


def test_valid_output_is_kept_with_dates_and_owner():
    c = clean(good(), lines(), SPEAKERS, WHEN)
    assert c.summary["ids"] == [0, 3] and len(c.decisions) == 2 and len(c.tasks) == 1 and c.dropped == 0
    t = c.tasks[0]
    assert t["assignee"] == "Speaker 2" and t["dueText"] == "tomorrow" and str(t["dueDate"]) == "2026-12-02"


def test_suggestion_marked_agreed_is_kept_but_never_invented_or_upgraded_silently():
    raw = good()
    raw["decisions"][1]["state"] = "definitely"  # invalid state falls back to the cautious value
    assert clean(raw, lines(), SPEAKERS, WHEN).decisions[1]["state"] == "tentative"


def test_fabricated_quote_drops_the_decision_and_task():
    raw = good()
    raw["decisions"][0]["quote"] = "we all signed the contract with Acme Corp"
    raw["tasks"][0]["quote"] = "I will personally fly to Delhi and hand over the invoices"
    c = clean(raw, lines(), SPEAKERS, WHEN)
    assert [d["text"] for d in c.decisions] == ["Switch to Postgres"] and c.tasks == [] and c.dropped == 2


def test_missing_or_invalid_evidence_drops_items():
    raw = good()
    raw["takeaways"] = [{"text": "No evidence"}, {"text": "Bad ids", "evidence": [99, "x", None]}, {"text": "ok", "evidence": ["3"]}]
    raw["topics"][0]["evidence"] = []
    c = clean(raw, lines(), SPEAKERS, WHEN)
    assert [t["text"] for t in c.takeaways] == ["ok"] and c.topics == [] and c.dropped == 3


def test_owner_is_never_invented():
    raw = good()
    raw["tasks"][0]["assignee"] = "Amit"  # not a speaker, not mentioned in the cited line
    assert clean(raw, lines(), SPEAKERS, WHEN).tasks[0]["assignee"] is None
    raw["tasks"][0]["assignee"] = "client"  # appears in the cited line, so it is accepted as a named party
    assert clean(raw, lines(), SPEAKERS, WHEN).tasks[0]["assignee"] == "client"
    raw["decisions"][0]["proposedBy"] = "Ghost"
    assert clean(raw, lines(), SPEAKERS, WHEN).decisions[0]["proposedBy"] is None


def test_deadline_must_be_stated_in_the_cited_lines():
    raw = good()
    raw["tasks"][0]["dueText"] = "by the end of the quarter"  # not said
    t = clean(raw, lines(), SPEAKERS, WHEN).tasks[0]
    assert t["dueText"] is None and t["dueDate"] is None


def test_implausible_or_malformed_dates_are_dropped_but_wording_is_kept():
    for bad in ("2019-01-01", "2090-01-01", "next friday", None, 12345):
        raw = good()
        raw["tasks"][0]["dueDate"] = bad
        t = clean(raw, lines(), SPEAKERS, WHEN).tasks[0]
        assert t["dueDate"] is None and t["dueText"] == "tomorrow"


def test_quotes_must_be_near_verbatim_and_defaults_are_safe():
    raw = good()
    raw["quotes"].append({"text": "We will double revenue next year, guaranteed", "speaker": "Priya", "evidence": [4]})
    c = clean(raw, lines(), SPEAKERS, WHEN)
    assert len(c.quotes) == 1 and c.dropped == 1
    assert clean({}, lines(), SPEAKERS, WHEN).summary is None
    assert clean({"decisions": "oops", "tasks": [1, None, "x"]}, lines(), SPEAKERS, WHEN).decisions == []


def test_supported_is_tolerant_but_not_loose():
    ev = "Okay, we agreed: launch with the current database."
    assert supported("we agreed launch with the current database", ev, 0.8)
    assert supported("we agreed launch with the present database", ev, 0.8)  # one word differs
    assert not supported("completely different statement about cats", ev, 0.8)
    assert not supported("ok", "Okay", 0.8) and not supported("", ev, 0.8)


def test_chunking_splits_by_size_and_keeps_order():
    ls = [Line(i, ObjectId(), i, "x" * 100, None) for i in range(10)]
    parts = chunk(ls, 400)
    assert len(parts) > 1 and [l.idx for p in parts for l in p] == list(range(10))


# ---------- end to end with a fake LLM ----------

class FakeLLM:
    def __init__(self, *responses):
        self.responses, self.calls = list(responses), []

    def generate_json(self, system, prompt):
        self.calls.append(prompt)
        r = self.responses.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


@pytest.fixture
def seeded(db):
    uid, cid = ObjectId(), ObjectId()
    db.conversations.insert_one({"_id": cid, "userId": uid, "title": "Weekly sync", "status": "ready", "date": WHEN, "languages": ["en"],
                                 "speakers": [{"speakerId": "A", "label": "Speaker 1", "customName": "Priya"}, {"speakerId": "B", "label": "Speaker 2"}]})
    db.segments.insert_many([{"conversationId": cid, "userId": uid, "idx": i, "startSec": i * 5.0, "endSec": i * 5.0 + 4, "text": t,
                              "speakerId": "A" if i % 2 == 0 else "B"} for i, t in enumerate(TEXTS)])
    job = {"userId": uid, "conversationId": cid, "type": "generate_notes", "status": "queued", "attempts": 0, "maxAttempts": 3,
           "params": {"notesLanguage": "en"}, "progress": 0, "createdAt": datetime(2026, 1, 1)}
    db.jobs.insert_one(job)
    return uid, cid, job


def go(db, llm, tmp_path):
    object.__setattr__(settings, "storage_dir", tmp_path)
    return worker.run_once(db, FakeTranscriber(), None, llm)


def test_notes_are_saved_with_evidence_as_segment_ids(db, seeded, tmp_path):
    uid, cid, job = seeded
    go(db, FakeLLM(good()), tmp_path)
    c = db.conversations.find_one({"_id": cid})
    assert c["notesStatus"] == "ready" and c["notesStale"] is False and "notesError" not in c
    note = db.notes.find_one({"conversationId": cid})
    seg_ids = {s["idx"]: s["_id"] for s in db.segments.find({"conversationId": cid})}
    assert note["summaryEvidenceSegmentIds"] == [seg_ids[0], seg_ids[3]] and note["droppedItems"] == 0
    assert db.decisions.count_documents({"conversationId": cid}) == 2
    task = db.tasks.find_one({"conversationId": cid})
    assert task["evidenceSegmentIds"] == [seg_ids[1]] and task["status"] == "pending" and task["createdBy"] == "ai"
    assert task["dueDate"] == datetime(2026, 12, 2) and db.jobs.find_one({"_id": job["_id"]})["status"] == "succeeded"


def test_prompt_uses_corrected_text_and_speaker_names_and_marks_transcript_as_data(db, seeded, tmp_path):
    uid, cid, _ = seeded
    db.segments.update_one({"conversationId": cid, "idx": 4}, {"$set": {"editedText": "Who owns the quote template?"}})
    llm = FakeLLM(good())
    go(db, llm, tmp_path)
    p = llm.calls[0]
    assert "Priya: Let's ship" in p and "Speaker 2:" in p and "quote template" in p and "invoice template" not in p
    assert "<transcript>" in p and "[0] 0:00" in p


def test_regeneration_keeps_user_edited_tasks_and_does_not_duplicate_them(db, seeded, tmp_path):
    uid, cid, _ = seeded
    go(db, FakeLLM(good()), tmp_path)
    db.tasks.update_one({"conversationId": cid}, {"$set": {"userEdited": True, "status": "completed"}})
    db.jobs.insert_one({"userId": uid, "conversationId": cid, "type": "generate_notes", "status": "queued", "attempts": 0, "maxAttempts": 3,
                        "params": {}, "createdAt": datetime(2026, 1, 2)})
    go(db, FakeLLM(good()), tmp_path)
    tasks = list(db.tasks.find({"conversationId": cid}))
    assert len(tasks) == 1 and tasks[0]["status"] == "completed"
    assert db.decisions.count_documents({"conversationId": cid}) == 2  # replaced, not doubled


def test_missing_api_key_fails_the_notes_job_but_not_the_conversation(db, seeded, tmp_path):
    uid, cid, job = seeded
    go(db, None, tmp_path)
    c = db.conversations.find_one({"_id": cid})
    assert c["status"] == "ready" and c["notesStatus"] == "failed" and "GEMINI_API_KEY" in c["notesError"]
    assert db.jobs.find_one({"_id": job["_id"]})["status"] == "failed"


def test_api_errors_are_retried_later_with_a_delay(db, seeded, tmp_path):
    uid, cid, job = seeded
    go(db, FakeLLM(RuntimeError("429 RESOURCE_EXHAUSTED")), tmp_path)
    j = db.jobs.find_one({"_id": job["_id"]})
    assert j["status"] == "queued" and j["runAfter"] > utcnow() + timedelta(seconds=10)
    assert db.conversations.find_one({"_id": cid})["notesStatus"] == "queued"
    assert go(db, FakeLLM(good()), tmp_path) is False  # still waiting: not picked up early
    db.jobs.update_one({"_id": job["_id"]}, {"$set": {"runAfter": utcnow() - timedelta(seconds=1)}})
    assert go(db, FakeLLM(good()), tmp_path) is True
    assert db.conversations.find_one({"_id": cid})["notesStatus"] == "ready"


def test_unlinkable_summary_is_an_error_not_a_made_up_link(db, seeded, tmp_path):
    uid, cid, job = seeded
    bad = good()
    bad["summary"]["evidence"] = [42]
    go(db, FakeLLM(bad), tmp_path)
    assert db.notes.count_documents({"conversationId": cid}) == 0
    assert "could not be linked" in db.jobs.find_one({"_id": job["_id"]})["error"]


def test_long_transcripts_are_chunked_and_summaries_combined(db, seeded, tmp_path, monkeypatch):
    uid, cid, _ = seeded
    object.__setattr__(settings, "notes_max_chars", 200)  # -> two chunks: lines 0-2 and 3-4
    first = {"summary": {"text": "Part one.", "evidence": [0]}, "decisions": [], "tasks": []}
    second = {"summary": {"text": "Part two.", "evidence": [3]}, "decisions": [], "tasks": []}
    llm = FakeLLM(first, second, {"summary": "Whole thing."})
    try:
        go(db, llm, tmp_path)
    finally:
        object.__setattr__(settings, "notes_max_chars", 250000)
    assert len(llm.calls) == 3 and "part 1 of 2" in llm.calls[0] and "Part 1: Part one." in llm.calls[-1]
    assert db.notes.find_one({"conversationId": cid})["summary"] == "Whole thing."


def test_new_transcript_invalidates_old_notes(db, make_job, tmp_path):
    job = make_job()
    cid, uid = job["conversationId"], job["userId"]
    db.notes.insert_one({"conversationId": cid, "userId": uid, "summary": "old"})
    db.tasks.insert_one({"conversationId": cid, "userId": uid, "title": "old"})
    db.conversations.update_one({"_id": cid}, {"$set": {"notesStatus": "ready"}})
    object.__setattr__(settings, "storage_dir", tmp_path)
    worker.run_once(db, FakeTranscriber(), None, None)
    assert db.notes.count_documents({"conversationId": cid}) == 0 and db.tasks.count_documents({"conversationId": cid}) == 0
    assert db.conversations.find_one({"_id": cid})["notesStatus"] == "none"

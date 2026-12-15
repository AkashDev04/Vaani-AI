from pathlib import Path

from .asr import PermanentError, Transcriber
from .diarize import Diarizer, speaker_roster, split_by_speaker
from .jobs import mark_succeeded, set_progress, set_stage


def safe_join(root: Path, key: str) -> Path:
    p = (root / key).resolve()
    if root.resolve() not in p.parents:
        raise PermanentError("Invalid audio location")
    return p


def process(db, job, transcriber: Transcriber, storage_root: Path, max_duration_sec: float,
            diarizer: Diarizer | None = None) -> None:
    where = {"_id": job["conversationId"], "userId": job["userId"]}
    convo = db.conversations.find_one(where)
    if not convo or not convo.get("audioKey"):
        raise PermanentError("The conversation or its audio no longer exists")
    path = safe_join(storage_root, convo["audioKey"])
    if not path.exists():
        raise PermanentError("The audio file is missing from storage")

    db.conversations.update_one(where, {"$set": {"status": "processing"}})
    params = job.get("params") or {}
    set_stage(db, job, "transcribing")
    result = transcriber.transcribe(path, params.get("language", "auto"), max_duration_sec,
                                    lambda p: set_progress(db, job, min(p, 95)), words=diarizer is not None)
    segments = result.segments

    # Speaker detection must never throw away a finished transcript: failures are recorded, not fatal.
    diar_status, diar_error = "skipped", "Speaker detection is off. Set HF_TOKEN and install requirements-diarization.txt"
    if diarizer is not None:
        try:
            set_stage(db, job, "diarizing")
            set_progress(db, job, 96)
            turns = diarizer.diarize(path, params.get("expectedSpeakers"))
            segments = [piece for s in result.segments for piece in split_by_speaker(s, turns)]
            diar_status, diar_error = "done", None
        except Exception as e:  # noqa: BLE001
            diar_status, diar_error = "failed", f"{type(e).__name__}: {e}"[:300]

    seg_scope = {"conversationId": job["conversationId"], "userId": job["userId"]}
    db.segments.delete_many(seg_scope)  # idempotent: a retry replaces earlier output
    for derived in (db.notes, db.tasks, db.decisions):  # AI output cites the old segments, so it is now invalid
        derived.delete_many(seg_scope)
    if segments:
        db.segments.insert_many([
            {**seg_scope, "idx": i, "startSec": s.start, "endSec": s.end, "text": s.text, "language": s.language,
             "confidence": s.confidence, **({"speakerId": s.speaker} if s.speaker else {})}
            for i, s in enumerate(segments)
        ])
    update = {"status": "ready", "durationSec": round(result.duration, 2), "languages": [result.language],
              "speakers": speaker_roster(segments), "diarizationStatus": diar_status, "notesStale": False,
              "notesStatus": "none"}
    ops: dict = {"$set": update | ({"diarizationError": diar_error} if diar_error else {})}
    ops["$unset"] = {"notesGeneratedAt": "", "notesError": "", **({} if diar_error else {"diarizationError": ""})}
    db.conversations.update_one(where, ops)
    mark_succeeded(db, job)

# Architecture (finalized in phase 0, updated each phase)

```
React (Vite) --/api--> Express API --> MongoDB (users, conversations, segments, notes, tasks, decisions, jobs)
                           |                     ^
                           | audio (local disk / R2 later)
                           v                     |
                      Python AI worker  --polls jobs collection (phase 2+), runs on the user's GPU laptop
```
- **Queue:** MongoDB `jobs` collection, no Redis. A unique partial index allows one active job per conversation+type. Workers claim jobs atomically; attempts/maxAttempts give retries.
- **Auth:** 15-minute JWT access token (kept in memory in the browser) + 7-day refresh token in an httpOnly cookie scoped to `/api/auth`. Passwords hashed with bcryptjs (pure JS, no native build on Windows).
- **Isolation:** every query filters by `userId`; `audioKey` is never returned to clients.
- **Evidence rule:** `evidenceSegmentIds` is required and non-empty on tasks, decisions, notes, takeaways, topics, questions, follow-ups and quotes.
- **Deletion:** `services/deletion.ts` removes audio first (abort and keep records if that fails, so retry is possible), then every derived collection listed in `DERIVED`, then the conversation. New derived collections must be added there.
- **Stale notes:** `markNotesStale()` flags a conversation after transcript/speaker corrections.
- **Deviations from the approved plan:** no `packages/shared` yet (types are small; revisit if duplication grows); FastAPI worker is health-only until phase 2.

## Phase 2 additions
- Upload path: browser -> `POST /conversations/:id/audio` -> temp file -> validation -> `StorageProvider.putFile` -> job row (unique active job) -> conversation `queued`.
- Worker: `claim_next` -> `pipeline.process` (loads audio via `safe_join`, runs `Transcriber`, replaces segments, sets `ready`) -> `mark_succeeded` / `mark_failed` (retry or fail). The `Transcriber` protocol keeps the model swappable (Faster-Whisper now, other providers after benchmarking).
- Status contract for the UI: `GET /conversations/:id/status` returns conversation status plus the latest job (attempts, progress, short error).

## Phase 3 additions
- Worker pipeline: transcribe (with word timestamps when diarizing) -> pyannote on in-memory 16 kHz audio (PyAV decode, so mp3/m4a/webm work) -> `split_by_speaker` -> segments + `speaker_roster` -> conversation (`diarizationStatus`). OOM on GPU falls back to CPU for diarization.
- Playback: `POST /conversations/:id/audio-url` -> `/api/audio/:token` (no auth header needed by <audio>; token bound to user + conversation, 15 min).
- Corrections: segment PATCH stores `editedText` (original kept) and/or `speakerId`; speaker PATCH sets `customName`; both call `markNotesStale`.

## Phase 4 additions
- `POST /conversations/:id/notes/generate` -> job `generate_notes` (unique active job per conversation+type) -> worker `notes.generate_notes`: build numbered transcript lines (corrected text, speaker names) -> chunk -> Gemini JSON -> `clean()` grounding checks -> `save()` (Note upsert, decisions replaced, AI tasks replaced except user-edited/progressed ones) -> `notesStatus: ready`.
- State on the conversation: `notesStatus` (none/queued/processing/ready/failed), `notesError`, `notesStale` (set by corrections when notes exist), `notesGeneratedAt`.
- Evidence links: items store segment ObjectIds; the UI resolves them against the loaded transcript; Tasks/Decisions pages deep-link with `?segment=<id>`.
- Derived-data rule: any new transcript for a conversation deletes its notes, tasks and decisions (they cite replaced segments).

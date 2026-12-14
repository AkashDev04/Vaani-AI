# Development log

## Phase 1 (foundation)
- Chose bcryptjs over argon2 (no native compile on Windows), Express 4, Tailwind 4, no Redis.
- Dropped `packages/shared` for now to keep scope small.
- Added `notesStale`, evidence validators and a deletion service up front because of the approved refinements.
- Tests mock the User/Conversation models because no MongoDB was available in the build sandbox; `scripts/smoke.mjs` covers the live-database path.
- Hit and fixed: npm workspace install dropped runtime deps once (reinstalled), vitest mock hoisting, pytest import path.

## Phase 2 (recording and speech recognition)
- Upload: multer to a temp file, ownership check first, extension + magic-byte sniffing, temp file always removed. Key = userId/conversationId.ext, never returned to clients.
- Queue stays in MongoDB: worker claims atomically, increments attempts, requeues on transient errors, fails permanently on PermanentError, reclaims stale locks.
- STORAGE_DIR relative paths now resolve from the repo root in both API and worker (otherwise they pointed at different folders).
- Bug caught by tests: Python `\w` splits Devanagari words at vowel signs, which would have inflated WER; normalisation now strips punctuation by Unicode category.
- Docker compose bind-mounts ./storage so a native GPU worker and the containerised API share audio.
- Whisper default left at `small` (provisional) per the benchmark-first requirement.

## Phase 3 (speakers, playback, analytics)
- Analytics are computed on the fly from segment spans, not stored pyannote turns, so user corrections stay the single source of truth. Conversation.speakers totals are re-synced after each reassignment (dashboard strips).
- Splitting segments at speaker changes uses word timestamps with flicker smoothing (runs under 2 words are absorbed). Words are used for splitting only and not stored.
- Diarization failure is non-fatal by design; `reprocess` re-runs everything but is refused after corrections to avoid overwriting them.
- Audio playback: signed 15-minute link in the URL (HMAC secret derived from the access secret, so tokens are not interchangeable), Range support, token redacted from logs, link dies with the conversation (tested). The UI refreshes an expired link and resumes at the same position.
- `markNotesStale` now only flags conversations that already have notes.
- Test-caught mistakes: fake transcript words did not cover the text (so split text was shortened); one wrong assertion. Real splitting always joins the words Whisper produced.

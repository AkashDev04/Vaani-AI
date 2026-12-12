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

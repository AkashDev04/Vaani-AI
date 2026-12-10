# Development log

## Phase 1 (foundation)
- Chose bcryptjs over argon2 (no native compile on Windows), Express 4, Tailwind 4, no Redis.
- Dropped `packages/shared` for now to keep scope small.
- Added `notesStale`, evidence validators and a deletion service up front because of the approved refinements.
- Tests mock the User/Conversation models because no MongoDB was available in the build sandbox; `scripts/smoke.mjs` covers the live-database path.
- Hit and fixed: npm workspace install dropped runtime deps once (reinstalled), vitest mock hoisting, pytest import path.

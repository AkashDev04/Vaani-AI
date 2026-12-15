# Project status

**Current: Phase 4 complete (AI conversation intelligence).** Next: Phase 5.

## Done
- Phases 1-3: auth, dashboard, recording/upload, Faster-Whisper worker + benchmark, pyannote speakers, corrections, playback, speaker analytics, permanent deletion.
- Phase 4:
  - Worker `generate_notes` job: Gemini produces summary, topics, takeaways, decisions (agreed/tentative), tasks (owner/deadline only if stated), unresolved questions, follow-ups, important quotes. Uses corrected text and speaker names. Long transcripts are split into parts and the part summaries combined.
  - Grounding checks before anything is saved (see README): evidence line numbers must exist, decisions/tasks/quotes need an exact-quote match in the cited lines, owners and deadlines must appear in the cited lines, uncertain decision state becomes tentative, an unlinkable summary is an error. Dropped-item count is stored and shown.
  - Notes failures never fail the conversation; rate-limit/API errors retry with a growing delay; a missing key gives a clear message.
  - Regeneration replaces untouched AI items but keeps tasks you edited or completed (no duplicates). A new transcript run clears notes that cited the old lines.
  - API: generate (explicit, user-triggered), `GET /notes`, `GET/PATCH /tasks`, `GET /decisions`.
  - Web: AI notes tab (evidence chips that play the audio and expand the exact lines, stale banner, language choice), live Tasks and Decisions pages with "see where it was said" links that jump to and highlight the transcript line; dashboard decisions/tasks counts now fill with real data.

## Verified in the build environment
API typecheck + 61 tests, web typecheck + build, 39 worker tests (grounding rules, persistence, retries, chunking, regeneration against a fake LLM).

## NOT verified (needs your machine)
The real Gemini call (no key or network here; SDK usage follows google-genai's `generate_content` with JSON output but is untested), the actual quality and drop-rate of notes on Marathi/Hindi/Kannada/code-mixed transcripts, free-tier limits for your key, live MongoDB, browser UI, `npm run smoke`.

## Known limitations
- Grounding checks catch invented quotes, owners, dates and evidence ids; they cannot prove a takeaway or summary is faithful. If the model translates a quote instead of copying it, a valid item can be dropped (see the dropped count; try "original language" notes).
- Relative deadlines ("tomorrow") are converted to a date by the model relative to the conversation date; the stated wording is always shown beside it.
- Notes generation needs the worker running on a machine that has the Gemini key (a deliberate privacy choice; revisited in phase 6 deployment).
- Task editing is limited to completing/reopening in the UI (the API also accepts title, owner, priority, due date); full task management is phase 5.

# Project status

**Current: Phase 3 complete (speakers, corrections, playback, analytics).** Next: Phase 4 (AI notes).

## Done
- Phase 1: auth, conversation CRUD, dashboard, models with evidence rules, permanent deletion, Docker, CI.
- Phase 2: browser recording and upload, validation, job queue, Faster-Whisper worker, transcript view, ASR benchmark script.
- Phase 3:
  - Worker: pyannote diarization after transcription; segments are split where the speaker changes (using word timestamps); speaker roster and times saved. Diarization failure or missing HF token never loses the transcript (`diarizationStatus`: done / skipped / failed, with reason).
  - API: rename speakers, add speaker, reassign a segment's speaker, edit segment text (original preserved, restore supported), `GET /analytics`, signed expiring audio links with HTTP Range streaming, `POST /reprocess` (only before corrections), optional expected speaker count.
  - Web: audio player with click-a-line-to-play and live highlight, speaker colours, rename/reassign/edit UI, speaker analytics tab (duration, percentage, segments, turns, silence, speaker changes, timeline chart, comparison bars), Analytics overview page.
  - Edits flag AI notes as stale (`notesStale`) once notes exist; the regenerate button arrives with phase 4.

## Verified in the build environment
API typecheck + 51 tests, web typecheck + build, 21 worker tests (queue, pipeline, speaker splitting/assignment against fakes), worker code compiles.

## NOT verified (needs your machine)
pyannote itself (HF models cannot be downloaded here), GPU memory with Whisper + pyannote together, real diarization accuracy on Marathi/Hindi/Kannada, word-timestamp quality for Indic languages, live MongoDB, `npm run smoke`, browser audio playback and the UI visuals, Docker.

## Known limitations
- Speaking time comes from segment time spans with corrections applied (not raw pyannote turns), so it updates when you reassign a speaker. Overlapping speech is not modelled.
- Speaker splitting depends on Whisper word timestamps; if they are poor for a language, speaker boundaries inside a long segment will be rough. Corrections are the fix.
- Speaker ids are per conversation: no cross-conversation voice identity.
- Audio links are same-origin only for now (cross-origin hosting is handled in phase 6).
- Phase 2 limits still apply (provisional Whisper model, per-file language detection, no resumable upload).

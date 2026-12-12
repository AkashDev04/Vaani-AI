# Project status

**Current: Phase 2 complete (recording, upload, transcription).** Next: Phase 3 (speakers).

## Done (phase 1 + 2)
- Phase 1: auth, conversation CRUD, dashboard, models with evidence rules, permanent deletion, Docker, CI, docs.
- Phase 2:
  - Browser recording (MediaRecorder, timer, preview, 120 min cap) and file upload (WAV/MP3/M4A/WebM/OGG/FLAC, 200 MB cap) with consent checkbox, metadata and language hint.
  - API: `POST /conversations/:id/audio` (ownership checked before the body is accepted, extension + magic-byte validation, size limit, rate limit, one active job per conversation), `GET /status`, `POST /retry`, `GET /segments`.
  - Python worker: atomic job claim, retries up to maxAttempts, stale-lock recovery, permanent-failure handling (missing audio, too long), idempotent segment writes, progress updates, Faster-Whisper integration.
  - Web: transcript view with timestamps and language tags, live status polling, retry button.
  - `scripts/benchmark_asr.py`: model-size benchmark (speed, peak GPU memory, WER/CER).

## Verified in the build environment
API typecheck + 33 tests, web typecheck + build, 11 worker tests (job queue and pipeline against an in-memory Mongo, fake transcriber), benchmark script compiles and its helpers run.

## NOT verified (needs your machine)
Faster-Whisper itself (models can't be downloaded here), CUDA on the RTX 2050, the benchmark results, a real Marathi/Hindi/Kannada transcript, live MongoDB, browser microphone recording, Docker compose.

## Known limitations
- Default `WHISPER_MODEL=small` is provisional until you run the benchmark.
- Language is detected once per file (or per 30 s window with `WHISPER_MULTILINGUAL=1`, experimental), so each segment is tagged with the file-level language. Code-switched speech may be transcribed imperfectly.
- Speakers, playback sync, transcript editing, AI notes: phases 3-4.
- Recording is held in browser memory until upload; very long recordings use a lot of RAM. Upload has no progress bar and does not resume after a network failure (you can retry).
- The refresh token cannot be revoked server-side; local-disk overwrite on delete is best-effort.

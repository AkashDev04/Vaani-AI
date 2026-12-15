# Vaani AI

Multilingual (Marathi, Hindi, Kannada, English) conversation intelligence: speaker-wise transcripts, notes, decisions and tasks, each linked to transcript evidence.

**Status: Phase 4 of 6 (AI notes, decisions and tasks with transcript evidence).** See `PROJECT_STATUS.md`.

## Requirements
Node 22+, Python 3.11+, and MongoDB (Docker, or a free MongoDB Atlas M0 URI).

## Setup (Windows PowerShell; same commands elsewhere except the copy line)
```
copy .env.example .env            # then fill JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (command is inside the file)
npm install
docker compose up -d mongo        # skip if using Atlas; put its URI in .env MONGODB_URI
npm run dev:api                   # terminal 1 -> http://localhost:4000/api/health
npm run dev:web                   # terminal 2 -> http://localhost:5173
```
Open http://localhost:5173, create an account, explore the dashboard.

## Verify
```
npm run typecheck
npm test                          # 61 API tests (no database needed)
npm run build
npm run smoke                     # end-to-end check; needs the API + MongoDB running
cd services/ai-worker && python -m venv .venv && .venv\Scripts\activate && pip install -r requirements-dev.txt && pytest   # 39 worker tests
```
Everything in Docker instead: `docker compose up --build` (add `--profile ai` for the Python service).

## Transcription worker (phase 2)
Recording and upload need only the API + web. To actually transcribe, run the worker on the GPU machine:
```
cd services/ai-worker
python -m venv .venv ; .venv\Scripts\activate
pip install -r requirements.txt -r requirements-asr.txt
python -m app.worker            # polls MongoDB for jobs; first run downloads the Whisper model
```
If CUDA fails to load on Windows, set `WHISPER_DEVICE=cpu` in `.env` to confirm everything else works, then follow the faster-whisper README for the CUDA 12 / cuDNN 9 libraries (not verified here).
`SMOKE_WAIT_WORKER=1 npm run smoke` also waits for a real transcript.

### Speaker detection (phase 3, optional but recommended)
1. Create a free Hugging Face account and a read token; put it in `.env` as `HF_TOKEN`.
2. While signed in, open the model pages for `pyannote/speaker-diarization-3.1` and `pyannote/segmentation-3.0` and accept the terms (pyannote may have newer pipelines; follow its README if these have moved).
3. In the worker venv, install the CUDA build of PyTorch first, then pyannote (check pytorch.org for the right CUDA tag; `cu121` shown):
```
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu121
pip install -r requirements-diarization.txt
```
4. Restart `python -m app.worker`. The log says "speaker detection on" or why it is off. Without `HF_TOKEN` transcripts still work, just without speaker labels (the UI offers "Run again" after you add it).
If the 4 GB GPU runs out of memory with Whisper loaded, set `DIARIZATION_DEVICE=cpu` (slower, safer). Running torch and CTranslate2 together on Windows can hit CUDA library clashes; this is not verified here.

### AI notes (phase 4)
1. Create a key in Google AI Studio and put it in `.env` as `GEMINI_API_KEY`. Open the AI Studio rate-limit page to see which models your key can use and the limits; set `GEMINI_MODEL` accordingly (the default is a placeholder that may be retired).
2. In the worker venv: `pip install -r requirements-llm.txt`, then restart `python -m app.worker` (its log says "AI notes on").
3. Open a transcribed conversation, "AI notes" tab, "Generate notes". It is an explicit action because **transcript text is sent to Google's Gemini API** (audio never is). Read Google's terms on how free-tier prompts may be used before sending anything sensitive.

How grounding works: the model must cite transcript line numbers for every item, plus an exact quote for each decision, task and important statement. The worker drops anything that cites lines that do not exist, quotes that are not (nearly) in the cited lines, and deadlines or owners that are not in them. Suggestions are never silently upgraded to decisions. The notes page says how many items were dropped. Evidence shows what an item is based on; it is not proof the model read it correctly, so open the lines.

### Choose the Whisper model first (do this before relying on results)
Put 5-10 short clips (Marathi, Hindi, Kannada, English, mixed) in `benchmark_clips/`; add `clip.txt` with the true text next to a clip for WER.
```
python scripts/benchmark_asr.py --clips ../../benchmark_clips --models small medium large-v3
```
Pick the most accurate model that stays under about 3500 MB of GPU memory and runs faster than real time, then set `WHISPER_MODEL`. Try `--multilingual` for code-switched clips.

## Layout
`apps/api` Express + TypeScript | `apps/web` React + TypeScript + Tailwind | `services/ai-worker` Python FastAPI | `docker/` | `docs/`

## Privacy by design (Phase 1 foundation)
- Delete a conversation or your account: audio is overwritten then removed, then all transcripts, notes, tasks, decisions and jobs.
- AI-generated tasks, decisions, notes and takeaways cannot be saved without transcript evidence.
- Notes carry a `notesStale` flag so edits can prompt regeneration (wired up in phases 3-4).
- Limit: overwriting a file is best-effort on SSDs and journaling file systems. Cloud storage (phase 6) deletes the object.

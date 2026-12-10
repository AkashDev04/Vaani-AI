# Vaani AI

Multilingual (Marathi, Hindi, Kannada, English) conversation intelligence: speaker-wise transcripts, notes, decisions and tasks, each linked to transcript evidence.

**Status: Phase 1 of 6 (foundation).** See `PROJECT_STATUS.md`.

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
npm test                          # 24 API tests (no database needed)
npm run build
npm run smoke                     # end-to-end check; needs the API + MongoDB running
cd services/ai-worker && python -m venv .venv && .venv\Scripts\activate && pip install -r requirements-dev.txt && pytest
```
Everything in Docker instead: `docker compose up --build` (add `--profile ai` for the Python service).

## Layout
`apps/api` Express + TypeScript | `apps/web` React + TypeScript + Tailwind | `services/ai-worker` Python FastAPI | `docker/` | `docs/`

## Privacy by design (Phase 1 foundation)
- Delete a conversation or your account: audio is overwritten then removed, then all transcripts, notes, tasks, decisions and jobs.
- AI-generated tasks, decisions, notes and takeaways cannot be saved without transcript evidence.
- Notes carry a `notesStale` flag so edits can prompt regeneration (wired up in phases 3-4).
- Limit: overwriting a file is best-effort on SSDs and journaling file systems. Cloud storage (phase 6) deletes the object.

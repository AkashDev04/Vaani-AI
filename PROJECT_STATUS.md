# Project status

**Current: Phase 1 complete (foundation).** Next: Phase 2.

## Done
- Monorepo, npm workspaces, CI workflow, Docker dev setup, `.env.example`
- API: register/login/refresh/logout/me, password-confirmed account deletion, conversation metadata CRUD with search/filter, permanent deletion, dashboard overview endpoint, helmet/CORS/rate limits/validation/logging
- Data models for all planned collections with evidence validation and one-active-job index
- Web: auth pages, dashboard, conversations list with permanent-delete flow, settings (theme, delete account), placeholders for later phases, light/dark theme
- Python worker skeleton (`/health`)

## Verified in the build environment
API typecheck, 24 API tests, API build, web typecheck and build, worker pytest, smoke script syntax.

## NOT verified (needs your machine)
Live MongoDB (no Mongo here), `npm run smoke`, Docker compose, browser rendering and visual polish.

## Known limitations
Placeholder pages for recording, tasks, decisions, analytics, search. Refresh tokens are stateless (no server-side revocation or rotation tracking). Local-disk overwrite is best-effort.

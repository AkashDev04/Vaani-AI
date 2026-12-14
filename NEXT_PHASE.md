# Phase 4: AI conversation intelligence
1. Gemini client (key from `GEMINI_API_KEY`, server-side only; only transcript text leaves the machine, never audio). Free quota must be re-checked before building.
2. Prompt + JSON-schema output: summary, topics, takeaways, decisions (agreed vs tentative), tasks (owner/due only when stated), pending items, follow-ups, unresolved questions, important quotes.
3. Grounding: the model cites segment ids; the server rejects any item without valid ids and checks quoted text against the segment. Unverifiable items are dropped or flagged, never saved (the evidence validators already enforce this at the database level).
4. Chunking for long transcripts, then merge; use corrected text and speaker names.
5. Regenerate notes (button + `notesStale` banner); keep manual task/decision edits across regeneration.
6. Decisions and tasks pages start filling with real data; dashboard decisions panel goes live.
Needs from you: Gemini API key; a couple of real transcripts (or recordings) to test grounding quality.

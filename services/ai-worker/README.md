# AI worker

Phase 1 ships only the service skeleton (`/health`). Phase 2 adds the job-polling worker and
Faster-Whisper, including the model-size benchmark on the RTX 2050 (`scripts/`).

```
python -m venv .venv && .venv\Scripts\activate      # Windows (use source .venv/bin/activate elsewhere)
pip install -r requirements-dev.txt
pytest
uvicorn app.main:app --port 8000
```

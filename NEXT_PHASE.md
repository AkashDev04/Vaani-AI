# Phase 2: audio recording and speech recognition

1. Browser recording (MediaRecorder) + file upload (WAV/MP3/M4A/WebM), size/duration limits, validation, storage via `StorageProvider`.
2. **Benchmark first:** `services/ai-worker/scripts/benchmark_asr.py` runs Faster-Whisper on the RTX 2050 4 GB across sizes (small/medium/large-v3, int8_float16) on the user's Marathi/Hindi/Kannada/mixed clips, recording WER (if reference text), speed and peak VRAM. Pick the default from results; optionally compare Sarvam AI.
3. Worker loop: atomic job claim, retries, progress, error states; API status endpoint; transcript view with timestamps and language tags.
4. Needs from the user: a few short recorded clips with reference text if possible; HF token not needed until phase 3.

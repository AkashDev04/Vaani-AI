# Phase 3: speaker diarization and playback
1. pyannote.audio 3.1 in the worker (needs HF_TOKEN + accepting the model terms on Hugging Face); run after transcription, assign speakers to segments by maximum time overlap; GPU memory handled by running stages sequentially.
2. Speaker-wise transcript, rename speakers, reassign a segment's speaker; each edit calls `markNotesStale`.
3. Transcript text correction (`editedText`), keeping the original.
4. Audio playback with click-a-segment-to-play (authenticated audio streaming with Range support).
5. Speaker analytics from diarized duration (not word counts): speaking time, percentage, segment counts, timeline chart, comparison chart.
6. Decide on WhisperX only if benchmark results justify it.
Needs from you: Hugging Face token; the benchmark results (model chosen, any CUDA issues).

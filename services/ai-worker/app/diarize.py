"""Speaker diarization (pyannote) and the logic that merges it with the transcript."""
from collections import defaultdict
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Protocol

from .asr import Seg


@dataclass
class Turn:
    start: float
    end: float
    speaker: str


class Diarizer(Protocol):
    def diarize(self, path: Path, expected_speakers: int | None = None) -> list[Turn]: ...


class PyannoteDiarizer:
    """pyannote.audio pipeline. Needs HF_TOKEN and the model terms accepted on Hugging Face."""

    def __init__(self, hf_token: str, device: str = "auto", model: str = "pyannote/speaker-diarization-3.1"):
        import torch
        from pyannote.audio import Pipeline

        try:
            pipe = Pipeline.from_pretrained(model, token=hf_token)  # pyannote 4.x
        except TypeError:
            pipe = Pipeline.from_pretrained(model, use_auth_token=hf_token)  # pyannote 3.x
        if pipe is None:
            raise RuntimeError("Could not load the pyannote model: check HF_TOKEN and accept the model terms on huggingface.co")
        self.device = ("cuda" if torch.cuda.is_available() else "cpu") if device == "auto" else device
        self.pipe = pipe.to(torch.device(self.device))

    def _run(self, waveform, kwargs):
        out = self.pipe({"waveform": waveform, "sample_rate": 16000}, **kwargs)
        annotation = getattr(out, "speaker_diarization", out)  # 4.x returns an object, 3.x an Annotation
        return [Turn(t.start, t.end, spk) for t, _, spk in annotation.itertracks(yield_label=True)]

    def diarize(self, path, expected_speakers=None):
        import torch
        from faster_whisper.audio import decode_audio  # PyAV decoding: handles mp3/m4a/webm without ffmpeg installs

        waveform = torch.from_numpy(decode_audio(str(path), sampling_rate=16000)).unsqueeze(0)
        kwargs = {"num_speakers": expected_speakers} if expected_speakers else {}
        try:
            return self._run(waveform, kwargs)
        except RuntimeError as e:
            if self.device == "cuda" and "out of memory" in str(e).lower():  # 4 GB GPU: fall back to CPU
                torch.cuda.empty_cache()
                self.pipe.to(torch.device("cpu"))
                self.device = "cpu"
                return self._run(waveform, kwargs)
            raise


def speaker_at(start: float, end: float, turns: list[Turn], tolerance: float = 1.0) -> str | None:
    """Speaker with the most overlap; otherwise the nearest turn within `tolerance` seconds."""
    overlap: dict[str, float] = defaultdict(float)
    for t in turns:
        ov = min(end, t.end) - max(start, t.start)
        if ov > 0:
            overlap[t.speaker] += ov
    if overlap:
        return max(overlap, key=overlap.get)
    mid = (start + end) / 2
    best, dist = None, tolerance
    for t in turns:
        d = 0 if t.start <= mid <= t.end else min(abs(mid - t.start), abs(mid - t.end))
        if d <= dist:
            best, dist = t.speaker, d
    return best


def split_by_speaker(seg: Seg, turns: list[Turn], min_words: int = 2) -> list[Seg]:
    """Assigns a speaker to a segment; with word timestamps, splits it where the speaker changes."""
    if not seg.words:
        return [replace(seg, speaker=speaker_at(seg.start, seg.end, turns))]
    labelled = [(w, speaker_at(w.start, w.end, turns)) for w in seg.words]
    last = None  # unlabeled words (e.g. in silence gaps) inherit the previous speaker, or the next one
    filled = []
    for w, sp in labelled:
        last = sp or last
        filled.append([w, last])
    nxt = None
    for item in reversed(filled):
        nxt = item[1] or nxt
        item[1] = nxt

    runs: list[list] = []
    for w, sp in filled:
        if runs and runs[-1][0] == sp:
            runs[-1][1].append(w)
        else:
            runs.append([sp, [w]])
    merged: list[list] = []
    for sp, ws in runs:  # absorb flicker: runs shorter than min_words join the previous run
        if merged and (len(ws) < min_words or merged[-1][0] == sp):
            merged[-1][1].extend(ws)
        else:
            merged.append([sp, ws])
    if len(merged) > 1 and len(merged[0][1]) < min_words:
        merged[1][1] = merged[0][1] + merged[1][1]
        merged.pop(0)

    return [Seg(ws[0].start, ws[-1].end, "".join(w.word for w in ws).strip(), seg.language, seg.confidence, None, sp)
            for sp, ws in merged]


def speaker_roster(segments: list[Seg]) -> list[dict]:
    """Speakers in order of first appearance, with speaking time from segment spans (not word counts)."""
    order: list[str] = []
    sec: dict[str, float] = defaultdict(float)
    count: dict[str, int] = defaultdict(int)
    for s in sorted(segments, key=lambda x: x.start):
        if s.speaker is None:
            continue
        if s.speaker not in order:
            order.append(s.speaker)
        sec[s.speaker] += max(0.0, s.end - s.start)
        count[s.speaker] += 1
    return [{"speakerId": sp, "label": f"Speaker {i + 1}", "speakingSec": round(sec[sp], 1), "segmentCount": count[sp]}
            for i, sp in enumerate(order)]

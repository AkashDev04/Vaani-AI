import math
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Protocol


class PermanentError(Exception):
    """A failure that retrying cannot fix (missing audio, too long, ...)."""


@dataclass
class Word:
    start: float
    end: float
    word: str  # includes its leading space, as Whisper emits it


@dataclass
class Seg:
    start: float
    end: float
    text: str
    language: str
    confidence: float | None
    words: list[Word] | None = None
    speaker: str | None = None


@dataclass
class Result:
    language: str
    duration: float
    segments: list[Seg]


class Transcriber(Protocol):
    def transcribe(self, path: Path, language: str, max_duration_sec: float,
                   on_progress: Callable[[int], None], words: bool = False) -> Result: ...


class FasterWhisperTranscriber:
    """Faster-Whisper wrapper. The model loads once and is reused for every job."""

    def __init__(self, model_size: str, device: str = "auto", compute_type: str = "auto", multilingual: bool = False):
        from faster_whisper import WhisperModel  # heavy import, kept out of tests
        import ctranslate2

        if device == "auto":
            device = "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
        if compute_type == "auto":
            compute_type = "int8_float16" if device == "cuda" else "int8"
        self.device, self.compute_type, self.multilingual = device, compute_type, multilingual
        self.model = WhisperModel(model_size, device=device, compute_type=compute_type)

    def transcribe(self, path, language, max_duration_sec, on_progress, words=False):
        opts = dict(beam_size=5, vad_filter=True, condition_on_previous_text=False, word_timestamps=words)
        if language != "auto":
            opts["language"] = language
        elif self.multilingual:
            opts["multilingual"] = True  # per-window language detection, for code-switching
        segments, info = self.model.transcribe(str(path), **opts)
        if info.duration > max_duration_sec:
            raise PermanentError(f"Audio is {info.duration / 60:.0f} min; the limit is {max_duration_sec / 60:.0f} min")
        out: list[Seg] = []
        for s in segments:  # lazy generator: decoding happens here
            text = s.text.strip()
            if text:
                conf = max(0.0, min(1.0, math.exp(s.avg_logprob))) if s.avg_logprob is not None else None
                ws = [Word(w.start, w.end, w.word) for w in (s.words or [])] if words else None
                out.append(Seg(round(s.start, 2), round(s.end, 2), text, info.language,
                               round(conf, 3) if conf is not None else None, ws or None))
            on_progress(min(99, int(100 * s.end / max(info.duration, 1))))
        return Result(info.language, info.duration, out)

"""Benchmark Faster-Whisper model sizes on YOUR hardware before choosing the default.

Put clips in a folder (wav/mp3/m4a/webm). Optional reference transcript: same name with .txt
(clip1.wav + clip1.txt). From services/ai-worker:

  python scripts/benchmark_asr.py --clips ../../benchmark_clips --models small medium large-v3

Reports per model: load time, peak GPU memory, speed (x realtime), and WER/CER where references exist.
Models that run out of memory are recorded as OOM, not crashes. Results are also saved to CSV.
"""
import argparse
import csv
import statistics
import subprocess
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.metrics import cer, wer  # noqa: E402

AUDIO = {".wav", ".mp3", ".m4a", ".webm", ".ogg", ".flac", ".mp4"}


def gpu_used_mb():
    try:
        out = subprocess.check_output(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"],
                                      text=True, stderr=subprocess.DEVNULL)
        return int(out.strip().splitlines()[0])
    except Exception:
        return None


class PeakGpu:
    def __enter__(self):
        self.peak, self._stop = gpu_used_mb() or 0, threading.Event()
        self._t = threading.Thread(target=self._poll, daemon=True)
        self._t.start()
        return self

    def _poll(self):
        while not self._stop.is_set():
            self.peak = max(self.peak, gpu_used_mb() or 0)
            time.sleep(0.25)

    def __exit__(self, *a):
        self._stop.set()
        self._t.join()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--clips", required=True, type=Path)
    ap.add_argument("--models", nargs="+", default=["small", "medium", "large-v3"])
    ap.add_argument("--device", default="auto")
    ap.add_argument("--compute-type", default="auto")
    ap.add_argument("--language", default="auto", help="auto | mr | hi | en | kn")
    ap.add_argument("--multilingual", action="store_true", help="per-window language detection (code-switching)")
    ap.add_argument("--out", type=Path, default=Path("benchmark_results.csv"))
    a = ap.parse_args()

    clips = sorted(p for p in a.clips.iterdir() if p.suffix.lower() in AUDIO)
    if not clips:
        sys.exit(f"No audio clips found in {a.clips}")
    from app.asr import FasterWhisperTranscriber  # needs: pip install -r requirements-asr.txt

    rows = []
    for model in a.models:
        print(f"\n=== {model} ===", flush=True)
        try:
            t0 = time.time()
            with PeakGpu() as gpu:
                tr = FasterWhisperTranscriber(model, a.device, a.compute_type, a.multilingual)
                load_s = time.time() - t0
                per_clip = []
                for clip in clips:
                    t1 = time.time()
                    res = tr.transcribe(clip, a.language, 1e9, lambda p: None)
                    wall = time.time() - t1
                    text = " ".join(s.text for s in res.segments)
                    ref_file = clip.with_suffix(".txt")
                    ref = ref_file.read_text(encoding="utf-8") if ref_file.exists() else None
                    per_clip.append(dict(clip=clip.name, lang=res.language, audio_s=res.duration, wall_s=wall,
                                         wer=wer(ref, text) if ref else None, cer=cer(ref, text) if ref else None))
                    print(f"  {clip.name}: {res.duration / max(wall, .01):.1f}x realtime, lang={res.language}"
                          + (f", WER={per_clip[-1]['wer']:.2f}" if ref else ""), flush=True)
            speed = sum(c["audio_s"] for c in per_clip) / max(sum(c["wall_s"] for c in per_clip), .01)
            wers = [c["wer"] for c in per_clip if c["wer"] is not None]
            cers = [c["cer"] for c in per_clip if c["cer"] is not None]
            rows.append(dict(model=model, device=tr.device, compute=tr.compute_type, status="ok", load_s=round(load_s, 1),
                             peak_gpu_mb=gpu.peak or "n/a", x_realtime=round(speed, 2),
                             mean_wer=round(statistics.mean(wers), 3) if wers else "n/a",
                             mean_cer=round(statistics.mean(cers), 3) if cers else "n/a"))
            del tr
        except (RuntimeError, MemoryError) as e:  # CUDA OOM surfaces as RuntimeError
            rows.append(dict(model=model, status=f"FAILED: {str(e)[:60]}"))
            print(f"  failed: {e}")

    cols = ["model", "device", "compute", "status", "load_s", "peak_gpu_mb", "x_realtime", "mean_wer", "mean_cer"]
    print("\n" + " | ".join(cols))
    for r in rows:
        print(" | ".join(str(r.get(c, "")) for c in cols))
    with a.out.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    print(f"\nSaved {a.out}. Pick the most accurate model that stays under ~3500 MB GPU and runs faster than 1x realtime.")


if __name__ == "__main__":
    main()

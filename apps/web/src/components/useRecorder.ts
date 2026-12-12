import { useCallback, useEffect, useRef, useState } from 'react';

export function useRecorder(maxSec: number) {
  const [state, setState] = useState<'idle' | 'recording' | 'done'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const stop = useCallback(() => { if (rec.current?.state === 'recording') rec.current.stop(); }, []);

  const start = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        window.clearInterval(timer.current);
        setBlob(new Blob(chunks, { type: r.mimeType }));
        setState('done');
      };
      r.start(1000);
      rec.current = r;
      setElapsed(0);
      setState('recording');
      timer.current = window.setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch {
      setError('Microphone access is blocked. Allow it in your browser settings, or upload a file instead.');
    }
  }, []);

  useEffect(() => { if (state === 'recording' && elapsed >= maxSec) stop(); }, [elapsed, maxSec, state, stop]);
  useEffect(() => () => { window.clearInterval(timer.current); rec.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  const reset = () => { setBlob(null); setElapsed(0); setState('idle'); };
  return { state, elapsed, blob, error, start, stop, reset };
}

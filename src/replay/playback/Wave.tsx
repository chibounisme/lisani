import { useEffect, useState } from "react";
import type { Span } from "../../desktop";
import type { AudioTrack } from "../../records/pcm";
import { readPeaks } from "./peaks";

type WaveData = { key: string; path: string };

function waveform(peaks: number[]) {
  return peaks
    .map((peak, i) => {
      if (peak < 0) return "";
      const h = Math.max(1, Math.sqrt(peak) * 27);
      return ["M", 1 + i * 3, 28 - h, "v", 2 * h].join(" ");
    })
    .join(" ")
    .trim();
}

export function Wave({
  id,
  startMs,
  endMs,
  track,
  at,
}: { id: string; at: number; track: AudioTrack } & Span) {
  const key = [id, track, startMs, endMs].join(":");
  const [wave, show] = useState<WaveData>();
  useEffect(() => {
    const pending = new AbortController();
    void readPeaks(id, startMs, endMs, track, 118, pending.signal).then((peaks) => {
      if (!pending.signal.aborted) show({ key, path: waveform(peaks) });
    });
    return () => pending.abort();
  }, [id, startMs, endMs, track, key]);
  const progress = Math.min(1, Math.max(0, (at - startMs) / Math.max(1, endMs - startMs)));
  return (
    <svg aria-hidden="true" viewBox="0 0 354 56" preserveAspectRatio="none" className="waveform">
      {wave?.key === key && wave.path && (
        <>
          <path d={wave.path} opacity={0.5} />
          <path d={wave.path} style={{ clipPath: `inset(0 ${100 - progress * 100}% 0 0)` }} />
        </>
      )}
    </svg>
  );
}

import { Pause, Play } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { audio, duration, explain, type Take } from "../desktop";

export type Range = { startMs: number; endMs: number };

export function Player({ take, range }: { take: Take; range?: Range }) {
  const [playing, setPlaying] = useState(false);
  const [offset, setOffset] = useState(range?.startMs ?? 0);
  const [error, setError] = useState("");
  const waveId = useId();
  const busy = useRef(false);
  const end = range?.endMs ?? take.durationMs;
  const start = range?.startMs ?? 0;

  useEffect(
    () => () => {
      void audio.stop().catch(() => {});
    },
    [],
  );

  useEffect(() => {
    if (!playing) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function track() {
      try {
        const position = await audio.position();
        if (!active) return;
        if (position === null) {
          setPlaying(false);
          setOffset(start);
          return;
        }
        setOffset(Math.min(position, end));
        timer = setTimeout(track, 60);
      } catch (error) {
        if (active) {
          setPlaying(false);
          setError(explain(error));
        }
      }
    }
    void track();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [playing, start, end]);

  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    setError("");
    try {
      if (playing) {
        await audio.stop();
      } else {
        await audio.play(take.id, offset >= end ? start : offset, end);
      }
      setPlaying(!playing);
    } catch (error) {
      setError(explain(error));
    } finally {
      busy.current = false;
    }
  }

  function seek(value: number) {
    if (playing) {
      setPlaying(false);
      void audio.stop().catch((error) => setError(explain(error)));
    }
    setOffset(value);
  }

  const peak = Math.max(0.02, ...take.waveform);
  const wave = take.waveform
    .map((value, i) => {
      const amplitude = Math.max(1, Math.sqrt(value / peak) * 22);
      return `M${i * 4 + 2} ${24 - amplitude}v${2 * amplitude}`;
    })
    .join("");
  return (
    <div className="player">
      <button
        type="button"
        className="play"
        onClick={toggle}
        aria-label={playing ? "Pause playback" : "Play answer"}
      >
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </button>
      <div className="scrubber">
        <svg
          viewBox={`0 0 ${take.waveform.length * 4} 48`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={waveId}>
              <stop offset={offset / take.durationMs} stopColor="var(--accent)" />
              <stop offset={offset / take.durationMs} stopColor="var(--wave)" />
            </linearGradient>
          </defs>
          <path stroke={`url(#${waveId})`} strokeWidth="2.4" strokeLinecap="round" d={wave} />
        </svg>
        <input
          aria-label="Playback position"
          type="range"
          min={start}
          max={end}
          value={offset}
          step={1}
          aria-valuetext={duration(offset)}
          onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        />
      </div>
      <span className="time">
        {duration(offset)} / {duration(end)}
      </span>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

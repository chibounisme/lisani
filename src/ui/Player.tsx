import { Bookmark, Pause, Play } from "lucide-react";
import {
  type Ref,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { audio, explain as errorText, type Span, type Take } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import type { Frame } from "../practice/moments";
import { IconButton } from "./IconButton";

export type Playback = { listen: (span: Span) => void };

export function Player({
  take,
  frames,
  ref,
  mark,
  onPlayback,
}: {
  take: Take;
  frames?: Frame[];
  ref?: Ref<Playback>;
  mark?: (at: number) => void;
  onPlayback?: (playing: boolean) => void;
}) {
  const { language, format, explain } = useI18n();
  const copy = recording[language];
  const [playing, setPlaying] = useState(false);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const waveId = useId();
  const busy = useRef(false);
  const end = take.durationMs;

  useImperativeHandle(
    ref,
    () => ({
      async listen(span) {
        try {
          const start = Math.max(0, span.startMs - 800);
          await audio.play(take.id, waveId, start, Math.min(end, span.endMs + 800));
          setPlaying(true);
          setOffset(start);
          setError("");
        } catch (error) {
          setError(errorText(error));
        }
      },
    }),
    [take.id, end, waveId],
  );

  useEffect(
    () => () => {
      void audio.stop(waveId).catch(() => {});
    },
    [waveId],
  );

  useLayoutEffect(() => {
    onPlayback?.(playing);
  }, [playing, onPlayback]);

  useEffect(() => {
    if (!playing) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function track() {
      try {
        const position = await audio.position(waveId);
        if (!active) return;
        if (position === null) {
          setPlaying(false);
          setOffset(0);
          return;
        }
        setOffset(Math.min(position, end));
        timer = setTimeout(track, 60);
      } catch (error) {
        if (active) {
          setPlaying(false);
          setError(errorText(error));
        }
      }
    }
    void track();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [playing, end, waveId]);

  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    setError("");
    try {
      if (playing) {
        await audio.stop(waveId);
      } else {
        await audio.play(take.id, waveId, offset >= end ? 0 : offset, end);
      }
      setPlaying(!playing);
    } catch (error) {
      setError(errorText(error));
    } finally {
      busy.current = false;
    }
  }

  function seek(value: number) {
    if (playing) {
      setPlaying(false);
      void audio.stop(waveId).catch((error) => setError(errorText(error)));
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
  const frame = frames?.findLast((f) => f.atMs <= offset && offset - f.atMs < 440);
  return (
    <>
      {!!frames?.length && (
        <div className="camera-replay">
          {frame && (
            <img
              className="camera-replay"
              src={`data:image/jpeg;base64,${frame.jpeg}`}
              alt={language === "ar" ? "لقطة من ردك" : "Frame from your answer"}
            />
          )}
        </div>
      )}
      <div className="player" dir="ltr">
        <IconButton className="play" onClick={toggle} label={playing ? copy.pause : copy.play}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </IconButton>
        <div className="scrubber">
          <svg
            viewBox={`0 0 ${take.waveform.length * 4} 48`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={waveId}>
                <stop offset={offset / take.durationMs} stopColor="var(--color-accent)" />
                <stop offset={offset / take.durationMs} stopColor="var(--color-wave)" />
              </linearGradient>
            </defs>
            <path stroke={`url(#${waveId})`} strokeWidth="2.4" strokeLinecap="round" d={wave} />
          </svg>
          {offset > 0 && <span className="playhead" style={{ left: `${(offset / end) * 100}%` }} />}
          <input
            aria-label={copy.position}
            type="range"
            min={0}
            max={end}
            value={offset}
            step={100}
            aria-valuetext={format.duration(offset)}
            onChange={(e) => seek(e.currentTarget.valueAsNumber)}
          />
        </div>
        <span className="time">
          <bdi dir="ltr">{format.duration(offset)}</bdi> /{" "}
          <bdi dir="ltr">{format.duration(end)}</bdi>
        </span>
        {mark && (
          <IconButton onClick={() => mark(Math.min(offset, end - 1))} label={copy.mark}>
            <Bookmark />
          </IconButton>
        )}
        {error && (
          <p role="alert" dir="auto">
            {explain(error)}
          </p>
        )}
      </div>
    </>
  );
}

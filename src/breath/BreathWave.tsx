import { type ReactNode, useLayoutEffect, useRef } from "react";
import { drawWave } from "./drawWave";
import { countdown, type Guide, type Rhythm } from "./useGuide";

type Props = { guide: Guide | null; pace: Rhythm["pace"]; children: ReactNode };

function ease(t: number) {
  return (1 - Math.cos(Math.PI * t)) / 2;
}

export function BreathWave({ guide, pace, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shape = useRef({ depth: 0, flow: 1, drift: 0 });
  const start = guide?.start;
  const pausedAt = guide?.pausedAt;
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const forced = matchMedia("(forced-colors: active)");
    const wave = shape.current;
    const idle = start === undefined;
    const from = { ...wave, time: performance.now() };
    let frame = 0;
    let last: number | undefined;

    function draw() {
      if (!ctx || document.hidden || forced.matches) return;
      const now = performance.now();
      const delta = last === undefined ? 0 : now - last;
      const moving = !reduced.matches && pausedAt === undefined;
      if (moving) frame = requestAnimationFrame(draw);
      const blend = ease(Math.min(1, (now - from.time) / 620));
      const fps = idle && (from.flow === 1 || blend === 1) ? 30 : 60;
      if (last !== undefined && delta < 1000 / fps - 1) return;
      last = now;
      const elapsed = start === undefined ? -countdown : (pausedAt ?? now) - start;
      if (reduced.matches) {
        wave.depth = 0.34;
        wave.flow = 0;
      } else if (elapsed < 0) {
        // A quick restart can catch the wave halfway back to its idle shape.
        wave.drift += Math.min(delta, 100);
        wave.depth = from.depth * (1 - blend);
        wave.flow = (from.flow + (1 - from.flow) * blend) * ease(-elapsed / countdown);
      } else {
        wave.flow = 0;
        wave.depth = ease(elapsed / (pace * 1000));
      }
      drawWave(ctx, wave);
    }

    function sync() {
      cancelAnimationFrame(frame);
      last = undefined;
      draw();
    }
    const theme = new MutationObserver(sync);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    forced.addEventListener("change", sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      theme.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
      forced.removeEventListener("change", sync);
    };
  }, [start, pausedAt, pace]);

  return (
    <div className="breath-wave">
      <canvas ref={canvas} width={840} height={840} inert />
      {children}
    </div>
  );
}

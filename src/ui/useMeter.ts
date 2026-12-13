import { useEffect, useEffectEvent, useState } from "react";
import { audio, type Meter } from "../desktop";

export function useMeter(onInterrupted: () => void, frame?: (meter: Meter) => void) {
  const [meter, setMeter] = useState<Meter>();
  const interrupt = useEffectEvent(onInterrupted);
  const share = useEffectEvent((state: Meter) => frame?.(state));
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const next = performance.now() + 33;
      try {
        const state = await audio.meter();
        if (!active) return;
        if (state.interrupted) {
          interrupt();
          return;
        }
        setMeter(state);
        share(state);
        timer = setTimeout(poll, Math.max(10, next - performance.now()));
      } catch {
        if (active) interrupt();
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  return meter;
}

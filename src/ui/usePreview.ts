import { useEffect, useEffectEvent } from "react";
import { audio, type Caption, explain } from "../desktop";

export function usePreview(
  recordingId: number | undefined,
  changed?: (words: Caption) => void,
  report?: (error: string) => void,
) {
  const notify = useEffectEvent((words: Caption) => changed?.(words));
  const fail = useEffectEvent((error: string) => report?.(error));
  useEffect(() => {
    if (recordingId === undefined) return;
    const id = recordingId;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    // The recognizer needs half a second of input for its first pass.
    let interval = 540;
    async function listen() {
      const next = performance.now() + interval;
      interval = 420;
      try {
        const result = await audio.preview(id);
        if (!active) return;
        notify(result);
        timer = setTimeout(listen, Math.max(100, next - performance.now()));
      } catch (e) {
        if (active) fail(explain(e));
      }
    }
    void listen();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recordingId]);
}

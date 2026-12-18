import { useCallback, useEffect, useRef, useState } from "react";
import { audio, explain, type MicAccess } from "../desktop";

type State = { status?: MicAccess; error?: string };

export function useMicAccess(enabled = true) {
  const [state, set] = useState<State>({});
  const latest = useRef(0);
  const asking = useRef(false);

  const check = useCallback(async (ask: boolean) => {
    if (asking.current) return;
    const id = ++latest.current;
    asking.current = ask;
    if (ask) set({});
    try {
      const status = await (ask ? audio.requestAccess() : audio.access());
      if (latest.current === id) set({ status });
    } catch (error) {
      if (latest.current === id) set({ error: explain(error) });
    } finally {
      if (latest.current === id) asking.current = false;
    }
  }, []);

  const refresh = useCallback(() => void check(false), [check]);
  useEffect(() => {
    if (!enabled) return;
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      latest.current++;
      asking.current = false;
      window.removeEventListener("focus", refresh);
    };
  }, [enabled, refresh]);

  function request() {
    if (state.status === "prompt") void check(true);
  }
  return { ...state, request, refresh };
}

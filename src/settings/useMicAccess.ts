import { useCallback, useEffect, useRef, useState } from "react";
import { audio, type MicAccess } from "../desktop";
import { errorValue } from "../i18n/errors";

type State = { status?: MicAccess; error?: string; checking?: boolean };

export function useMicAccess(enabled = true) {
  const [state, set] = useState<State>({});
  const latest = useRef(0);
  const asking = useRef(false);

  const check = useCallback(async (ask: boolean) => {
    if (asking.current) return;
    const id = ++latest.current;
    asking.current = ask;
    set((previous) => (ask ? {} : { ...previous, checking: true }));
    try {
      const status = await (ask ? audio.requestAccess() : audio.access());
      if (latest.current === id) set({ status });
    } catch (error) {
      if (latest.current === id) set({ error: errorValue(error) });
    } finally {
      if (latest.current === id) asking.current = false;
    }
  }, []);

  const refresh = useCallback(() => void check(false), [check]);
  useEffect(() => {
    if (!enabled) return;
    const visible = () => {
      if (!document.hidden && document.hasFocus()) refresh();
    };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      latest.current++;
      asking.current = false;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [enabled, refresh]);

  function request() {
    if (state.status === "prompt") void check(true);
  }
  return { ...state, request, refresh };
}

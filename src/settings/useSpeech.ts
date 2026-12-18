import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";

type Status = "ready" | "permission" | "unavailable" | "denied";

export function useSpeech(enabled = true) {
  const [status, setStatus] = useState<Status>();
  const latest = useRef(0);
  const asking = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setStatus(undefined);
      return;
    }
    async function check() {
      if (asking.current) return;
      const id = ++latest.current;
      const next = await invoke<Status>("speech_status").catch(() => "unavailable" as const);
      if (id === latest.current) setStatus(next);
    }
    void check();
    window.addEventListener("focus", check);
    return () => {
      latest.current++;
      window.removeEventListener("focus", check);
    };
  }, [enabled]);

  async function request() {
    if (asking.current || status !== "permission") return;
    asking.current = true;
    latest.current++;
    setStatus(undefined);
    try {
      setStatus(await invoke<Status>("request_speech_access"));
    } catch {
      setStatus("unavailable");
    } finally {
      asking.current = false;
    }
  }
  return { status, request };
}

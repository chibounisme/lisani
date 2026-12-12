import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { preferences } from "../preferences";
import { useAppearance } from "../ui/useAppearance";
import { Breath } from "./Breath";

export function BreathWindow() {
  const [settings, setSettings] = useState(preferences);
  const [error, setError] = useState("");
  const closing = useRef(false);
  useAppearance(settings);

  useEffect(() => {
    const refresh = () => setSettings(preferences());
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);

  async function finish(action: "done" | "free" | "call" | "pacing") {
    if (closing.current) return;
    closing.current = true;
    try {
      await invoke("finish_breath", { action });
    } catch {
      closing.current = false;
      setError("Couldn’t close Quick breath. Try again or close the window.");
    }
  }

  return <Breath standalone error={error} onExit={() => finish("done")} start={finish} />;
}

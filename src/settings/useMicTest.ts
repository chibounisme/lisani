import { useRef, useState } from "react";
import { audio, explain, type Take } from "../desktop";
import { useMenu } from "../shell/useMenu";
import { stopSpeaking } from "../ui/ReadAloud";

type State =
  | { phase: "ready"; error?: string }
  | { phase: "opening" | "stopping" | "clearing" }
  | { phase: "retry"; error: string }
  | { phase: "recording"; input: string }
  | { phase: "sample"; take: Take };
type Test = { begin: Promise<void>; busy: boolean; closing: "clearing" | "retry" | null };

export function useMicTest(device: string | null, onMicActive: (active: boolean) => boolean) {
  const [state, setState] = useState<State>({ phase: "ready" });
  const current = useRef<Test | null>(null);

  async function clear(quit = false, error?: string) {
    const test = current.current;
    if (!test || test.closing === "clearing") return;
    test.closing = "clearing";
    setState({ phase: "clearing" });
    let owned = false;
    try {
      // Wait for ownership. Native clear prevents late permission replies from starting capture.
      await test.begin;
      owned = true;
      await audio.clear(quit);
    } catch (e) {
      if (owned) {
        test.closing = "retry";
        setState({ phase: "retry", error: `Couldn’t close the microphone test. ${explain(e)}` });
        return;
      }
      error = explain(e);
    }
    current.current = null;
    onMicActive(false);
    setState({ phase: "ready", error });
  }

  useMenu((action) => {
    if (action === "quit") void clear(true);
  });

  async function start() {
    if (state.phase !== "ready" && state.phase !== "sample") return;
    let test = current.current;
    if (!test) {
      if (!onMicActive(true)) {
        setState({ phase: "ready", error: "Audio is busy. Try again in a moment." });
        return;
      }
      test = { begin: audio.begin(), busy: false, closing: null };
      current.current = test;
    }
    if (test.busy || test.closing) return;
    test.busy = true;
    stopSpeaking();
    setState({ phase: "opening" });
    try {
      if (state.phase === "sample") await audio.discard(state.take.id);
      else await test.begin;
      if (test.closing) return;
      const input = await audio.start(device);
      if (!test.closing) setState({ phase: "recording", input });
    } catch (e) {
      if (!test.closing) await clear(false, explain(e));
    } finally {
      test.busy = false;
    }
  }

  async function stop() {
    const test = current.current;
    if (!test || test.busy || test.closing || state.phase !== "recording") return;
    test.busy = true;
    setState({ phase: "stopping" });
    try {
      const take = await audio.finish();
      if (!test.closing) setState({ phase: "sample", take });
    } catch (e) {
      if (!test.closing) await clear(false, explain(e));
    } finally {
      test.busy = false;
    }
  }

  function resetError() {
    setState((previous) =>
      previous.phase === "ready" && previous.error ? { phase: "ready" } : previous,
    );
  }

  return { state, start, stop, clear, resetError };
}

import { Square } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { audio, type MicAccess } from "../desktop";
import { mac, recordKeys } from "../platform";
import type { Preferences } from "../preferences";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import { useMeter } from "../ui/useMeter";
import { MicSample } from "./MicSample";
import type { useMicTest } from "./useMicTest";
import "../styles/mic-check.css";

export type MicOptions = {
  settings: Preferences;
  update: (patch: Partial<Preferences>) => void;
  micTest: ReturnType<typeof useMicTest>;
};

function useAccess(idle: boolean, resetError: () => void) {
  const [access, setAccess] = useState<MicAccess>("unknown");
  const changed = useEffectEvent((next: MicAccess) => {
    if (next === "granted" && (access === "denied" || access === "restricted")) resetError();
    setAccess(next);
  });
  useEffect(() => {
    if (!idle) return;
    let request = 0;
    function refresh() {
      const current = ++request;
      audio.access().then(
        (result) => {
          if (current === request) changed(result);
        },
        () => {
          if (current === request) changed("unknown");
        },
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      request++;
      window.removeEventListener("focus", refresh);
    };
  }, [idle]);
  return access;
}

function Level({ input, stop }: { input: string; stop: () => void }) {
  const meter = useMeter(stop);
  const level = Math.round(Math.max(0, Math.min(1, meter?.level ?? 0)) * 100);
  return (
    <div className="mic-level" data-clipping={meter?.clipping}>
      <meter aria-label="Microphone level" min={0} max={100} value={level} />
      <span role="status">
        {meter?.clipping ? "Input too loud" : meter?.speech ? "Speech detected" : "Listening"}
      </span>
      <bdi title={input}>{input}</bdi>
    </div>
  );
}

export function MicCheck({ settings, update, micTest }: MicOptions) {
  const { state, start, stop, clear, resetError } = micTest;
  const release = useEffectEvent(() => void clear());
  useEffect(() => () => release(), []);
  const access = useAccess(state.phase === "ready", resetError);
  const button = useRef<HTMLButtonElement>(null);
  const running =
    state.phase === "opening" || state.phase === "recording" || state.phase === "retry";
  const locked = state.phase === "stopping" || state.phase === "clearing";
  const error = state.phase === "ready" || state.phase === "retry" ? state.error : undefined;

  function toggle() {
    if (state.phase === "opening" || state.phase === "retry") void clear();
    else if (state.phase === "recording") void stop();
    else if (!locked) void start();
  }

  function status() {
    switch (state.phase) {
      case "opening":
        return "Connecting microphone…";
      case "stopping":
        return "Finishing…";
      case "clearing":
        return "Clearing sample…";
      case "ready":
        if (access === "denied")
          return "Access denied. Allow Lisani in System Settings → Privacy & Security → Microphone.";
        if (access === "restricted") return "Microphone access is restricted on this Mac.";
        return "Sample deleted on close.";
    }
  }

  return (
    <div className="mic-check">
      <div className="mic-controls">
        <fieldset disabled={running || locked}>
          <MicrophonePicker
            label="Microphone"
            device={settings.device}
            select={(device) => {
              resetError();
              if (state.phase === "sample") void clear();
              update({ device });
            }}
          />
        </fieldset>
        <button
          type="button"
          className={running ? "primary recording" : "secondary"}
          ref={button}
          aria-disabled={locked}
          title={recordKeys}
          aria-keyshortcuts={mac ? "Meta+Enter" : "Control+Enter"}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            if (event.repeat || event.altKey || event.shiftKey || event.metaKey || event.ctrlKey) {
              event.preventDefault();
              const modifier = mac
                ? event.metaKey && !event.ctrlKey
                : event.ctrlKey && !event.metaKey;
              if (modifier && !event.repeat && !event.altKey && !event.shiftKey) toggle();
            }
          }}
          onClick={toggle}
        >
          {running ? (
            <>
              <Square fill="currentColor" />
              {state.phase === "retry" ? "Retry close" : "Stop test"}
            </>
          ) : (
            "Test microphone"
          )}
        </button>
      </div>
      {state.phase === "recording" ? (
        <Level input={state.input} stop={stop} />
      ) : state.phase === "sample" ? (
        <MicSample
          key={state.take.id}
          take={state.take}
          english={settings.english}
          close={() => {
            button.current?.focus({ preventScroll: true });
            void clear();
          }}
        />
      ) : (
        <div className="mic-ready">
          {error ? <p role="alert">{error}</p> : <div role="status">{status()}</div>}
        </div>
      )}
    </div>
  );
}

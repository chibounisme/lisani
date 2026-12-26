import { Mic, MicOff } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Meter, Take } from "../desktop";
import { recording } from "../i18n/Recording";
import { useI18n } from "../i18n/useI18n";
import { mac, recordKeys } from "../platform";
import { Button } from "../ui/Button";
import { Signal } from "../ui/LiveInput";
import { MicrophonePicker } from "../ui/MicrophonePicker";
import { SignalBars } from "../ui/SignalBars";
import type { ConversationClient } from "./api";
import { Listening } from "./listening";
import type { useCallCamera } from "./useCallCamera";

type Props = {
  client: ConversationClient;
  muted: boolean;
  mute: (value: boolean) => void;
  waiting: boolean;
  opening: boolean;
  paused: boolean;
  speaking: boolean;
  confirming: boolean;
  device: string | null;
  selectDevice: (device: string | null) => void;
  onTake: (take: Take) => Promise<void>;
  camera: ReturnType<typeof useCallCamera>;
  children: (button: ReactNode, toggleCamera: () => void) => ReactNode;
};

export function HandsFree({
  client,
  muted,
  mute,
  waiting,
  opening,
  paused,
  speaking,
  confirming,
  device,
  selectDevice,
  onTake,
  camera,
  children,
}: Props) {
  const { language, explain } = useI18n();
  const copy = recording[language];
  const [input, setInput] = useState<{ name: string; meter: Meter }>();
  const [error, report] = useState("");
  const [switching, setSwitching] = useState(false);
  const current = useRef<Listening | undefined>(undefined);
  const { canvas, enabled, setVisible } = camera;
  const disabled = opening || paused || confirming || camera.pending || switching;
  function pause() {
    void current.current?.stop();
    setInput(undefined);
    mute(true);
  }
  const fail = useEffectEvent((error: unknown) => {
    pause();
    report(
      error === "limit"
        ? copy.liveLimit
        : error === "interrupted"
          ? copy.interrupted
          : explain(error),
    );
  });
  const take = useEffectEvent((value: Take) => onTake(value));
  useEffect(() => {
    if (paused) mute(true);
    if (disabled || muted) return;
    const run = new Listening(client, {
      update: (name, meter) => setInput({ name, meter }),
      take: (value) => take(value),
      problem: (error) => fail(error),
    });
    const previous = current.current?.stop();
    current.current = run;
    report("");
    const preview =
      enabled && canvas.current
        ? { canvas: canvas.current, ready: () => setVisible(true) }
        : undefined;
    void Promise.resolve(previous).then(() => run.start(device, preview));
    return () => {
      void run.stop();
      setVisible(false);
      setInput(undefined);
    };
  }, [client, disabled, paused, muted, mute, device, enabled, canvas, setVisible]);

  function toggle() {
    if (muted) mute(false);
    else pause();
  }
  const stop = useEffectEvent(pause);
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing || event.defaultPrevented || document.querySelector("dialog[open]"))
      return;
    const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (event.key === "Escape" && !muted && !opening) {
      event.preventDefault();
      if (!event.repeat) pause();
    } else if (event.key === "Enter" && modifier && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      if (!event.repeat && !paused) toggle();
    }
  });
  useEffect(() => {
    const blur = () => stop();
    const hide = () => {
      if (document.hidden) stop();
    };
    const press = (event: KeyboardEvent) => key(event);
    window.addEventListener("keydown", press, true);
    window.addEventListener("blur", blur);
    window.addEventListener("offline", blur);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", press, true);
      window.removeEventListener("blur", blur);
      window.removeEventListener("offline", blur);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);

  async function changeCamera() {
    if (switching || camera.pending) return;
    setSwitching(true);
    try {
      await current.current?.stop();
      await camera.toggle();
    } finally {
      setSwitching(false);
    }
  }
  const label = muted ? copy.unmute : copy.mute;
  return (
    <div className="recorder">
      {input ? (
        <div className="live-input">
          <div className="signal-row">
            <Signal meter={input.meter} />
            {!waiting && <p role="status">{copy.listening}</p>}
          </div>
          {input.meter.clipping && (
            <p role="status" className="level-warning">
              {copy.loud}
            </p>
          )}
        </div>
      ) : (
        <div className="signal-row">
          <SignalBars speaking={speaking} />
          {!waiting && <p role="status">{muted ? copy.muted : copy.opening}</p>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <MicrophonePicker
        compact
        label={copy.microphone}
        device={device}
        active={input?.name}
        disabled={disabled || waiting}
        prepare={pause}
        select={(value) => {
          pause();
          selectDevice(value);
        }}
      />
      {children(
        <Button
          variant={muted ? "primary" : "secondary"}
          className="record-button"
          title={`${label} · ${recordKeys}`}
          aria-keyshortcuts={mac ? "Meta+Enter" : "Control+Enter"}
          aria-pressed={muted}
          onClick={toggle}
        >
          {muted ? <Mic /> : <MicOff />} {label}
        </Button>,
        changeCamera,
      )}
    </div>
  );
}

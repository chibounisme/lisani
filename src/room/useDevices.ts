import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import type { Meter } from "../desktop";
import { callMessages } from "../i18n/conversation";
import { practice } from "../i18n/practice";
import { useI18n } from "../i18n/useI18n";
import type { LiveSession } from "../live/session";
import { mac } from "../platform";
import type { Journal } from "../records/journal";
import { type Cue, Levels } from "./levels";

export type Active = {
  journal: Journal;
  session: LiveSession;
  revision?: number;
  created: Promise<void>;
};
export function useDevices(current: React.RefObject<Active | undefined>, live: boolean) {
  const { language } = useI18n();
  const [meter, show] = useState<Meter>();
  const [cue, hint] = useState<Cue>();
  const [error, report] = useState("");
  const [muted, mute] = useState(false);
  const [camera, want] = useState(false);
  const [visible, video] = useState(false);
  const [opening, start] = useState(false);
  const [switching, setSwitching] = useState(false);
  const paused = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const playing = useRef(false);
  const levels = useRef(new Levels());
  const changing = useRef(0);

  function pause() {
    const run = current.current;
    if (!run || paused.current) return;
    paused.current = true;
    changing.current++;
    start(false);
    run.journal.mute(true, run.session.elapsedMs);
    void run.session.mute(true).catch(() => report(practice[language].pauseFailed));
    levels.current.clear();
    mute(true);
    show(undefined);
    hint(undefined);
  }
  function interrupted() {
    pause();
    report(practice[language].pauseFailed);
  }
  async function resume() {
    const run = current.current;
    if (!paused.current || !run || !navigator.onLine || document.hidden || !document.hasFocus())
      return;
    const ticket = ++changing.current;
    paused.current = false;
    mute(false);
    start(true);
    report("");
    try {
      await run.session.mute(false);
      if (changing.current !== ticket) return;
      start(false);
    } catch {
      if (changing.current === ticket) interrupted();
    }
  }

  async function switchMic(device: string | null) {
    const run = current.current;
    if (!run) return;
    pause();
    setSwitching(true);
    try {
      await run.session.switchMic(device);
    } catch {
      interrupted();
    } finally {
      setSwitching(false);
    }
  }

  useLayoutEffect(() => {
    const run = current.current;
    if (!live || !camera || muted || opening || !run || !canvas.current) return;
    let active = true;
    run.session
      .camera(canvas.current)
      .then((enabled) => {
        if (active && !enabled && !paused.current) {
          want(false);
          report(callMessages[language].cameraUnavailable);
        }
      })
      .catch(() => {
        if (active) {
          want(false);
          report(callMessages[language].cameraUnavailable);
        }
      });
    return () => {
      active = false;
      void run.session.camera(null);
    };
  }, [current, live, camera, muted, language, opening]);

  function partner(active: boolean) {
    playing.current = active;
    levels.current.clear();
    hint(undefined);
  }
  function level(m: Meter) {
    const run = current.current;
    if (!run || paused.current) return;
    run.journal.level(m);
    show(m);
    if (playing.current) return;
    const at = run.session.elapsedMs;
    hint(
      levels.current.observe(
        m,
        at,
        (a, b) => run.journal.quiet(a, b),
        () => run.journal.quicker(at),
      ),
    );
  }
  function lostCamera() {
    want(false);
    report(callMessages[language].cameraUnavailable);
  }
  const blur = useEffectEvent(pause);
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (
      !current.current ||
      event.repeat ||
      event.defaultPrevented ||
      event.isComposing ||
      document.querySelector("dialog[open]")
    )
      return;
    const modifier = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (event.key === "Escape" && !muted) {
      event.preventDefault();
      pause();
    } else if (live && event.key === "Enter" && modifier && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      if (muted) void resume();
      else pause();
    }
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => press(e);
    const stop = () => blur();
    const hide = () => {
      if (document.hidden) blur();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", stop);
    window.addEventListener("offline", stop);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", stop);
      window.removeEventListener("offline", stop);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  return {
    meter,
    muted,
    cue,
    pause,
    resume,
    camera,
    want,
    visible,
    video,
    canvas,
    opening,
    error,
    report,
    level,
    partner,
    lostCamera,
    interrupted,
    switchMic,
    switching,
  };
}

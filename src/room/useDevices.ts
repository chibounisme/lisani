import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Meter } from "../desktop";
import { practice } from "../i18n/practice";
import { useI18n } from "../i18n/useI18n";
import type { LiveSession } from "../live/session";
import { mac } from "../platform";
import type { Journal } from "../records/journal";
import { type Cue, Levels } from "./levels";
import { useCamera } from "./useCamera";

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
  const [opening, start] = useState(false);
  const [switching, setSwitching] = useState(false);
  const paused = useRef(false);
  const playing = useRef(false);
  const levels = useRef(new Levels());
  const changing = useRef(0);

  const camera = useCamera({ current, live, muted, opening, resume, report });

  function pause() {
    camera.cancelRequest();
    pauseInput();
  }
  function pauseInput() {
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
    if (!document.hasFocus() && !document.hidden && navigator.onLine) {
      if (!paused.current) {
        camera.blurred();
        pauseInput();
      }
      return;
    }
    pause();
    report(practice[language].pauseFailed);
  }
  async function resume() {
    const run = current.current;
    if (!paused.current || !run || !navigator.onLine || document.hidden || !document.hasFocus())
      return;
    camera.cancelRequest();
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
  const blur = useEffectEvent(() => {
    if (!paused.current) camera.blurred();
    pauseInput();
  });
  const suspend = useEffectEvent(pause);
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
    if (event.key === "Escape" && (!muted || camera.requesting)) {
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
    const defocus = () => blur();
    const stop = () => suspend();
    const hide = () => {
      if (document.hidden) suspend();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", defocus);
    window.addEventListener("offline", stop);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", defocus);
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
    ...camera,
    opening,
    error,
    report,
    level,
    partner,
    interrupted,
    switchMic,
    switching,
  };
}

import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { callMessages } from "../i18n/conversation";
import { useI18n } from "../i18n/useI18n";
import type { Active } from "./useDevices";

type Options = {
  current: RefObject<Active | undefined>;
  live: boolean;
  muted: boolean;
  opening: boolean;
  resume: () => Promise<void>;
  report: (message: string) => void;
};

function foreground() {
  return document.hasFocus() && !document.hidden && navigator.onLine;
}

// The native permission result and the return of focus can arrive in either order.
function returnFromSheet(signal: AbortSignal) {
  if (foreground()) return Promise.resolve(true);
  if (signal.aborted || document.hidden || !navigator.onLine) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const done = () => {
      window.removeEventListener("focus", done);
      signal.removeEventListener("abort", done);
      clearTimeout(timer);
      resolve(!signal.aborted && foreground());
    };
    const timer = setTimeout(done, 900);
    window.addEventListener("focus", done);
    signal.addEventListener("abort", done);
  });
}

export function useCamera({ current, live, muted, opening, resume, report }: Options) {
  const { language } = useI18n();
  const copy = callMessages[language];
  const [stage, setStage] = useState<"off" | "requesting" | "enabled">("off");
  const [visible, showPreview] = useState(false);
  const [delayed, videoDelayed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pending = useRef<{ cancel: AbortController; blurred: boolean } | undefined>(undefined);

  function video(active: boolean) {
    // The first frame must be visible before WebKit attaches its outgoing track.
    if (active) flushSync(() => showPreview(true));
    else showPreview(false);
  }

  function cancelRequest() {
    const request = pending.current;
    if (!request) return;
    pending.current = undefined;
    request.cancel.abort();
    setStage("off");
  }

  function blurred() {
    const request = pending.current;
    if (!request) return;
    if (document.hidden || !navigator.onLine) cancelRequest();
    else request.blurred = true;
  }

  function lostCamera() {
    setStage("off");
    report(copy.cameraUnavailable);
  }

  async function want(on: boolean) {
    cancelRequest();
    if (!on) return setStage("off");
    const run = current.current;
    if (!run || !live || muted || opening || !foreground()) return;
    const request = { cancel: new AbortController(), blurred: false };
    const { signal } = request.cancel;
    pending.current = request;
    setStage("requesting");
    const status = await run.session.requestCameraPermission(signal).catch(() => "unavailable");
    if (signal.aborted || current.current !== run) return;
    if (status === "granted" && (request.blurred || !foreground())) {
      // Only a new system grant can restore a mic paused by the permission sheet.
      if (!(await returnFromSheet(signal))) {
        if (!signal.aborted) cancelRequest();
        return;
      }
      if (signal.aborted || current.current !== run) return;
      pending.current = undefined;
      setStage("enabled");
      await resume();
      return;
    }
    pending.current = undefined;
    if (status !== "ready" && status !== "granted") {
      setStage("off");
      report(status === "denied" ? copy.cameraDenied : copy.cameraUnavailable);
    } else setStage(request.blurred || !foreground() ? "off" : "enabled");
  }

  useLayoutEffect(() => {
    if (!live) return;
    return () => pending.current?.cancel.abort();
  }, [live]);

  useLayoutEffect(() => {
    const run = current.current;
    if (!live || stage !== "enabled" || muted || opening || !run || !canvas.current) return;
    let active = true;
    run.session
      .camera(canvas.current)
      .catch(() => false)
      .then((enabled) => {
        if (active && !enabled) {
          setStage("off");
          report(copy.cameraUnavailable);
        }
      });
    return () => {
      active = false;
      void run.session.camera(null);
    };
  }, [current, live, stage, muted, opening, copy.cameraUnavailable, report]);

  return {
    camera: stage !== "off",
    requesting: stage === "requesting",
    want,
    visible,
    delayed,
    videoDelayed,
    video,
    canvas,
    lostCamera,
    blurred,
    cancelRequest,
  };
}

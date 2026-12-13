import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import type { Preferences } from "../preferences";
import type { Pending, Request } from "./useDictation";

function update(current: Request | null, action: string): Request | null {
  if (!current) {
    if (action === "dictate" || action === "dictate-hold")
      return { source: action === "dictate" ? "toggle" : "hold" };
    return null;
  }
  if (action === "quit") return { ...current, command: "quit" };
  if ((current.command && current.command !== "stop") || current.source === "review")
    return current;
  if (action === "dictation-interrupted") return { ...current, command: "interrupted" };
  if (action === "dictation-cancel") return { ...current, command: "cancel" };
  if (
    action === "dictate" ||
    action === "dictation-stop" ||
    (action === "dictation-release" && current.source === "hold")
  )
    return { ...current, command: "stop" };
  return current;
}

export function useDictationMenu(settings: Preferences, warn: (message: string) => void) {
  const [request, setRequest] = useState<Request | null>(null);
  const [last, save] = useState<Pending>();
  const allowed = settings.dictation && settings.reviewDictation;

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    const listening = listen<number>("dictation-expired", ({ payload }) => {
      if (active) save((item) => (item?.id === payload ? undefined : item));
    });
    return () => {
      active = false;
      void listening.then((stop) => stop());
    };
  }, []);
  useEffect(() => {
    if (!last) return;
    function expire() {
      if (!last) return;
      save((item) => (item?.id === last.id ? undefined : item));
      void invoke("forget_dictation_review", { id: last.id }).catch((e) => warn(explain(e)));
    }
    if (!allowed) {
      expire();
      return;
    }
    const id = window.setTimeout(expire, Math.max(0, last.until - Date.now()));
    return () => window.clearTimeout(id);
  }, [last, allowed, warn]);

  function forget() {
    if (!last) return;
    save(undefined);
    void invoke("forget_dictation_review", { id: last.id }).catch((e) => warn(explain(e)));
  }

  function open() {
    if (!last || request || !allowed) return;
    if (Date.now() >= last.until) {
      forget();
      return;
    }
    save(undefined);
    setRequest({ source: "review", last });
  }

  function receive(action: string, blocked: boolean) {
    if (action === "review-last") {
      if (!blocked) open();
      return true;
    }
    if (!action.startsWith("dictat") && action !== "quit") return false;
    const start = action === "dictate" || action === "dictate-hold";
    if (start && (blocked || !settings.dictation)) {
      void invoke("decline_dictation").catch((e) => warn(explain(e)));
    } else if (!blocked || (request && action === "quit")) {
      if (start && !request) forget();
      setRequest((current) => update(current, action));
    }
    return true;
  }

  function exit(keep?: Pending) {
    setRequest(null);
    save(keep);
  }
  return {
    request,
    receive,
    exit,
    review: allowed && last ? open : undefined,
    forget: last ? forget : undefined,
  };
}

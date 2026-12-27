import { useLayoutEffect, useRef, useState } from "react";
import { audio } from "../desktop";
import { errorValue } from "../i18n/errors";
import type { Launch, ReviewFocus } from "../records/call";
import { changeView } from "../ui/changeView";
import { useNotice } from "../ui/Notices";
import type { Page } from "./Sidebar";
import { focusScenario } from "./Today";

type Entry = { id: string; atMs?: number; focus?: ReviewFocus };
export type ReviewSource = "progress" | "stats" | "usage";
export function useRoute() {
  const [page, show] = useState<Page>("today");
  const [entry, view] = useState<Entry>();
  const [call, connect] = useState<Launch>();
  const [source, from] = useState<ReviewSource>("progress");
  const [used, visit] = useState(new Set<Page>());
  const starting = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const restore = useRef(false);
  const notify = useNotice();
  useLayoutEffect(() => {
    if (!restore.current || call || entry) return;
    restore.current = false;
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    else if (page === "today") focusScenario();
    opener.current = null;
  }, [page, call, entry]);
  function replace(to: Page) {
    if (to === "stats" || to === "progress") visit((set) => new Set(set).add(to));
    show(to);
    view(undefined);
  }
  function back() {
    changeView(() => {
      restore.current = true;
      replace(source);
    });
  }
  function open(id: string, atMs?: number, focus?: ReviewFocus) {
    if (!entry && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement;
    changeView(() => {
      if (!entry) from(page === "stats" || page === "usage" ? page : "progress");
      view({ id, atMs, focus });
    });
  }
  async function start(launch: Launch) {
    if (starting.current || !navigator.onLine || call) return;
    starting.current = true;
    try {
      await audio.begin();
      notify({ id: "start", message: "" });
      await changeView(() => connect(launch));
    } catch (error) {
      notify({ id: "start", message: errorValue(error), error: true });
    } finally {
      starting.current = false;
    }
  }
  function leave(id?: string) {
    changeView(() => {
      connect(undefined);
      if (!id) {
        restore.current = !entry;
        return;
      }
      if (!entry) {
        opener.current = null;
        from("progress");
        replace("progress");
      }
      view({ id });
    });
  }
  return { page, replace, entry, used, open, back, source, call, start, starting, leave };
}

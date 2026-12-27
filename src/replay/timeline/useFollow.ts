import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import type { Turn } from "../../records/call";

export function useFollow(
  list: RefObject<HTMLOListElement | null>,
  playing: boolean,
  you?: Turn,
  partner?: Turn,
) {
  const away = useRef(false);
  const line = useRef<HTMLElement | null>(null);
  const [show, setShow] = useState(false);
  function resume() {
    away.current = false;
    setShow(false);
  }
  function back() {
    resume();
    const el = line.current;
    el?.scrollIntoView({ block: "center" });
    el?.querySelector("button")?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const area = list.current?.closest(".replay-scroll");
    if (!playing || !area) {
      away.current = false;
      setShow(false);
      return;
    }
    const interrupt = () => {
      away.current = true;
    };
    const scroll = () => {
      if (!away.current || !line.current) return;
      const viewport = area.getBoundingClientRect();
      const rect = line.current.getBoundingClientRect();
      setShow(rect.top >= viewport.bottom || rect.bottom <= viewport.top);
    };
    const key = (e: Event) => {
      if (
        e instanceof KeyboardEvent &&
        ["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"].includes(e.key)
      )
        interrupt();
    };
    const pointer = (e: Event) => {
      if (e.target === area) interrupt();
    };
    area.addEventListener("wheel", interrupt, { passive: true });
    area.addEventListener("touchmove", interrupt, { passive: true });
    area.addEventListener("keydown", key);
    area.addEventListener("pointerdown", pointer);
    area.addEventListener("scroll", scroll);
    return () => {
      area.removeEventListener("wheel", interrupt);
      area.removeEventListener("touchmove", interrupt);
      area.removeEventListener("keydown", key);
      area.removeEventListener("pointerdown", pointer);
      area.removeEventListener("scroll", scroll);
    };
  }, [list, playing]);

  useLayoutEffect(() => {
    if (!you && !partner) return;
    const area = list.current?.closest(".replay-scroll");
    const viewport = area?.getBoundingClientRect();
    list.current?.querySelectorAll<HTMLElement>("[data-playing=true]").forEach((row) => {
      if (partner?.text && row.dataset.speaker === "unknown") return;
      line.current = row;
      const active = row.querySelector('details[open] [aria-current="time"]') ?? row;
      if (!away.current) active.scrollIntoView({ block: "nearest" });
      else if (viewport) {
        const rect = active.getBoundingClientRect();
        setShow(rect.top >= viewport.bottom || rect.bottom <= viewport.top);
      }
    });
  }, [list, you, partner]);
  return { show, back, resume };
}

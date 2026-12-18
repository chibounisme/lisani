import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";

type Props = {
  label: string;
  disabled: boolean;
  choices: string[];
  value: string;
  select: (index: number) => void;
};

export function PhraseWheel({ label, disabled, choices, value, select }: Props) {
  const wheel = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  const direction = useRef(0);
  const index = choices.indexOf(value);
  const wrap = (n: number) => (n + choices.length) % choices.length;

  function move(step: number) {
    if (disabled) return;
    direction.current = step;
    select(wrap(index + step));
  }

  const scroll = useEffectEvent(move);
  useEffect(() => {
    const element = wheel.current;
    if (!element) return;
    let distance = 0;
    let lastTime = 0;
    let lastDelta = 0;
    let stepped = false;
    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      const now = performance.now();
      const delta = event.deltaMode === 0 ? event.deltaY : event.deltaY * 40;
      // Trackpads keep sending smaller deltas after the fingers lift.
      if (
        now - lastTime > 100 ||
        delta * lastDelta < 0 ||
        (Math.abs(delta) >= 28 && Math.abs(delta) > Math.abs(lastDelta) * 1.6) ||
        (now - lastTime > 50 && delta === lastDelta)
      ) {
        distance = 0;
        stepped = false;
      }
      lastTime = now;
      lastDelta = delta;
      if (stepped) return;
      distance += delta;
      if (Math.abs(distance) < 28) return;
      stepped = true;
      // A reverse wheel event can arrive before React commits the previous selection.
      flushSync(() => scroll(Math.sign(distance)));
    }
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  useLayoutEffect(() => {
    const previous = last.current;
    last.current = value;
    const sign = direction.current || 1;
    direction.current = 0;
    const text = track.current;
    const field = wheel.current;
    if (
      !text ||
      !field ||
      previous === value ||
      !matchMedia("(prefers-reduced-motion: no-preference)").matches
    )
      return;
    const outgoing = document.createElement("span");
    outgoing.className = "phrase-out";
    outgoing.ariaHidden = "true";
    outgoing.textContent = previous;
    text.before(outgoing);
    const timing = { duration: 280, easing: "cubic-bezier(.2,.72,.22,1)" };
    const sharp = { opacity: 1, filter: "blur(0)", transform: "translateY(0)" };
    const faded = (offset: number) => ({
      opacity: 0,
      filter: "blur(5px)",
      transform: `translateY(${offset * 65}%)`,
    });
    const resize = field.animate(
      [{ width: `${outgoing.scrollWidth}px` }, { width: `${text.scrollWidth}px` }],
      timing,
    );
    const exit = outgoing.animate([sharp, faded(-sign)], {
      ...timing,
      duration: 180,
      fill: "forwards",
    });
    exit.onfinish = () => outgoing.remove();
    const enter = text.animate([faded(sign), sharp], timing);
    return () => {
      outgoing.remove();
      resize.cancel();
      exit.cancel();
      enter.cancel();
    };
  }, [value]);

  return (
    <span className="phrase-wheel" ref={wheel}>
      <span aria-hidden="true" ref={track}>
        {value}
      </span>
      <select
        aria-label={label}
        disabled={disabled}
        value={value}
        onKeyDown={(event) => {
          if (event.altKey || event.metaKey || event.ctrlKey) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            move(event.key === "ArrowDown" ? 1 : -1);
          }
        }}
        onChange={(event) => {
          direction.current = Math.sign(event.target.selectedIndex - index);
          select(event.target.selectedIndex);
        }}
      >
        {choices.map((text) => (
          <option key={text}>{text}</option>
        ))}
      </select>
    </span>
  );
}

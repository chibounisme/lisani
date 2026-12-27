import { Activity, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import { makeMoment } from "../insights/speech/local";
import type { Preferences } from "../preferences";
import { openCall, persist, update, useRecord } from "../records/archive";
import type { Call, Launch, OpenReview, ReviewFocus } from "../records/call";
import type { ReviewSource } from "../shell/useRoute";
import { Button } from "../ui/Button";
import { useEscape } from "../ui/useEscape";
import { Details } from "./analysis/Details";
import { Moment } from "./detail/Moment";
import { Reflection } from "./detail/Reflection";
import { replay } from "./messages";
import { Bar } from "./playback/Bar";
import { usePlayer } from "./playback/usePlayer";
import { type Panel, Toolbar } from "./Toolbar";
import { FindMoment } from "./timeline/FindMoment";
import { locate, momentAt, notesFor, type Selection } from "./timeline/notes";
import { Timeline } from "./timeline/Timeline";

export type ReviewProps = {
  id: string;
  atMs?: number;
  focus?: ReviewFocus;
  source: ReviewSource;
  settings: Preferences;
  open: OpenReview;
  back: () => void;
  navigate: (page: "progress" | "stats" | "settings" | "today" | "usage") => void;
  lock: (active: boolean) => void;
  retry: (launch: Launch) => void;
};

export function Review(props: ReviewProps) {
  const { id, back } = props;
  const { call, unsaved } = useRecord(id);
  const [error, failed] = useState(false);
  const returnButton = useRef<HTMLButtonElement>(null);
  const copy = replay[useI18n().language];
  useEscape(!call, back);
  useLayoutEffect(() => {
    if (error) returnButton.current?.focus();
  }, [error]);
  useEffect(() => {
    if (!call) void openCall(id).catch(() => failed(true));
  }, [call, id]);
  if (!call)
    return (
      <div className="page">
        {error ? (
          <>
            <p role="alert">{copy.loadError}</p>
            <Button ref={returnButton} onClick={back}>
              {copy.backTo[props.source]}
            </Button>
          </>
        ) : (
          <p role="status">{copy.opening}</p>
        )}
      </div>
    );
  return <Workspace {...props} call={call} unsaved={unsaved} />;
}

function Workspace(props: ReviewProps & { call: Call; unsaved: boolean }) {
  const {
    call: current,
    source,
    back,
    atMs,
    open,
    unsaved,
    settings,
    navigate,
    lock,
    retry,
  } = props;
  const call = useMemo(
    () => (current.previousReview ? { ...current, review: current.previousReview } : current),
    [current],
  );
  const { language } = useI18n();
  const copy = replay[language];
  const notes = useMemo(() => notesFor(call), [call]);
  const player = usePlayer(call, atMs);
  const [panel, show] = useState<Panel>();
  const [item, select] = useState<Selection | undefined>(() =>
    atMs === undefined ? undefined : momentAt(call, atMs, props.focus),
  );
  const [busy, setBusy] = useState(false);
  const origin = useRef<HTMLElement | null>(null);
  const jump = useRef<string>(undefined);
  const scroll = useRef(0);
  const area = useRef<HTMLDivElement>(null);

  const selected = item && {
    ...item,
    turn: call.turns.find((t) => t.id === item.turn?.id),
    note: notes.find((n) => n.id === item.note?.id),
  };
  function inspect(selection: Selection, play = true) {
    if (!item) {
      scroll.current = area.current?.scrollTop ?? 0;
      if (document.activeElement instanceof HTMLElement) origin.current = document.activeElement;
    }
    select(selection);
    if (area.current) area.current.scrollTop = 0;
    if (play && player.available) void player.play(selection.span);
    else player.seek(selection.span.startMs);
  }
  function mark() {
    if (player.take || !call.durationMs) return;
    const startMs = Math.min(call.durationMs - 1, player.at);
    const span = { startMs, endMs: Math.min(call.durationMs, startMs + 1500) };
    const { turn } = locate(call, { startMs, endMs: startMs + 1 });
    const note = makeMoment("manual", span, turn?.id);
    if (!call.moments.some((m) => m.id === note.id)) {
      void update(call.id, {
        moments: [...call.moments, note].sort((a, b) => a.startMs - b.startMs),
        decisions: { ...call.decisions, [note.id]: { state: "keep" } },
      });
    }
    inspect({ span, turn, note }, false);
  }
  function close() {
    if (player.take) player.seek(player.take.startMs);
    else player.pause();
    if (item) {
      if (item.turn && selected?.turn && !!item.turn.text !== !!selected.turn.text)
        jump.current = item.turn.id;
      select(undefined);
    } else back();
  }
  useEscape(!busy && !panel, close);
  useLayoutEffect(() => {
    if (item) {
      area.current?.querySelector<HTMLElement>(".moment")?.focus({ preventScroll: true });
    } else {
      if (jump.current && area.current) {
        const id = CSS.escape(jump.current);
        const row = area.current.querySelector<HTMLElement>(
          `[data-turn="${id}"] button, [data-marker="${id}"] button`,
        );
        jump.current = undefined;
        if (row) {
          const clips = row.closest("details");
          if (clips) clips.open = true;
          row.focus({ preventScroll: true });
          row.scrollIntoView({ block: "center" });
          return;
        }
      }
      if (area.current) area.current.scrollTop = scroll.current;
      origin.current?.focus({ preventScroll: true });
    }
  }, [item]);
  const label = item ? copy.back : copy.backTo[source];
  function dialog(next: typeof panel) {
    player.pause();
    show(next);
  }
  function choose(s: Selection, play: boolean) {
    jump.current = s.turn?.id ?? s.note?.id;
    show(undefined);
    inspect(s, play);
  }
  useEffect(() => {
    if (busy || panel) return;
    function find(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented || document.querySelector("dialog[open]"))
        return;
      if (event.key.toLowerCase() === "f" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        player.pause();
        show("search");
      }
    }
    window.addEventListener("keydown", find);
    return () => window.removeEventListener("keydown", find);
  }, [busy, panel, player.pause]);
  return (
    <div className="replay">
      <Toolbar
        call={current}
        label={label}
        searchable={call.turns.length > 0 || notes.length > 0}
        busy={busy}
        open={open}
        close={close}
        dialog={dialog}
      />
      {unsaved && (
        <div className="actions">
          <p role="alert">{copy.saveError}</p>
          <Button onClick={() => persist(current)}>{copy.retry}</Button>
        </div>
      )}
      <div ref={area} className="replay-scroll">
        <Activity mode={item ? "hidden" : "visible"}>
          <Timeline call={call} player={player} notes={notes} inspect={inspect} />
        </Activity>
        {selected && (
          <Moment
            call={call}
            selected={selected}
            player={player}
            notes={notes}
            inspect={inspect}
            settings={settings}
            retry={retry}
            lock={(state) => {
              setBusy(state);
              lock(state);
            }}
          />
        )}
      </div>
      <div inert={busy}>
        <Bar
          overview={!selected}
          call={call}
          player={player}
          mark={mark}
          notes={notes.filter((n) => call.decisions[n.id]?.state !== "dismiss")}
        />
      </div>
      {panel === "search" && (
        <FindMoment
          call={call}
          notes={notes}
          close={() => show(undefined)}
          choose={(s) => choose(s, true)}
        />
      )}
      {panel === "reflection" && <Reflection call={call} close={() => show(undefined)} />}
      {panel === "details" && (
        <Details
          call={current}
          close={() => show(undefined)}
          settings={settings}
          navigate={navigate}
          inspect={(s) => choose(s, false)}
          back={back}
        />
      )}
    </div>
  );
}

import { Check, CircleAlert, X } from "lucide-react";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  use,
  useEffect,
  useLayoutEffect,
  useReducer,
  useState,
  useSyncExternalStore,
} from "react";
import type { Language } from "../i18n/messages";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { Button } from "./Button";
import { IconButton } from "./IconButton";

type Notice = {
  id?: string;
  message: string | ((language: Language) => string);
  error?: boolean;
  action?: "progress" | { retrySave: () => void };
};
type Change = Notice | { dismiss: Notice } | { inline: string; active: boolean };
type State = { items: Notice[]; inline: string[] };

function update(state: State, change: Change): State {
  const { items, inline } = state;
  if ("inline" in change) {
    const next = [...inline];
    if (change.active) next.push(change.inline);
    else if (next.includes(change.inline)) next.splice(next.indexOf(change.inline), 1);
    return { inline: next, items: items.filter((item) => item.id !== change.inline) };
  }
  if ("dismiss" in change)
    return { inline, items: items.filter((item) => item !== change.dismiss) };
  if (change.id && inline.includes(change.id)) return state;
  const remaining = items.filter((item) =>
    change.id ? item.id !== change.id : item.message !== change.message,
  );
  if (!change.message)
    return remaining.length === items.length ? state : { inline, items: remaining };
  return { inline, items: change.error ? [change, ...remaining] : [...remaining, change] };
}

const changes = createContext<Dispatch<Change> | null>(null);
const pauses = createContext<Dispatch<number> | null>(null);
const visible = createContext<Notice | undefined>(undefined);

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [{ items }, dispatch] = useReducer(update, { items: [], inline: [] });
  const [depth, pause] = useReducer((count: number, by: number) => count + by, 0);
  return (
    <changes.Provider value={dispatch}>
      <pauses.Provider value={pause}>
        <visible.Provider value={depth ? undefined : items[0]}>{children}</visible.Provider>
      </pauses.Provider>
    </changes.Provider>
  );
}

function useChanges() {
  const dispatch = use(changes);
  if (!dispatch) throw new Error("Missing notice provider");
  return dispatch;
}

export function useNotice(): Dispatch<Notice> {
  return useChanges();
}

export function useInlineNotice(id: string) {
  const dispatch = useChanges();
  useLayoutEffect(() => {
    dispatch({ inline: id, active: true });
    return () => dispatch({ inline: id, active: false });
  }, [id, dispatch]);
}

export function usePauseNotices(active = true) {
  const pause = use(pauses);
  useLayoutEffect(() => {
    if (!active || !pause) return;
    pause(1);
    return () => pause(-1);
  }, [active, pause]);
}

function subscribe(changed: () => void) {
  document.addEventListener("visibilitychange", changed);
  window.addEventListener("focus", changed);
  window.addEventListener("blur", changed);
  return () => {
    document.removeEventListener("visibilitychange", changed);
    window.removeEventListener("focus", changed);
    window.removeEventListener("blur", changed);
  };
}

function foreground() {
  return !document.hidden && document.hasFocus();
}

type Props = { viewProgress?: () => void };

export function Notices({ viewProgress }: Props) {
  const { language, explain } = useI18n();
  const copy = shell[language];
  const dispatch = useChanges();
  const pending = use(visible);
  const current = useSyncExternalStore(subscribe, foreground) ? pending : undefined;
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState<Notice>();
  useEffect(() => {
    if (!current || current.error || hovered || focused === current) return;
    const timer = window.setTimeout(() => dispatch({ dismiss: current }), 4000);
    return () => window.clearTimeout(timer);
  }, [current, dispatch, hovered, focused]);

  const action =
    current?.action === "progress"
      ? viewProgress && { label: copy.view, run: viewProgress }
      : current?.action && { label: copy.retrySave, run: current.action.retrySave };
  return (
    <fieldset
      aria-label={current ? copy.notification : undefined}
      className={current ? "notice" : "sr-only"}
      onPointerEnter={() => hover(true)}
      onPointerLeave={() => hover(false)}
      onFocus={() => focus(current)}
      onBlur={() => focus(undefined)}
    >
      {current && (current.error ? <CircleAlert /> : <Check />)}
      <span role={current?.error ? "alert" : "status"}>
        {current &&
          (typeof current.message === "function"
            ? current.message(language)
            : explain(current.message))}
      </span>
      {current && action && (
        <Button
          variant="link"
          onClick={() => {
            dispatch({ dismiss: current });
            action.run();
          }}
        >
          {action.label}
        </Button>
      )}
      {current && (
        <IconButton label={copy.dismiss} onClick={() => dispatch({ dismiss: current })}>
          <X />
        </IconButton>
      )}
    </fieldset>
  );
}

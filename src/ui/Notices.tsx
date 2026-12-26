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
  action?: { retrySave: () => void };
};
type Change = Notice | { dismiss: Notice };

function update(items: Notice[], change: Change): Notice[] {
  if ("dismiss" in change) return items.filter((item) => item !== change.dismiss);
  const remaining = items.filter((item) =>
    change.id ? item.id !== change.id : item.message !== change.message,
  );
  if (!change.message) return remaining.length === items.length ? items : remaining;
  return change.error ? [change, ...remaining] : [...remaining, change];
}

const changes = createContext<Dispatch<Change> | null>(null);
const pauses = createContext<Dispatch<number> | null>(null);
const visible = createContext<Notice | undefined>(undefined);

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(update, []);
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

export function usePauseNotices() {
  const pause = use(pauses);
  useLayoutEffect(() => {
    if (!pause) return;
    pause(1);
    return () => pause(-1);
  }, [pause]);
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

export function Notices() {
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

  const retry = current?.action?.retrySave;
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
      {current && retry && (
        <Button
          variant="link"
          onClick={() => {
            dispatch({ dismiss: current });
            retry();
          }}
        >
          {copy.retrySave}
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

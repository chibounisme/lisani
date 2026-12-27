import { useEffect, useState } from "react";
import { errorValue } from "../i18n/errors";
import { listCalls, useRevision } from "../records/archive";
import type { Outline } from "../records/call";
import { type HistoryItem, history } from "./legacy/history";

type Data = {
  calls: Outline[];
  practices: HistoryItem[];
  error?: string;
  revision: number;
  attempt: number;
};

export function useLibrary(includeLegacy: boolean) {
  const revision = useRevision();
  const [attempt, retry] = useState(0);
  const [data, show] = useState<Data>();
  useEffect(() => {
    let active = true;
    const legacy = includeLegacy ? history.all() : Promise.resolve([]);
    void Promise.allSettled([listCalls(), legacy]).then(([calls, practices]) => {
      if (!active) return;
      show({
        revision,
        attempt,
        calls: calls.status === "fulfilled" ? calls.value : [],
        practices: practices.status === "fulfilled" ? practices.value : [],
        error:
          calls.status === "rejected"
            ? errorValue(calls.reason)
            : practices.status === "rejected"
              ? errorValue(practices.reason)
              : undefined,
      });
    });
    return () => {
      active = false;
    };
  }, [revision, attempt, includeLegacy]);

  return {
    data,
    busy: data?.revision !== revision || data.attempt !== attempt,
    reload: () => retry((n) => n + 1),
  };
}

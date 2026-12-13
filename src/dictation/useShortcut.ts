import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { explain } from "../desktop";
import { mac } from "../platform";
import type { Preferences } from "../preferences";
import { useNotice } from "../ui/Notices";

type Change = (patch: Partial<Preferences>) => void;
type Options = Pick<Preferences, "dictation" | "write" | "reviewDictation" | "shortcut" | "hold">;

export function insertion({ dictation, write }: Options) {
  const insert = mac && dictation && write !== "copy";
  return { insert, live: insert && write === "live" };
}

function configure(options: Options) {
  return invoke<boolean>("configure_shortcut", {
    ...insertion(options),
    enabled: options.dictation,
    review: options.dictation && options.reviewDictation,
    key: options.dictation ? options.shortcut : "off",
    hold: options.hold,
  });
}

export function useShortcut(settings: Preferences, update: Change) {
  const notify = useNotice();
  const [key, register] = useState<Options["shortcut"]>("off");
  const [busy, wait] = useState(true);
  const [available, setAvailable] = useState<boolean>();
  const [error, report] = useState("");
  const [startup] = useState(() => settings);
  const changing = useRef(false);

  useEffect(() => {
    let active = true;
    function unavailable() {
      if (startup.dictation && startup.shortcut !== "off")
        notify({
          id: "shortcut",
          message: "Dictation shortcut unavailable.",
          error: true,
          action: "dictation",
        });
    }
    async function restore() {
      try {
        const supported = await configure(startup);
        if (!active) return;
        setAvailable(supported);
        if (startup.dictation && supported) register(startup.shortcut);
        if (!supported) unavailable();
      } catch (e) {
        if (!active) return;
        unavailable();
        report(explain(e));
        if (!startup.dictation || startup.shortcut === "off") return;
        try {
          const supported = await configure({ ...startup, shortcut: "off" });
          if (active) setAvailable(supported);
        } catch (fallback) {
          if (active) report(explain(fallback));
        }
      } finally {
        if (active) wait(false);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, [startup, notify]);

  async function set(patch: Partial<Options>) {
    if (busy || changing.current) return;
    const options = {
      ...settings,
      shortcut: settings.dictation && available ? key : settings.shortcut,
      ...patch,
    };
    changing.current = true;
    wait(true);
    try {
      const supported = await configure(options);
      setAvailable(supported);
      register(supported && options.dictation ? options.shortcut : "off");
      update(patch);
      report("");
    } catch (error) {
      if (patch.dictation && options.shortcut !== "off") {
        try {
          const supported = await configure({ ...options, shortcut: "off" });
          setAvailable(supported);
          register("off");
          update({ ...patch, shortcut: "off" });
        } catch (fallback) {
          report(explain(fallback));
          return;
        }
      }
      report(explain(error));
    } finally {
      changing.current = false;
      wait(false);
    }
  }
  return { busy, error, set, available, key };
}

export type DictationOptions = {
  settings: Preferences;
  update: Change;
  shortcut: ReturnType<typeof useShortcut>;
};

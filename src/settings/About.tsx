import { Channel, invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";

type Build = { version: string; enabled: boolean };
type Release = { version: string; notes: string };
type Update =
  | { phase: "ready" | "checking" | "current" }
  | { phase: "available"; release: Release }
  | { phase: "installing"; bytes: number }
  | { phase: "failed"; message: string };

// A dismissed check still owns the native updater until it settles.
let pendingCheck: Promise<Release | null> | undefined;

export function About({ onInstall }: { onInstall: (installing: boolean) => void }) {
  const { language, format, explain } = useI18n();
  const copy = shell[language];
  const [build, setBuild] = useState<Build>();
  const [update, setUpdate] = useState<Update>({ phase: "ready" });
  const active = useRef(false);
  const requested = useRef(false);
  const installer = useRef<Channel<number> | null>(null);
  useEffect(() => {
    active.current = true;
    if (!requested.current) {
      requested.current = true;
      invoke<Build>("update_info").then(
        (info) => {
          if (active.current) setBuild(info);
        },
        (error) => {
          if (active.current) setUpdate({ phase: "failed", message: explain(error) });
        },
      );
    }
    return () => {
      active.current = false;
    };
  }, [explain]);

  async function check() {
    if (!build?.enabled || update.phase === "checking" || installer.current) return;
    setUpdate({ phase: "checking" });
    try {
      pendingCheck ??= invoke<Release | null>("check_update").finally(() => {
        pendingCheck = undefined;
      });
      const release = await pendingCheck;
      if (active.current)
        setUpdate(release ? { phase: "available", release } : { phase: "current" });
    } catch (error) {
      if (active.current) setUpdate({ phase: "failed", message: explain(error) });
    }
  }

  async function install() {
    if (update.phase !== "available" || installer.current) return;
    onInstall(true);
    setUpdate({ phase: "installing", bytes: 0 });
    try {
      const progress = new Channel<number>();
      installer.current = progress;
      progress.onmessage = (bytes) => {
        if (active.current && installer.current === progress)
          setUpdate({ phase: "installing", bytes });
      };
      await invoke("install_update", { version: update.release.version, progress });
    } catch (error) {
      installer.current = null;
      onInstall(false);
      if (active.current) setUpdate({ phase: "failed", message: explain(error) });
    }
  }

  return (
    <div className="about surface p-5">
      <bdi lang="ar" dir="rtl" className="arabic-name">
        لساني
      </bdi>
      {build && (
        <p>
          {copy.version} <bdi dir="ltr">{build.version}</bdi>
        </p>
      )}
      {update.phase === "failed" && <p role="alert">{update.message}</p>}
      {update.phase === "installing" ? (
        <>
          <progress aria-label={copy.installing} />
          <p>{copy.downloading(format.decimal(update.bytes / 1e6))}</p>
        </>
      ) : update.phase === "available" ? (
        <div className="about-release">
          <h2>{copy.newVersion(update.release.version)}</h2>
          {update.release.notes && (
            <p className="quotation" dir="auto">
              {update.release.notes}
            </p>
          )}
          <p>{copy.installHelp}</p>
          <div className="actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setUpdate({ phase: "ready" })}
            >
              {copy.later}
            </button>
            <button type="button" className="primary" onClick={install}>
              {copy.install}
            </button>
          </div>
        </div>
      ) : build?.enabled ? (
        <>
          <p role="status" className="hint">
            {update.phase === "current" ? copy.current : copy.updates}
          </p>
          <button
            type="button"
            className="secondary"
            onClick={check}
            disabled={update.phase === "checking"}
          >
            {update.phase === "checking" ? copy.checking : copy.check}
          </button>
        </>
      ) : null}
    </div>
  );
}

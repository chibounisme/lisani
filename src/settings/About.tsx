import { Channel, invoke } from "@tauri-apps/api/core";
import { CircleCheck, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { errorValue } from "../i18n/errors";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";
import { AppLogo } from "../ui/AppLogo";
import { Button } from "../ui/Button";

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
          if (active.current) setUpdate({ phase: "failed", message: errorValue(error) });
        },
      );
    }
    return () => {
      active.current = false;
    };
  }, []);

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
      if (active.current) setUpdate({ phase: "failed", message: errorValue(error) });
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
      if (active.current) setUpdate({ phase: "failed", message: errorValue(error) });
    }
  }

  return (
    <section className="about" aria-label={copy.about}>
      <div className="setting">
        <div className="about-app">
          <AppLogo />
          <div>
            <h2 id="help-about" tabIndex={-1}>
              {copy.appName}
            </h2>
            {build && (
              <p className="hint">
                {copy.version} <bdi dir="ltr">{build.version}</bdi>
              </p>
            )}
          </div>
        </div>
        {build?.enabled && update.phase !== "installing" && update.phase !== "available" && (
          <div className="actions">
            {update.phase === "current" && (
              <p role="status" className="actions">
                <CircleCheck /> {copy.current}
              </p>
            )}
            <Button onClick={check} disabled={update.phase === "checking"}>
              <RefreshCw /> {update.phase === "checking" ? copy.checking : copy.check}
            </Button>
          </div>
        )}
      </div>
      {update.phase === "failed" && <p role="alert">{explain(update.message)}</p>}
      {update.phase === "installing" && (
        <>
          <progress aria-label={copy.installing} />
          <p>{copy.downloading(format.decimal(update.bytes / 1e6))}</p>
        </>
      )}
      {update.phase === "available" && (
        <div className="about-release">
          <h3>{copy.newVersion(update.release.version)}</h3>
          {update.release.notes && (
            <details>
              <summary>{copy.releaseNotes}</summary>
              <p className="quotation" dir="auto">
                {update.release.notes}
              </p>
            </details>
          )}
          <p>{copy.installHelp}</p>
          <div className="actions">
            <Button onClick={() => setUpdate({ phase: "ready" })}>{copy.later}</Button>
            <Button variant="primary" onClick={install}>
              {copy.install}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

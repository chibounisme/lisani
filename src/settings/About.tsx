import { Channel, invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import logo from "../assets/lisani.png";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";
import "../styles/about.css";

type Build = { version: string; enabled: boolean };
type Release = { version: string; notes: string };
type Update =
  | { phase: "ready" | "checking" | "current" }
  | { phase: "available"; release: Release }
  | { phase: "installing"; bytes: number }
  | { phase: "failed"; message: string };

// A dismissed check still owns the native updater until it settles.
let pendingCheck: Promise<Release | null> | undefined;

export function About({ close }: { close: () => void }) {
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
      if (active.current) setUpdate({ phase: "failed", message: explain(error) });
    }
  }

  async function install() {
    if (update.phase !== "available" || installer.current) return;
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
      if (active.current) setUpdate({ phase: "failed", message: explain(error) });
    }
  }

  return (
    <Dialog title="About Lisani" onClose={close} locked={update.phase === "installing"}>
      <div className="about">
        <img src={logo} width="80" height="80" alt="" draggable={false} />
        <bdi lang="ar" dir="rtl" className="arabic-name">
          لساني
        </bdi>
        {build && (
          <p>
            Version <bdi>{build.version}</bdi>
          </p>
        )}
        {update.phase === "failed" && <p role="alert">{update.message}</p>}
        {update.phase === "installing" ? (
          <>
            <progress aria-label="Installing update" />
            <p>
              Downloading and verifying the update. {format.decimal(update.bytes / 1e6)} MB
              received.
            </p>
          </>
        ) : update.phase === "available" ? (
          <div className="about-release">
            <h3>
              Version <bdi>{update.release.version}</bdi> is available
            </h3>
            {update.release.notes && (
              <p className="quotation" dir="auto">
                {update.release.notes}
              </p>
            )}
            <p>
              Lisani will download the update, verify its signature and version, then restart. Your
              practices and models stay on this device.
            </p>
            <div className="actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setUpdate({ phase: "ready" })}
              >
                Later
              </button>
              <button type="button" className="primary" onClick={install}>
                Install and restart
              </button>
            </div>
          </div>
        ) : build?.enabled ? (
          <>
            <p role="status" className="hint">
              {update.phase === "current"
                ? "Lisani is up to date."
                : "Checks GitHub only when you ask."}
            </p>
            <button
              type="button"
              className="secondary"
              onClick={check}
              disabled={update.phase === "checking"}
            >
              {update.phase === "checking" ? "Checking…" : "Check for updates"}
            </button>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}

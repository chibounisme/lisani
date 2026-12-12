import { Channel, invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { Dialog } from "../ui/Dialog";

type Build = { version: string; enabled: boolean };
type Release = { version: string; notes: string };

export function Updates() {
  const [build, setBuild] = useState<Build | null>(null);
  const [release, offer] = useState<Release | null>(null);
  const [checking, checkStarted] = useState(false);
  const [current, setCurrent] = useState(false);
  const [error, report] = useState("");
  const [bytes, downloaded] = useState<number | null>(null);
  useEffect(() => {
    invoke<Build>("update_info")
      .then(setBuild)
      .catch((e) => report(explain(e)));
  }, []);
  async function check() {
    checkStarted(true);
    report("");
    setCurrent(false);
    try {
      const next = await invoke<Release | null>("check_update");
      offer(next);
      setCurrent(next === null);
    } catch (e) {
      report(explain(e));
    } finally {
      checkStarted(false);
    }
  }
  async function install(version: string) {
    downloaded(0);
    try {
      const progress = new Channel<number>();
      progress.onmessage = downloaded;
      await invoke("install_update", { version, progress });
    } catch (e) {
      offer(null);
      downloaded(null);
      report(explain(e));
    }
  }
  return (
    <section>
      <h2 id="updates" tabIndex={-1}>
        Updates
      </h2>
      {build && (
        <div className="setting">
          <div>
            <strong>Lisani {build.version}</strong>
            <p>
              {build.enabled
                ? "Check GitHub for a signed release when you choose."
                : "Local build. Replace the app with a newer local build to update it."}
            </p>
            {current && <p role="status">Lisani is up to date.</p>}
          </div>
          {build.enabled && (
            <button type="button" className="secondary" onClick={check} disabled={checking}>
              {checking ? "Checking…" : "Check for updates"}
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {release && (
        <Dialog
          title={`Lisani ${release.version}`}
          onClose={() => offer(null)}
          locked={bytes !== null}
        >
          {bytes === null ? (
            <>
              <p className="quotation" dir="auto">
                {release.notes}
              </p>
              <p>
                Lisani will download the app, verify its signature and version, then restart. Your
                practices and models stay on this device.
              </p>
              <div className="actions">
                <button type="button" className="secondary" onClick={() => offer(null)}>
                  Later
                </button>
                <button type="button" className="primary" onClick={() => install(release.version)}>
                  Install and restart
                </button>
              </div>
            </>
          ) : (
            <>
              <progress aria-label="Installing update" />
              <p>
                Downloading and verifying the update. {format.decimal(bytes / 1e6)} MB received.
              </p>
            </>
          )}
        </Dialog>
      )}
    </section>
  );
}

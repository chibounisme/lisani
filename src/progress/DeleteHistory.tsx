import { useState } from "react";
import { explain } from "../desktop";
import { format } from "../i18n/format";
import { actions } from "../i18n/messages";
import { Dialog } from "../ui/Dialog";
import { useNotice } from "../ui/Notices";
import { type HistoryItem, history, title } from "./history";

export function DeleteHistory({
  target,
  cancel,
  removed,
}: {
  target: HistoryItem | "all";
  cancel: () => void;
  removed: () => void;
}) {
  const entry = target === "all" ? null : target;
  const notify = useNotice();
  const [busy, wait] = useState(false);
  const [error, report] = useState("");
  async function remove() {
    wait(true);
    report("");
    try {
      if (target === "all") await history.clear();
      else await history.remove(target.id);
      removed();
      notify({ id: "history", message: entry ? "Practice deleted." : "History cleared." });
    } catch (e) {
      report(explain(e));
      wait(false);
    }
  }
  return (
    <Dialog
      title={entry ? "Delete this practice?" : "Clear your entire history?"}
      onClose={cancel}
      locked={busy}
    >
      <p>
        {entry ? (
          <>
            Permanently remove <strong>{title(entry)}</strong> from{" "}
            <bdi>{format.stamp(entry.createdMs)}</bdi> and everything saved with it.
          </>
        ) : (
          "Permanently remove all saved summaries, recordings, text and notes on this device."
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button type="button" disabled={busy} className="secondary" onClick={cancel}>
          {actions.cancel}
        </button>
        <button type="button" disabled={busy} className="primary danger" onClick={remove}>
          {entry ? "Delete practice" : "Delete all practices"}
        </button>
      </div>
    </Dialog>
  );
}

import { useState } from "react";
import { errorValue } from "../i18n/errors";
import { useI18n } from "../i18n/useI18n";
import { discard } from "../insights/review/run";
import { ConfirmDelete } from "../ui/ConfirmDelete";
import { useNotice } from "../ui/Notices";
import type { Entry } from "./entries";
import { history } from "./legacy/history";
import { messages } from "./messages";

export function ConfirmRemoval({
  row,
  cancel,
  done,
}: {
  row: Entry | "all";
  cancel: () => void;
  done: () => void;
}) {
  const { language, explain } = useI18n();
  const copy = messages[language];
  const notify = useNotice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const clear = row === "all";
  const legacy = !clear && "practice" in row;
  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (legacy) await history.remove(row.practice.id);
      else await discard(clear ? undefined : row.call.id);
    } catch (e) {
      setBusy(false);
      setError(errorValue(e));
      return;
    }
    notify({ message: (l) => (clear ? messages[l].cleared : messages[l].deleted) });
    done();
  }
  return (
    <ConfirmDelete
      title={clear ? copy.clearTitle : legacy ? copy.legacyTitle : copy.deleteTitle}
      label={clear ? copy.clearLabel : legacy ? copy.deleteLegacy : copy.deleteCall}
      busy={busy}
      error={explain(error)}
      cancel={cancel}
      confirm={remove}
    >
      {clear ? (
        copy.clearDetail
      ) : (
        <>
          <strong>
            <bdi>{row.name}</bdi>
          </strong>{" "}
          · <bdi>{row.stamp}</bdi>
          <br />
          {legacy ? copy.legacyDetail : copy.deleteDetail}
        </>
      )}
    </ConfirmDelete>
  );
}

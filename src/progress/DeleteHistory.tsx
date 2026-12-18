import { format } from "../i18n/format";
import { ConfirmDelete, type DeleteActions } from "../ui/ConfirmDelete";
import { type HistoryItem, title } from "./history";

export function DeleteHistory({
  entry,
  ...actions
}: DeleteActions & { entry: HistoryItem | null }) {
  return (
    <ConfirmDelete
      {...actions}
      title={entry ? "Delete this practice?" : "Clear your entire history?"}
      label={entry ? "Delete practice" : "Delete all practices"}
    >
      {entry ? (
        <>
          Permanently remove <strong>{title(entry)}</strong> from{" "}
          <bdi>{format.stamp(entry.createdMs)}</bdi> and everything saved with it.
        </>
      ) : (
        "Permanently remove all saved summaries, recordings, text and notes on this device."
      )}
    </ConfirmDelete>
  );
}

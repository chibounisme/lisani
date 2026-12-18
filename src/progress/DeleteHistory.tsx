import { progress } from "../i18n/Progress";
import { useI18n } from "../i18n/useI18n";
import { ConfirmDelete, type DeleteActions } from "../ui/ConfirmDelete";
import { type HistoryItem, title } from "./history";

export function DeleteHistory({
  entry,
  ...actions
}: DeleteActions & { entry: HistoryItem | null }) {
  const { format, language } = useI18n();
  const copy = progress[language];
  return (
    <ConfirmDelete
      {...actions}
      title={entry ? copy.deleteTitle : copy.deleteAllTitle}
      label={entry ? copy.deletePractice : copy.deleteAll}
    >
      {entry
        ? copy.deleteOne(title(entry, language), format.stamp(entry.createdMs))
        : copy.deleteDetail}
    </ConfirmDelete>
  );
}

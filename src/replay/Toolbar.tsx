import { ArrowLeft, NotebookPen, Search } from "lucide-react";
import { useI18n } from "../i18n/useI18n";
import type { Call, OpenReview } from "../records/call";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { ReviewStatus } from "./analysis/ReviewStatus";
import { replay } from "./messages";
import { searchCopy } from "./timeline/FindMoment";

export type Panel = "search" | "details" | "reflection";
type Props = {
  call: Call;
  label: string;
  busy: boolean;
  searchable: boolean;
  open: OpenReview;
  close: () => void;
  dialog: (next: Panel) => void;
};
export function Toolbar({ call, label, busy, searchable, open, close, dialog }: Props) {
  const { language } = useI18n();
  const copy = replay[language];
  return (
    <div className="review-tools">
      <Button variant="quiet" disabled={busy} onClick={close}>
        <ArrowLeft />
        {label}
      </Button>
      {call.parentId && (
        <Button
          variant="link"
          disabled={busy}
          onClick={() => open(call.parentId ?? "", call.parentAt)}
        >
          {copy.original}
        </Button>
      )}
      <div className="review-access">
        <ReviewStatus call={call} details={() => dialog("details")} />
        {searchable && (
          <IconButton
            label={searchCopy[language].name}
            disabled={busy}
            onClick={() => dialog("search")}
          >
            <Search />
          </IconButton>
        )}
        <IconButton label={copy.reflection} disabled={busy} onClick={() => dialog("reflection")}>
          <NotebookPen />
        </IconButton>
        <Button variant="quiet" disabled={busy} onClick={() => dialog("details")}>
          {copy.open}
        </Button>
      </div>
    </div>
  );
}

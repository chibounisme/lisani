import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import type { Preferences } from "../preferences";
import { openCall, useRecord } from "../records/archive";
import type { Launch, OpenReview, ReviewFocus } from "../records/call";
import type { ReviewSource } from "../shell/useRoute";
import { Button } from "../ui/Button";
import { useEscape } from "../ui/useEscape";
import { replay } from "./messages";
import { Workspace } from "./Workspace";

export type ReviewProps = {
  id: string;
  atMs?: number;
  focus?: ReviewFocus;
  source: ReviewSource;
  settings: Preferences;
  setReviewVideo: (enabled: boolean) => void;
  open: OpenReview;
  back: () => void;
  navigate: (page: "progress" | "stats" | "settings" | "today" | "usage") => void;
  lock: (active: boolean) => void;
  retry: (launch: Launch) => void;
};

export function Review(props: ReviewProps) {
  const { id, back } = props;
  const { call, unsaved } = useRecord(id);
  const [error, failed] = useState(false);
  const returnButton = useRef<HTMLButtonElement>(null);
  const copy = replay[useI18n().language];
  useEscape(!call, back);
  useLayoutEffect(() => {
    if (error) returnButton.current?.focus();
  }, [error]);
  useEffect(() => {
    if (!call) void openCall(id).catch(() => failed(true));
  }, [call, id]);
  if (!call)
    return (
      <div className="page">
        {error ? (
          <>
            <p role="alert">{copy.loadError}</p>
            <Button ref={returnButton} onClick={back}>
              {copy.backTo[props.source]}
            </Button>
          </>
        ) : (
          <p role="status">{copy.opening}</p>
        )}
      </div>
    );
  return <Workspace {...props} call={call} unsaved={unsaved} />;
}

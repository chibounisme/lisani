import { useId, useState } from "react";
import { scenarioTitle } from "../../conversation/scenarios";
import {
  combinations,
  type SpokenLanguage,
  spokenLanguage,
} from "../../conversation/spokenLanguage";
import { errorValue } from "../../i18n/errors";
import { practice } from "../../i18n/practice";
import { shell } from "../../i18n/shell";
import { useI18n } from "../../i18n/useI18n";
import { requestScope } from "../../insights/review/requests";
import { analyze, cancelReview, discard } from "../../insights/review/run";
import { messages as library } from "../../library/messages";
import { useProviderAccess } from "../../openai/Access";
import { cached, trim, update } from "../../records/archive";
import { astra, type Call, reviewerName } from "../../records/call";
import { recover } from "../../records/recovery";
import { Button } from "../../ui/Button";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { Dialog } from "../../ui/Dialog";
import { SettingSwitch } from "../../ui/SettingSwitch";
import { useOnline } from "../../ui/useOnline";
import { replay } from "../messages";
import type { ReviewProps } from "../Review";
import type { Selection } from "../timeline/notes";
import { Coverage } from "./Coverage";
import { messages } from "./messages";
import { Outcomes } from "./Outcomes";

type Props = Pick<ReviewProps, "back" | "settings" | "setReviewVideo" | "navigate"> & {
  call: Call;
  close: () => void;
  inspect: (s: Selection) => void;
};
export function Details({ call, close, back, settings, setReviewVideo, navigate, inspect }: Props) {
  const { language, languageName, format, pages, explain } = useI18n();
  const copy = messages[language];
  const text = replay[language];
  const room = practice[language];
  const access = useProviderAccess();
  const online = useOnline();
  const [deleting, choose] = useState<"camera" | "all">();
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  const model = settings.reviewer;
  const { review } = call;
  const connected =
    settings.partner.provider === "openai" && access.status?.state === "ready" && !access.rejected;
  const title = call.parentId ? text.practice : scenarioTitle(call.scene, language);
  const languageHelp = useId();
  const current = spokenLanguage(call.language);
  const videoAllowed = model === astra && call.video && call.reviewVideo;
  const video = videoAllowed && settings.reviewVideo;
  const scope = requestScope(call, { model, language, video });
  const can = scope !== "unavailable";
  const languages = new Set<SpokenLanguage>([
    "English",
    "Arabic",
    "Tunisian Arabic",
    "French",
    "Spanish",
    ...combinations.map(({ id }) => id),
    "Mixed",
    "Unknown",
    current,
  ]);
  async function remove() {
    setBusy(true);
    report("");
    try {
      if (deleting === "camera") {
        await cancelReview(call.id);
        await trim(call.id, "camera");
        const cleaned = recover({ ...(cached(call.id) ?? call), trimmedTracks: ["camera"] });
        const review = cleaned.review;
        if (review) review.video = false;
        await update(call.id, {
          video: false,
          reviewVideo: false,
          ranges: cleaned.ranges,
          review,
          gaps: call.gaps.filter((g) => g.track !== "camera"),
        });
        close();
      } else {
        await discard(call.id);
        back();
      }
    } catch (error) {
      report(errorValue(error));
      setBusy(false);
    }
  }
  function run() {
    if (!connected || access.status?.state !== "ready") return;
    void analyze(call.id, {
      model,
      video,
      language,
      revision: access.status.revision,
      reject: access.handleRejection,
    });
    close();
  }
  if (deleting)
    return (
      <ConfirmDelete
        title={deleting === "all" ? room.discardTitle : copy.clearTitle}
        label={deleting === "all" ? text.delete : copy.clear}
        confirm={remove}
        busy={busy}
        error={explain(error)}
        cancel={() => choose(undefined)}
      >
        {deleting === "all" ? library[language].deleteDetail : copy.clearBody}
      </ConfirmDelete>
    );
  return (
    <Dialog title={text.open} onClose={close}>
      <div className="call-info">
        <p>
          <bdi>{title}</bdi> · <bdi>{format.stamp(call.createdMs)}</bdi>
        </p>
        {call.previousReview && <p>{copy.retained}</p>}
        <Outcomes call={call} inspect={inspect} />
        <label className="field">
          {copy.speech}
          <select
            aria-label={copy.speech}
            aria-describedby={languageHelp}
            value={current}
            onChange={(e) => update(call.id, { language: e.target.value, languageEdited: true })}
          >
            {[...languages].map((key) => (
              <option key={key} value={key}>
                {languageName(key)}
              </option>
            ))}
          </select>
          <span id={languageHelp} className="hint">
            {copy.languageHelp}
          </span>
        </label>
        <Coverage call={call} inspect={inspect} />
        <div className="request-options">
          <h3>{copy.tools}</h3>
          {videoAllowed && (
            <SettingSwitch
              label={room.video}
              detail={room.videoHelp}
              checked={settings.reviewVideo}
              onChange={setReviewVideo}
            />
          )}
          {review?.state === "stale" && <p>{copy.changed}</p>}
          {review?.issue ? (
            <p>{copy.issues[review.issue]}</p>
          ) : (
            review?.state === "failed" && <p>{copy.failedDetail}</p>
          )}
          {review?.state === "cancelled" && <p>{copy.canceled}</p>}
          {!can ? (
            <p>{copy.empty}</p>
          ) : !online ? (
            <p>{copy.offline}</p>
          ) : !connected ? (
            <p>{copy.key}</p>
          ) : (
            <>
              <p>
                <bdi>{reviewerName(model)}</bdi> · {model === astra ? room.audio : room.text}
              </p>
              <p>
                {review && copy[scope]} {copy.cost}
              </p>
            </>
          )}
          <div className="actions">
            {review?.state === "pending" ? (
              <Button onClick={() => cancelReview(call.id)}>{copy.stop}</Button>
            ) : (
              can &&
              connected &&
              online && <Button onClick={run}>{review ? copy.retry : copy.confirm}</Button>
            )}
            {(["settings", "usage"] as const).map((page) => (
              <Button
                key={page}
                variant="link"
                onClick={() => {
                  close();
                  navigate(page);
                }}
              >
                {pages[page]}
              </Button>
            ))}
          </div>
        </div>
        <div className="actions">
          {call.video && (
            <Button variant="quiet" onClick={() => choose("camera")}>
              {copy.clear}
            </Button>
          )}
          <Button variant="quiet" className="delete-link" onClick={() => choose("all")}>
            {text.delete}
          </Button>
        </div>
      </div>
      <div className="actions">
        <Button onClick={close}>{shell[language].done}</Button>
      </div>
    </Dialog>
  );
}

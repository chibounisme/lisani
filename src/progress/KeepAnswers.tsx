import { progress } from "../i18n/Progress";
import { useI18n } from "../i18n/useI18n";
import type { Answer } from "../practice/useAnswers";
import { SettingSwitch } from "../ui/SettingSwitch";
import type { Keep } from "./history";

export function KeepAnswers({
  answer,
  count,
  keep,
  include,
}: {
  answer: Answer;
  count: number;
  keep: Keep;
  include: (next: Keep) => void;
}) {
  const { language, format } = useI18n();
  const copy = progress[language];
  return (
    <>
      <label className="setting">
        {copy.recording}
        <select
          value={!keep.audio ? "none" : keep.all ? "all" : "one"}
          onChange={({ target: { value } }) =>
            include({
              ...keep,
              audio: value !== "none",
              camera: value !== "none" && keep.camera,
              all: value === "all",
            })
          }
        >
          <option value="none">{copy.noAudio}</option>
          <option value="one">{copy.selected}</option>
          {count > 1 && <option value="all">{copy.keepAll(format.count(count))}</option>}
        </select>
      </label>
      {keep.audio && answer.bookmark !== undefined && (
        <p className="hint">{copy.markedRecording}</p>
      )}
      {keep.audio && !!answer.moments?.length && <p className="hint">{copy.checkpoints}</p>}
      {keep.audio && keep.all && <p className="hint">{copy.keepAllHint}</p>}
      {answer.text && (
        <SettingSwitch
          label={copy.keepText}
          checked={!!keep.text}
          onChange={(text) => include({ ...keep, text })}
        />
      )}
      {keep.audio && !!answer.frames?.length && (
        <SettingSwitch
          label={copy.keepCamera}
          checked={!!keep.camera}
          onChange={(camera) => include({ ...keep, camera })}
        />
      )}
    </>
  );
}

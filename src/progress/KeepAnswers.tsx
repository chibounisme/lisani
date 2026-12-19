import { progress } from "../i18n/Progress";
import { useI18n } from "../i18n/useI18n";
import type { Answer } from "../practice/useAnswers";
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
      <label className="check">
        <input
          type="checkbox"
          checked={!!keep.audio}
          onChange={(e) => include({ ...keep, audio: e.target.checked, camera: false, all: false })}
        />
        {answer.bookmark !== undefined ? copy.markedRecording : copy.recording}
      </label>
      {keep.audio && !!answer.moments?.length && <p className="hint">{copy.checkpoints}</p>}
      {keep.audio && !!answer.frames?.length && (
        <label className="check">
          <input
            type="checkbox"
            checked={!!keep.camera}
            onChange={(e) => include({ ...keep, camera: e.target.checked })}
          />
          {copy.keepCamera}
        </label>
      )}
      {answer.text && (
        <label className="check">
          <input
            type="checkbox"
            checked={!!keep.text}
            onChange={(e) => include({ ...keep, text: e.target.checked })}
          />
          {copy.keepText}
        </label>
      )}
      {keep.audio && count > 1 && (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={!!keep.all}
              aria-describedby="keep-run"
              onChange={(e) => include({ ...keep, all: e.target.checked })}
            />
            {copy.keepAll(format.count(count))}
          </label>
          <p className="hint" id="keep-run">
            {copy.keepAllHint}
          </p>
        </>
      )}
    </>
  );
}

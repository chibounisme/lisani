import { useId } from "react";
import { names, type Options, openAI, voiceName } from "../conversation/partners";
import { practice } from "../i18n/practice";
import { useI18n } from "../i18n/useI18n";
import { astra, luna, reviewerName } from "../records/call";

export function CallSettings({ settings, update }: Options) {
  const copy = practice[useI18n().language];
  const description = useId();
  const audio = settings.reviewer === astra;
  return (
    <>
      <div className="setting">
        <span>{copy.voice}</span>
        <bdi>
          {names[openAI.model]} · {voiceName}
        </bdi>
      </div>
      <label className="setting">
        <span>
          {copy.reviewer}
          <span className="sub" id={description}>
            {audio ? copy.audio : copy.text}
          </span>
        </span>
        <select
          dir="ltr"
          aria-label={copy.reviewer}
          aria-describedby={description}
          value={settings.reviewer}
          onChange={(e) => update({ reviewer: e.target.value === luna ? luna : astra })}
        >
          {([astra, luna] as const).map((m) => (
            <option value={m} key={m}>
              {reviewerName(m)}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

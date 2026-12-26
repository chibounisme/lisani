import { BarChart3 } from "lucide-react";
import { useMemo, useState } from "react";
import { useI18n } from "../i18n/useI18n";
import type { OpenReview, Outline } from "../records/call";
import { NewRehearsal } from "../ui/NewRehearsal";
import { SegmentedControl } from "../ui/SegmentedControl";
import { callName, spoken } from "./entries";
import { Comparison } from "./stats/Comparison";
import { statsCopy } from "./stats/messages";
import { groups, initial, type Metric, metrics, reviewerKey } from "./stats/series";

type Props = {
  calls: Outline[];
  open: OpenReview;
  practice: () => void;
};

export function Stats({ calls, open, practice }: Props) {
  const { language, format } = useI18n();
  const copy = statsCopy[language];
  const all = useMemo(() => groups(calls), [calls]);
  const [key, pick] = useState<string>();
  const [selected, select] = useState<Metric>();
  const [reviewer, changeReviewer] = useState<string>();
  const available = initial(all);
  const group = all.find((item) => item.key === key) ?? available.group;
  const metric = selected ?? (group ? initial([group]).metric : available.metric);
  const time = calls.reduce((sum, c) => sum + Math.max(c.durationMs, 0), 0);
  return (
    <div className="library-stats">
      {group ? (
        <>
          <label className="library-scenario">
            <span>{copy.scene}</span>
            <select
              value={group.key}
              onChange={(e) => {
                pick(e.target.value);
                changeReviewer(undefined);
              }}
            >
              {all.map(({ key, latest: call }) => (
                <option key={key} value={key}>
                  {callName(call, language)} · {spoken(call.language, language)}
                </option>
              ))}
            </select>
          </label>
          <SegmentedControl
            label={copy.focus}
            options={metrics.map((id) => ({ id, label: copy.headings[id] }))}
            value={metric === "pace" ? "delivery" : metric}
            onSelect={select}
          />
          {(metric === "delivery" || metric === "pace") && (
            <label className="library-scenario delivery-choice">
              <span>{copy.measure}</span>
              <select
                value={metric}
                onChange={(e) => select(e.target.value === "pace" ? "pace" : "delivery")}
              >
                <option value="delivery">{copy.pauses}</option>
                <option value="pace">{copy.pace}</option>
              </select>
            </label>
          )}
          <Comparison
            key={group.key + metric}
            group={group}
            metric={metric}
            open={(id, atMs, focus) => {
              pick(group.key);
              select(metric);
              const active = group.series[metric].reviewer;
              if (!reviewer && active) changeReviewer(reviewerKey(active));
              open(id, atMs, focus);
            }}
            selected={reviewer}
            changeReviewer={changeReviewer}
          />
        </>
      ) : (
        <div className="library-empty">
          <BarChart3 aria-hidden="true" />
          <h2>{copy.noData}</h2>
          <p>{copy.needLanguage}</p>
          <NewRehearsal open={practice} />
        </div>
      )}
      {time > 0 && (
        <p className="library-total hint">
          {copy.time} · <bdi>{format.duration(time)}</bdi>
        </p>
      )}
    </div>
  );
}

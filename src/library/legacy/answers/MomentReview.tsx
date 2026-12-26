import { Play } from "lucide-react";
import type { Span } from "../../../desktop";
import { useI18n } from "../../../i18n/useI18n";
import { Button } from "../../../ui/Button";
import type { Frame, Moment } from "./moments";

const copy = {
  en: {
    title: "Moments to review",
    hint: "Times are approximate.",
    repetition: "Repeated sound or word",
    prolongation: "Possible prolonged sound",
    block: "Possible difficult start",
    articulation: "Repeated lip movement",
    visual: "Movement while speaking",
    grammar: "Grammar suggestion",
    clarity: "Clearer wording",
    pace: "Speaking pace",
    filler: "Possible filler",
    pause: "Pause",
    restart: "Possible restart",
    accepted: "Confirmed",
    alternative: "Earlier suggestion",
  },
  ar: {
    title: "لحظات للمراجعة",
    hint: "الأوقات تقريبية.",
    repetition: "تكرار صوت أو كلمة",
    prolongation: "إطالة محتملة لصوت",
    block: "صعوبة محتملة في البدء",
    articulation: "حركة متكررة للشفتين",
    visual: "حركة أثناء الكلام",
    grammar: "اقتراح نحوي",
    clarity: "صياغة أوضح",
    pace: "سرعة الكلام",
    filler: "كلمة حشو محتملة",
    pause: "وقفة",
    restart: "بداية جديدة محتملة",
    accepted: "تم التأكيد",
    alternative: "اقتراح سابق",
  },
};
type Props = {
  moments?: Moment[];
  frames?: Frame[];
  play: (span: Span) => void;
};
export function MomentReview({ moments = [], frames, play }: Props) {
  const { language, format } = useI18n();
  const labels = copy[language];
  const visible = moments.filter((m) => {
    if (m.status === "dismissed") return false;
    if (m.kind !== "visual" && m.kind !== "articulation") return true;
    return frames?.some((frame) => frame.atMs >= m.startMs && frame.atMs < m.endMs);
  });
  if (!visible.length) return null;
  return (
    <section className="checkpoints" aria-label={labels.title}>
      <h3>{labels.title}</h3>
      <p className="hint">{labels.hint}</p>
      {visible.map((m) => (
        <div className="checkpoint" key={[m.kind, m.startMs, m.original].join("-")}>
          <div className="actions">
            <Button variant="link" onClick={() => play(m)}>
              <Play />
              <bdi dir="ltr">{format.duration(m.startMs)}</bdi> {labels[m.kind]}
            </Button>
            {m.status && <span className="hint">{labels.accepted}</span>}
          </div>
          {m.original && m.suggestion && (
            <>
              <p dir="auto">{m.original}</p>
              <p>
                {labels.alternative} <bdi>{m.suggestion}</bdi>
              </p>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

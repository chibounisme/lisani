import { Play } from "lucide-react";
import type { Span } from "../desktop";
import { useI18n } from "../i18n/useI18n";
import type { Frame, Moment } from "./moments";

const copy = {
  en: {
    title: "Checkpoints",
    hint: "Times are approximate. Replay to check what happened. You decide which moments matter.",
    repetition: "Repeated sound or word",
    prolongation: "Possible prolonged sound",
    block: "Possible speech block",
    articulation: "Repeated lip movement",
    visual: "Possible block with visible movement",
    grammar: "Grammar suggestion",
    clarity: "Clearer wording",
    pace: "Speaking pace",
    filler: "Possible filler",
    pause: "Pause",
    restart: "Possible restart",
    confirmed: "Keep",
    dismissed: "Dismiss",
    undo: "Undo",
    hidden: "Dismissed",
    accepted: "Confirmed",
    alternative: "Try saying",
  },
  ar: {
    title: "لحظات للمراجعة",
    hint: "الأوقات تقريبية. استمع مجددًا وحدد ما يهمك.",
    repetition: "تكرار صوت أو كلمة",
    prolongation: "إطالة محتملة لصوت",
    block: "توقف محتمل أثناء الكلام",
    articulation: "حركة متكررة للشفتين",
    visual: "توقف محتمل ترافقه حركة ظاهرة",
    grammar: "اقتراح نحوي",
    clarity: "صياغة أوضح",
    pace: "سرعة الكلام",
    filler: "كلمة حشو محتملة",
    pause: "وقفة",
    restart: "بداية جديدة محتملة",
    confirmed: "تأكيد",
    dismissed: "تجاهل",
    undo: "تراجع",
    hidden: "تم التجاهل",
    accepted: "تم التأكيد",
    alternative: "جرّب قول",
  },
};
type Props = {
  moments?: Moment[];
  frames?: Frame[];
  play: (span: Span) => void;
  change?: (moments: Moment[]) => void;
};
export function MomentReview({ moments = [], frames, play, change }: Props) {
  const { language, format } = useI18n();
  const labels = copy[language];
  if (!moments.length) return null;
  function mark(index: number, status?: Moment["status"]) {
    change?.(moments.map((m, i) => (index === i ? { ...m, status } : m)));
  }
  return (
    <section className="checkpoints" aria-label={labels.title}>
      <h3>{labels.title}</h3>
      <p className="hint">{labels.hint}</p>
      {moments.map((m, index) => {
        if (
          (m.status === "dismissed" && !change) ||
          ((m.kind === "visual" || m.kind === "articulation") && !frames?.length)
        )
          return null;
        return (
          <div className="checkpoint" key={[m.kind, m.startMs, m.original].join("-")}>
            <div className="actions">
              <button type="button" className="link" onClick={() => play(m)}>
                <Play />
                <bdi dir="ltr">{format.duration(m.startMs)}</bdi> {labels[m.kind]}
              </button>
              {m.status && (
                <span className="hint">
                  {m.status === "confirmed" ? labels.accepted : labels.hidden}
                </span>
              )}
              {change &&
                (m.status ? (
                  <button type="button" className="quiet" onClick={() => mark(index)}>
                    {labels.undo}
                  </button>
                ) : (
                  (["confirmed", "dismissed"] as const).map((status) => (
                    <button
                      type="button"
                      key={status}
                      className="quiet"
                      onClick={() => mark(index, status)}
                    >
                      {labels[status]}
                    </button>
                  ))
                ))}
            </div>
            {m.original && m.suggestion && m.status !== "dismissed" && (
              <>
                <p dir="auto">{m.original}</p>
                <p>
                  {labels.alternative} <bdi>{m.suggestion}</bdi>
                </p>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

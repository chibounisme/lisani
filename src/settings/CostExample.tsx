import { Fragment, useState } from "react";
import { ProviderLink } from "../conversation/ProviderLink";
import { useI18n } from "../i18n/useI18n";
import { astra, luna, reviewerName } from "../records/call";
import example from "./costExample.json";

const en = {
  title: "Compare costs",
  voice: "Voice call",
  video: "Call with camera on throughout",
  review: "Review",
  duration: (n: string) => `Example for a ${n}-minute call and one review without video.`,
  estimates: (input: string, output: string) =>
    `Each review assumes ${input} text input tokens and ${output} output tokens. Astra also includes your audio. Longer calls, video and extra requests can cost more.`,
  pricing: "OpenAI pricing",
};

const ar: typeof en = {
  title: "مقارنة التكلفة",
  voice: "مكالمة صوتية",
  video: "مكالمة بالكاميرا طوال الوقت",
  review: "مراجعة",
  duration: (n) => `مثال لمكالمة مدّتها ${n} دقائق ومراجعة واحدة دون فيديو.`,
  estimates: (input, output) =>
    `نفترض ${input} رمز للنص المُرسَل و${output} رمز للردّ. تشمل تكلفة Astra أيضًا صوتك طوال المكالمة. قد ترتفع التكلفة مع طول المكالمة أو مراجعة الفيديو أو الطلبات الإضافية.`,
  pricing: "أسعار OpenAI",
};
const words = { en, ar };

export function CostExample() {
  const { language } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <details className="cost-example" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{words[language].title}</summary>
      {open && <Estimate />}
    </details>
  );
}

function Estimate() {
  const { language, format } = useI18n();
  const copy = words[language];
  return (
    <>
      <p>{copy.duration(format.count(example.minutes))}</p>
      <dl>
        <dt>{copy.voice}</dt>
        <dd>
          <bdi>{format.dollars(example.voice)}</bdi>
        </dd>
        <dt>{copy.video}</dt>
        <dd>
          <bdi>{format.dollars(example.video)}</bdi>
        </dd>
        {([astra, luna] as const).map((model) => (
          <Fragment key={model}>
            <dt>
              {copy.review} <bdi>{reviewerName(model)}</bdi>
            </dt>
            <dd>
              <bdi>{format.dollars(model === astra ? example.astra : example.luna)}</bdi>
            </dd>
          </Fragment>
        ))}
      </dl>
      <p>{copy.estimates(format.number(example.textInput), format.number(example.textOutput))}</p>
      <ProviderLink page="openaiPricing">{copy.pricing}</ProviderLink>
    </>
  );
}

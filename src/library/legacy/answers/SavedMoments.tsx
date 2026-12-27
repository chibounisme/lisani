import { useEffect, useState } from "react";
import { audio, type Delivery, type Span, type Take } from "../../../desktop";
import { errorValue } from "../../../i18n/errors";
import { useI18n } from "../../../i18n/useI18n";
import { progress } from "../messages/practice";
import { DeliveryMoments } from "./DeliveryMoments";

export function SavedMoments({ take, play }: { take: Take; play: (span: Span) => void }) {
  const { language, explain } = useI18n();
  const copy = progress[language];
  const [measurement, setMeasurement] = useState<Delivery | { error: string }>();
  useEffect(() => {
    let active = true;
    void audio.delivery(take.id).then(
      (value) => {
        if (active) setMeasurement(value);
      },
      (error) => {
        if (active) setMeasurement({ error: errorValue(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [take.id]);
  if (!measurement) return <p role="status">{copy.measuring}</p>;
  if ("error" in measurement) return <p role="alert">{explain(measurement.error)}</p>;
  if (measurement.signal !== "usable")
    return <p className="hint">{copy.signalNotes[measurement.signal]}</p>;
  if (!measurement.gaps.length && !measurement.pitchChange && !measurement.ending) return null;
  return (
    <details className="details">
      <summary>{copy.savedMoments}</summary>
      <DeliveryMoments delivery={measurement} play={play} />
      {!!measurement.gaps.length && <p className="hint">{copy.gapsOnly}</p>}
    </details>
  );
}

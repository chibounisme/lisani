import { Play } from "lucide-react";
import type { Delivery, Span } from "../../../desktop";
import { useI18n } from "../../../i18n/useI18n";
import { Button } from "../../../ui/Button";
import { review } from "../messages/review";

export function DeliveryMoments({
  delivery,
  play,
}: {
  delivery: Delivery;
  play: (range: Span) => void;
}) {
  const { language, format, timing } = useI18n();
  const copy = review[language];
  const { pitchChange: movement, ending } = delivery;
  return (
    <>
      {movement && (
        <p>
          <Button variant="link" onClick={() => play(movement)}>
            <Play /> {copy.pitchAt(format.duration(movement.startMs))}
          </Button>{" "}
          {Math.abs(movement.semitones) < 1
            ? copy.pitchSame
            : copy.pitchChange(
                movement.semitones > 0,
                format.decimal(Math.abs(movement.semitones)),
              )}
        </p>
      )}
      {ending && (
        <p>
          <Button variant="link" onClick={() => play(ending)}>
            <Play />
            {copy.endingAt(format.duration(ending.startMs))}
          </Button>{" "}
          {ending.differenceDb === 0
            ? copy.levelSame
            : copy.levelChange(
                ending.differenceDb > 0,
                format.count(Math.abs(ending.differenceDb)),
              )}
        </p>
      )}
      {delivery.gaps.length > 0 && (
        <>
          <h3>{copy.gaps}</h3>
          <div className="chips">
            {delivery.gaps.map((gap) => (
              <Button key={gap.startMs} variant="secondary" onClick={() => play(gap)}>
                <Play />
                <bdi dir="ltr">{format.duration(gap.startMs)}</bdi> ·{" "}
                {timing.seconds(gap.endMs - gap.startMs)}
              </Button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

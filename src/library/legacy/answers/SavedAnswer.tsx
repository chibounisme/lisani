import { Bookmark, Play } from "lucide-react";
import { useRef } from "react";
import { useI18n } from "../../../i18n/useI18n";
import { Button } from "../../../ui/Button";
import type { Details, HistoryItem } from "../history";
import { progress } from "../messages/practice";
import { review as reviewMessages } from "../messages/review";
import { MomentReview } from "./MomentReview";
import { type Playback, Player } from "./Player";
import { SavedMoments } from "./SavedMoments";

export function SavedAnswer({ entry, details }: { entry: HistoryItem; details: Details | null }) {
  const { language, format } = useI18n();
  const copy = progress[language];
  const player = useRef<Playback>(null);
  const mark = details?.markMs;
  const phrases = details?.take && !details.take.interrupted ? details.phrases : undefined;
  const { summary } = entry;
  return (
    <>
      {!entry.hasAudio && (!entry.hasText || (details && !details.transcript)) && (
        <p className="hint">{copy.noAnswers}</p>
      )}
      {details?.audioUnavailable && <p role="status">{copy.audioUnavailable}</p>}
      {details?.take && <Player ref={player} take={details.take} frames={details.frames} />}
      {details?.take && (
        <MomentReview
          moments={details.moments}
          frames={details.frames}
          play={(range) => player.current?.listen(range)}
        />
      )}
      {details?.take && mark != null && (
        <Button
          variant="link"
          onClick={() => player.current?.listen({ startMs: mark, endMs: mark + 1200 })}
        >
          <Bookmark />
          {copy.marked(format.duration(mark))}
        </Button>
      )}
      {details?.take && !details.take.interrupted && !summary?.signal && (
        <SavedMoments take={details.take} play={(range) => player.current?.listen(range)} />
      )}
      {details?.transcript && (
        <div>
          <h2>{copy.answer}</h2>
          {phrases?.length ? (
            phrases.map((phrase, index) => (
              <div className="saved-phrase" key={phrase.startMs}>
                <Button variant="link" onClick={() => player.current?.listen(phrase)}>
                  <Play />
                  {reviewMessages[language].phrase(
                    format.count(index + 1),
                    format.duration(phrase.startMs),
                  )}
                </Button>
                <p className="quotation" dir="auto">
                  {phrase.text}
                </p>
              </div>
            ))
          ) : (
            <p className="quotation" dir="auto">
              {details.transcript}
            </p>
          )}
        </div>
      )}
    </>
  );
}

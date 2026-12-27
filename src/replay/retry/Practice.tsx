import { Mic, Trash2, Wind } from "lucide-react";
import { useState } from "react";
import type { Span } from "../../desktop";
import { callMessages } from "../../i18n/conversation";
import { errorValue } from "../../i18n/errors";
import { useI18n } from "../../i18n/useI18n";
import { trim, update } from "../../records/archive";
import type { Take, Turn } from "../../records/call";
import { Button } from "../../ui/Button";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { Dialog } from "../../ui/Dialog";
import { IconButton } from "../../ui/IconButton";
import { useOnline } from "../../ui/useOnline";
import type { MomentProps } from "../detail/Moment";
import { Wave } from "../playback/Wave";
import { messages } from "./messages";
import { PrivateTake } from "./PrivateTake";
import { retryScene } from "./retryScene";

export function Practice({
  props,
  turn,
  original,
}: {
  props: MomentProps;
  turn: Turn;
  original: Span;
}) {
  const { call, settings, player, lock, retry } = props;
  const { language, actions, format, explain } = useI18n();
  const copy = messages[language];
  const [live, choose] = useState(false);
  const [at, place] = useState<number>();
  const words = [...turn.text.matchAll(/\S+/gu)].map((match) => ({
    word: match[0],
    offset: match.index,
  }));
  const phrase =
    at === undefined
      ? turn.text
      : words.map(({ word, offset }) => (offset === at ? `${word} /` : word)).join(" ");
  const [target, remove] = useState<Take>();
  const [error, report] = useState("");
  const [busy, wait] = useState(false);
  const online = useOnline();
  const launch = online && !call.parentId ? retryScene(call, turn, language) : undefined;
  const takes = call.takes.filter((t) => t.startMs === turn.startMs && t.endMs === turn.endMs);
  async function erase(take: Take) {
    wait(true);
    try {
      await trim(call.id, take.track);
      await update(call.id, { takes: call.takes.filter((t) => t.track !== take.track) });
      remove(undefined);
    } catch (error) {
      report(errorValue(error));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="try-line">
      <div className="actions">
        <PrivateTake
          id={call.id}
          device={settings.device}
          span={turn}
          phrase={phrase}
          pause={player.pause}
          lock={lock}
        />
        {launch && (
          <Button
            variant="link"
            onClick={() => {
              player.pause();
              choose(true);
            }}
          >
            {copy.live}
          </Button>
        )}
      </div>
      {turn.text && <Phrasing words={words} at={at} place={place} />}
      {takes.length > 0 && (
        <div className="compare-takes">
          <Button
            variant="plain"
            disabled={!call.ranges.you.length}
            onClick={() => player.original(original)}
          >
            {copy.original}
            <Wave
              id={call.id}
              track="you"
              startMs={original.startMs}
              endMs={original.endMs}
              at={player.take ? 0 : player.at}
            />
          </Button>
          {takes.map((t, i) => (
            <div key={t.track}>
              <Button
                variant="plain"
                onClick={() => player.compare(t)}
                aria-pressed={player.playing && player.take?.track === t.track}
              >
                <Mic />
                {copy.take(format.count(i + 1))}
                <Wave
                  id={call.id}
                  track={t.track}
                  startMs={0}
                  endMs={t.durationMs}
                  at={player.take?.track === t.track ? player.at : 0}
                />
              </Button>
              <IconButton
                label={copy.remove}
                onClick={() => {
                  player.pause();
                  remove(t);
                }}
              >
                <Trash2 />
              </IconButton>
            </div>
          ))}
        </div>
      )}
      {live && launch && (
        <Dialog title={copy.liveTitle} onClose={() => choose(false)}>
          <p>{copy.liveHelp}</p>
          <div className="actions">
            <Button onClick={() => choose(false)}>{actions.cancel}</Button>
            <Button
              variant="primary"
              onClick={() => {
                choose(false);
                retry(launch);
              }}
            >
              {callMessages[language].start}
            </Button>
          </div>
        </Dialog>
      )}
      {target && (
        <ConfirmDelete
          title={copy.confirm}
          label={copy.remove}
          cancel={() => remove(undefined)}
          confirm={() => erase(target)}
          busy={busy}
          error={explain(error)}
        >
          {copy.removeHelp}
        </ConfirmDelete>
      )}
    </div>
  );
}

function Phrasing({
  words,
  at,
  place,
}: {
  words: { word: string; offset: number }[];
  at?: number;
  place: (at?: number) => void;
}) {
  const copy = messages[useI18n().language];
  if (words.length < 2) return null;
  return (
    <details className="phrase-break">
      <summary>
        <Wind />
        {copy.breathe}
      </summary>
      <p>{copy.comfort}</p>
      <fieldset dir="auto" className="phrase" aria-label={copy.pause}>
        {words.map(({ word, offset }, i) =>
          i === words.length - 1 ? (
            word
          ) : (
            <Button
              key={offset}
              variant="plain"
              aria-pressed={at === offset}
              aria-label={copy.pauseAfter(word)}
              onClick={() => place(offset === at ? undefined : offset)}
            >
              {word}
              {at === offset ? " /" : ""}
            </Button>
          ),
        )}
      </fieldset>
      {at !== undefined && (
        <Button variant="quiet" onClick={() => place(undefined)}>
          {copy.undo}
        </Button>
      )}
    </details>
  );
}

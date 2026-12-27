import { AudioLines, ChevronRight, Mic, TextSearch } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "../ui/Button";
import { models, useMetrics } from "./metrics";
import type { Report } from "./totals";

const batch = 8;
export function Sessions({
  sessions,
  onOpen,
}: Pick<Report, "sessions"> & {
  onOpen: (id: number, button: HTMLButtonElement) => void;
}) {
  const { copy, format, reading } = useMetrics();
  const [limit, show] = useState(batch);
  const list = useRef<HTMLUListElement>(null);
  function more() {
    flushSync(() => show(limit + batch));
    list.current?.children[limit]?.querySelector("button")?.focus();
  }
  return (
    <>
      <ul ref={list}>
        {sessions.slice(0, limit).map(({ id, first, stats, replies, filtered }) => {
          const Icon =
            first.kind === "review" ? TextSearch : first.kind === "test" ? Mic : AudioLines;
          const kind =
            first.kind === "test" || first.kind === "live"
              ? copy.kinds[first.kind]
              : first.kind === "review"
                ? copy.reviewCount(stats.reviews)
                : copy.replies(stats.replies);
          return (
            <li key={id} className="library-row">
              <Button
                variant="plain"
                className="library-open"
                onClick={(event) => onOpen(id, event.currentTarget)}
              >
                <Icon />
                <span className="library-description">
                  <strong>
                    <bdi>{format.stamp(first.createdMs)}</bdi>
                  </strong>
                  <small>
                    {kind} · <bdi dir="ltr">{models(replies)}</bdi>
                  </small>
                </span>
                {stats.live > 0 && (
                  <bdi className="library-time" dir="ltr">
                    {format.duration(stats.activeMs)}
                  </bdi>
                )}
                <span className="usage-amount">
                  <span className="sr-only">{filtered ? copy.subtotal : copy.metrics.cost} </span>
                  <bdi>{reading(stats, "cost")}</bdi>
                </span>
                <ChevronRight className="library-arrow" />
              </Button>
            </li>
          );
        })}
      </ul>
      {limit < sessions.length && (
        <Button variant="link" onClick={more}>
          {copy.more}
        </Button>
      )}
    </>
  );
}

import {
  ArrowRight,
  BookOpen,
  History as Clock,
  Phone,
  Search,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Fragment, useRef, useState } from "react";
import { spokenTag } from "../conversation/spokenLanguage";
import { useI18n } from "../i18n/useI18n";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { NewRehearsal } from "../ui/NewRehearsal";
import type { Entry } from "./entries";
import { messages } from "./messages";

type Props = {
  rows: Entry[];
  hasEntries: boolean;
  online: boolean;
  query: string;
  setQuery: (text: string) => void;
  visit: (row: Entry) => void;
  remove: (row: Entry | "all") => void;
  practice: () => void;
};

function monthGroups(rows: Entry[], month: (date: number) => string) {
  const groups = new Map<string, Entry[]>();
  for (const row of rows) {
    const label = month(row.createdMs);
    const block = groups.get(label);
    if (block) block.push(row);
    else groups.set(label, [row]);
  }
  return Array.from(groups);
}

function excerpt(row: Entry) {
  if (!("call" in row)) return;
  const { kept, excerpts, firstLine } = row.call;
  return kept?.quote || excerpts?.goal || excerpts?.clarity || firstLine;
}

function Row({
  row,
  visit,
  remove,
  excerpts,
}: Pick<Props, "visit" | "remove"> & { row: Entry; excerpts: boolean }) {
  const { language, format } = useI18n();
  const copy = messages[language];
  const call = "call" in row ? row.call : undefined;
  const Icon = !call ? BookOpen : call.video ? Video : Phone;
  const status =
    call?.status === "partial"
      ? copy.interrupted
      : call?.result?.state === "pending"
        ? copy.reviewing
        : call?.result?.state === "complete"
          ? copy.reviewed
          : call?.result
            ? copy.incomplete
            : undefined;
  const snippet = excerpts && excerpt(row);
  const details = {
    name: snippet && row.name,
    time: row.stamp,
    language: row.language,
    attempt: call?.parentId && copy.attempt,
    status,
  };
  return (
    <li className="library-row">
      <Button
        variant="plain"
        className="library-open"
        data-entry={row.key}
        onClick={() => visit(row)}
      >
        <Icon aria-hidden="true" />
        <span className="library-description">
          <strong>
            <bdi lang={snippet && call ? spokenTag(call.language, snippet) : undefined}>
              {snippet ? copy.quote(snippet) : row.name}
            </bdi>
          </strong>
          <small>
            {Object.entries(details)
              .filter(([, value]) => value)
              .map(([key, value], index) => (
                <Fragment key={key}>
                  {index > 0 && " · "}
                  <bdi>{value}</bdi>
                </Fragment>
              ))}
          </small>
        </span>
        {row.durationMs > 0 && (
          <bdi className="library-time">{format.duration(row.durationMs)}</bdi>
        )}
        <ArrowRight className="library-arrow" aria-hidden="true" />
      </Button>
      <IconButton
        className="library-remove"
        label={copy.deleteEntry(row.name, row.stamp)}
        onClick={() => remove(row)}
      >
        <Trash2 />
      </IconButton>
    </li>
  );
}

export function History({
  rows,
  hasEntries,
  query,
  setQuery,
  online,
  visit,
  remove,
  practice,
}: Props) {
  const { language, format, fieldDirection } = useI18n();
  const copy = messages[language];
  const input = useRef<HTMLInputElement>(null);
  const [excerpts, toggle] = useState(false);
  const toggleName = excerpts ? copy.hideExcerpts : copy.showExcerpts;
  function reset() {
    setQuery("");
    input.current?.focus();
  }
  if (!hasEntries)
    return (
      <div className="library-empty">
        <Clock aria-hidden="true" />
        <h2>{copy.empty}</h2>
        <p>{copy.local}</p>
        <NewRehearsal open={practice} />
      </div>
    );
  return (
    <>
      <div className="history-tools">
        <div className="library-search">
          <Search aria-hidden="true" />
          <input
            ref={input}
            type="search"
            dir={fieldDirection(query)}
            value={query}
            aria-label={copy.search}
            placeholder={copy.search}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <IconButton label={copy.reset} onClick={reset}>
              <X />
            </IconButton>
          )}
        </div>
        {rows.some(excerpt) && (
          <Button variant="quiet" aria-pressed={excerpts} onClick={() => toggle(!excerpts)}>
            {toggleName}
          </Button>
        )}
      </div>
      {!online && <p className="hint">{copy.offline}</p>}
      {!rows.length && (
        <p className="library-empty" role="status">
          {copy.noMatch}
        </p>
      )}
      {monthGroups(rows, format.month).map(([date, items]) => (
        <section className="library-month" key={date}>
          <h2>{date}</h2>
          <ul>
            {items.map((row) => (
              <Row excerpts={excerpts} key={row.key} row={row} visit={visit} remove={remove} />
            ))}
          </ul>
        </section>
      ))}
      {!query.trim() && (
        <Button variant="quiet" className="library-clear" onClick={() => remove("all")}>
          <Trash2 />
          {copy.clear}
        </Button>
      )}
    </>
  );
}

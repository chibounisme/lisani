import { createElement as element } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { conversation } from "../../../tests/fixtures/conversation";
import { AppLanguage } from "../../i18n/useI18n";
import { localMoments } from "../../insights/speech/local";
import { readRecord } from "../../records/decode/record";
import { recover } from "../../records/recovery";
import { notesFor } from "../timeline/notes";
import { Evidence } from "./Evidence";
import { detail } from "./messages";

it.each(["en", "ar"] as const)(
  "keeps caption-only masks out of overlap feedback in %s",
  (language) => {
    const saved = conversation();
    const opening = saved.turns[0];
    if (!opening) throw new Error("Missing opening");
    opening.endMs = 1050;
    Object.assign(saved, localMoments(saved));
    expect(saved.measures).toContainEqual({ kind: "overlap", startMs: 1000, endMs: 1050 });

    const call = recover(readRecord(saved, saved.id).call);
    expect(notesFor(call).some((note) => note.kind === "overlap")).toBe(false);
    const turn = call.turns[1];
    if (!turn) throw new Error("Missing reply");
    const html = renderToStaticMarkup(
      element(
        AppLanguage.Provider,
        { value: language },
        element(Evidence, { call, turn, play: () => {} }),
      ),
    );
    expect(html).toContain(detail[language].signal);
    expect(html).not.toContain(detail[language].overlap);
  },
);

import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { callMessages } from "../i18n/conversation";
import { AppLanguage } from "../i18n/useI18n";
import { CallHeader } from "./CallHeader";

for (const language of ["en", "ar"] as const) {
  test(`the ${language} call keeps the selected scenario and only shows a live self-view`, () => {
    const copy = callMessages[language];
    const title = language === "ar" ? "تغيير موعد" : "Reschedule an appointment";
    const render = (enabled: boolean, visible: boolean, paused: boolean) =>
      renderToStaticMarkup(
        createElement(
          AppLanguage,
          { value: language },
          createElement(CallHeader, {
            title,
            paused,
            camera: { enabled, visible, canvas: createRef<HTMLCanvasElement>() },
          }),
        ),
      );
    expect(render(false, false, false)).not.toContain("<canvas");
    const starting = render(true, false, false);
    expect(starting).toContain(copy.cameraStarting);
    expect(starting).toMatch(/<canvas[^>]* hidden/);
    const on = render(true, true, false);
    expect(on).toContain(title);
    expect(on).toContain(`aria-label="${copy.selfView}"`);
    expect(on).not.toContain("hidden");
    expect(on).not.toContain(copy.cameraStarting);
    const paused = render(true, true, true);
    expect(paused).toContain(copy.cameraPaused);
    expect(paused).toMatch(/<canvas[^>]* hidden/);
    expect(render(false, true, false)).not.toContain("<canvas");
  });
}

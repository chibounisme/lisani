import type { Page } from "@playwright/test";

export const us = { voiceURI: "local-us", name: "Avery", lang: "en-US", localService: true };
export const uk = { voiceURI: "local-uk", name: "Avery", lang: "en-GB", localService: true };
export const online = { ...uk, voiceURI: "online", name: "Remote", localService: false };
export const other = { ...us, voiceURI: "french", name: "Camille", lang: "fr-CA" };
export const unknown = {
  ...us,
  voiceURI: "unknown",
  name: "Unknown service",
  localService: "false",
};

export async function mockVoices(page: Page, initial: (typeof us | typeof unknown)[]) {
  await page.addInitScript((list) => {
    let voices = list;
    const engine = Object.assign(new EventTarget(), {
      getVoices: () => voices,
      speak(line: SpeechSynthesisUtterance) {
        const count = Number(sessionStorage.getItem("utterances"));
        sessionStorage.setItem("utterances", String(count + 1));
        sessionStorage.setItem("lastVoice", line.voice?.voiceURI ?? "unassigned");
        sessionStorage.setItem("voiceRate", String(line.rate));
        sessionStorage.setItem("speaking", "true");
      },
      cancel() {
        sessionStorage.removeItem("speaking");
      },
    });
    window.addEventListener("test-voices", (event) => {
      if (event instanceof CustomEvent) voices = event.detail;
      engine.dispatchEvent(new Event("voiceschanged"));
    });
    Object.defineProperty(window, "speechSynthesis", { value: engine });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
  }, initial);
}

export async function changeVoices(page: Page, voices: (typeof us)[]) {
  await page.evaluate(
    (detail) => window.dispatchEvent(new CustomEvent("test-voices", { detail })),
    voices,
  );
}

export function voiceState(page: Page, key: string) {
  return page.evaluate((name) => sessionStorage.getItem(name), key);
}

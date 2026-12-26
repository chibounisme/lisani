import type { Page } from "@playwright/test";

export const us = { voiceURI: "local-us", name: "Avery", lang: "en-US", localService: true };
export async function mockVoices(page: Page, initial: (typeof us)[]) {
  await page.addInitScript((list) => {
    const voices = list;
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
    Object.defineProperty(window, "speechSynthesis", { value: engine });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
  }, initial);
}

export function voiceState(page: Page, key: string) {
  return page.evaluate((name) => sessionStorage.getItem(name), key);
}

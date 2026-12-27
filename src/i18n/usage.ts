import ar from "./locales/ar/usage.json" with { type: "json" };
import en from "./locales/en/usage.json" with { type: "json" };
import { localize, message } from "./translate";

export const usage = localize((language) => {
  const copy = { en, ar }[language];
  const quantity = (template: string) => (count: number) => message(language, template, { count });
  const coverage = (template: string) => (count: number, total: number) =>
    message(language, template, { count, total });
  return {
    ...copy,
    reportedTime: (voice: string, video: string | null) =>
      video
        ? message(language, copy.reportedVideo, { voice, video })
        : message(language, copy.reportedTime, { voice }),
    standby: (time: string) => message(language, copy.standby, { time }),
    byPeriod: (metric: string, monthly: boolean) =>
      message(language, monthly ? copy.byMonth : copy.byDay, { metric }),
    reading: (date: string, value: string) => message(language, copy.reading, { date, value }),
    clearDate: (date: string) => message(language, copy.clearDate, { date }),
    partial: (text: string) => message(language, copy.partial, { text }),
    coverage: coverage(copy.coverage),
    priced: coverage(copy.priced),
    counted: coverage(copy.counted),
    cached: quantity(copy.cached),
    cacheWrites: quantity(copy.cacheWrites),
    answer: (index: number) => message(language, copy.answer, { index }),
    replies: quantity(copy.replies),
    reviewCount: quantity(copy.reviewCount),
    requestCount: quantity(copy.requestCount),
    liveCount: quantity(copy.liveCount),
    tokens: quantity(copy.tokens),
    example: {
      ...copy.example,
      duration: (minutes: number) => message(language, copy.example.duration, { minutes }),
      estimates: (input: number, output: number) =>
        message(language, copy.example.estimates, { input, output }),
    },
  };
});

export function regionalFormats(region?: string) {
  // Use 0–9 for every display value, including dates and times in Arabic.
  const locale = new Intl.Locale(region ?? new Intl.DateTimeFormat().resolvedOptions().locale, {
    numberingSystem: "latn",
  });
  const arabic = locale.language === "ar";
  const count = new Intl.NumberFormat(locale, { useGrouping: false }).format;
  const percent = new Intl.NumberFormat(locale, { style: "percent" }).format;
  const seconds = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 }).format;
  const decimal = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format;
  const stamp = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format;
  const day = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format;
  const month = new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" }).format;
  const number = new Intl.NumberFormat(locale).format;
  const currency = (maximumFractionDigits: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
      currencyDisplay: arabic ? "code" : "symbol",
      minimumFractionDigits: 2,
      maximumFractionDigits,
    }).format;
  const usd = currency(5);
  const cents = currency(2);
  function dollars(value: number) {
    if (value >= 1) return cents(value);
    if (value > 0 && value < 0.00001) return arabic ? `أقل من ${usd(0.00001)}` : `<${usd(0.00001)}`;
    return usd(value);
  }

  function duration(ms: number) {
    const total = Math.floor(ms / 1000);
    return `${count(Math.floor(total / 60))}:${seconds(total % 60)}`;
  }

  function precise(ms: number) {
    const fraction = String(ms % 1000)
      .padStart(3, "0")
      .replace(/0{1,2}$/, "");
    return `${duration(ms)}.${fraction}`;
  }
  return { count, number, decimal, percent, stamp, day, month, dollars, duration, precise };
}

// Preserve regional conventions within English without falling through to a third UI language.
const system = new Intl.Locale(new Intl.DateTimeFormat().resolvedOptions().locale);
export const formats = {
  en: regionalFormats(system.language === "en" ? system.toString() : "en"),
  ar: regionalFormats("ar-EG"),
};

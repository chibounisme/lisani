export function regionalFormats(region?: string) {
  const count = new Intl.NumberFormat(region, { useGrouping: false }).format;
  const seconds = new Intl.NumberFormat(region, { minimumIntegerDigits: 2 }).format;
  const decimal = new Intl.NumberFormat(region, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format;
  const stamp = new Intl.DateTimeFormat(region, { dateStyle: "medium", timeStyle: "short" }).format;
  const day = new Intl.DateTimeFormat(region, { month: "short", day: "numeric" }).format;
  const today = new Intl.DateTimeFormat(region, { weekday: "long", month: "long", day: "numeric" })
    .format;
  const dollars = new Intl.NumberFormat(region, {
    minimumFractionDigits: 5,
    maximumFractionDigits: 5,
  }).format;

  function duration(ms: number) {
    const total = Math.floor(ms / 1000);
    return `${count(Math.floor(total / 60))}:${seconds(total % 60)}`;
  }

  return { count, decimal, stamp, day, today, dollars, duration };
}

export const format = regionalFormats();

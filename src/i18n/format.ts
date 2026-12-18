export function regionalFormats(region?: string) {
  const count = new Intl.NumberFormat(region, { useGrouping: false }).format;
  const percent = new Intl.NumberFormat(region, { style: "percent" }).format;
  const seconds = new Intl.NumberFormat(region, { minimumIntegerDigits: 2 }).format;
  const decimal = new Intl.NumberFormat(region, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format;
  const stamp = new Intl.DateTimeFormat(region, { dateStyle: "medium", timeStyle: "short" }).format;
  const day = new Intl.DateTimeFormat(region, { month: "short", day: "numeric" }).format;
  const month = new Intl.DateTimeFormat(region, { month: "short", year: "numeric" }).format;
  const number = new Intl.NumberFormat(region).format;
  const currency = (maximumFractionDigits: number) =>
    new Intl.NumberFormat(region, {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits,
    }).format;
  const usd = currency(5);
  const cents = currency(2);
  function dollars(value: number) {
    if (value >= 1) return cents(value);
    return value > 0 && value < 0.00001 ? `<${usd(0.00001)}` : usd(value);
  }

  function duration(ms: number) {
    const total = Math.floor(ms / 1000);
    return `${count(Math.floor(total / 60))}:${seconds(total % 60)}`;
  }

  return { count, number, decimal, percent, stamp, day, month, dollars, duration };
}

export const format = regionalFormats();

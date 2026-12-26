import type { Call } from "../../src/records/call";

export function longAppointment(call: Call) {
  const review = call.review;
  if (!review) throw new Error("Missing review");
  const introduction = [
    ["Is this the front desk?", "نحكي مع الاستقبال؟"],
    ["Yes, it is.", "إي، تفضّل."],
    ["I called earlier about a booking.", "عيطتلكم قبيلة على خاطر موعد."],
    ["Can I have your first name?", "شنوّة اسمك؟"],
    ["It’s Nour.", "نُور."],
    ["Thanks, Nour. What can I do for you?", "أهلًا نور، كيفاش نجم نعاونك؟"],
  ] as const;
  const extra = introduction.length * 3000;
  for (const span of [
    ...call.turns.slice(1),
    ...call.measured,
    ...call.measures,
    ...review.findings,
  ]) {
    span.startMs += extra;
    span.endMs += extra;
  }
  call.turns.splice(
    1,
    0,
    ...introduction.map(([en, ar], i) => ({
      id: `intro-${i}`,
      speaker: i % 2 === 0 ? ("you" as const) : ("partner" as const),
      startMs: 3000 + i * 3000,
      endMs: 5000 + i * 3000,
      text: review.language === "ar" ? ar : en,
    })),
  );
  call.durationMs += extra;
  review.checked = [[0, call.durationMs]];
  review.audioRanges = call.turns
    .filter((t) => t.speaker === "you")
    .map((t) => [t.startMs, t.endMs]);
  call.ranges.you = review.audioRanges;
  call.ranges.partner = call.turns
    .filter((t) => t.speaker === "partner")
    .map((t) => [t.startMs, t.endMs]);
}

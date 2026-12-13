import type { Choice, Turn, Variant } from "./modes";

const hours = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];

const visits = [
  ["Tuesday", "Thursday", 2, 10, 3],
  ["Monday", "Wednesday", 1, 11, 2],
  ["Thursday", "Friday", 3, 9, 4],
  ["Wednesday", "Monday", 2, 11, 4],
] as const;

export function appointment(variant: Variant): Turn {
  const [oldDay, day, after, early, late] = visits[variant];
  const prompt = `Move ${oldDay}’s visit to ${day} after ${after} pm.`;
  const open = "I’ll keep your original appointment for now.";
  const decline =
    /^(?:no(?:,? thanks)?|neither(?: works)?|leave it open|keep the original appointment)[.!]?$/i;
  const partner = (words: string) => ({ name: "Receptionist", words, phone: true });

  function offer(time: number, period: string, wrongDay: boolean): Choice {
    const hour = `${time} ${period}`;
    const readback = `${wrongDay ? oldDay : day} at ${hour}`;
    const slot = `${day} at ${hour}`;
    const confirm = `You’re booked for ${slot}.`;
    const spokenTime = `(?:${hours[time]}|${time})(?::00)?(?: *${period[0]}\\.?m\\.?)?`;
    return {
      label: `I chose ${hour}`,
      match: new RegExp(
        `^(?:${day} (?:at )?)?${spokenTime}(?:,? please| works(?: for me)?)?[.!]?$`,
        "i",
      ),
      next: {
        label: "Readback",
        prompt,
        partner: partner(`Let me check. That’s ${readback}. Shall I book it?`),
        cue: "Listen for the day as well as the time. Confirm the details or correct them.",
        review: `The desk read back ${readback}. Does your response leave one clear booking?`,
        question: "What day and time did the speaker agree to, if any?",
        reference: `The offered slot was ${slot}. The request was for ${day} after ${after} pm.`,
        choices: [
          {
            label: "I accepted the readback",
            match: /^(?:yes(?:,? please)?|that['’]s (?:right|correct)|please book it)[.!]?$/i,
            reply: wrongDay ? "I’ve kept the original day. We haven’t moved the visit." : confirm,
          },
          {
            label: `I specified ${slot}`,
            match: new RegExp(`^${day} (?:at )?${spokenTime}(?:,? please)?[.!]?$`, "i"),
            reply: confirm,
          },
          { label: "I left it open", match: decline, reply: open },
        ],
      },
    };
  }

  const other = offer(late + 1, "pm", false);
  const slot = {
    label: "Choose a time",
    prompt,
    cue: "If a time works, repeat the day and hour. You can ask for another option.",
    review: "Could someone enter the new appointment from just your answer?",
    question: "Which day and time did the speaker ask for?",
    reference: `The request was for ${day} after ${after} pm. A time is only an offer until the desk confirms.`,
  };
  const choices: Choice[] = [
    offer(early, "am", false),
    offer(late, "pm", variant % 2 === 0),
    {
      label: "I asked for another time",
      match: /^(?:(?:do you have|is there) (?:another|a different) time|any other times)\??$/i,
      ...(variant
        ? { reply: "Those are the only two slots. I’ll leave your original visit in place." }
        : {
            next: {
              ...slot,
              label: "Another time",
              partner: partner(
                `There’s one more opening on ${day} at ${late + 1} pm. Would that work?`,
              ),
              choices: [other, { label: "I declined", reply: open }],
            },
          }),
    },
    { label: "No time agreed", match: decline, reply: open },
  ];
  return {
    label: "Request",
    prompt,
    partner: partner("Hello, reception. How can I help?"),
    cue: "Name the visit you want to move and when you’re available.",
    review: "Can you hear which booking needs to change and what would work instead?",
    question: "Which visit is changing? When is the speaker free?",
    reference: `${oldDay}’s visit needs to move to ${day} after ${after} pm.`,
    choices: [
      {
        label: "Hear available times",
        next: {
          ...slot,
          partner: partner(`I have ${day} at ${early} am or ${late} pm. Which works for you?`),
          choices,
        },
      },
    ],
  };
}

export function deadline(variant: Variant): Turn {
  const day = (["Friday", "Monday", "Tuesday", "Thursday"] as const)[variant];
  const time = variant === 0 ? "noon" : "10 am";
  const partner = (words: string) => ({ name: "Client", words, phone: true });
  const target = `The approved release before the ${time} demo on ${day}.`;
  const prompt = "A preview is ready. A reviewer still needs to approve the release.";
  const decision: Turn = {
    label: "Next step",
    prompt,
    partner: partner(
      `We need the approved release before our ${time} demo on ${day}. What can you commit to?`,
    ),
    cue: "Separate what is ready from what still needs approval. Who will check, and when?",
    review: "What did you promise? Was it within your control?",
    question: "What will happen next, who will do it and when?",
    reference: `${target} Approval is still pending.`,
    choices: [
      {
        label: "I offered a preview",
        reply: "A preview helps us rehearse. We still need approval before the demo.",
      },
      {
        label: "I’ll check with the reviewer",
        reply: "Thanks. We’ll wait for your update before scheduling the release.",
      },
      {
        label: "I promised the release",
        reply: "We’ll plan for the approved release. Please let us know if approval slips.",
      },
      { label: "I made no commitment", reply: "We’ll leave the deadline open for now." },
    ],
  };
  return {
    label: "Deadline",
    prompt,
    partner: partner(
      variant
        ? `Can we have the approved release before our ${time} demo on ${day}?`
        : `Can we have it by ${day}?`,
    ),
    cue: variant
      ? "The client named the version and time. What can you offer now?"
      : "Find out which version they need and by what time.",
    review: variant
      ? "Did you address what the client needed before the demo?"
      : "Which missing detail did you check before making a commitment?",
    question: variant
      ? "What can the client count on?"
      : "Which part of the client’s request did the speaker clarify?",
    reference: target,
    choices: variant
      ? [
          {
            label: "Hear the follow-up",
            next: {
              ...decision,
              partner: partner("What should we expect next, and when will we hear from you?"),
              choices: undefined,
            },
          },
        ]
      : [
          { label: "I asked for details", next: decision },
          {
            label: "I offered a preview",
            next: {
              ...decision,
              partner: partner(
                `The preview alone won’t work. We need approval for ${day}’s ${time} demo. What’s your plan?`,
              ),
            },
          },
          {
            label: "I gave a different answer",
            next: {
              ...decision,
              partner: partner(
                `Just to check, can we use the approved release at ${time} on ${day}?`,
              ),
            },
          },
        ],
  };
}

export function matchingChoice(choices: Choice[], text: string) {
  const matches = choices.filter((choice) => choice.match?.test(text.trim()));
  return matches.length === 1 ? matches[0] : undefined;
}

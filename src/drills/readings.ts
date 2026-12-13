import type { Turn, Variant } from "./modes";

export const poems = [
  "By half past six / the rain came down.\nThe last blue bus / rolled out of town.\nI crossed the square / to wait for you\nBeneath the clock / on platform two.",
  "I left a note / beneath your cup\nto say I took / the morning train.\nThe keys are in / the blue glass bowl\nbeside the window / by the lane.",
];

export function contrast(
  line: string,
  first: string,
  last: string,
  targets: [string, string],
): Turn {
  const shared = {
    line,
    cue: "Keep the words the same. Try a small stretch or change of pitch on the detail you mean.",
    review: "When you hear the same words twice, can you tell what changed?",
    question: "What detail did the speaker sound like they were correcting?",
  };
  const second: Turn = {
    ...shared,
    label: "Second reading",
    prompt: last,
    emphasis: targets[1],
    reference: `The intended correction was the ${targets[1]}. Listen for it in the sound.`,
  };
  return {
    ...shared,
    label: "First reading",
    prompt: first,
    emphasis: targets[0],
    reference: `The intended correction was the ${targets[0]}. Only the audio can show how the words were said.`,
    choices: [{ label: "Change the emphasis", next: second }],
  };
}

export function emphasis(variant: Variant) {
  if (variant) {
    const item = variant === 1 ? "book" : variant === 2 ? "coat" : "bag";
    return contrast(
      `I left the ${item} at the station.`,
      "A friend thinks you left a phone.",
      "Now they think you left it at the theatre.",
      ["item", "place"],
    );
  }
  return contrast(
    "I sent the blue folder to Maya.",
    "A colleague thinks you sent the red folder.",
    "Now they think the folder went to Lee.",
    ["colour", "recipient"],
  );
}

export function voiceMessage(variant: Variant): Turn {
  const when = variant === 1 ? "seven" : variant === 2 ? "noon" : "eight";
  const where = variant === 1 ? "east entrance" : variant === 2 ? "ticket desk" : "west gate";
  return {
    label: "Meeting place",
    prompt: "Leave a voice message for a friend.",
    context: `You planned to meet at the main entrance at ${when}. Move the meeting to the ${where} and repeat the time.`,
    cue: "Say what changed and which part of the plan stays the same.",
    review: "Could a friend find the new place and arrive on time?",
    question: "Where and when would you meet the speaker?",
    reference: `Meet at the ${where} at ${when}.`,
  };
}

export function reading(verse: boolean, second: boolean, own: string): Turn {
  const line =
    own ||
    (verse
      ? poems[second ? 1 : 0]
      : second
        ? "We have 74 guests / and only 60 seats. / Please reserve the larger room."
        : "I’m calling about Tuesday’s visit. / Could we move it to Thursday / after two?");
  const base: Turn = {
    line,
    private: !!own,
    label: verse ? "Reading" : "Request",
    prompt: verse ? "Read in your own rhythm." : "Where would you leave a little space?",
    cue: "A mark suggests a place to pause. Take a breath if you want one or keep going.",
    review: "Which words belonged together? Mark a moment where the timing felt right or rushed.",
    question: "Which detail stood out? Was anything hard to follow?",
    reference: "Compare the listener’s words with the part you wanted them to remember.",
  };
  if (own) return base;
  if (!verse) {
    const change = second
      ? "Try a different space between the numbers and the request."
      : "Try a different emphasis on “after two.”";
    return {
      ...base,
      choices: [
        {
          label: "Try another rhythm",
          next: {
            ...base,
            label: "Another rhythm",
            prompt: change,
            review: "How did the change affect what you heard? Both readings can work.",
          },
        },
      ],
    };
  }
  return {
    ...base,
    choices: second
      ? [
          {
            label: "Put the verse away",
            next: {
              label: "Find the keys",
              prompt: "Leave a message for a housemate who is looking for the keys.",
              cue: "Imagine the room from your housemate’s point of view.",
              review: "Which clue helps someone who has never seen the bowl?",
              question: "Where would you look for the keys?",
              reference: "The blue glass bowl beside the window.",
            },
          },
        ]
      : [
          {
            label: "Try the last line",
            next: contrast(
              "Beneath the clock on platform two.",
              "Correct someone waiting at the bench. Say just the last line.",
              "Now correct someone waiting on platform three.",
              ["landmark", "platform number"],
            ),
          },
        ],
  };
}

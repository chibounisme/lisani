import type { MapCard, Turn, Variant } from "./modes";

export function presentation(variant: Variant): Turn {
  const seats: [number, number, number] =
    variant === 1
      ? [45, 54, 65]
      : variant === 2
        ? [80, 96, 110]
        : variant === 3
          ? [35, 52, 58]
          : [60, 74, 90];
  const [room, guests, larger] = seats;
  const audience = variant ? "Event organiser" : "Colleague";
  const objection: Turn = {
    label: "Objection",
    seats,
    prompt: "Respond to the concern.",
    partner: { name: audience, words: "What if the larger room is already booked?" },
    cue: "Acknowledge what you don’t know. Offer a fallback or say what you’ll check next.",
    review: "Did you address the unavailable room and give a feasible next step?",
    question: "What would the speaker do if the larger room was unavailable?",
    reference: "A plan to check availability, find another space or split the group can all work.",
  };
  const fact: Turn = {
    label: "Seat shortage",
    prompt: "Answer the question in your own words.",
    seats,
    partner: { name: audience, words: "How many seats are we short?" },
    cue: "Compare registrations with the capacity of the current room.",
    review: "Which number would someone write down?",
    question: "How many more seats did the speaker say were needed?",
    reference: `${guests} registrations minus ${room} seats leaves ${guests - room} people without a seat.`,
    shortfall: guests - room,
    choices: [{ label: "Take an objection", next: objection }],
  };
  return {
    label: "Briefing",
    seats,
    prompt: variant
      ? "Recommend a plan to an event organiser."
      : "Brief a colleague who can change the booking.",
    cue: "Say what you want the listener to do. Give a reason they can check.",
    review: "Could a colleague name your request and the reason from this opening alone?",
    question: "What is the speaker asking you to do, and why?",
    reference: `The current room seats ${room} for ${guests} registrations. A ${larger}-seat room might be available. Other workable plans are possible.`,
    choices: [{ label: "Take questions", next: fact }],
  };
}

export function directions(variant: Variant): Turn {
  const maps: Record<Variant, MapCard> = [
    { street: "Oak Street", shops: ["Pharmacy", "Bakery"], door: 1 },
    { street: "River Road", shops: ["Bookshop", "Florist"], door: 0 },
    { street: "Market Lane", shops: ["Café", "Cinema"], door: 1 },
    { street: "Elm Street", shops: ["Grocer", "Post office"], door: 0 },
  ];
  const map = maps[variant];
  return {
    label: "Voice message",
    prompt: "Guide a visitor to the marked entrance.",
    cue: "Both doors face the same street. Which nearby shop distinguishes your entrance?",
    review: "Could someone find the right door without seeing the marker?",
    question: "Which entrance would you use?",
    reference: `The entrance beside the ${map.shops[map.door].toLowerCase()} on ${map.street}.`,
    map,
  };
}

export function retell(variant: Variant): Turn {
  const messages = [
    "The picnic has moved indoors. Meet in the village hall at one. Bring your own plate.",
    "We’re leaving from the north car park at half past nine. Bring your hiking boots.",
    "The book club meets at the riverside café at six. Bring a poem to share.",
    "The workshop starts at eleven in the courtyard. Bring a folding chair.",
  ] as const;
  const source = messages[variant];
  return {
    label: "Retelling",
    prompt: "Pass the message to a friend in your own words.",
    source,
    cue: "Picture the place. What should your friend bring and when should they arrive?",
    review: "Did the time, place and action survive your paraphrase?",
    question: "Where would you go, when and what would you bring?",
    reference: source,
  };
}

export function audiences(variant: Variant): Turn {
  const issue = (
    [
      "A login outage kept customers out for 20 minutes. Service is back. The cause is unknown.",
      "A payment timed out. The order was saved but the charge needs checking.",
      "A file upload stalled. The original is safe. The new copy is still missing.",
      "Emails arrived an hour late. Delivery is back to normal. The cause is unknown.",
    ] as const
  )[variant];
  const customer: Turn = {
    label: "Customer",
    prompt: "Explain the same incident to a customer.",
    context: issue,
    cue: "Say what changed for them and what they can do now.",
    review: "Which part helps the customer decide what to do next?",
    question: "As a customer, what happened to you? What can you do now?",
    reference: `${issue} Check what the customer can rely on, including what is still uncertain.`,
  };
  return {
    label: "Engineer",
    prompt: "Brief the engineer on duty.",
    context: issue,
    cue: "Name the symptom, the scope and what you’d like investigated.",
    review: "Does the engineer know what to investigate and which details are still uncertain?",
    question: "As an engineer, what would you check first and why?",
    reference: `${issue} A reasonable request for investigation is enough.`,
    choices: [{ label: "Switch to the customer", next: customer }],
  };
}

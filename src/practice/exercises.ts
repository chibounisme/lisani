export const topics = ["impromptu", "work", "everyday", "expression"] as const;
export type Topic = (typeof topics)[number];
type Replies = { followUp: string; challenge: string };
export type Partner = Replies & { friendly: Replies };
export type Exercise = Partner & {
  id: string;
  skill: Topic;
  title: string;
  intro: string;
  listener?: string;
  prompt: string;
  cue: string;
  review: string;
  realWorld: string;
};

export const daily: Exercise = {
  id: "release",
  skill: "work",
  title: "Make the call",
  intro: "Explain a difficult decision to a teammate, then respond to a follow-up.",
  prompt:
    "Your team can ship today, but two customers still can’t check out. What do you recommend?",
  cue: "Name your decision first. Then give one reason your teammate can check.",
  followUp: "What would change your mind?",
  challenge: "A client expects this today. How would you explain your decision to them?",
  friendly: {
    followUp: "What might help you see the decision differently?",
    challenge: "Our client is counting on us today. Could you walk them through your decision?",
  },
  review: "Could a teammate repeat your decision and the reason for it?",
  realWorld: "In your next meeting, give your recommendation before the background.",
};

export const exercises: Exercise[] = [
  daily,
  {
    id: "tool",
    skill: "impromptu",
    title: "One thing you’d miss",
    intro: "Think of a familiar object and tell a short story about it.",
    prompt: "If one ordinary tool vanished from your day tomorrow, which one would you miss most?",
    cue: "Picture the last time you used it. Start with that scene.",
    followUp: "What did you last use it for?",
    challenge: "Someone says you could get by without it. What would you tell them?",
    friendly: {
      followUp: "I’m curious. When did it last come in handy?",
      challenge: "I wonder if you could do without it. What would you say to that?",
    },
    review: "Which detail helps someone picture why the tool matters?",
    realWorld: "Tell a friend about a small thing that made today easier.",
  },
  {
    id: "turn",
    skill: "impromptu",
    title: "A change of plan",
    intro: "Tell a story with a turning point your listener can follow.",
    prompt: "Tell me about a time a plan went wrong and you had to improvise.",
    cue: "What did you expect? Pick the moment that changed things.",
    followUp: "What did you do next?",
    challenge: "How would the other person tell the same story?",
    friendly: {
      followUp: "I’d love to hear what happened next.",
      challenge: "What do you think the story sounded like from the other side?",
    },
    review: "Can you hear where the original plan changed?",
    realWorld: "At dinner, tell a story about a small surprise in your day.",
  },
  {
    id: "describe",
    skill: "impromptu",
    title: "Find another word",
    intro: "Keep an idea moving when the right word won’t come.",
    prompt:
      "Help someone find a phone charger in a crowded drawer without using the word “charger”.",
    cue: "Describe its shape, its purpose or what it connects to.",
    followUp: "How would I tell it apart from a pair of wired earphones?",
    challenge: "Now explain it to someone who has never used a smartphone.",
    friendly: {
      followUp: "I see some wired earphones too. How can I tell which is which?",
      challenge: "Imagine I’ve never used a smartphone. Could you describe it for me?",
    },
    review: "Which words helped you describe the object without naming it?",
    realWorld: "If you lose a word today, describe what the thing does.",
  },
  {
    id: "review",
    skill: "work",
    title: "Defend a fix",
    intro: "Explain how you would verify a change written by someone else.",
    prompt:
      "A tool suggests a fix for an intermittent bug. A teammate asks why you trust it. What do you say?",
    cue: "Start with the failure you can reproduce. Describe one test that could prove you wrong.",
    followUp: "What could go wrong even if the test passes?",
    challenge: "You have time for one more check. Which one would you choose, and why?",
    friendly: {
      followUp: "Even if the test passes, is there anything else we should worry about?",
      challenge: "There’s time for one last check together. What would you pick and why?",
    },
    review: "Could someone else carry out the check you described?",
    realWorld: "Explain the next change you review before reading its summary.",
  },
  {
    id: "outage",
    skill: "work",
    title: "Switch audiences",
    intro: "Explain the same issue to an engineer and a customer.",
    prompt:
      "A database change slowed the app down. You reversed it. Update the engineer taking over your shift.",
    cue: "Give the impact, what changed and what still needs attention.",
    followUp: "Now explain the incident to a customer who lost work.",
    challenge: "The customer asks if it could happen again. What can you say with certainty?",
    friendly: {
      followUp: "I lost some work. Could you help me understand what happened?",
      challenge: "I’m worried this might happen again. What do we know for sure?",
    },
    review: "Which technical detail could you leave out for the customer?",
    realWorld: "Try explaining one work decision to someone outside your field.",
  },
  {
    id: "call",
    skill: "everyday",
    title: "Move an appointment",
    intro: "Open a phone call and ask for a different time.",
    prompt:
      "You’re calling the dentist to move an appointment. The receptionist just picked up. What do you say?",
    cue: "Say why you’re calling and give one time that works for you.",
    followUp: "We only have tomorrow morning. Would that work?",
    challenge: "We’re booked for the next month. What would you like to do?",
    friendly: {
      followUp: "I can fit you in tomorrow morning. Would that suit you?",
      challenge: "We’re full for the next month, I’m afraid. What would work best for you?",
    },
    review: "How soon can the receptionist tell what you need?",
    realWorld: "Make a routine call you’ve been putting off. Give yourself time to answer.",
  },
  {
    id: "plans",
    skill: "everyday",
    title: "Say what works for you",
    intro: "Offer another option when a friend changes plans.",
    prompt: "A friend wants to meet two hours later. You need an early night. How do you respond?",
    cue: "Name one thing you can do, as well as what you can’t.",
    followUp: "Tonight is my only free evening. Is there another way to catch up?",
    challenge: "I’ve already booked the table. Why can’t you stay out later?",
    friendly: {
      followUp: "Tonight’s my only free evening. Could we find another way to catch up?",
      challenge: "I’ve already booked a table. Can you help me understand why later won’t work?",
    },
    review: "Can you hear your own preference as well as your friend’s?",
    realWorld: "Offer one specific alternative the next time a plan changes.",
  },
  {
    id: "train",
    skill: "everyday",
    title: "A useful voice note",
    intro: "Give a short update someone can act on.",
    prompt:
      "Your train is late, the café has closed and your friend is already there. Leave them a voice note.",
    cue: "Begin with where you want them to go or what you need them to do.",
    followUp: "Where exactly should I wait?",
    challenge: "My phone is about to die. Give me the plan in one sentence.",
    friendly: {
      followUp: "I’ll wait for you. Where should we meet?",
      challenge: "My battery’s nearly gone. Could you give me the plan in one sentence?",
    },
    review: "What will your friend know to do after hearing this?",
    realWorld: "Leave someone a short voice note with a clear next step.",
  },
  {
    id: "quote",
    skill: "expression",
    title: "Change the emphasis",
    intro: "Use the same words to clarify two different things.",
    prompt:
      "Ask a colleague to send the revised quote by Friday. Make it clear which quote you mean.",
    cue: "Try putting a little more weight on the word “revised”.",
    followUp: "Say it again. This time make the deadline stand out.",
    challenge: "They heard Thursday. Correct the date without adding a longer explanation.",
    friendly: {
      followUp: "Could you ask me again and make the day really clear?",
      challenge: "I heard Thursday. Could you correct just the day for me?",
    },
    review: "Can you hear which word carries the message in each version?",
    realWorld: "Choose one word to bring out in your next request.",
  },
  {
    id: "directions",
    skill: "expression",
    title: "Room between ideas",
    intro: "Use pauses to give someone time to follow directions.",
    prompt: "Describe the route from your front door to a familiar place in three stages.",
    cue: "Picture the turns. Leave a little space after each landmark.",
    followUp: "I’m writing this down. Can you give me the last two steps again?",
    challenge: "I missed the first turn. Help me find my way back.",
    friendly: {
      followUp: "I’m taking notes. Would you mind repeating the last two steps?",
      challenge: "I missed that first turn. Can you help me get back on track?",
    },
    review: "Do the gaps line up with the places a listener might need to think?",
    realWorld: "Leave a pause between the steps of an explanation today.",
  },
  {
    id: "deadline",
    skill: "expression",
    title: "Land the last words",
    intro: "Keep the end of an update easy to hear.",
    prompt: "Give your team a brief update that ends with “the draft is due at four”.",
    cue: "Stay the same distance from the microphone through the final words.",
    followUp: "I missed the last part. When should I expect the draft?",
    challenge: "Give the same update in a busy meeting. Keep the time clear.",
    friendly: {
      followUp: "I missed the end there. What time should I expect the draft?",
      challenge: "It’s a bit noisy in here. Could you repeat the update so we all hear the time?",
    },
    review: "Is the final time as easy to hear as the start of your update?",
    realWorld: "Listen for the end of your next sentence when you give someone a time.",
  },
];

export function rehearsal(situation: string, listener: string, goal: string): Exercise {
  return {
    id: "personal",
    skill: "everyday",
    title: "Your rehearsal",
    intro: goal,
    prompt: situation,
    listener,
    cue: `What would help ${listener} understand your goal? ${goal}`,
    followUp: "What would you like me to do next?",
    challenge: "I’m not convinced yet. What makes this important?",
    friendly: {
      followUp: "How can I help with the next step?",
      challenge: "I’d like to understand what’s at stake. Why does this matter to you?",
    },
    review: `Did your answer move you closer to your goal? ${goal}`,
    realWorld: "Try the opening line you chose in the real conversation.",
  };
}

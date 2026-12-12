import type { Partner } from "./exercises";

type ListenerCue = Partner & { pattern: RegExp };

export const situations: Record<string, ListenerCue[]> = {
  release: [
    {
      pattern: /\b(check ?out|payment|paying|pay)\b/i,
      followUp: "What would you want to see at checkout before deciding?",
      challenge: "How would you handle the checkout issue if the deadline couldn't move?",
      friendly: {
        followUp: "What would help you feel ready to make the call about checkout?",
        challenge: "If the deadline stays put, could we talk through a plan for checkout?",
      },
    },
    {
      pattern: /\b(tests?|test(ed|ing)?|verify|check)\b/i,
      followUp: "What would convince you that the test covers the problem?",
      challenge: "Suppose the tests pass but a customer still has trouble. What would you do?",
      friendly: {
        followUp: "How could we tell whether the test covers the problem?",
        challenge: "Imagine a customer still has trouble after the tests pass. What could we try?",
      },
    },
    {
      pattern: /\b(roll ?back|revert|undo)\b/i,
      followUp: "When would you roll the change back?",
      challenge: "What would you do if a rollback also failed?",
      friendly: {
        followUp: "When would it make sense for us to roll the change back?",
        challenge: "If rolling back didn’t work either, what could we do together?",
      },
    },
    {
      pattern: /\b(customers?|clients?|users?)\b/i,
      followUp: "What would you tell those customers?",
      challenge: "How would you decide which customers to contact first?",
      friendly: {
        followUp: "How could we explain this to the customers involved?",
        challenge: "Could you help me decide which customers to reach first?",
      },
    },
  ],
  review: [
    {
      pattern: /\b(tests?|test(ed|ing)?|verify)\b/i,
      followUp: "How would you know the test would have caught the original bug?",
      challenge: "What would you check if the test passed before the fix?",
      friendly: {
        followUp: "How could we check that the test would catch the original bug?",
        challenge: "If it passed before the fix too, where could we look next?",
      },
    },
    {
      pattern: /\b(logs?|traces?|metrics)\b/i,
      followUp: "Which signal would you look at first?",
      challenge: "What would you try if that signal looked normal?",
      friendly: {
        followUp: "Where would you like us to look first?",
        challenge: "Say that looks normal. What else could we try?",
      },
    },
  ],
  plans: [
    {
      pattern: /\b(tomorrow|another day|reschedule|next week)\b/i,
      followUp: "Could we talk for a few minutes tonight instead?",
      challenge: "What if this is our only chance to meet for a while?",
      friendly: {
        followUp: "I’d still love to catch up. Could we have a quick call tonight?",
        challenge: "I might be away for a while. What could we do if tonight’s our only chance?",
      },
    },
  ],
  quote: [
    {
      pattern: /\b(revised|new|updated)\b/i,
      followUp: "Which day do you need that version? Say the request again with the day in focus.",
      challenge: "I thought the old version was fine. Which copy should I send?",
      friendly: {
        followUp: "Could you repeat that with a little more weight on the day you need it?",
        challenge: "I had the old copy in mind. Could you remind me which one to send?",
      },
    },
  ],
};

export const shared: ListenerCue[] = [
  {
    pattern: /\b(because|since|the reason|so that)\b/i,
    followUp: "Could you give me an example of what you mean?",
    challenge: "What would make you reconsider that reason?",
    friendly: {
      followUp: "An example might help me picture it. Is there one you could share?",
      challenge: "Is there anything that might lead you to rethink that reason?",
    },
  },
  {
    pattern: /\b(tomorrow|yesterday|today|last week|next week)\b/i,
    followUp: "Which part of that timing matters most?",
    challenge: "What would change if you had one less day?",
    friendly: {
      followUp: "Could you help me understand which part of the timing matters most?",
      challenge: "How could we adjust if we had one day less?",
    },
  },
  {
    pattern: /\b(i think|i would|i’d|i'd|i suggest|i recommend|we should|i prefer)\b/i,
    followUp: "What makes you lean that way?",
    challenge: "What’s the strongest reason to choose a different option?",
    friendly: {
      followUp: "I’m curious what drew you to that option.",
      challenge: "What do you think is the best case for another option?",
    },
  },
];

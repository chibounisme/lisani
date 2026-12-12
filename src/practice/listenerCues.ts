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
      pattern: /\b(tests?|test(ed|ing)?|verify)\b/i,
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
  tool: [
    {
      pattern: /\b(notebook|pen|pencil|phone|watch|keys|headphones|laptop|scissors)\b/i,
      followUp: "What would you use in its place?",
      challenge: "What would you change if you had to go a week without it?",
      friendly: {
        followUp: "What else could you reach for in a pinch?",
        challenge: "Imagine it’s gone for a week. How would you get by?",
      },
    },
  ],
  turn: [
    {
      pattern: /\b(delays?|delayed|late|missed|cancell?ed)\b/i,
      followUp: "When did you realize the timing had changed?",
      challenge: "If you had even less time, what would you do differently?",
      friendly: {
        followUp: "Can you take me back to the moment you knew the timing had changed?",
        challenge: "I wonder how it would have gone with even less time. What might you change?",
      },
    },
  ],
  describe: [
    {
      pattern: /\b(cable|wire|cord|plug|usb)\b/i,
      followUp: "What should I look for at each end?",
      challenge: "There are two cables here. How can I tell which one fits?",
      friendly: {
        followUp: "Could you describe the ends for me?",
        challenge: "I found two cables. Could you help me pick the one that fits?",
      },
    },
  ],
  outage: [
    {
      pattern: /\b(rolled back|reverted|undid|reversed)\b/i,
      followUp: "What could you tell a customer about the reversal in everyday words?",
      challenge: "I lost work. Does reversing the change bring it back?",
      friendly: {
        followUp: "Could you explain what you did as if I were a customer?",
        challenge:
          "I’m hoping to get my work back. Could you tell me what the reversal means for me?",
      },
    },
  ],
  train: [
    {
      pattern: /\b(station|platform|entrance|exit|square|ticket office)\b/i,
      followUp: "What landmark should I look for there?",
      challenge: "I’m at a different exit and my phone is dying. Where should I go?",
      friendly: {
        followUp: "What will I see when I’m in the right spot?",
        challenge: "I’m at another exit with very little battery. Could you point me your way?",
      },
    },
  ],
  directions: [
    {
      pattern: /\b(left|right|straight|cross)\b/i,
      followUp: "Repeat that part. Leave a pause before the next step.",
      challenge: "I missed that instruction. How can I tell if I’ve gone too far?",
      friendly: {
        followUp: "Could you pause after that instruction so I can write it down?",
        challenge: "I think I missed that step. What would I see if I’d gone too far?",
      },
    },
  ],
  deadline: [
    {
      pattern: /\b(four|4(?::00)?)\b/i,
      followUp: "Say the last sentence again. Keep the time as clear as the first word.",
      challenge: "I heard five. Can you correct just the time over the noise of a meeting?",
      friendly: {
        followUp: "Could you repeat that last sentence so I can catch the time?",
        challenge: "It’s noisy here and I heard five. Could you repeat just the time for me?",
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

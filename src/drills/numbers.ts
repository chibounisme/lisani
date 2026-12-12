export const smallNumbers = [
  "zero",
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
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];

export function seatCount(text: string) {
  const word =
    /^(?:we(?:['’]re| are) )?(?:short )?([a-z]+|0|[1-9]\d{0,2})(?: (?:more )?seats?)?(?: short)?[.!]?$/.exec(
      text.trim().toLowerCase(),
    )?.[1];
  if (!word) return;
  if (/^\d+$/.test(word)) return Number(word);
  const n = smallNumbers.indexOf(word);
  if (n >= 0) return n;
}

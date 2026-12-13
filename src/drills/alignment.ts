const small =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function units(original: string) {
  const word = original.normalize("NFC").toLowerCase().replaceAll(/[’ʼ]/gu, "'");
  if (/^(0|[1-9]\d?)$/.test(word)) {
    const n = Number(word);
    if (n < 20) return [small[n] ?? word];
    const first = tens[Math.floor(n / 10) - 2] ?? word;
    return n % 10 ? [first, small[n % 10] ?? word] : [first];
  }
  if (word === "i'm") return ["i", "am"];
  const parts = /^(we|you|they|i|he|she|it)'(ll|ve|re)$/.exec(word);
  if (parts?.[1])
    return [parts[1], parts[2] === "ll" ? "will" : parts[2] === "ve" ? "have" : "are"];
  return [word];
}

export function passageWords(line: string) {
  const pattern = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'ʼ][\p{L}\p{M}\p{N}]+)*/gu;
  return Array.from(line.matchAll(pattern), (match, index) => ({
    text: match[0],
    index,
    start: match.index,
  }));
}

type Word = ReturnType<typeof passageWords>[number];
type Path = { score: number; index: number; previous?: Path };
const start: Path = { score: 0, index: -1 };

function alignRemainder(words: Word[], heard: string[]) {
  let prior = Array<Path>(heard.length + 1).fill(start);
  let row = prior.slice();
  const best = prior.slice();
  for (const word of words) {
    const [first, second] = units(word.text);
    const length = second ? 2 : 1;
    for (let end = 0; end <= heard.length; end++) {
      const previous = prior[end] ?? start;
      const anywhere = best[end] ?? start;
      // Extra spoken words are free. Skipping a passage word costs two, capped
      // so that three matches can find the reader again after a longer jump.
      const gap = previous.score - 2 >= anywhere.score - 8 ? previous : anywhere;
      const score = Math.max(previous.score - 2, anywhere.score - 8);
      let path = row[end - 1];
      if (!path || path.score < score) path = { ...gap, score };
      const before = prior[end - length];
      if (
        before &&
        before.score + 3 > path.score &&
        heard[end - length] === first &&
        (!second || heard[end - 1] === second)
      ) {
        path = { index: word.index, score: before.score + 3, previous: before };
      }
      row[end] = path;
      if (path.score > anywhere.score) best[end] = path;
    }
    [prior, row] = [row, prior];
  }
  return best[heard.length] ?? start;
}

export function align(words: Word[], text: string) {
  const heard = passageWords(text).flatMap((word) => units(word.text));
  const matched = new Set<number>();
  let offset = 0;
  for (const word of words) {
    const parts = units(word.text);
    if (!parts.every((part, i) => part === heard[offset + i])) break;
    matched.add(word.index);
    offset += parts.length;
  }
  if (offset === heard.length || matched.size === words.length)
    return { matched, next: matched.size };
  const result = alignRemainder(words.slice(matched.size), heard.slice(offset));
  const next = Math.max(matched.size, result.index + 1);
  for (let path: Path | undefined = result; path && path.index >= 0; path = path.previous)
    matched.add(path.index);
  return { matched, next };
}

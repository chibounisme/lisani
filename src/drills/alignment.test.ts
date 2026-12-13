import { describe, expect, it } from "vitest";
import { align, passageWords } from "./alignment";

const request = "I’m calling about Tuesday’s visit. / Could we move it to Thursday / after two?";

function progress(spoken: string, passage = request) {
  const words = passageWords(passage);
  const { matched, next } = align(words, spoken);
  return {
    matched: matched.size,
    next: words[next]?.text,
    gaps: words
      .slice(0, next)
      .filter((_, i) => !matched.has(i))
      .map((word) => word.text),
  };
}

describe("following a reading", () => {
  it("keeps the original words and offsets, including capital letters and smart quotes", () => {
    const line = "  ‘I’m’ / here!\nLook, 42. أهلاً";
    const words = passageWords(line);
    expect(words.map((word) => word.text)).toEqual(["I’m", "here", "Look", "42", "أهلاً"]);
    for (const word of words)
      expect(line.slice(word.start, word.start + word.text.length)).toBe(word.text);
    expect(progress("spoken", "... / ")).toEqual({ matched: 0, next: undefined, gaps: [] });
  });

  it("doesn't spend a word on silence, a partial contraction or an unrelated phrase", () => {
    for (const draft of ["", "  — ", "I", "waiting to speak", "after", "on Thursday"]) {
      expect(progress(draft)).toEqual({ matched: 0, next: "I’m", gaps: [] });
    }
    expect(progress("I am cal")).toEqual({ matched: 1, next: "calling", gaps: [] });
  });

  it("ignores a restart and advances after a real omission", () => {
    const draft = "I'm, I'm calling. I'm calling about";
    expect(progress(draft)).toEqual({ matched: 3, next: "Tuesday’s", gaps: [] });
    expect(progress(`${draft} visit could we`)).toEqual({
      matched: 6,
      next: "move",
      gaps: ["Tuesday’s"],
    });
    expect(progress("I'm calling about Tuesday's visit. Could we")).toEqual({
      matched: 7,
      next: "move",
      gaps: [],
    });
  });

  it("recognizes ordinary digit and contraction renderings without fuzzy word guesses", () => {
    expect(
      progress("I am calling about Tuesday's visit could we move it to Thursday after 2"),
    ).toEqual({ matched: 13, next: undefined, gaps: [] });
    expect(
      progress("seventy-four guests and sixty seats", "74 guests / and 60 seats.").matched,
    ).toBe(5);
    expect(progress("I can't go", "I can go.").matched).toBe(2);
    expect(progress("we can stay", "We can’t stay.").gaps).toEqual(["can’t"]);
    expect(progress("go for a walk", "Go four a walk").gaps).toEqual(["four"]);
  });

  it("keeps repeated word positions separate and lets a later phrase recover the place", () => {
    expect(progress("very", "Very, very quiet.")).toEqual({ matched: 1, next: "very", gaps: [] });
    expect(progress("very very quiet", "Very, very quiet.").matched).toBe(3);
    expect(progress("move it to Thursday").next).toBe("after");
    expect(progress("I’m calling Thursday after two").matched).toBe(5);
    expect(progress("I’m calling Thursday").next).toBe("about");
  });

  it("never counts two copies of the same line for one reading", () => {
    const line = "Leave a little space. ";
    expect(progress(line, line.repeat(80))).toEqual({ matched: 4, next: "Leave", gaps: [] });
    expect(progress(line.repeat(80), line.repeat(80)).matched).toBe(320);
  });
});

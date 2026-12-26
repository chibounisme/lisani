import { expect, it } from "vitest";
import { benchmark } from "../library/legacy/messages/benchmark";
import { usage } from "./usage";

it("renders the Arabic singular and dual counts without repeating the numeral", () => {
  expect(benchmark.ar.answers(1)).toBe("إجابة واحدة");
  expect(benchmark.ar.answers(2)).toBe("إجابتان");
  expect(benchmark.ar.answers(7)).toBe("7 إجابات");
  expect(usage.ar.replies(2)).toBe("ردّان");
  expect(usage.ar.tokens(0)).toBe("0 رمز");
  expect(usage.ar.tokens(11)).toBe("11 رمزًا");
  expect(usage.ar.tokens(100)).toBe("100 رمز");
  expect(usage.ar.tokens(103)).toBe("103 رموز");
  expect(usage.en.replies(2)).toBe("2 replies");
});

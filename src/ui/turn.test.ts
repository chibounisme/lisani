import { describe, expect, it } from "vitest";
import { Capture, turnLimit, unusableTurn } from "./turn";

describe("manual turns", () => {
  it("holds a turn only when started by the hold shortcut", () => {
    const button = new Capture(false);
    expect(button.opened()).toBe(true);
    expect(button.stop("release")).toBeUndefined();
    expect(button.stop("blur")).toBeUndefined();
    expect(button.stop("finish")).toBe("stopping");
    const key = new Capture(true);
    expect(key.opened()).toBe(true);
    expect(key.stop("release")).toBe("stopping");
    expect(key.stop("release")).toBeUndefined();
  });

  it.each(["blur", "release", "cancel"] as const)(
    "drops a late microphone start after %s",
    (reason) => {
      const key = new Capture(true);
      expect(key.stop(reason)).toBe("discarding");
      expect(key.stop(reason)).toBeUndefined();
      expect(key.opened()).toBe(false);
      expect(key.phase).toBe("discarding");
    },
  );

  it.each(["blur", "limit", "interrupt", "cancel"] as const)(
    "does not submit a released shortcut after %s",
    (reason) => {
      const key = new Capture(true);
      key.opened();
      expect(key.stop(reason)).toBe("discarding");
      expect(key.stop("release")).toBeUndefined();
      const pending = new Capture(true);
      pending.opened();
      pending.stop("release");
      pending.stop(reason);
      expect(pending.phase).toBe("discarding");
    },
  );

  it("keeps an in-progress take manual while the microphone chooser is open", () => {
    const key = new Capture(true);
    key.opened();
    key.chooseMicrophone();
    expect(key.stop("release")).toBeUndefined();
    expect(key.stop("finish")).toBe("stopping");
  });
  it("checks the finished recording even if the meter was healthy", () => {
    expect(unusableTurn({ durationMs: turnLimit, interrupted: false })).toBeUndefined();
    expect(unusableTurn({ durationMs: turnLimit + 1, interrupted: false })).toBe("limit");
    expect(unusableTurn({ durationMs: 2300, interrupted: true })).toBe("interrupted");
    expect(unusableTurn({ durationMs: 0, interrupted: false })).toBe("interrupted");
  });
});

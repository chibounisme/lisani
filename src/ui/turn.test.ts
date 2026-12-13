import { describe, expect, it } from "vitest";
import { Capture, interruptedMessage, limitMessage, Pause, turnLimit, unusableTurn } from "./turn";

const silent = { speech: false, clipping: false, recordingId: 1, interrupted: false };
const speech = { ...silent, speech: true };

describe("conversation pauses", () => {
  it.each([3, 6, 10] as const)(
    "waits %s seconds after speech, even after a long silent start",
    (seconds) => {
      const pause = new Pause();
      for (let now = 0; now <= 15_000; now += 100) {
        expect(pause.remaining(silent, now, seconds)).toBeUndefined();
      }
      expect(pause.remaining(speech, 15_100, seconds)).toBeUndefined();
      for (let elapsed = 0; elapsed < seconds * 1000; elapsed += 100) {
        expect(pause.remaining(silent, 15_200 + elapsed, seconds)).toBeGreaterThan(0);
      }
      expect(pause.remaining(silent, 15_200 + seconds * 1000, seconds)).toBe(0);
    },
  );

  it("restarts the full pause if speech resumes before submission", () => {
    const pause = new Pause();
    pause.remaining(speech, 0, 3);
    for (let now = 100; now <= 3000; now += 100) pause.remaining(silent, now, 3);
    expect(pause.remaining(speech, 3100, 3)).toBeUndefined();
    expect(pause.remaining(silent, 3200, 3)).toBe(3);
  });

  it("Keep talking disarms this entire turn, including late meter readings", () => {
    const pause = new Pause();
    pause.remaining(speech, 0, 3);
    for (let now = 100; now <= 3000; now += 100) pause.remaining(silent, now, 3);
    expect(pause.keepTalking()).toBe("manual");
    expect(pause.remaining(silent, 3100, 3)).toBe("manual");
    expect(pause.remaining(speech, 3200, 3)).toBe("manual");
    expect(pause.remaining(silent, 3300, 3)).toBe("manual");
  });

  it("does not infer silence while the meter is suspended or across recordings", () => {
    const pause = new Pause();
    pause.remaining(speech, 0, 3);
    expect(pause.remaining(silent, 5000, 3)).toBeUndefined();
    pause.remaining(speech, 5100, 3);
    expect(pause.remaining({ ...silent, recordingId: 2 }, 5200, 3)).toBeUndefined();
    pause.remaining(speech, 5300, 3);
    expect(pause.remaining({ ...silent, interrupted: true }, 5400, 3)).toBeUndefined();
    expect(pause.remaining(silent, 5500, 3)).toBeUndefined();
    pause.remaining({ ...speech, clipping: true }, 5600, 3);
    expect(pause.remaining(silent, 5700, 3)).toBeUndefined();
  });
});

describe("recording controls", () => {
  it("keeps a focus loss during startup for the whole take", () => {
    const capture = new Capture(false);
    capture.stop("blur");
    expect(capture.opened()).toBe(true);
    expect(capture.pause.remaining(speech, 0, 3)).toBe("manual");
    expect(capture.pause.remaining(silent, 4000, 3)).toBe("manual");
    expect(capture.stop("finish")).toBe("stopping");
    const next = new Capture(false);
    next.opened();
    next.pause.remaining(speech, 0, 3);
    expect(next.pause.remaining(silent, 100, 3)).toBe(3);
  });

  it("drops a pending automatic turn on blur and respects an explicit Done speaking", () => {
    const automatic = new Capture(false);
    automatic.opened();
    expect(automatic.stop("pause")).toBe("stopping");
    automatic.stop("blur");
    expect(automatic.phase).toBe("discarding");
    const manual = new Capture(false);
    manual.opened();
    manual.stop("finish");
    manual.stop("blur");
    expect(manual.phase).toBe("stopping");
  });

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

  it("checks the finished recording even if the meter was healthy", () => {
    expect(unusableTurn({ durationMs: turnLimit, interrupted: false })).toBeUndefined();
    expect(unusableTurn({ durationMs: turnLimit + 1, interrupted: false })).toBe(limitMessage);
    expect(unusableTurn({ durationMs: 2300, interrupted: true })).toBe(interruptedMessage);
    expect(unusableTurn({ durationMs: 0, interrupted: false })).toBe(interruptedMessage);
  });
});

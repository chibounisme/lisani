import { describe, expect, it } from "vitest";
import { Capture, interruptedMessage, limitMessage, Pause, turnLimit, unusableTurn } from "./turn";

function frame(analyzedMs: number | null, speech = false) {
  return { speech, clipping: false, recordingId: 1, interrupted: false, analyzedMs };
}

const speech = frame(20, true);
const silent = frame(120);

describe("conversation pauses", () => {
  it.each([3, 6, 10] as const)(
    "waits %s seconds after speech, even after a long silent start",
    (seconds) => {
      const pause = new Pause();
      for (let now = 0; now <= 15_000; now += 100) {
        expect(pause.remaining(frame(now), now, seconds)).toBeUndefined();
      }
      expect(pause.remaining(frame(15_100, true), 15_100, seconds)).toBeUndefined();
      const end = 15_200 + seconds * 1000;
      for (let now = 15_200; now < end; now += 100) {
        expect(pause.remaining(frame(now), now, seconds)).toBeGreaterThan(0);
      }
      expect(pause.remaining(frame(end), end, seconds)).toBe(0);
    },
  );

  it("restarts the full pause if speech resumes before submission", () => {
    const pause = new Pause();
    pause.remaining(speech, 0, 3);
    for (let now = 100; now <= 3000; now += 100) pause.remaining(frame(now), now, 3);
    expect(pause.remaining(frame(3100, true), 3100, 3)).toBeUndefined();
    expect(pause.remaining(frame(3200), 3200, 3)).toBe(3);
  });

  it("counts only newly analyzed silence and disarms a stalled meter", () => {
    const pause = new Pause();
    pause.remaining(speech, 0, 3);
    for (let now = 100; now <= 3000; now += 100) pause.remaining(frame(now), now, 3);
    expect(pause.remaining(frame(3000), 3100, 3)).toBe(1);
    expect(pause.remaining(frame(3000), 3600, 3)).toBe("manual");
    expect(pause.remaining(frame(3100), 3700, 3)).toBe("manual");
  });

  it.each([null, NaN, -1, 80])("requires Done speaking on invalid audio time %s", (time) => {
    const pause = new Pause();
    pause.remaining(speech, 0, 3);
    pause.remaining(silent, 100, 3);
    expect(pause.remaining(frame(time), 200, 3)).toBe("manual");
  });

  it("Keep talking disarms this entire turn, including late meter readings", () => {
    const pause = new Pause();
    pause.remaining(speech, 0, 3);
    for (let now = 100; now <= 3000; now += 100) pause.remaining(frame(now), now, 3);
    expect(pause.keepTalking()).toBe("manual");
    expect(pause.remaining(frame(3100), 3100, 3)).toBe("manual");
    expect(pause.remaining(frame(3200, true), 3200, 3)).toBe("manual");
    expect(pause.remaining(frame(3300), 3300, 3)).toBe("manual");
  });

  it("does not infer silence while the meter is suspended or across recordings", () => {
    const pause = new Pause();
    pause.remaining(speech, 0, 3);
    expect(pause.remaining(silent, 5000, 3)).toBeUndefined();
    pause.remaining(frame(200, true), 5100, 3);
    expect(pause.remaining({ ...frame(20), recordingId: 2 }, 5200, 3)).toBeUndefined();
    pause.remaining(frame(300, true), 5300, 3);
    expect(pause.remaining({ ...frame(400), interrupted: true }, 5400, 3)).toBeUndefined();
    expect(pause.remaining(frame(500), 5500, 3)).toBeUndefined();
    pause.remaining({ ...frame(600, true), clipping: true }, 5600, 3);
    expect(pause.remaining(frame(700), 5700, 3)).toBeUndefined();
    pause.remaining(frame(800, true), 5800, 3);
    expect(pause.remaining(frame(900), 5900, 3)).toBe(3);
    expect(pause.remaining(frame(3900), 6000, 3)).toBeUndefined();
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
    expect(
      key.pause.remaining(
        { recordingId: 1, analyzedMs: 20, interrupted: false, speech: false, clipping: false },
        5000,
        3,
      ),
    ).toBe("manual");
    expect(key.stop("finish")).toBe("stopping");
  });
  it("checks the finished recording even if the meter was healthy", () => {
    expect(unusableTurn({ durationMs: turnLimit, interrupted: false })).toBeUndefined();
    expect(unusableTurn({ durationMs: turnLimit + 1, interrupted: false })).toBe(limitMessage);
    expect(unusableTurn({ durationMs: 2300, interrupted: true })).toBe(interruptedMessage);
    expect(unusableTurn({ durationMs: 0, interrupted: false })).toBe(interruptedMessage);
  });
});

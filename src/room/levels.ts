import type { Meter } from "../desktop";

export type Cue = "fade" | "clipping" | "pace";
type Reading = { at: number; analyzed: number; recordingId: number };

export class Levels {
  private samples: (Reading & { level: number })[] = [];
  private last?: Reading;
  private clipSince?: Reading;
  private next = 0;
  private until = 0;
  private cue?: Cue;

  dismiss() {
    this.cue = undefined;
  }
  clear() {
    this.samples = [];
    this.last = undefined;
    this.clipSince = undefined;
    this.dismiss();
  }
  observe(m: Meter, at: number, onQuiet: (a: number, b: number) => void, quicker?: () => boolean) {
    const { analyzedMs: analyzed, recordingId } = m;
    if (
      !m.speech ||
      m.interrupted ||
      analyzed === null ||
      !Number.isFinite(analyzed) ||
      !Number.isFinite(m.level) ||
      !Number.isFinite(at)
    ) {
      this.clear();
      return;
    }
    const last = this.last;
    if (
      !last ||
      recordingId !== last.recordingId ||
      at < last.at ||
      at - last.at > 200 ||
      analyzed < last.analyzed ||
      analyzed - last.analyzed > 200
    )
      this.clear();
    else if (analyzed === last.analyzed) return at < this.until ? this.cue : undefined;
    this.last = { at, analyzed, recordingId };
    if (m.clipping) {
      this.samples = [];
      this.clipSince ??= this.last;
    } else {
      this.clipSince = undefined;
      this.samples.push({ ...this.last, level: m.level });
      this.samples = this.samples.filter((s) => analyzed - s.analyzed <= 2750);
    }
    if (at < this.until && this.cue) return this.cue;
    if (at < this.next) return;
    if (this.clipSince && at - this.clipSince.at > 350 && analyzed - this.clipSince.analyzed > 350)
      this.cue = "clipping";
    else if (this.fading(at, analyzed)) {
      this.cue = "fade";
      onQuiet(Math.max(0, at - 900), at);
    } else if (!m.clipping && this.samples.length >= 5 && quicker?.()) this.cue = "pace";
    else return;
    this.until = at + 3200;
    this.next = at + 30_000;
    return this.cue;
  }
  private fading(at: number, analyzed: number) {
    const first = this.samples[0];
    if (!first || at - first.at < 2350 || analyzed - first.analyzed < 2350) return false;
    const earlier = this.samples.filter((s) => analyzed - s.analyzed > 1400);
    const now = this.samples.filter((s) => analyzed - s.analyzed <= 900);
    if (earlier.length < 9 || now.length < 9) return false;
    const mean = earlier.reduce((n, s) => n + s.level, 0) / earlier.length;
    return mean > 0.22 && now.every((s) => s.level > 0 && s.level < mean * 0.36);
  }
}

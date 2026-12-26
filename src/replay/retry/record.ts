import { invoke } from "@tauri-apps/api/core";
import { audio, type Span } from "../../desktop";
import { append, cached, trim, update } from "../../records/archive";
import type { Take } from "../../records/call";

const takeLimitMs = 120_000;
type Recording = { durationMs: number; data: string };
export class LocalTake {
  private begun = false;
  private open?: Promise<number>;
  private heartbeat?: ReturnType<typeof setTimeout>;
  private ending?: Promise<void>;
  private close: (error?: unknown) => void;
  private poll?: Promise<void>;
  private id: string;
  private span: Span;
  constructor(id: string, span: Span, close: (error?: unknown) => void) {
    this.id = id;
    this.span = span;
    this.close = close;
  }
  async start(deviceId: string | null, ready: () => void) {
    this.open = (async () => {
      await audio.begin();
      this.begun = true;
      if (this.ending) throw new Error("Cancelled");
      return await invoke<number>("start_take", { deviceId, confirmed: true });
    })();
    try {
      const id = await this.open;
      if (this.ending) return;
      ready();
      this.poll = this.check(id);
    } catch (error) {
      if (!this.ending) void this.stop(false, error);
    }
  }
  private async check(id: number) {
    try {
      const meter = await audio.meter();
      if (this.ending) return;
      if (meter.interrupted || meter.recordingId !== id) throw new Error("Interrupted");
      if ((meter.analyzedMs ?? 0) > takeLimitMs - 750) {
        void this.stop(true);
        return;
      }
      this.heartbeat = setTimeout(() => {
        this.poll = this.check(id);
      }, 65);
    } catch (error) {
      if (!this.ending) void this.stop(false, error);
    }
  }
  stop(keep: boolean, error?: unknown) {
    this.ending ??= this.finish(keep, error);
    return this.ending;
  }
  private async finish(keep: boolean, error?: unknown) {
    clearTimeout(this.heartbeat);
    try {
      if (this.begun && !keep) await audio.cancel().catch(() => {});
      const recordingId = await this.open?.catch(() => undefined);
      await this.poll;
      if (recordingId !== undefined && keep) {
        const { data, durationMs } = await invoke<Recording>("finish_take", { recordingId });
        if (
          !Number.isSafeInteger(durationMs) ||
          durationMs <= 0 ||
          durationMs > takeLimitMs ||
          typeof data !== "string" ||
          !data
        )
          throw new Error("No audio");
        const track: Take["track"] = `retry-${crypto.randomUUID()}`;
        const take: Take = {
          track,
          durationMs,
          createdMs: Date.now(),
          startMs: this.span.startMs,
          endMs: this.span.endMs,
        };
        const call = cached(this.id);
        if (!call) throw new Error("Missing conversation");
        try {
          await update(this.id, { takes: [...call.takes, take] });
          await append(this.id, [{ track, atMs: 0, durationMs, data }]);
        } catch (reason) {
          await trim(this.id, track).catch(() => {});
          const latest = cached(this.id);
          if (latest)
            await update(this.id, { takes: latest.takes.filter((t) => t.track !== track) });
          throw reason;
        }
      }
    } catch (reason) {
      error = reason;
    } finally {
      if (this.begun)
        await audio.clear().catch((reason) => {
          error = reason;
        });
      this.close(error);
    }
  }
}

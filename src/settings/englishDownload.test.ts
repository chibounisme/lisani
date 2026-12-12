import { EventEmitter, once } from "node:events";
import { beforeEach, expect, test, vi } from "vitest";

const { invoke, channels } = vi.hoisted(() => ({
  invoke: vi.fn(),
  channels: [] as ((bytes: number) => void)[],
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke,
  Channel: class {
    onmessage?: (bytes: number) => void;
    constructor() {
      channels.push((bytes) => this.onmessage?.(bytes));
    }
  },
}));

beforeEach(() => {
  vi.resetModules();
  invoke.mockReset();
  channels.length = 0;
});

test("shared checks recognise new verified installations exactly once", async () => {
  const { refreshEnglishModel, englishModel } = await import("./englishDownload");
  invoke.mockResolvedValue("installed");
  const initial = refreshEnglishModel();
  expect(refreshEnglishModel()).toBe(initial);
  expect(await initial).toBe("installed");
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(englishModel().installation).toBe(1);
  await refreshEnglishModel();
  expect(englishModel().installation).toBe(1);
  for (const status of ["missing", "damaged"]) {
    const before = englishModel().installation;
    invoke.mockResolvedValueOnce(status);
    expect(await refreshEnglishModel()).toBe(status);
    await refreshEnglishModel();
    expect(englishModel().installation).toBe(before + 1);
  }
});

test("a storage error must be rechecked before starting a download", async () => {
  const { refreshEnglishModel, downloadEnglish, englishModel } = await import("./englishDownload");
  invoke.mockRejectedValueOnce("Check disk permissions.").mockResolvedValueOnce("missing");
  expect(await refreshEnglishModel()).toBeNull();
  expect(englishModel().error).toBe("Check disk permissions.");
  await downloadEnglish();
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(await refreshEnglishModel()).toBe("missing");
  expect(englishModel().error).toBe("");
});

test("failed verification never counts as installation, even after the last byte", async () => {
  const { refreshEnglishModel, downloadEnglish, englishModel, modelBytes } = await import(
    "./englishDownload"
  );
  const job = new EventEmitter();
  invoke.mockResolvedValueOnce("damaged").mockReturnValueOnce(once(job, "finish"));
  await refreshEnglishModel();
  const downloading = downloadEnglish();
  channels[0]?.(modelBytes);
  expect(englishModel().received).toBe(modelBytes);
  expect(await refreshEnglishModel()).toBe("damaged");
  expect(englishModel().installation).toBe(0);
  job.emit("error", "Verification failed.");
  await downloading;
  expect(englishModel()).toMatchObject({
    error: "Verification failed.",
    status: "damaged",
    installation: 0,
  });
  invoke.mockResolvedValueOnce(undefined);
  await downloadEnglish();
  expect(englishModel()).toMatchObject({ error: "", status: "installed", installation: 1 });
});

test("a retry ignores late progress and a late cancellation error from the previous job", async () => {
  const { refreshEnglishModel, downloadEnglish, cancelEnglish, englishModel } = await import(
    "./englishDownload"
  );
  const first = new EventEmitter();
  const cancellation = new EventEmitter();
  const second = new EventEmitter();
  invoke
    .mockResolvedValueOnce("missing")
    .mockReturnValueOnce(once(first, "finish"))
    .mockReturnValueOnce(once(cancellation, "finish"))
    .mockReturnValueOnce(once(second, "finish"));
  await refreshEnglishModel();
  const downloading = downloadEnglish();
  expect(await refreshEnglishModel()).toBe("missing");
  const cancelling = cancelEnglish();
  await downloadEnglish();
  await cancelEnglish();
  expect(invoke).toHaveBeenCalledTimes(3);
  first.emit("error", "Download cancelled.");
  await downloading;
  const retry = downloadEnglish();
  channels[1]?.(120);
  channels[0]?.(340);
  cancellation.emit("error", "Already cancelled.");
  await cancelling;
  expect(englishModel()).toMatchObject({ phase: "downloading", received: 120, error: "" });
  second.emit("finish");
  await retry;
  expect(englishModel().installation).toBe(1);
});

test("a rejected cancel keeps the same job available to cancel again", async () => {
  const { refreshEnglishModel, downloadEnglish, cancelEnglish, englishModel } = await import(
    "./englishDownload"
  );
  const job = new EventEmitter();
  invoke
    .mockResolvedValueOnce("missing")
    .mockReturnValueOnce(once(job, "finish"))
    .mockRejectedValueOnce("Try cancelling again.")
    .mockResolvedValueOnce(undefined);
  await refreshEnglishModel();
  const downloading = downloadEnglish();
  await cancelEnglish();
  channels[0]?.(960);
  expect(englishModel()).toMatchObject({
    phase: "downloading",
    received: 960,
    error: "Try cancelling again.",
  });
  await cancelEnglish();
  expect(englishModel().phase).toBe("cancelling");
  job.emit("error", "Download cancelled.");
  await downloading;
  expect(englishModel()).toMatchObject({ phase: "idle", installation: 0, status: "missing" });
});

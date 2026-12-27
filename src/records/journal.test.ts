import { expect, it, vi } from "vitest";
import { chunk, setupJournal, start, tick } from "../../tests/fixtures/journal";

const { media, save } = setupJournal();

function delayed() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

it("does not queue a save on blur while a new call is still waiting for access", async () => {
  const { journal, trouble } = start();
  save.mockRejectedValueOnce("Disk full");
  const created = journal.create();
  journal.mute(true, 0);
  await expect(created).rejects.toBe("Disk full");
  await tick(1000);
  expect(journal.hasContent).toBe(false);
  expect(save).toHaveBeenCalledTimes(1);
  expect(trouble).not.toHaveBeenCalled();
});

it("waits for the earlier audio before publishing its snapshot, then seals the last batch", async () => {
  const { journal, trouble } = start();
  const first = delayed();
  media.mockReturnValueOnce(first.promise);
  await journal.create();
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: journal.id, turns: [] }), true);
  const one = chunk(0, 500);
  journal.chunk(one);
  journal.caption({ speaker: "partner", startMs: 0, endMs: 450, text: "How many?" });
  await tick(499);
  expect(media).not.toHaveBeenCalled();
  await tick(1);
  expect(media).toHaveBeenCalledWith(journal.id, [one]);
  const two = chunk(500, 60);
  journal.chunk(two);
  journal.caption({ speaker: "you", startMs: 510, endMs: 560, text: "Deux", eventId: "2" });
  journal.caption({ speaker: "you", startMs: 510, endMs: 560, text: "Deux", eventId: "2" });
  const closing = journal.finish(650, true);
  await tick(1000);
  expect(save).toHaveBeenCalledTimes(1);
  expect(media).toHaveBeenCalledTimes(1);
  first.resolve();
  const call = await closing;
  expect(save.mock.calls[1]?.[0]).toMatchObject({
    durationMs: 500,
    status: "live",
    turns: [{ text: "How many?" }],
    ranges: { you: [[0, 500]] },
  });
  expect(media.mock.calls[1]?.[1]).toEqual([two]);
  expect(save).toHaveBeenLastCalledWith(call);
  expect(call).toMatchObject({
    durationMs: 650,
    status: "complete",
    turns: [{ text: "How many?" }, { text: "Deux" }],
    ranges: { you: [[0, 560]] },
  });
  expect(trouble).not.toHaveBeenCalled();
});

it("retries only uncommitted batches after disk failure and keeps late media out of a closed call", async () => {
  const { journal, trouble } = start();
  media.mockResolvedValueOnce(undefined).mockRejectedValueOnce("Disk full");
  for (let i = 0; i < 200; i++) journal.chunk(chunk(i * 20, 20));
  await expect(journal.finish(4000, true)).rejects.toThrow("Save failed");
  expect(save).not.toHaveBeenCalled();
  expect(trouble).toHaveBeenCalledTimes(1);
  journal.chunk(chunk(4000, 120));
  journal.caption({ speaker: "you", startMs: 4001, endMs: 4120, text: "Too late" });
  const call = await journal.finish(4000, true);
  expect(media.mock.calls.map(([, batch]) => batch.length)).toEqual([192, 8, 8]);
  expect(media.mock.calls[2]?.[1]).toEqual(media.mock.calls[1]?.[1]);
  expect(call).toMatchObject({ durationMs: 4000, turns: [], ranges: { you: [[0, 4000]] } });
});

it("does not repeat committed media after a failed snapshot and interrupts live autosave once", async () => {
  const { journal, trouble } = start();
  save.mockRejectedValueOnce("Disk full");
  journal.chunk(chunk(0, 500));
  await tick();
  expect(trouble).toHaveBeenCalledTimes(1);
  await tick(2000);
  expect(save).toHaveBeenCalledTimes(1);
  expect((await journal.finish(500, false)).status).toBe("partial");
  expect(media).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(2);
});

it("waits for in-flight writes before allowing deletion and cancels buffered work", async () => {
  const { journal } = start();
  const blocked = delayed();
  save.mockReturnValueOnce(blocked.promise);
  journal.chunk(chunk(0, 20));
  await tick();
  journal.chunk(chunk(20, 20));
  const deleted = vi.fn();
  const close = journal.abandon().then(deleted);
  await tick();
  expect(deleted).not.toHaveBeenCalled();
  blocked.resolve();
  await close;
  await tick();
  expect(deleted).toHaveBeenCalledTimes(1);
  expect(media).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledTimes(1);
});

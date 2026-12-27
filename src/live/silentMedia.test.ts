import { afterEach, expect, it, vi } from "vitest";
import { isolateMedia, recordedTracks } from "../../tests/mocks/silentMedia";

afterEach(() => {
  vi.unstubAllGlobals();
});

function fixture() {
  class Context {
    destination = {};
    createMediaStreamDestination = vi.fn(() => ({}));
  }
  class Source {
    context = new Context();
    connect(...args: unknown[]) {
      if (args[0] === this.context.destination) throw new Error("Reached the default output");
      return args;
    }
  }
  const setItem = vi.fn();
  vi.stubGlobal("window", {});
  vi.stubGlobal("sessionStorage", { setItem });
  vi.stubGlobal("AudioNode", Source);
  vi.stubGlobal("AudioContext", Context);
  isolateMedia();
  return { Source, setItem };
}

it("redirects the default output per context and leaves recorder connections intact", () => {
  const { Source } = fixture();
  const a = new Source();
  const b = new Source();
  const recorder = {};
  expect(a.connect(recorder, 1)).toEqual([recorder, 1]);
  expect(a.context.createMediaStreamDestination).not.toHaveBeenCalled();
  const [sink] = a.connect(a.context.destination);
  expect(sink).toBe(a.context.createMediaStreamDestination.mock.results[0]?.value);
  expect(a.connect(a.context.destination)[0]).toBe(sink);
  expect(a.context.createMediaStreamDestination).toHaveBeenCalledTimes(1);
  expect(b.connect(b.context.destination)[0]).not.toBe(sink);
  vi.stubGlobal("AudioContext", class {});
  expect(a.connect(a.context.destination)[0]).toBe(sink);
});

it("accepts only an attached remote track in the in-memory player", async () => {
  const { setItem } = fixture();
  const receiver = new window.Audio();
  await expect(receiver.play()).rejects.toThrow("Missing remote audio");
  expect(setItem).not.toHaveBeenCalled();
  receiver.srcObject = { getAudioTracks: () => [{}] } as MediaStream;
  await receiver.play();
  expect(setItem).toHaveBeenCalledWith("silentReceiver", "attached");
  receiver.pause();
});

it("requires zero local samples and bounds codec noise on the decoded track", async () => {
  const you = { track: "you", data: btoa("\0\0") };
  const partner = { track: "partner", data: btoa("\0\0\xff\xff") };
  const chunks = [you, partner, { track: "camera", data: btoa("image") }];
  vi.stubGlobal("window", {
    archiveNative: async (cmd: string) => (cmd === "archive_list" ? [{ id: "call" }] : chunks),
  });
  expect(await recordedTracks(true)).toEqual(["camera", "partner", "you"]);
  expect(await recordedTracks(false)).toEqual(["camera", "partner"]);
  partner.data = btoa("\0\x10");
  await expect(recordedTracks(true)).rejects.toThrow("partner");
  partner.data = "";
  expect(await recordedTracks(true)).toEqual(["camera", "you"]);
  you.data = btoa("\x01\0");
  await expect(recordedTracks(true)).rejects.toThrow("local");
});

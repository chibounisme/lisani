// The loopback test exercises RTP and recording without binding a media element
// or a Web Audio graph to the default output device.
export function isolateMedia() {
  const connect = AudioNode.prototype.connect;
  const sinks = new WeakMap<AudioContext, MediaStreamAudioDestinationNode>();
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    const context = this.context as AudioContext;
    if (args[0] === context.destination) {
      let sink = sinks.get(context);
      if (!sink) {
        sink = context.createMediaStreamDestination();
        sinks.set(context, sink);
      }
      args[0] = sink;
    }
    return Reflect.apply(connect, this, args);
  } as typeof connect;
  Object.defineProperty(window, "Audio", {
    value: class {
      srcObject?: MediaStream;
      async play() {
        if (!this.srcObject?.getAudioTracks().length) throw new Error("Missing remote audio");
        sessionStorage.setItem("silentReceiver", "attached");
      }
      pause() {}
    },
  });
}

export async function recordedTracks(silent: boolean) {
  const rows = (await window.archiveNative("archive_list", {})) as { id: string }[];
  const chunks = (await window.archiveNative("archive_media", {
    id: rows[0]?.id,
    startMs: 0,
    endMs: 30000,
  })) as { data: string; track: string }[];
  const tracks = new Set<string>();
  for (const { track, data } of chunks) {
    if (!data) continue;
    const raw = atob(data);
    if (!silent && !raw.replaceAll("\0", "")) continue;
    if (silent && track === "you" && raw.replaceAll("\0", ""))
      throw new Error("The local fixture must send zero PCM");
    if (silent && track === "partner") {
      // The decoder can introduce small residuals. Limit each chunk to -60 dBFS RMS.
      const pcm = new DataView(Uint8Array.from(raw, (byte) => byte.charCodeAt(0)).buffer);
      let power = 0;
      for (let i = 0; i < pcm.byteLength; i += 2) power += pcm.getInt16(i, true) ** 2;
      if (power > (pcm.byteLength / 2) * (32768 * 0.001) ** 2)
        throw new Error("Unexpected signal in the decoded partner track");
    }
    tracks.add(track);
  }
  return [...tracks].sort();
}

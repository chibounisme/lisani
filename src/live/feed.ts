export type Chunk = { audio: string };

export function decodeAudio(context: AudioContext, audio: string) {
  const pcm = atob(audio);
  if (!pcm.length || pcm.length % 2) throw new Error("Invalid audio");
  const buffer = context.createBuffer(1, pcm.length / 2, 16000);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const raw = pcm.charCodeAt(i * 2) | (pcm.charCodeAt(i * 2 + 1) << 8);
    samples[i] = ((raw << 16) >> 16) / 32768;
  }
  return buffer;
}

// Polling can deliver several 20 ms native blocks at once. Queue them on the
// audio clock, with one block of headroom, and drop the entire queue on mute.
export class Feed {
  private sources = new Set<AudioBufferSourceNode>();
  private until = 0;
  private closed = false;
  private context: AudioContext;
  private destination: MediaStreamAudioDestinationNode;
  constructor(context: AudioContext, destination: MediaStreamAudioDestinationNode) {
    this.context = context;
    this.destination = destination;
  }

  push(chunk: Chunk) {
    if (this.closed || !chunk.audio) return;
    const context = this.context;
    if (context.state !== "running" || this.until > context.currentTime + 0.5)
      throw new Error("Microphone stream stalled");
    const source = context.createBufferSource();
    source.buffer = decodeAudio(context, chunk.audio);
    source.connect(this.destination);
    source.onended = () => {
      this.sources.delete(source);
      source.disconnect();
    };
    this.sources.add(source);
    const start = this.until > context.currentTime ? this.until : context.currentTime + 0.02;
    source.start(start);
    this.until = start + source.buffer.duration;
  }

  stop() {
    if (this.closed) return;
    this.closed = true;
    for (const source of this.sources) source.disconnect();
    this.sources.clear();
  }
}

// WebRTC and the audio device can run at different rates. Filter before
// decimating so high frequencies do not fold into the archived speech.
const rate = 16000;
const phases = 32;
const taps = 48;
const cutoff = Math.min(0.475, 7200 / sampleRate);
const filters = Array.from({ length: phases + 1 }, (_, phase) => {
  const filter = new Float32Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const x = i - (taps - 1) / 2 - phase / phases;
    const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
    filter[i] = sinc * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)));
    sum += filter[i];
  }
  return filter.map((value) => value / sum);
});

class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.history = new Float32Array(taps);
    this.cursor = 0;
    this.phase = 0;
    this.output = new DataView(new ArrayBuffer(1280));
    this.written = 0;
    this.start = undefined;
    this.done = false;
    this.port.onmessage = () => {
      this.flush();
      this.done = true;
      this.port.postMessage({ done: true });
    };
  }

  flush() {
    if (!this.written) return;
    const length = 32 * Math.ceil(this.written / 32);
    const pcm = this.output.buffer.slice(0, length);
    this.port.postMessage({ atMs: this.start, pcm }, [pcm]);
    this.start += length / 32;
    this.output = new DataView(new ArrayBuffer(1280));
    this.written = 0;
  }

  sample() {
    const filter = filters[Math.round((this.phase * phases) / rate)];
    let value = 0;
    let index = this.cursor;
    for (let i = 0; i < taps; i++) {
      if (index === 0) index = taps;
      value += filter[i] * this.history[--index];
    }
    this.output.setInt16(
      this.written,
      Math.min(32767, Math.max(-32768, Math.round(value * 32768))),
      true,
    );
    this.written += 2;
    if (this.written === this.output.byteLength) this.flush();
  }

  process(inputs) {
    if (this.done) return false;
    const samples = inputs[0]?.[0];
    if (!samples?.length) {
      if (this.start !== undefined) {
        this.flush();
        this.history.fill(0);
        this.phase = 0;
        this.start = undefined;
      }
      return true;
    }
    this.start ??= (currentFrame * 1000) / sampleRate;
    for (const sample of samples) {
      this.history[this.cursor] = sample;
      this.cursor = (this.cursor + 1) % taps;
      this.phase += rate;
      while (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        this.sample();
      }
    }
    return true;
  }
}

registerProcessor("lisani-partner", Capture);

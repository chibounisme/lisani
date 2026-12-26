const turn = Math.PI * 2;
const points = Array.from({ length: 176 }, (_, index) => {
  const angle = (turn * index) / 176;
  return { angle, x: Math.cos(angle), y: Math.sin(angle) };
});
const colors = [
  [0, "#66beff", "#216ed0"],
  [0.19, "#a1dfff", "#355fa7"],
  [0.48, "#87aeff", "#4d74c8"],
  [0.67, "#acb5ef", "#878fc1"],
  [0.9, "#ffd280", "#c57618"],
  [1, "#ffb955", "#dc901b"],
] as const;

type Shape = { depth: number; flow: number; drift: number };

export function drawWave(ctx: CanvasRenderingContext2D, { depth, flow, drift }: Shape) {
  const size = ctx.canvas.width;
  const light = document.documentElement.dataset.theme !== "dark";
  const phase = (drift * turn) / 12_600;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 420, size / 420);
  const tone = ctx.createLinearGradient(-75, -110, 74, 100);
  for (const [offset, night, day] of colors) tone.addColorStop(offset, light ? day : night);

  const base = 124 + 43 * depth;
  const halo = ctx.createRadialGradient(0, 0, base - 64, 0, 0, base + 44);
  halo.addColorStop(0, "rgba(107,170,252,0)");
  halo.addColorStop(0.61, `rgba(101,168,255,${(light ? 0.077 : 0.091) + 0.045 * depth})`);
  halo.addColorStop(1, "rgba(88,164,255,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(-210, -210, 420, 420);
  ctx.strokeStyle = tone;
  ctx.lineJoin = "round";

  // The same four harmonics drift in setup and follow the breath during the guide.
  for (let line = -6; line <= 6; line++) {
    const k = line / 6;
    const radius = base + (11.5 + 4.7 * depth) * k;
    const two = 1.66 + 1.18 * depth + 1.23 * k;
    const three = -0.56 - 0.66 * depth - 1.47 * k;
    const five = 1.3 * depth + 0.56 * k;
    const seven = 1.4 * k - 1.24 * depth;
    ctx.beginPath();
    for (const { angle, x, y } of points) {
      const guided =
        flow === 1
          ? 0
          : (8 + 3 * depth) * Math.sin(angle * 2 + two) +
            (6 + 3 * depth) * Math.cos(angle * 3 + three) +
            (3.3 + 1.6 * depth) * Math.sin(angle * 5 + five) +
            (1 + 1.3 * depth) * Math.sin(angle * 7 + seven);
      const idle =
        flow === 0
          ? 0
          : 8 * Math.sin(angle * 2 + two + phase * 2) +
            6 * Math.cos(angle * 3 + three - phase * 3) +
            3.3 * Math.sin(angle * 5 + five + phase * 2) +
            1.2 * Math.sin(angle * 7 + seven - phase * 4) +
            2.4 * k * Math.cos(angle * 2 - 1.2 + phase * 2);
      const r = radius + guided * (1 - flow) + idle * flow;
      ctx.lineTo(r * x, r * y);
    }
    ctx.closePath();
    ctx.lineWidth = (1.12 + 0.36 * (1 - Math.abs(k))) * (light ? 0.94 : 1);
    ctx.globalAlpha = (0.76 - 0.39 * Math.abs(k) ** 1.4) * (1 - 0.1 * flow);
    ctx.stroke();
  }
  ctx.restore();
}

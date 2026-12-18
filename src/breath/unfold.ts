// Four quarter circles, starting at the bottom seam. Each one opens into one cubic
// of the crest, so the top of the ring becomes the peak of the first wave.
type Point = [number, number];
const handle = (58 * 4 * (Math.SQRT2 - 1)) / 3;
const ring: Point[] = [
  [0, 58],
  [-handle, 58],
  [-58, handle],
  [-58, 0],
  [-58, -handle],
  [-handle, -58],
  [0, -58],
  [handle, -58],
  [58, -handle],
  [58, 0],
  [58, handle],
  [handle, 58],
  [0, 58],
];

function crest(t: number): Point[] {
  return [
    [0, 108 - 40 * t],
    [90, 86 + 158 * t],
    [142, 190 + 10 * t],
    [240, 190 - 71 * t],
    [338, 190 - 152 * t],
    [392, 36 + 112 * t],
    [500, 36 + 132 * t],
    [608, 36 + 152 * t],
    [662, 190 + 44 * t],
    [760, 190 - 46 * t],
    [858, 190 - 136 * t],
    [910, 86 - 36 * t],
    [1000, 108 + 96 * t],
  ];
}

function path([origin, ...points]: Point[]) {
  return `M${origin} C${points.join(" ")}`;
}

export const circle = path(ring);
export const crestPath = (t: number) => path(crest(t));
const first = crest(0);
const duration = 1_160;

function smooth(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function unfold(
  surface: HTMLElement,
  line: SVGPathElement,
  start: number,
  pausedAt?: number,
) {
  const svg = line.ownerSVGElement;
  const target = surface.querySelector(".breath-spread svg");
  if (!svg || !target || (pausedAt ?? performance.now()) - start >= duration) return;

  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    delete surface.dataset.unfolding;
    surface.style.removeProperty("--edge");
    surface.style.removeProperty("opacity");
    surface.style.removeProperty("--tip-offset");
    line.style.removeProperty("stroke-width");
    line.setAttribute("d", circle);
  };
  const draw = () => {
    const t = ((pausedAt ?? performance.now()) - start) / duration;
    if (t >= 1) return stop();
    // Read the moving crest in the ring's coordinates, including the current lift
    // and spread. Both SVGs mirror together in right-to-left layouts.
    const box = svg.getBoundingClientRect();
    const wave = target.getBoundingClientRect();
    const scale = 120 / box.width;
    const spread = smooth(t);
    const settle = smooth(t / 0.8);
    const points = ring.map(([x, y], i): Point => {
      const [u, v] = first[i] ?? [0, 0];
      const endX = (u / 1000 - 0.5) * wave.width * scale;
      const endY = (wave.top + (v / 240) * wave.height - box.top) * scale - 60;
      // Let the two loose ends swing out first so the curves unroll without a kink.
      const tip = i === 0 || i === ring.length - 1;
      const arc = tip ? 13 * Math.sin(Math.PI * spread) : 0;
      return [x + (endX - x) * (tip ? smooth(t / 0.92) : spread), y + (endY - y) * settle + arc];
    });
    line.setAttribute("d", path(points));
    line.style.strokeWidth = String(1.2 + (1.65 * scale - 1.2) * spread);
    const tip = box.top + 2 / scale - (wave.top + wave.height * 0.15);
    surface.style.setProperty("--tip-offset", `${tip * (1 - settle)}px`);
    surface.style.setProperty("--edge", String(1 - smooth((t - 0.35) * 2)));
    surface.style.opacity = String(smooth((t - 0.5) * 2));
    if (pausedAt === undefined) frame = requestAnimationFrame(draw);
  };
  const resize = new ResizeObserver(draw);
  if (pausedAt !== undefined) resize.observe(surface);
  surface.dataset.unfolding = "";
  draw();
  return stop;
}

const edges = ["top", "right", "bottom", "left"] as const;
type Edge = (typeof edges)[number];
export type Position = { edge: Edge; offset: number };

const key = "lisani.camera-position.v1";
const initial: Position = { edge: "right", offset: 0 };
const corner = 16;

export function readPosition(): Position {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      edges.includes(value?.edge) &&
      Number.isFinite(value.offset) &&
      value.offset >= 0 &&
      value.offset <= 1
    )
      return { edge: value.edge, offset: value.offset };
  } catch {
    return initial;
  }
  return initial;
}

export function savePosition(position: Position) {
  try {
    localStorage.setItem(key, JSON.stringify(position));
  } catch {
    // Moving the preview still works when local storage is unavailable.
  }
}

export function coords({ edge, offset }: Position) {
  return {
    x: edge === "left" ? 0 : edge === "right" ? 1 : offset,
    y: edge === "top" ? 0 : edge === "bottom" ? 1 : offset,
  };
}

function along(value: number, extent: number) {
  if (value <= corner) return 0;
  if (value >= extent - corner) return 1;
  return value / extent;
}

// Compare in pixels, then persist a fraction so resizing preserves the placement.
export function snap(x: number, top: number, width: number, height: number, extra = 0): Position {
  const y = Math.max(0, Math.min(top, height + extra));
  const right = width - x;
  const bottom = Math.abs(height - y);
  if (Math.min(x, right) <= Math.max(corner, Math.min(y, bottom)))
    return { edge: x < right ? "left" : "right", offset: along(y, height + extra) };
  return { edge: y < bottom ? "top" : "bottom", offset: along(x, width) };
}

export function move(position: Position): Position;
export function move(position: Position, key: string): Position | undefined;
export function move(position: Position, key?: string): Position | undefined {
  const index = key
    ? ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].indexOf(key)
    : (edges.indexOf(position.edge) + 1) % edges.length;
  const edge = edges[index];
  if (edge) return { edge, offset: 0.5 };
}

import { afterEach, expect, it, vi } from "vitest";
import { coords, move, readPosition, savePosition, snap } from "./previewPosition";

afterEach(() => vi.unstubAllGlobals());

it("snaps to the nearest physical side, keeping the distance along it", () => {
  expect(snap(8, 50, 800, 200)).toEqual({ edge: "left", offset: 0.25 });
  expect(snap(795, 160, 800, 200)).toEqual({ edge: "right", offset: 0.8 });
  expect(snap(100, 40, 800, 200)).toEqual({ edge: "top", offset: 0.125 });
  expect(snap(380, 190, 800, 200)).toEqual({ edge: "bottom", offset: 0.475 });
});

it("settles in corners and stays inside the stage when dropped outside", () => {
  expect(coords(snap(-40, -70, 700, 200))).toEqual({ x: 0, y: 0 });
  expect(coords(snap(697, 10, 700, 200))).toEqual({ x: 1, y: 0 });
  expect(coords(snap(870, 250, 700, 200))).toEqual({ x: 1, y: 1 });
  expect(coords(snap(10, 200, 700, 200))).toEqual({ x: 0, y: 1 });
  expect(coords(snap(525, 310, 700, 200))).toEqual({ x: 0.75, y: 1 });
});

it("uses the lower corners beside the controls and keeps the middle above them", () => {
  expect(snap(30, 475, 800, 300, 200)).toEqual({ edge: "left", offset: 0.95 });
  expect(snap(790, 500, 800, 300, 200)).toEqual({ edge: "right", offset: 1 });
  expect(snap(350, 500, 800, 300, 200)).toEqual({ edge: "bottom", offset: 350 / 800 });
  expect(snap(80, 295, 800, 300, 200)).toEqual({ edge: "bottom", offset: 0.1 });
  expect(snap(80, 500, 800, 300)).toEqual({ edge: "bottom", offset: 0.1 });
});

it("moves clockwise by click or straight to an edge by key", () => {
  vi.stubGlobal("localStorage", undefined);
  let pos = readPosition();
  expect(coords(pos)).toEqual({ x: 1, y: 0 });
  for (const [edge, key] of [
    ["bottom", "ArrowDown"],
    ["left", "ArrowLeft"],
    ["top", "ArrowUp"],
    ["right", "ArrowRight"],
  ] as const) {
    const next = move(pos);
    expect(next).toEqual({ edge, offset: 0.5 });
    expect(move(pos, key)).toEqual(next);
    pos = next;
  }
  expect(move(pos, "Escape")).toBeUndefined();
});

it("remembers only a validated edge and relative position", () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  const position = snap(160, 200, 800, 200);
  savePosition(position);
  expect(coords(readPosition())).toEqual({ x: 0.2, y: 1 });
  for (const value of [
    "{",
    "null",
    '{"edge":"left","offset":2}',
    '{"edge":"other","offset":0.5}',
  ]) {
    storage.set("lisani.camera-position.v1", value);
    expect(coords(readPosition())).toEqual({ x: 1, y: 0 });
  }
  vi.stubGlobal("localStorage", undefined);
  expect(() => savePosition(position)).not.toThrow();
});

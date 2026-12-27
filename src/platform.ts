import shortcuts from "./shortcuts.json" with { type: "json" };

export const mac = "__LISANI_MAC__" in globalThis;
export const cameraSupported = "__LISANI_CAMERA__" in globalThis;
export const windows = "__LISANI_WINDOWS__" in globalThis;
export const pageKeys = shortcuts.pages;
export const keys = mac ? shortcuts.mac : shortcuts.other;

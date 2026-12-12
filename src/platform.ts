export const mac = /\bMacintosh\b/.test(navigator.userAgent);
export const recordKeys = mac ? "⌘ Return" : "Ctrl Enter";

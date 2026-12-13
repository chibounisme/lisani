import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const lam = `M778 177 Q695 230 648 270 C646 408 677 606 642 655
  C601 710 465 734 362 674 C308 642 283 581 318 515
  C226 578 220 683 288 760 C384 869 574 842 677 758
  C836 627 710 397 778 177Z`;
const star = `M430 325 L454 361 497 353 489 396 525 420 489 444 497 487 454 479 430 515
  406 479 363 487 371 444 335 420 371 396 363 353 406 361Z`;
const tile = `M380 100 H644 C744 100 802 106 856 158 S924 272 924 380
  V644 C924 751 911 813 859 865 S746 924 644 924
  H380 C278 924 217 917 165 865 S100 751 100 644
  V380 C100 272 114 211 168 158 S280 100 380 100Z`;

function artwork(template) {
  const face = `<defs>
    <radialGradient id="ink" cx="38%" cy="0%" r="103%">
      <stop stop-color="#405c9e"/><stop offset=".57" stop-color="#1d356e"/>
      <stop offset="1" stop-color="#0c1b43"/>
    </radialGradient>
    <linearGradient id="rim" x2="0" y2="1">
      <stop stop-color="#afc6ff"/><stop offset=".4" stop-color="#5170aa"/>
      <stop offset="1" stop-color="#10265b"/>
    </linearGradient>
    <linearGradient id="ivory" x2="0" y2="1">
      <stop stop-color="#fffdf2"/><stop offset="1" stop-color="#ffeabf"/>
    </linearGradient>
    <linearGradient id="gold" x2="0" y2="1">
      <stop stop-color="#ffdf96"/><stop offset="1" stop-color="#ffba45"/>
    </linearGradient>
  </defs>
  <path d="${tile}" fill="url(#ink)" stroke="url(#rim)" stroke-width="6"/>`;
  // The menu uses a transparent 22 pt canvas and a separate recording tint.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="${template ? "100 100 824 824" : "0 0 1024 1024"}">
    ${template ? "" : face}
    <path d="${lam}" fill="${template ? "black" : "url(#ivory)"}"/>
    <path d="${star}" fill="${template ? "black" : "url(#gold)"}"/>
  </svg>`;
}

// Tauri emits the same icon sizes in random order. Keep the file stable across rebuilds.
function orderSizes(path) {
  const icon = readFileSync(path);
  assert.equal(icon.toString("ascii", 0, 4), "icns");
  assert.equal(icon.readUInt32BE(4), icon.length);
  const sizes = [];
  for (let i = 8; i < icon.length; ) {
    const end = i + icon.readUInt32BE(i + 4);
    assert.ok(end >= i + 8 && end <= icon.length);
    sizes.push(icon.subarray(i, end));
    i = end;
  }
  writeFileSync(path, Buffer.concat([icon.subarray(0, 8), ...sizes.sort(Buffer.compare)]));
}

const stage = mkdtempSync(join(tmpdir(), "lisani-icons-"));
try {
  const svg = join(stage, "lisani.svg");
  const config = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
  const cli = fileURLToPath(import.meta.resolve("@tauri-apps/cli/tauri.js"));
  const args = [cli, "icon", svg, "-o", stage];
  writeFileSync(svg, artwork(false));
  execFileSync(process.execPath, args);
  orderSizes(join(stage, "icon.icns"));
  writeFileSync(svg, artwork(true));
  execFileSync(process.execPath, [...args, "-p", "44"]);
  const tray = join(stage, "44x44.png");
  const pixels = readFileSync(tray);
  assert.equal(pixels.readUInt32BE(16), 44);
  assert.equal(pixels.readUInt32BE(20), 44);
  assert.equal(pixels[25], 6, "The tray needs an alpha channel");
  for (const name of config.bundle.icon) {
    const file = basename(name);
    copyFileSync(join(stage, file), join("src-tauri/icons", file));
  }
  copyFileSync(tray, "src-tauri/icons/tray-template.png");
  copyFileSync(join(stage, "128x128.png"), "src/assets/lisani.png");
} finally {
  rmSync(stage, { recursive: true, force: true });
}

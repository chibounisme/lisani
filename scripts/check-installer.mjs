import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";

const [installer, built, output] = process.argv.slice(2);
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const run = (file, ...args) => execFileSync(file, args, { encoding: "utf8" }).trim();
const deb = installer.endsWith(".deb");
const executable = deb ? "usr/bin/lisani" : "lisani.exe";

if (deb) {
  const field = (name) => run("dpkg-deb", "--field", installer, name);
  assert.equal(field("Package"), "lisani");
  assert.equal(field("Version"), version);
  assert.equal(field("Architecture"), run("dpkg", "--print-architecture"));
  for (const pkg of [
    "libasound2t64",
    "libssl3t64",
    "libsecret-1-0",
    "libwebkit2gtk-4.1-0",
    "libgtk-3-0",
    "libayatana-appindicator3-1",
  ])
    assert.ok(field("Depends").split(/,\s*/).includes(pkg), `Missing dependency ${pkg}`);
  run("dpkg-deb", "--extract", installer, output);
  assert.match(
    readFileSync(join(output, "usr/share/applications/Lisani.desktop"), "utf8"),
    /^Exec=lisani\b/m,
  );
  assert.ok(statSync(join(output, "usr/share/icons/hicolor/128x128/apps/lisani.png")).size);
} else {
  assert.equal(basename(installer), `Lisani_${version}_x64-setup.exe`);
  run("7z", "x", installer, `-o${output}`, "-y");
  assert.ok(statSync(join(output, "uninstall.exe")).size);
}

const notice = "Sonora-LICENSE.txt";
let bundledNotice = false;
for (const file of readdirSync(output, { recursive: true, withFileTypes: true })) {
  if (file.isDirectory()) continue;
  assert.ok(file.isFile(), `Unexpected package entry ${file.name}`);
  if (file.name === notice) {
    const license = readFileSync(join(file.parentPath, file.name));
    bundledNotice = license.equals(readFileSync(join("src-tauri/resources", notice)));
  }
  assert.doesNotMatch(file.name, /\.(bin|gguf|onnx|safetensors|wav|sqlite\d?|key|p12|pfx)$/i);
}
assert.ok(bundledNotice, "Missing or altered Sonora license");
const expected = readFileSync(built);
const actual = readFileSync(join(output, executable));
if (!deb) {
  const pe = actual.readUInt32LE(0x3c);
  assert.equal(actual.toString("ascii", pe, pe + 4), "PE\0\0");
  assert.equal(actual.readUInt16LE(pe + 4), 0x8664, "Expected Windows x64");
  const runtime =
    /\b(?:libstdc\+\+-6|libc\+\+|libgcc_s_seh-1|libwinpthread-1|(?:vcruntime|msvcp|concrt)14\w*)\.dll\b/i;
  assert.ok(
    !runtime.test(actual.toString("latin1")),
    "The app depends on an unpackaged compiler runtime",
  );
  assert.equal(actual.readUInt16LE(pe + 24 + 68), 2, "Expected a desktop app without a console");
}
assert.ok(
  !actual.includes("Native desktop check passed") && !actual.includes("window.lisaniCheck"),
);
// Tauri stamps the installer type in its packaged copy of the binary.
const marker = "__TAURI_BUNDLE_TYPE_VAR_";
const offset = expected.indexOf(`${marker}UNK`);
assert.ok(offset >= 0, "Missing Tauri bundle marker");
expected.write(deb ? "DEB" : "NSS", offset + marker.length);
assert.ok(actual.equals(expected), "Packaged executable differs from the release build");
if (deb) assert.doesNotMatch(run("ldd", join(output, executable)), /not found/);
console.log(`Verified ${basename(installer)} and its extracted files.`);

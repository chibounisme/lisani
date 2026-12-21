import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [directory, version] = process.argv.slice(2);
if (!directory || !/^\d+\.\d+\.\d+$/.test(version))
  throw new Error("Expected a directory and a stable version.");

const assets = JSON.parse(readFileSync("src-tauri/resources/update-assets.json", "utf8"));
const notesPath = join(directory, "notes.md");
const notes = existsSync(notesPath) ? readFileSync(notesPath, "utf8").trim() : undefined;
if (notes !== undefined && (!notes || notes.length > 2000))
  throw new Error("Write release notes of 1 to 2,000 characters.");
const platforms = {};
for (const [platform, name] of Object.entries(assets)) {
  const file = join(directory, name);
  if (!existsSync(file) && !existsSync(`${file}.sig`)) continue;
  const signature = readFileSync(`${file}.sig`, "utf8").trim();
  const info = statSync(file);
  if (!signature || !info.isFile() || !info.size)
    throw new Error(`Check the signed asset for ${platform}.`);
  platforms[platform] = {
    signature,
    url: `https://github.com/chibounisme/lisani/releases/download/v${version}/${name}`,
  };
}
if (!Object.keys(platforms).length) throw new Error("No signed Lisani packages found.");
const feed = { version, notes, pub_date: new Date().toISOString(), platforms };
writeFileSync(join(directory, "latest.json"), `${JSON.stringify(feed, null, 2)}\n`);

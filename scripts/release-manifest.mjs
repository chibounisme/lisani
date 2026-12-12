import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [directory, version] = process.argv.slice(2);
if (!directory || !/^\d+\.\d+\.\d+$/.test(version))
  throw new Error("Expected a directory and a stable version.");
const name = "Lisani.app.tar.gz";
const artifact = join(directory, name);
const notes = readFileSync(join(directory, "notes.md"), "utf8").trim();
const signature = readFileSync(`${artifact}.sig`, "utf8").trim();
if (!signature || !statSync(artifact).size || !notes || notes.length > 2000)
  throw new Error("Missing archive, signature or concise release notes.");
const feed = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    "darwin-aarch64": {
      signature,
      url: `https://github.com/chibounisme/lisani/releases/download/v${version}/${name}`,
    },
  },
};
writeFileSync(join(directory, "latest.json"), `${JSON.stringify(feed, null, 2)}\n`);

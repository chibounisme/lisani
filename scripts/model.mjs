import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

const revision = "5359861c739e955e79d9a303bcbc70fb988958b1";
const name = "ggml-base.en.bin";
const expected = (
  await readFile(new URL("../src-tauri/resources/whisper.sha256", import.meta.url), "utf8")
).trim();
const directory = new URL("../src-tauri/resources/", import.meta.url);
const model = new URL(name, directory);

async function verified(path) {
  try {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    return hash.digest("hex") === expected;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

if (!(await verified(model))) {
  if (!process.argv.includes("--download")) {
    throw new Error("Missing or damaged speech model. Run npm run model to restore it.");
  }
  await mkdir(directory, { recursive: true });
  const partial = new URL(`${name}.${process.pid}.partial`, directory);
  try {
    const response = await fetch(
      `https://huggingface.co/ggerganov/whisper.cpp/resolve/${revision}/${name}`,
      { signal: AbortSignal.timeout(300_000) },
    );
    if (!response.ok || !response.body)
      throw new Error(`Model download failed (HTTP ${response.status})`);
    await pipeline(response.body, createWriteStream(partial, { flags: "wx" }));
    if (!(await verified(partial))) throw new Error("Speech model checksum mismatch");
    await rename(partial, model);
  } finally {
    await rm(partial, { force: true });
  }
}
console.log("Verified Whisper base.en", expected);

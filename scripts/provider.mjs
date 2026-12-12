import { createServer } from "node:http";
import { authorizePipe, listen, localPath } from "./provider-endpoint.mjs";

function validWav(wav) {
  return (
    wav.length > 44 &&
    wav.length % 2 === 0 &&
    wav.toString("ascii", 0, 4) === "RIFF" &&
    wav.readUInt32LE(4) === wav.length - 8 &&
    wav.toString("ascii", 8, 16) === "WAVEfmt " &&
    wav.readUInt32LE(16) === 16 &&
    wav.readUInt16LE(20) === 1 &&
    wav.readUInt16LE(22) === 1 &&
    wav.readUInt32LE(24) === 16000 &&
    wav.readUInt32LE(28) === 32000 &&
    wav.readUInt16LE(32) === 2 &&
    wav.readUInt16LE(34) === 16 &&
    wav.toString("ascii", 36, 40) === "data" &&
    wav.readUInt32LE(40) === wav.length - 44
  );
}

export function start(socket, key, send = fetch) {
  let busy = false;
  const server = createServer({ requestTimeout: 30_000 }, async (req, res) => {
    if (process.platform === "win32" && !authorizePipe(req, res, server.pipeSecret)) return;
    const end = (status, text = "") =>
      res
        .writeHead(status, {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        })
        .end(text);
    if (
      req.method !== "POST" ||
      req.url !== "/transcribe" ||
      req.headers["x-lisani-consent"] !== "send"
    )
      return end(403);
    const size = Number(req.headers["content-length"]);
    if (
      !Number.isSafeInteger(size) ||
      size < 45 ||
      size > 25_000_000 ||
      req.headers["content-type"] !== "audio/wav"
    )
      return end(400);
    if (busy) return end(409);
    busy = true;
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const wav = Buffer.concat(chunks);
      if (wav.length !== size || !validWav(wav)) return end(400);
      const body = new FormData();
      body.append("model", "gpt-transcribe");
      body.append("file", new Blob([wav], { type: "audio/wav" }), "answer.wav");
      const result = await send("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        redirect: "error",
        body,
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(120_000),
      });
      if (!result.ok) return end([401, 403, 429].includes(result.status) ? result.status : 502);
      const { text } = await result.json();
      if (typeof text !== "string" || !text.trim() || Buffer.byteLength(text) > 64_000)
        return end(502);
      end(200, text.trim());
    } catch {
      end(502);
    } finally {
      busy = false;
    }
  });
  return listen(server, socket);
}

if (import.meta.main) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error("Supply your own OpenAI API key to run the transcription helper.");
  delete process.env.OPENAI_API_KEY;
  if (process.platform !== "win32") process.umask(0o077);
  const server = start(localPath(), key);
  server.on("error", () => {
    console.error("Couldn’t open the local socket. Check whether the helper is already running.");
    process.exitCode = 1;
  });
  server.on("listening", () =>
    console.log("Ready for approved transcriptions on this device. Press Control-C to stop."),
  );
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => server.close());
}

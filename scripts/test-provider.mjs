import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { start } from "./provider.mjs";

function send(socketPath, wav, approved = true) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath,
        method: "POST",
        path: "/transcribe",
        headers: {
          "content-type": "audio/wav",
          "content-length": wav.length,
          "x-lisani-consent": approved ? "send" : "no",
        },
      },
      (res) => {
        const data = [];
        res.on("data", (chunk) => data.push(chunk));
        res.on("end", () => resolve([res.statusCode, Buffer.concat(data).toString()]));
      },
    );
    req.on("error", reject);
    req.end(wav);
  });
}
test("only explicit requests send one clip, without any user context or a retry", async (t) => {
  const dir = mkdtempSync("/private/tmp/lisani-provider-");
  const wav = Buffer.alloc(32044);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(32000, 40);
  let calls = 0;
  const socket = join(dir, "transcribe.sock");
  const server = start(socket, "test-value", async (url, options) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/audio/transcriptions");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer test-value");
    assert.deepEqual([...options.body.keys()], ["model", "file"]);
    assert.equal(options.body.get("model"), "gpt-transcribe");
    assert.deepEqual(Buffer.from(await options.body.get("file").arrayBuffer()), wav);
    return calls !== 2
      ? Response.json({ text: "Keep the date." })
      : new Response("untrusted response", { status: 500 });
  });
  t.after(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });
  await once(server, "listening");
  assert.deepEqual(await send(socket, wav, false), [403, ""]);
  assert.deepEqual(await send(socket, Buffer.alloc(wav.length)), [400, ""]);
  assert.equal(calls, 0);
  assert.deepEqual(await send(socket, wav), [200, "Keep the date."]);
  assert.deepEqual(await send(socket, wav), [502, ""]);
  assert.equal(calls, 2);
  await promisify(execFile)(
    "cargo",
    [
      "test",
      "--locked",
      "--offline",
      "--manifest-path",
      "src-tauri/Cargo.toml",
      "provider_socket_roundtrip",
      "--",
      "--ignored",
    ],
    {
      env: { ...process.env, LISANI_TEST_SOCKET: socket },
    },
  );
  assert.equal(calls, 3);
});

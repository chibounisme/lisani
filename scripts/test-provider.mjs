import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { start } from "./provider.mjs";
import { authorizePipe, localPath } from "./provider-endpoint.mjs";

const windows = process.platform === "win32";

function send(file, wav, approved = true) {
  const token = windows ? readFileSync(file, "utf8") : "";
  const socketPath = windows ? `\\\\.\\pipe\\lisani-${token.slice(0, 32)}` : file;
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
          "x-lisani-session": token.slice(32),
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
  const dir = mkdtempSync(join(windows ? tmpdir() : "/tmp", "lisani-provider-"));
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
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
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

test("the helper chooses the same private data directory as the app", () => {
  const home = tmpdir();
  const file = "app.lisani.desktop/Provider/transcribe.sock";
  assert.equal(localPath("darwin", {}, home), join(home, "Library/Application Support", file));
  assert.equal(localPath("linux", { XDG_DATA_HOME: home }), join(home, file));
  assert.equal(localPath("linux", { XDG_DATA_HOME: "." }, home), join(home, ".local/share", file));
  assert.equal(localPath("win32", { LOCALAPPDATA: home }), join(home, file));
  assert.throws(() => localPath("win32", {}));
});

test("a pipe name alone cannot authorize a recording", () => {
  const secret = "a".repeat(64);
  const challenge = "b".repeat(64);
  const req = { method: "POST", headers: {} };
  let response;
  const res = {
    writeHead(status, headers) {
      response = { status, headers };
      return { end() {} };
    },
  };
  assert.equal(authorizePipe(req, res, secret), false);
  assert.equal(response.status, 403);
  req.headers["x-lisani-session"] = "c".repeat(64);
  assert.equal(authorizePipe(req, res, secret), false);
  req.headers["x-lisani-session"] = secret;
  assert.equal(authorizePipe(req, res, secret), true);
  const probe = { method: "HEAD", url: "/session", headers: { "x-lisani-challenge": challenge } };
  assert.equal(authorizePipe(probe, res, secret), false);
  assert.equal(response.status, 204);
  assert.equal(
    response.headers["X-Lisani-Proof"],
    createHash("sha256")
      .update(challenge + secret)
      .digest("hex"),
  );
});

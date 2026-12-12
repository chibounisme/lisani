import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";

export function localPath(platform = process.platform, env = process.env, home = homedir()) {
  let root;
  if (platform === "win32") root = env.LOCALAPPDATA;
  else if (platform === "darwin") root = join(home, "Library/Application Support");
  else root = isAbsolute(env.XDG_DATA_HOME ?? "") ? env.XDG_DATA_HOME : join(home, ".local/share");
  if (!root || !isAbsolute(root)) throw new Error("Select a local data folder for your account.");
  return join(root, "app.lisani.desktop/Provider/transcribe.sock");
}

export function authorizePipe(req, res, secret) {
  const nonce = req.headers["x-lisani-challenge"];
  if (req.method === "HEAD" && req.url === "/session" && /^[0-9a-f]{64}$/.test(nonce)) {
    const proof = createHash("sha256")
      .update(nonce + secret)
      .digest("hex");
    res.writeHead(204, { "X-Lisani-Proof": proof, "Cache-Control": "no-store" }).end();
    return false;
  }
  const token = Buffer.from(req.headers["x-lisani-session"] ?? "");
  if (token.length === secret.length && timingSafeEqual(token, Buffer.from(secret))) return true;
  res.writeHead(403).end();
  return false;
}

export function listen(server, file) {
  const dir = dirname(file);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const folder = lstatSync(dir);
  if (!folder.isDirectory()) throw new Error("Select a local directory for your account.");
  if (process.platform !== "win32") {
    if (folder.uid !== process.getuid() || folder.mode & 0o077)
      throw new Error("The provider needs a private directory owned by your account.");
    return server.listen(file);
  }
  const name = randomBytes(16).toString("hex");
  const token = name + randomBytes(32).toString("hex");
  server.once("listening", () => writeFileSync(file, token));
  server.once("close", () => {
    try {
      if (readFileSync(file, "utf8") === token) unlinkSync(file);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  });
  server.pipeSecret = token.slice(32);
  return server.listen(`\\\\.\\pipe\\lisani-${name}`);
}

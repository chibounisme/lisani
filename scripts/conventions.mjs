import { globSync, readFileSync } from "node:fs";
import { basename, extname } from "node:path";

const roots = ["src", "tests", "scripts", "src-tauri/src"];
const files = globSync([
  "*.config.ts",
  "src-tauri/build.rs",
  ".githooks/pre-commit",
  ".githooks/commit-msg",
  ...roots.map((dir) => `${dir}/**/*.{ts,tsx,css,sh,rs,swift,mjs,ps1,py}`),
]);
const names = {
  ".tsx": /^(main|[A-Z][a-zA-Z0-9]*)\.tsx$/,
  ".ts": /^[a-z][a-zA-Z0-9]*(\.(spec|test|config))?\.ts$/,
  ".rs": /^[a-z][a-z0-9]*(_[a-z0-9]+)*\.rs$/,
  ".swift": /^[A-Z][a-zA-Z0-9]*\.swift$/,
};
const scriptOrStyle = /^[a-z][a-z0-9]*(-[a-z0-9]+)*\.(mjs|css|sh|ps1|py)$/;

function fail(file, reason) {
  console.error(file, reason);
  process.exitCode = 1;
}

for (const file of files) {
  const ext = extname(file);
  const pattern = names[ext] ?? scriptOrStyle;
  if (ext && !pattern.test(basename(file))) {
    fail(file, `Expected a filename matching ${pattern}.`);
  }
  const content = readFileSync(file, "utf8");
  const lines = content.split("\n").length - Number(content.endsWith("\n"));
  if (lines > 250)
    fail(file, `${lines} lines. Split a responsibility into its own file (limit 250).`);
}

import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tmpFile = path.join(os.tmpdir(), `chronovault-physics-test-${process.pid}.mjs`);

try {
  await build({
    entryPoints: [path.join(__dirname, "physics.test.mjs")],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    outfile: tmpFile,
  });
  const res = spawnSync(process.execPath, [tmpFile, ...process.argv.slice(2)], {
    cwd: path.resolve(__dirname, ".."),
    stdio: "inherit",
    env: { ...process.env, CHRONOVAULT_ROOT: path.resolve(__dirname, "../..") },
  });
  process.exit(res.status ?? 1);
} finally {
  try {
    fs.rmSync(tmpFile, { force: true });
  } catch {}
}

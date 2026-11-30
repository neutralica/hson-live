import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const packedRoot = fileURLToPath(new URL("../tmp/validation-artifacts/hson-live.tgz", import.meta.url));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destination = dirname(packedRoot);
  mkdirSync(destination, { recursive: true });
  rmSync(packedRoot, { force: true });
  const npm = process.env.npm_execpath;
  const args = ["pack", "--ignore-scripts", "--json", "--pack-destination", destination];
  const result = spawnSync(npm ? process.execPath : "npm", npm ? [npm, ...args] : args, {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
    shell: !npm && process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("npm pack failed: " + result.stderr);
  const [{ filename }] = JSON.parse(result.stdout);
  renameSync(join(destination, filename), packedRoot);
  console.log(packedRoot);
}

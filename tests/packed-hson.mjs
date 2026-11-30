import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { packedRoot } from "../scripts/pack-validation.mjs";

function tar(args, destination = []) {
  const result = spawnSync("tar", [...args, packedRoot, ...destination], { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Cannot read the prepared Hson archive. Run npm run build and npm run pack:validation. " + result.stderr);
  return result.stdout;
}

export function packedHsonFiles() {
  return tar(["-tzf"]).trim().split("\n").map(path => path.replace(/^package\//, ""));
}

export function unpackHson(consumer, packagePath = "node_modules/hson-live") {
  const installed = join(consumer, packagePath);
  mkdirSync(installed, { recursive: true });
  tar(["-xzf"], ["--strip-components=1", "-C", installed]);
  return installed;
}

export function linkPackedDependencies(root, installed) {
  const { packages } = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  // Keep the locked production layout, including packages npm hoists for
  // transitive dependencies. Each consumer resolves hson-live from its archive.
  for (const [path, metadata] of Object.entries(packages)) {
    const name = /^node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(path)?.[1];
    if (!name || metadata.dev) continue;
    const target = join(dirname(installed), name);
    mkdirSync(dirname(target), { recursive: true });
    symlinkSync(join(root, "node_modules", name), target, "junction");
  }
}

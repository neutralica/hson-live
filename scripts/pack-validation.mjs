import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertInventory, GenerationError, guardDirectory, inventory, withGenerationLock } from "./build-generation.mjs";
import { verifyDistribution } from "./distribution-generation.mjs";

export const packedRoot = fileURLToPath(new URL("../tmp/validation-artifacts/hson-live.tgz", import.meta.url));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await withGenerationLock(resolve(import.meta.dirname, ".."), "npm validation packaging", async root => {
    const distribution = await verifyDistribution(root);
    const destination = dirname(packedRoot);
    await guardDirectory(root, destination);
    await mkdir(destination, { recursive: true });
    const temporary = await mkdtemp(join(destination, ".hson-npm-"));
    try {
      const npm = process.env.npm_execpath;
      const args = ["pack", "--ignore-scripts", "--json", "--pack-destination", temporary];
      const result = execFileSync(npm ? process.execPath : "npm", npm ? [npm, ...args] : args, {
        cwd: root, encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
      });
      const [{ filename }] = JSON.parse(result);
      if (filename !== basename(filename)) throw new GenerationError("unexpected artifact member", filename);
      const archive = join(temporary, filename);
      const names = execFileSync("tar", ["-tzf", archive], { encoding: "utf8" }).trimEnd().split("\n");
      const seen = new Set();
      for (const name of names) {
        if (!name.startsWith("package/") || name.split("/").some(part => !part || part === "." || part === "..") || seen.has(name)) {
          throw new GenerationError("unexpected artifact member", name);
        }
        seen.add(name);
      }
      execFileSync("tar", ["-xzf", archive, "-C", temporary, "package/dist"]);
      assertInventory(distribution.outputs, await inventory(join(temporary, "package"), ["dist"]), "npm archive");
      await verifyDistribution(root, distribution.id);
      await rename(archive, packedRoot);
      console.log(packedRoot);
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  });
}

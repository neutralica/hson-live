import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** A single application's process-loss and save-ordering fixture. */
export function applicationSave(directory: string) {
  const active = join(directory, "active.json");
  let publication = Promise.resolve();

  async function read(): Promise<{ generation: number; state: unknown } | undefined> {
    try { return JSON.parse(await readFile(active, "utf8")); }
    catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
  }

  return Object.freeze({
    read,
    async save(generation: number, state: unknown, afterStaging?: () => Promise<void>): Promise<boolean> {
      const staged = join(directory, `pending-${randomUUID()}.json`);
      try {
        await writeFile(staged, JSON.stringify({ generation, state }), { flag: "wx" });
        await afterStaging?.();
        const activate = publication.then(async () => {
          const previous = await read();
          if (previous !== undefined && generation <= previous.generation) return false;
          await rename(staged, active);
          return true;
        });
        publication = activate.then(() => undefined, () => undefined);
        return await activate;
      } finally {
        await rm(staged, { force: true });
      }
    },
  });
}

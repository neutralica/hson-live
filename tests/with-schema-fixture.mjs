import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

export function withSchemaFixture(name, run) {
  const fixture = resolve(import.meta.dirname, "fixtures", name);
  const project = mkdtempSync(join(tmpdir(), name + "-"));
  try {
    cpSync(fixture, project, {
      recursive: true,
      filter: path => ![".hson", "out"].includes(basename(path)),
    });
    const path = join(project, "tsconfig.json");
    const config = JSON.parse(readFileSync(path, "utf8"));
    const { paths } = config.compilerOptions;
    for (const specifier of Object.keys(paths)) {
      paths[specifier] = paths[specifier].map(target => resolve(fixture, target));
    }
    writeFileSync(path, JSON.stringify(config));
    return run(path);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

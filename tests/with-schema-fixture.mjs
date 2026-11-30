import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { run_command_test_case } from "./command-test-case.mjs";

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


function schemaResult(output, mode, project) {
  assert.ok(output.trim(), `${mode}: Hson Schema CLI did not report completion`);
  const result = JSON.parse(output);
  assert.equal(result.hsonSchema, mode);
  assert.equal(realpathSync(result.project), realpathSync(project));
  return result;
}

export function runSchemaConsumerCase({ fixture, operation, suiteId, title, owner }) {
  const cwd = resolve(import.meta.dirname, "..");
  withSchemaFixture(fixture, project => {
    const fixtureRoot = dirname(project);
    const input = join(fixtureRoot, ".hson", "compiler-input", basename(project));
    const manifestPath = join(input, "manifest.json");
    const generatedProject = join(input, "tsconfig.json");
    let revision;
    const command = (mode, verify) => ({
      command: process.execPath,
      args: ["--import=tsx", "scripts/hson-schema.mts", mode, "--project", project],
      verify,
    });

    run_command_test_case({ suiteId, title, caseId: title, cwd, owner, commands: [
      command("generate", output => {
        const result = schemaResult(output, "generate", generatedProject);
        assert.equal(result.state, "current");
        assert.deepEqual(result.diagnostics, []);
        assert.match(result.revision, /^[a-f0-9]{64}$/);
        assert.equal(realpathSync(result.manifest), realpathSync(manifestPath));

        const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        assert.equal(manifest.owner, "hson-schema-compiler-input");
        assert.equal(manifest.project, basename(project));
        assert.equal(manifest.revision, result.revision);
        assert.deepEqual(manifest.diagnostics, []);
        assert.ok(result.schemas > 0 && result.schemas === manifest.sources.reduce((count, source) => count + source.schemas.length, 0));
        assert.ok(manifest.files.some(file => file.path === "tsconfig.json"));
        revision = result.revision;
      }),
      command(operation, output => {
        const result = schemaResult(output, operation, generatedProject);
        assert.equal(result.revision, revision);
        if (operation === "build") {
          const producer = readFileSync(join(fixtureRoot, "out", "producer.d.ts"), "utf8");
          assert.match(producer, /export declare const PageSchema: \w+HsonSchema\s*</);
          assert.match(producer, /PageSchema\.hson-schema\.generated\.js/);
          const evidence = join(fixtureRoot, "out", "internal", "hson-schema", "producer.ts", "PageSchema.hson-schema.generated.d.ts");
          assert.match(readFileSync(evidence, "utf8"), /export type Evidence/);
        }
      }),
    ] });
  });
}

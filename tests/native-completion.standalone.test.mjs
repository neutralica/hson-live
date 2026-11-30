import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { test } from "node:test";
import { runStages } from "../scripts/validation-execution.mjs";

const scripts = new URL("../scripts/", import.meta.url);
const emitter = new URL("./test-events.mjs", import.meta.url).href;
const environment = { ...process.env };
// These fixtures exercise a separate native runner process.
delete environment.NODE_TEST_CONTEXT;

function fixture(context) {
  const cwd = mkdtempSync(resolve(tmpdir(), "hson-node-completion-"));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const directory of ["scripts", "tests"]) mkdirSync(resolve(cwd, directory));
  for (const file of ["run-node-tests.mjs", "native-legacy-cases.mjs", "validation-config.mjs"]) {
    copyFileSync(new URL(file, scripts), resolve(cwd, "scripts", file));
  }
  return {
    cwd,
    file: (name, content) => writeFileSync(resolve(cwd, "tests", name), content),
    run() {
      const result = spawnSync(process.execPath, ["scripts/run-node-tests.mjs", "standalone"], { cwd, env: environment, encoding: "utf8" });
      assert.ifError(result.error);
      return { status: result.status, output: result.stdout + result.stderr };
    },
  };
}

test("required discovery rejects a directory with only helper and full-only files", context => {
  const group = fixture(context);
  group.file("helper.mjs", "throw Error('helper should not execute');");
  group.file("additional.full.test.mjs", "throw Error('full-only file should not execute');");
  const { status, output } = group.run();
  assert.equal(status, 1, output);
  assert.match(output, /Required Node test selection is empty/);
});

test("native runner detects clean premature exits, skips, and records independent completion", context => {
  const group = fixture(context);
  group.file("a-early.standalone.test.mjs", 'import { test } from "node:test"; await test("partial", () => {}); process.exit(0);');
  group.file("b-skip.standalone.test.mjs", 'import { test } from "node:test"; test.skip("required case", () => {});');
  group.file("c-empty.standalone.test.mjs", 'import { describe } from "node:test"; describe("empty suite", () => {});');
  group.file("z-independent.standalone.test.mjs", 'import { test } from "node:test"; import assert from "node:assert/strict"; test("independent real checksum", () => assert.equal(6 * 7, 42));');
  const { status, output } = group.run();
  assert.equal(status, 1, output);
  assert.match(output, /INCOMPLETE .*a-early\.standalone\.test\.mjs/);
  assert.match(output, /SKIPPED .*b-skip\.standalone\.test\.mjs/);
  assert.match(output, /INCOMPLETE .*c-empty\.standalone\.test\.mjs/);
  assert.match(output, /PASS .*z-independent\.standalone\.test\.mjs/);
});

test("legacy completion belongs to the selected file and requires its actual terminal", context => {
  const group = fixture(context);
  const start = `import { create_test_event_emitter } from ${JSON.stringify(emitter)};
const cases = create_test_event_emitter("legacy result", ["actual"], import.meta.url);
cases.case_begin("actual", "completed legacy operation");
cases.case_end("actual", "pass");`;
  group.file("foreign-result.mjs", start + 'cases.terminal("pass");');
  group.file("a-wrong-owner.standalone.test.mjs", 'await import("./foreign-result.mjs");');
  group.file("b-no-terminal.standalone.test.mjs", start);
  group.file("z-legacy.standalone.test.mjs", start + 'cases.terminal("pass");');
  const { status, output } = group.run();
  assert.equal(status, 1, output);
  assert.match(output, /INCOMPLETE .*a-wrong-owner\.standalone\.test\.mjs/);
  assert.doesNotMatch(output, /PASS .*b-no-terminal\.standalone\.test\.mjs/);
  assert.match(output, /PASS .*z-legacy\.standalone\.test\.mjs/);
  assert.match(output, /completed legacy operation/);
});

test("only a selected file's native leaf or legacy terminal can qualify", context => {
  const group = fixture(context);
  group.file("foreign-native.mjs", 'import { test } from "node:test"; test("foreign native case", () => {});');
  group.file("a-import-only.standalone.test.mjs", 'await import("./foreign-native.mjs");');
  group.file("b-foreign-leaf.standalone.test.mjs", `import { test } from "node:test";
test("local parent", async t => {
  const foreign = await import("./foreign-leaf.mjs");
  await foreign.run(t);
});
`);
  group.file("foreign-leaf.mjs", 'export const run = t => t.test("foreign leaf", () => {});');
  group.file("z-own-leaf.standalone.test.mjs", `import assert from "node:assert/strict";
import { test } from "node:test";
test("local parent", async t => {
  await t.test("selected local leaf", () => assert.equal(6 * 7, 42));
});
`);
  const { status, output } = group.run();
  assert.equal(status, 1, output);
  assert.match(output, /INCOMPLETE .*a-import-only\.standalone\.test\.mjs/);
  assert.match(output, /INCOMPLETE .*b-foreign-leaf\.standalone\.test\.mjs/);
  assert.match(output, /PASS .*z-own-leaf\.standalone\.test\.mjs/);
});

test("a subprocess's native output does not complete the selected file", context => {
  const group = fixture(context);
  group.file("foreign-native.mjs", 'import { test } from "node:test"; await test("foreign native case", () => {});');
  group.file("wrong-child.standalone.test.mjs", `import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const child = spawnSync(process.execPath, ["tests/foreign-native.mjs"], { stdio: "inherit" });
assert.equal(child.status, 0);
`);
  const { status, output } = group.run();
  assert.equal(status, 1, output);
  assert.match(output, /foreign native case/);
  assert.match(output, /INCOMPLETE .*wrong-child\.standalone\.test\.mjs/);
});

test("stage coordinator requires its direct producer's positive native result", async context => {
  const group = fixture(context);
  group.file("valid.standalone.test.mjs", 'import { test } from "node:test"; import assert from "node:assert/strict"; test("real operation", () => assert.equal(3, 3));');
  const { exitStatus, report } = await runStages({ root: group.cwd, mode: "check", collectAll: true,
    identity: { fixture: true }, configuration: {}, captureOutput: true, stages: [
      { name: "missing-result", executable: process.execPath, args: ["-e", "process.exit(0)"], nativeTests: true, environment },
      { name: "actual-result", executable: process.execPath, args: ["scripts/run-node-tests.mjs", "standalone"], nativeTests: true, environment },
    ] });
  assert.equal(exitStatus, 1);
  assert.equal(report.stages[1].completion.status, "incomplete");
  assert.deepEqual(report.stages[2].completion, { status: "passed", witness: "node-test-summary", files: 1 });
});

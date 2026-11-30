import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { test } from "node:test";
import { validationJob } from "../scripts/validation-job.mjs";
import { completedSchedule, prepareCommit, promotionEligibility } from "../scripts/certify.mjs";
import { requiredPhases } from "../scripts/validation.mjs";

const scripts = new URL("../scripts/", import.meta.url);
const emitter = new URL("./test-events.mjs", import.meta.url).href;
const environment = { ...process.env };
// These fixtures exercise a separate native runner process.
delete environment.NODE_TEST_CONTEXT;

function fixture(context) {
  const cwd = mkdtempSync(resolve(tmpdir(), "hson-node-completion-"));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const directory of ["scripts", "tests"]) mkdirSync(resolve(cwd, directory));
  for (const file of ["run-node-tests.mjs", "native-legacy-cases.mjs"]) {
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
  group.file("wrong-child.standalone.test.mjs", `import { spawn, spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const child = spawnSync(process.execPath, ["tests/foreign-native.mjs"], { stdio: "inherit" });
assert.equal(child.status, 0);
`);
  const { status, output } = group.run();
  assert.equal(status, 1, output);
  assert.match(output, /foreign native case/);
  assert.match(output, /INCOMPLETE .*wrong-child\.standalone\.test\.mjs/);
});

test("the job requires a direct native result and lets independent work continue", async context => {
  const group = fixture(context);
  group.file("valid.standalone.test.mjs", 'import { test } from "node:test"; import assert from "node:assert/strict"; test("real operation", () => assert.equal(3, 3));');
  const job = validationJob({ root: group.cwd, environment: () => environment, log: "ignore", print() {} });
  context.after(() => job.close());
  const npm = await job.run("failed install", process.execPath, ["-e", "process.exitCode = 7"]);
  assert.equal(npm.status, "failed");
  const missingHost = { name: "browser", status: "unavailable", reason: "fixture browser unavailable" };
  const blocked = await job.run("dependent", process.execPath, ["-e", "process.exitCode = 9"], { needs: [npm, missingHost] });
  assert.deepEqual(blocked, { name: "dependent", status: "blocked", reason: "failed install" });
  const unavailable = await job.run("ready browser", process.execPath, ["-e", "process.exitCode = 9"], { needs: [missingHost] });
  assert.deepEqual(unavailable, { name: "ready browser", status: "unavailable", reason: "fixture browser unavailable" });
  const missing = await job.run("missing result", process.execPath, ["-e", "process.exit(0)"], { native: true });
  assert.equal(missing.status, "incomplete");
  const slow = await job.run("timed host", process.execPath, ["-e", "setInterval(() => {}, 1000)"], { timeout: 100 });
  assert.equal(slow.status, "incomplete");
  assert.equal(slow.reason, "Command timed out");
  const ready = await job.run("actual result", process.execPath, ["scripts/run-node-tests.mjs", "standalone"], { native: true });
  assert.equal(ready.status, "passed");
  assert.deepEqual(ready.completion, { status: "passed", files: 1, passed: 1 });
  const missingArtifact = await job.run("missing artifact", process.execPath, ["-e", ""], { outputs: ["never-built"] });
  assert.equal(missingArtifact.status, "failed");
  assert.equal(job.exitCode, 1);
});

test("fixed Git checkout verifies real focused receipts and refuses replaced objects or promotion", async context => {
  const root = mkdtempSync(resolve(tmpdir(), "hson-exact-control-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const repository = resolve(root, "repository"), checkout = resolve(root, "checked");
  mkdirSync(repository);
  const git = cwd => (...args) => {
    const result = spawnSync("git", [
      "-c", "user.email=validation@example.invalid", "-c", "user.name=Validation",
      "-c", "commit.gpgSign=false", "-c", "core.hooksPath=/dev/null", ...args,
    ], { cwd, encoding: "utf8", env: Object.fromEntries(Object.entries(environment).filter(([key]) => !key.startsWith("GIT_"))) });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const author = git(repository);
  author("init", "--quiet");
  const file = resolve(repository, "evidence.txt");
  writeFileSync(resolve(repository, ".gitattributes"), "evidence.txt export-ignore text eol=crlf\n");
  writeFileSync(file, "committed\n");
  for (const directory of ["scripts", "tests/entrypoints"]) mkdirSync(resolve(repository, directory), { recursive: true });
  for (const filename of ["run-node-tests.mjs", "native-legacy-cases.mjs", "validation.mjs"]) {
    copyFileSync(new URL(filename, scripts), resolve(repository, "scripts", filename));
  }
  writeFileSync(resolve(repository, "tests/entrypoints/tsconfig.control.json"), "{}");
  const editor = "editors/vscode-hson";
  for (const directory of ["scripts", "tests"]) mkdirSync(resolve(repository, editor, directory), { recursive: true });
  const editorBuild = editor + "/scripts/build-tests.mjs";
  copyFileSync(new URL("../" + editorBuild, scripts), resolve(repository, editorBuild));
  for (const filename of ["tests/a.standalone.test.mjs", "tests/b.standalone.test.mjs",
      "tests/a.test.mjs", "tests/b.test.mjs", editor + "/tests/a.test.mjs", editor + "/tests/b.test.mjs"]) {
    writeFileSync(resolve(repository, filename), `import { test } from "node:test";
import assert from "node:assert/strict";
test(${JSON.stringify(filename)}, () => assert.equal(6 * 7, 42));`);
  }
  writeFileSync(resolve(repository, "tests/native.mjs"), `import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
test("committed evidence receipt", () => assert.equal(readFileSync("evidence.txt", "utf8"), "committed\\n"));`);
  author("add", "--", ".");
  author("commit", "--quiet", "-m", "initial fixture");
  const commit = author("rev-parse", "HEAD");
  author("branch", "promotion", commit);
  writeFileSync(file, "working-tree edit\n");
  const source = prepareCommit(repository, commit, checkout);
  assert.equal(readFileSync(resolve(checkout, "evidence.txt"), "utf8"), "committed\n");
  const job = validationJob({ root: checkout, environment: () => environment, assertSource: source.verify, log: "ignore", print() {} });
  context.after(() => job.close());
  const required = [{ name: "check committed bytes" }, { name: "selected Node file", native: true, files: 1 }];
  await job.run(required[0].name, process.execPath, ["-e",
    'require("node:assert/strict").equal(require("node:fs").readFileSync("evidence.txt","utf8"),"committed\\n")']);
  await job.run(required[1].name, process.execPath,
    ["scripts/run-node-tests.mjs", "--host-file", "javascript", "tests/native.mjs"], { native: true });
  assert.equal(job.exitCode, 0);
  assert.equal(completedSchedule(required, job.steps), true);
  const [plain, native] = job.steps;
  for (const steps of [undefined, [], [plain], [native, plain], [plain, { ...native, name: "different" }],
      [plain, { ...native, completion: undefined }], [plain, { ...native, completion: { status: "passed", files: 1, passed: 0 } }],
      [plain, { ...native, completion: { status: "passed", files: 2, passed: 2 } }]]) {
    assert.equal(completedSchedule(required, steps), false);
  }
  const full = await requiredPhases({ root: checkout });
  assert.ok(full.length > required.length && full.some(phase => phase.native));
  assert.equal(completedSchedule(full, job.steps), false);
  const trackedPaths = author("ls-tree", "-r", "--name-only", commit).split("\n");
  assert.deepEqual(await requiredPhases({ root: repository, trackedPaths }), full);
  const selected = name => full.find(phase => phase.name === name);
  assert.equal(selected("node:source").files, 2);
  const focused = ["node:standalone", "editor grammar and local packaging authority", "build",
    "pack:validation", "vscode:package:built"].map(selected);
  assert.deepEqual(focused.slice(0, 2).map(phase => phase.files), [2, 2]);
  await job.run(focused[0].name, process.execPath, ["scripts/run-node-tests.mjs", "standalone"], { native: true });
  await job.run(focused[1].name, process.execPath, ["scripts/run-node-tests.mjs", "--editor", "standalone"], { native: true });
  for (const { name, outputs } of focused.slice(2)) {
    await job.run(name, process.execPath, ["-e",
      'const fs = require("node:fs"), { dirname } = require("node:path"); for (const file of process.argv.slice(1)) { fs.mkdirSync(dirname(file), { recursive: true }); fs.writeFileSync(file, file); }',
      ...outputs], { outputs });
  }
  const receipts = job.steps.slice(required.length);
  assert.equal(completedSchedule(focused, receipts), true);
  const rejectReceipt = (index, patch) => assert.equal(completedSchedule(focused,
    receipts.map((row, current) => current === index ? { ...row, ...patch } : row)), false);
  for (const index of [0, 1]) rejectReceipt(index, { completion: { status: "passed", files: 1, passed: 1 } });
  for (const index of [2, 3, 4]) {
    const [first, ...rest] = receipts[index].artifacts;
    assert.equal(first.bytes, Buffer.byteLength(first.path));
    rejectReceipt(index, { artifacts: undefined });
    rejectReceipt(index, { artifacts: [{ ...first, path: "wrong-output" }, ...rest] });
    rejectReceipt(index, { artifacts: [{ ...first, bytes: 0 }, ...rest] });
    if (index > 2) {
      assert.equal(first.sha256, createHash("sha256").update(first.path).digest("hex"));
      rejectReceipt(index, { artifacts: [{ ...first, sha256: undefined }, ...rest] });
      rejectReceipt(index, { artifacts: [{ ...first, sha256: "not-a-sha256" }, ...rest] });
    }
  }

  author("add", "--", "evidence.txt");
  author("commit", "--quiet", "-m", "move promotion");
  const replacement = author("rev-parse", "HEAD");
  const inspected = git(checkout);
  writeFileSync(resolve(checkout, "evidence.txt"), "working-tree edit\n");
  inspected("replace", commit, replacement);
  inspected("diff", "--quiet", commit, "--"); // Ordinary Git reports the replaced tree clean.
  assert.throws(source.verify, /Git failed|Certification checkout/);
  rmSync(checkout, { recursive: true });

  const report = { scope: "focused", status: "passed", checked: true, checkoutRemoved: true, exitCode: 0,
    commit, tree: source.tree, endedAt: new Date().toISOString(), steps: job.steps };
  const target = { cwd: repository, target: "promotion" };
  assert.equal(await promotionEligibility(report, target), false);
  const incomplete = full.map(({ name, native }) => ({ name, status: "passed", exitCode: 0, signal: null,
    completion: native ? { status: "passed", files: 1, passed: 1 } : undefined }));
  assert.equal(await promotionEligibility({ ...report, scope: "full", steps: [plain] }, target), false);
  assert.equal(await promotionEligibility({ ...report, scope: "full", steps: incomplete }, target), false);
  assert.equal(await promotionEligibility({ ...report, scope: "full", tree: "wrong" }, target), false);
  author("branch", "-f", "promotion", replacement);
  assert.equal(await promotionEligibility({ ...report, scope: "full" }, target), false);
});

test("interruption reaps the active validation process and prevents terminal success", { timeout: 12_000 }, async context => {
  const group = fixture(context);
  const helper = new URL("validation-job.mjs", scripts).href;
  const source = `import { validationJob } from ${JSON.stringify(helper)};
const job = validationJob({ root: process.cwd(), environment: () => process.env });
const result = await job.run("running", process.execPath, ["-e",
  "console.log('OWNED_CHILD_READY'); setInterval(() => {}, 1000)"]);
await job.run("later", process.execPath, ["-e", "throw Error('unexpected launch')"]);
console.log(JSON.stringify({ exitCode: job.exitCode, result, later: job.steps[1] }));
process.exitCode = job.exitCode;
job.close();`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", source],
    { cwd: group.cwd, env: environment, stdio: ["ignore", "pipe", "pipe"] });
  context.after(() => child.kill("SIGTERM"));
  let stdout = "", stderr = "", sent = false;
  child.stdout.on("data", chunk => {
    stdout += chunk;
    if (!sent && stdout.split("\n").includes("OWNED_CHILD_READY")) {
      sent = true;
      child.kill("SIGTERM");
    }
  });
  child.stderr.on("data", chunk => { stderr += chunk; });
  const code = await new Promise((done, reject) => { child.once("close", done); child.once("error", reject); });
  assert.equal(code, 143, stderr + stdout);
  const receipt = JSON.parse(stdout.trim().split("\n").at(-1));
  assert.equal(receipt.result.status, "interrupted");
  assert.equal(receipt.later.status, "interrupted");
  assert.throws(() => process.kill(receipt.result.processId, 0), { code: "ESRCH" });
});

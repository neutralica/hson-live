import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { test } from "node:test";
import { runChild } from "../scripts/validation-job.mjs";
import { certify, promotionEligibility, withPromotionEligibility } from "../scripts/certify.mjs";
import { prepareCommit } from "../scripts/validation-certification.mjs";
import { integrationPlan } from "../scripts/validation.mjs";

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

test("process supervision distinguishes absent IPC, positive completion and interruption", { timeout: 12_000 }, async context => {
  const group = fixture(context);
  const options = { cwd: group.cwd, env: environment, log: "ignore", native: true, supervise() {} };
  const run = (source, overrides) => runChild(process.execPath, ["-e", source], { ...options, ...overrides });
  const absent = await run("process.exit(0)");
  assert.equal(absent.code, 0);
  assert.deepEqual(absent.messages, []);
  const positive = await run('process.send({ witness: "child" });');
  assert.equal(positive.code, 0);
  assert.deepEqual(positive.messages, [{ witness: "child" }]);
  const slow = await run("setInterval(() => {}, 1000);", { timeout: 100 });
  assert.equal(slow.timedOut, true);
  assert.equal(slow.signal, "SIGTERM");
  assert.equal(slow.cleanupError, undefined);
  assert.throws(() => process.kill(slow.processId, 0), { code: "ESRCH" });
});

test("Darwin supervisor requires group absence after a denied post-exit probe", { timeout: 8000 }, async context => {
  if (process.platform !== "darwin") return;
  const group = fixture(context);
  const kill = process.kill;
  for (const confirmAbsence of [true, false]) {
    let pid, probes = 0;
    const mock = context.mock.method(process, "kill", (target, signal) => {
      if (target !== -pid) return kill(target, signal);
      assert.equal(signal, 0, "A group with uncertain post-exit custody must not receive a signal");
      probes++;
      if (probes === 1) throw Object.assign(Error("kill EPERM"), { code: "EPERM" });
      if (probes > 2 && confirmAbsence) return kill(target, signal);
      return true;
    });
    try {
      const result = await runChild(process.execPath, ["-e", ""], {
        cwd: group.cwd, env: environment, log: "ignore", timeout: 3000, supervise() {},
        onSpawn: value => { pid = value; },
      });
      assert.equal(result.code, 0);
      assert.equal(result.leftover, false);
      if (confirmAbsence) assert.equal(result.cleanupError, undefined);
      else assert.match(result.cleanupError, /absence unverified.*kill EPERM/);
      assert.ok(probes > 2);
      assert.throws(() => kill(-pid, 0), { code: "ESRCH" });
    } finally {
      mock.mock.restore();
    }
  }
});

test("workbench drain distinguishes natural group exit from forced cleanup", { timeout: 8_000 }, async () => {
  if (process.platform === "win32") return;
  for (const [exitDrainMs, stubborn, leftover] of [[0, false, true], [750, false, false], [750, true, true]]) {
    const leaf = `
      ${stubborn ? 'process.on("SIGTERM", () => {});' : ''}
      setTimeout(() => {}, ${stubborn ? 3000 : 300});
      process.send("ready", () => process.disconnect());
    `;
    const leader = `
      const { fork } = require("node:child_process");
      const child = fork("./tests/leaf.cjs", [], { stdio: ["ignore", "ignore", "ignore", "ipc"] });
      child.once("message", () => process.exit(0));
    `;
    const root = mkdtempSync(resolve(tmpdir(), "hson-workbench-drain-"));
    try {
      mkdirSync(resolve(root, "tests"));
      writeFileSync(resolve(root, "tests/leaf.cjs"), leaf);
      const result = await runChild(process.execPath, ["-e", leader], {
        cwd: root, env: environment, log: "ignore", timeout: 4000, supervise() {}, exitDrainMs,
      });
      assert.equal(result.code, 0);
      assert.equal(result.signal, null);
      assert.equal(result.leftover, leftover);
      assert.equal(result.cleanupError, undefined);
      assert.throws(() => process.kill(-result.processId, 0), { code: "ESRCH" });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

function gitFixture(context) {
  const root = mkdtempSync(resolve(tmpdir(), "hson-exact-control-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  const repository = resolve(root, "repository");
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
  mkdirSync(resolve(repository, "scripts"));
  for (const file of ["certify.mjs", "validation.mjs", "validation-job.mjs", "validation-certification.mjs", "operation-lock.mjs"]) {
    copyFileSync(new URL(file, scripts), resolve(repository, "scripts", file));
  }
  const file = resolve(repository, "evidence.txt");
  writeFileSync(resolve(repository, ".gitattributes"), "evidence.txt export-ignore text eol=crlf\n");
  writeFileSync(resolve(repository, "scripts/check-extended.mjs"), "export function checkExtended() { return true; }\n");
  writeFileSync(file, "committed\n");
  author("add", "--", ".");
  author("commit", "--quiet", "-m", "initial fixture");
  const commit = author("rev-parse", "HEAD");
  author("branch", "promotion", commit);
  return { root, repository, author, git, file, commit, tree: author("rev-parse", commit + "^{tree}") };
}

test("exact checkout uses committed bytes and rejects Git replacement tricks", context => {
  const { root, repository, author, git, file, commit, tree } = gitFixture(context);
  writeFileSync(file, "working-tree edit\n");
  const checkout = resolve(root, "checked");
  const source = prepareCommit(repository, commit, checkout);
  assert.equal(source.tree, tree);
  assert.equal(readFileSync(resolve(checkout, "evidence.txt"), "utf8"), "committed\n");
  author("add", "--", "evidence.txt");
  author("commit", "--quiet", "-m", "different fixture");
  const inspected = git(checkout);
  writeFileSync(resolve(checkout, "evidence.txt"), "working-tree edit\n");
  inspected("replace", commit, author("rev-parse", "HEAD"));
  inspected("diff", "--quiet", commit, "--"); // Git with replacements sees a clean checkout.
  assert.throws(source.verify, /Tracked files in the certification checkout changed/);
});

test("promotion uses only the latest complete exact result under the attempt lock", async context => {
  const { repository, author, file, commit, tree } = gitFixture(context);
  const directory = resolve(repository, ".git/integration-reports", commit);
  const npmExecutable = "/fixture/npm";
  const report = { scope: "hson-integration-v1", run: "attempt-good", commit, tree,
    status: "passed", checked: true, checkoutRemoved: true, endedAt: "2026-12-09T01:00:00Z",
    offline: false, tools: { npmExecutable }, groups: integrationPlan(npmExecutable).map(([name, tasks]) => ({
      name, results: tasks.map(([name, command, requirement]) => ({ name, command, status: "passed", cleaned: true,
        exit: 0, signal: null, ...(requirement && { completion: { witness: name, pid: 100 } }) })),
    })) };
  const write = (receipt, latest = true) => {
    const attempt = resolve(directory, receipt.run);
    mkdirSync(attempt, { recursive: true });
    writeFileSync(resolve(attempt, "receipt.json"), JSON.stringify(receipt));
    if (latest) writeFileSync(resolve(directory, "latest"), receipt.run + "\n");
  };
  const options = { cwd: repository };
  const eligible = reviewed => promotionEligibility("promotion", reviewed ?? commit, options);
  const cli = (reviewed = commit, env = environment) => spawnSync(process.execPath,
    ["scripts/certify.mjs", "--verify-promotion", "promotion", reviewed], { cwd: repository, env, encoding: "utf8" });
  const refused = (reason, result = cli()) => {
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.ok(result.stderr.includes(`[${reason}]`), result.stderr);
  };
  refused("missing receipt");
  for (const [reason, alter] of [
    ["unsupported receipt", r => { r.format = 2; }],
    ["incorrect certification scope", r => { r.scope = "other"; }],
    ["receipt commit mismatch", r => { r.commit = tree; }],
    ["receipt tree mismatch", r => { r.tree = commit; }],
    ["incomplete checkout cleanup", r => { r.checkoutRemoved = false; }],
    ["incomplete certification", r => { r.checked = false; }],
    ["incomplete certification", r => { r.groups.shift(); }],
    ["missing completion evidence", r => { r.groups[3].results[0].completion = undefined; }],
    ["failed certification", r => { r.groups[3].results[0].signal = "SIGTERM"; }],
    ["incomplete process cleanup", r => { r.groups[3].results[0].cleaned = false; }],
    ["environment or invocation failure", r => {
      r.status = "failed";
      r.failure = { code: "environment or invocation failure", detail: "Unable to invoke fixture tool" };
    }],
  ]) {
    const receipt = structuredClone(report);
    alter(receipt);
    write(receipt);
    refused(reason);
  }
  write(report);
  const receiptPath = resolve(directory, report.run, "receipt.json");
  writeFileSync(receiptPath, "{");
  refused("malformed receipt");
  rmSync(receiptPath);
  refused("missing receipt");
  write(report);
  const refs = author("show-ref");
  const positive = cli();
  assert.equal(positive.status, 0, positive.stderr);
  assert.match(positive.stdout, /Eligible for promotion: .*hson-integration-v1, attempt-good/);
  assert.equal(author("show-ref"), refs);
  assert.equal(await eligible(), true);
  refused("reviewed commit mismatch", cli(tree));
  refused("environment or invocation failure", cli(commit, { ...environment, PATH: "" }));
  const active = resolve(directory, "active");
  await withPromotionEligibility("promotion", commit, async evidence => {
    assert.equal(evidence.commit, commit);
    assert.equal(await eligible(), false, "concurrent reader cannot enter the held eligibility lock");
  }, options);
  mkdirSync(active);
  refused("uncertain lock ownership");
  rmSync(active, { recursive: true });
  write({ ...report, run: "attempt-later", status: "failed" });
  refused("failed certification");
  assert.ok(readFileSync(receiptPath));
  write(report);
  const blockedPointer = resolve(directory, "latest.tmp");
  mkdirSync(blockedPointer);
  await assert.rejects(certify(commit, { cwd: repository }));
  assert.equal(await eligible(), false, "failure to initialize an attempt supersedes the old pass");
  assert.throws(() => readFileSync(resolve(directory, "latest")), { code: "ENOENT" });
  rmSync(blockedPointer, { recursive: true });
  write(report);
  writeFileSync(file, "new target bytes\n");
  author("add", "--", "evidence.txt");
  author("commit", "--quiet", "-m", "move target");
  author("branch", "-f", "promotion", author("rev-parse", "HEAD"));
  assert.equal(await eligible(), false);
});

test("promotion inherits only a valid ancestor receipt across documentation and records", async context => {
  const { repository, author } = gitFixture(context);
  const reports = resolve(repository, ".git/integration-reports");
  mkdirSync(resolve(repository, "docs"), { recursive: true });
  mkdirSync(resolve(repository, "project-records"), { recursive: true });
  const npmExecutable = "/fixture/npm";
  const certifyAncestor = commit => {
    const directory = resolve(reports, commit), run = "attempt-ancestor";
    mkdirSync(resolve(directory, run), { recursive: true });
    writeFileSync(resolve(directory, "latest"), run + "\n");
    writeFileSync(resolve(directory, run, "receipt.json"), JSON.stringify({
      scope: "hson-integration-v1", run, status: "passed", commit,
      tree: author("rev-parse", commit + "^{tree}"), checked: true, checkoutRemoved: true,
      endedAt: "2026-12-09T01:00:00Z", offline: false, tools: { npmExecutable },
      groups: integrationPlan(npmExecutable).map(([name, tasks]) => ({ name, results: tasks.map(([name, command, requirement]) => ({
        name, command, status: "passed", cleaned: true, exit: 0, signal: null,
        ...(requirement && { completion: { witness: name, pid: 100 } }),
      })) })),
    }));
  };
  const eligible = reviewed => promotionEligibility(reviewed, reviewed, { cwd: repository });
  const base = author("rev-parse", "HEAD");
  certifyAncestor(base);
  writeFileSync(resolve(repository, "docs/notes.md"), "first docs successor\n");
  author("add", "--", "docs/notes.md"); author("commit", "--quiet", "-m", "docs one");
  const first = author("rev-parse", "HEAD");
  writeFileSync(resolve(repository, "project-records/record.md"), "records successor\n");
  author("add", "--", "project-records/record.md"); author("commit", "--quiet", "-m", "records one");
  const second = author("rev-parse", "HEAD");
  writeFileSync(resolve(repository, "docs/notes.md"), "second docs successor\n");
  author("add", "--", "docs/notes.md"); author("commit", "--quiet", "-m", "docs two");
  const third = author("rev-parse", "HEAD");
  assert.equal(await eligible(first), true);
  assert.equal(await eligible(second), true);
  assert.equal(await eligible(third), true);

  writeFileSync(resolve(repository, "evidence.txt"), "qualification input changed\n");
  author("add", "--", "evidence.txt"); author("commit", "--quiet", "-m", "change qualification input");
  const changed = author("rev-parse", "HEAD");
  assert.equal(await eligible(changed), false);

  writeFileSync(resolve(repository, "package.json"), "{}\n");
  author("add", "--", "package.json"); author("commit", "--quiet", "-m", "change qualification configuration");
  assert.equal(await eligible(author("rev-parse", "HEAD")), false);

  author("checkout", "--quiet", "-b", "changed-machinery", base);
  writeFileSync(resolve(repository, "scripts/check-extended.mjs"), "export function checkExtended() { return false; }\n");
  author("add", "--", "scripts/check-extended.mjs"); author("commit", "--quiet", "-m", "change qualification machinery");
  assert.equal(await eligible(author("rev-parse", "HEAD")), false);

  author("checkout", "--quiet", "-b", "invalid-evidence", base);
  mkdirSync(resolve(repository, "docs"), { recursive: true });
  writeFileSync(resolve(repository, "docs/invalid.md"), "invalid receipt successor\n");
  author("add", "--", "docs/invalid.md"); author("commit", "--quiet", "-m", "invalid evidence successor");
  const invalidEvidence = author("rev-parse", "HEAD");
  writeFileSync(resolve(reports, base, "attempt-ancestor", "receipt.json"), "{}");
  assert.equal(await eligible(invalidEvidence), false);
});

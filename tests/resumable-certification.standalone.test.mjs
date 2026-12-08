import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const fixtureSchedule = `
import { readFileSync } from "node:fs";
export async function validate({ job, control = JSON.parse(readFileSync(process.env.HSON_TEST_CERT_CONTROL, "utf8")) }) {
  const run = (name, args, options) => job.run(name, process.execPath, ["-e", ...args], options);
  const write = source => ['require("node:fs").writeFileSync(process.argv[1], process.argv[2])', source];
  const setup = await run("install", [
    'require("node:fs").mkdirSync("deps"); require("node:fs").writeFileSync("deps/lib", process.argv[1])',
    control.dependency ?? "locked",
  ]);
  const packed = await run("pack", [...write("package.tgz"), "same"], { outputs: ["package.tgz"] });
  const vsix = await run("package VSIX", [...write("editor.vsix"), control.vsix], { outputs: ["editor.vsix"] });
  await run("archive availability control", [control.remove ? 'require("node:fs").unlinkSync("package.tgz")' : '']);
  await run("compiler", ['process.exit(0)'], { needs: [setup], retain: ["deps"] });
  const reader = 'const bytes = require("node:fs").readFileSync(process.argv[1], "utf8"); if (bytes === "fail") process.exit(2); process.send({ status: "passed", files: 1, passed: 1 });';
  await run("packed reader", [reader, "package.tgz"], { needs: [packed, setup], retain: ["deps"], native: true });
  await run("VSIX reader", [reader, "editor.vsix"], { needs: [vsix, setup], retain: ["deps"], native: true });
  await run("native completion", [control.gate ? 'process.send({status:"passed",files:1,passed:1})'
    : 'process.send({status:"skipped",files:1,passed:0}); process.exitCode = 1'], { native: true });
  return {};
}

export async function requiredPhases() {
  const phases = [];
  await validate({ control: {}, job: { async run(name, command, args, { needs = [], retain, outputs = [], native } = {}) {
    phases.push({ name, needs: needs.map(need => need.name), retain, outputs, native, files: native ? 1 : undefined });
    return { name };
  } } });
  return phases;
}
`;

test("bounded exact continuation and the actual promotion verifier enforce receipt lineage and archive inputs",
  { timeout: 90_000 }, async context => {
    const root = realpathSync(mkdtempSync(resolve(tmpdir(), "hson-continuation-control-")));
    context.after(() => rmSync(root, { recursive: true, force: true }));
    const repo = resolve(root, "repository");
    mkdirSync(repo);
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      !key.startsWith("GIT_") && !/^(?:https?_proxy|all_proxy|no_proxy|SSL_CERT_FILE|SSL_CERT_DIR)$/i.test(key)));
    const fixtureControl = resolve(root, "control.json");
    env.HSON_TEST_CERT_CONTROL = fixtureControl;
    const git = (...args) => {
      const result = spawnSync("git", ["-c", "user.email=validation@example.invalid", "-c", "user.name=Validation",
        "-c", "commit.gpgSign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: repo, env, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    const script = resolve(repo, "scripts/certify.mjs");
    for (const path of ["scripts/certify.mjs", "scripts/validation-job.mjs", "scripts/validation-evidence.mjs",
      "scripts/validation-certification.mjs", "scripts/run-node-tests.mjs", "editors/vscode-hson/scripts/build-tests.mjs"]) {
      const dest = resolve(repo, path);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(new URL("../" + path, import.meta.url), dest);
    }
    writeFileSync(resolve(repo, "scripts/validation.mjs"), fixtureSchedule);
    git("init", "--quiet");
    git("add", ".");
    git("commit", "--quiet", "-m", "fixture");
    const commit = git("rev-parse", "HEAD");
    const tree = git("rev-parse", "HEAD^{tree}");
    git("commit", "--quiet", "--allow-empty", "-m", "same tree, different commit");
    const otherCommit = git("rev-parse", "HEAD");
    const reports = resolve(repo, ".git/validation-reports");
    const latest = resolve(reports, ".latest-" + commit);
    const receipt = id => resolve(reports, id, "certification.json");
    const read = id => JSON.parse(readFileSync(receipt(id), "utf8"));
    const write = report => writeFileSync(receipt(report.run), JSON.stringify(report));
    const { promotionEligibility } = await import(pathToFileURL(script));
    const promote = (report, target = commit) => promotionEligibility(report, { cwd: repo, target });
    const launch = (parent, target = commit) =>
      spawnSync(process.execPath, [script, target, ...(parent ? ["--resume", parent] : [])],
        { cwd: repo, env, encoding: "utf8", timeout: 15_000 });
    function run(options, parent, exitCode) {
      writeFileSync(fixtureControl, JSON.stringify({ vsix: "same", ...options }));
      const result = launch(parent);
      assert.ifError(result.error);
      assert.equal(result.status, exitCode, result.stderr || result.stdout);
      const report = read(readFileSync(latest, "utf8").trim());
      assert.equal(report.commit, commit);
      assert.equal(report.tree, tree);
      assert.equal(report.continues, parent);
      assert.equal(report.checkoutRemoved, true);
      assert.equal(existsSync(report.checkout), false);
      return report;
    }
    const step = (report, name) => report.steps.find(row => row.name === name);

    const first = run({}, undefined, 1);
    assert.equal(step(first, "native completion").status, "skipped");
    assert.equal(await promote(first), false);
    const wrong = launch(first.run, otherCommit);
    assert.equal(wrong.status, 1);
    assert.match(wrong.stderr, /candidate identity/);
    write({ ...first, tree: "wrong" });
    assert.match(launch(first.run).stderr, /candidate identity/);
    write({ ...first, status: "running" });
    assert.match(launch(first.run).stderr, /incomplete or otherwise ineligible/);
    write({ ...first, steps: first.steps.slice(0, -1) });
    assert.match(launch(first.run).stderr, /incomplete or otherwise ineligible/);
    write({ ...first, compromised: "owned processes remain" });
    assert.match(launch(first.run).stderr, /incomplete or otherwise ineligible/);
    write(first);

    const second = run({}, first.run, 1);
    assert.deepEqual(second.steps.filter(row => row.execution === "retained").map(row => [row.name, row.retainedFrom]),
      [["compiler", first.run], ["packed reader", first.run], ["VSIX reader", first.run]]);
    assert.equal(step(second, "pack").execution, "executed");
    assert.equal(step(second, "package VSIX").execution, "executed");

    const third = run({ vsix: "fail" }, second.run, 1);
    assert.equal(step(third, "packed reader").retainedFrom, first.run);
    const previousArchive = step(second, "package VSIX").artifacts[0];
    const changed = step(third, "package VSIX").artifacts[0];
    assert.equal(changed.bytes, previousArchive.bytes);
    assert.notEqual(changed.sha256, previousArchive.sha256);
    assert.equal(step(third, "VSIX reader").execution, "executed");
    assert.equal(step(third, "VSIX reader").status, "failed");
    assert.match(launch(second.run).stderr, /latest certification attempt/);
    assert.equal(await promote(third), false);

    const fourth = run({ remove: true, gate: true }, third.run, 1);
    assert.equal(step(fourth, "pack").status, "passed");
    assert.equal(step(fourth, "packed reader").status, "blocked");
    assert.match(step(fourth, "packed reader").reason, /Missing prepared output/);
    assert.equal(step(fourth, "VSIX reader").execution, "executed");
    assert.equal(step(fourth, "VSIX reader").status, "passed");
    assert.equal(await promote(fourth), false);

    const fifth = run({ gate: true }, fourth.run, 0);
    assert.equal(step(fifth, "packed reader").execution, "executed");
    assert.equal(step(fifth, "VSIX reader").retainedFrom, fourth.run);
    assert.equal(step(fifth, "compiler").retainedFrom, first.run);
    assert.equal(await promote(fifth), true);
    assert.equal(await promote(fifth, otherCommit), false);
    write({ ...fourth, status: "running" });
    assert.equal(await promote(fifth), false);
    write(fourth);
    const broken = { ...fifth, steps: fifth.steps.map(row => row.name === "VSIX reader"
      ? { ...row, retainedFrom: first.run } : row) };
    write(broken);
    assert.equal(await promote(broken), false);
    write(fifth);

    const laterFailure = run({}, undefined, 1);
    assert.equal(await promote(fifth), false);
    assert.match(launch(fifth.run).stderr, /latest certification attempt/);
    const full = run({ gate: true }, undefined, 0);
    assert.equal(full.steps.filter(row => row.execution === "executed").length, full.steps.length);
    assert.equal(await promote(full), true);
    assert.equal(await promote(laterFailure), false);

    const changedDependency = run({ gate: true, dependency: "newlib" }, full.run, 0);
    assert.deepEqual(step(changedDependency, "pack").artifacts, step(full, "pack").artifacts);
    assert.equal(step(changedDependency, "packed reader").execution, "executed");
    assert.notEqual(step(changedDependency, "packed reader").inputs, step(full, "packed reader").inputs);
    assert.equal(await promote(changedDependency), true);

    env.HTTPS_PROXY = "http://127.0.0.1:1";
    const newConditions = run({ gate: true, dependency: "newlib" }, changedDependency.run, 0);
    assert.equal(newConditions.steps.every(row => row.execution === "executed" && row.inputs === undefined), true);
    assert.equal(await promote(newConditions), true);
  });

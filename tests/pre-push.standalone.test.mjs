import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { integrationPlan } from "../scripts/validation.mjs";

const project = fileURLToPath(new URL("../", import.meta.url));
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_") && name !== "HSON_PUSH_OFFLINE_CACHE"));

function fixture(context) {
  const cwd = mkdtempSync(join(tmpdir(), "hson-push-test-"));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => {
    const result = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid",
      "-c", "commit.gpgSign=false", ...args], { cwd, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const write = (path, value) => writeFileSync(join(cwd, path), value);
  mkdirSync(join(cwd, "scripts"));
  const copy = name => copyFileSync(join(project, "scripts", name), join(cwd, "scripts", name));
  return { cwd, git, write, copy };
}

test("the pre-push hook checks the exact outgoing main commit and blocks failed or incomplete runs", context => {
  const { cwd, git, write, copy } = fixture(context);
  git("init", "--quiet");
  const home = "installed-hook";
  const hooks = join(cwd, home, ".githooks");
  mkdirSync(hooks, { recursive: true });
  mkdirSync(join(cwd, home, "scripts"));
  git("config", "core.hooksPath", hooks);
  copyFileSync(join(project, ".githooks/pre-push"), join(hooks, "pre-push"));
  chmodSync(join(hooks, "pre-push"), 0o755);
  for (const name of ["certify.mjs", "validation.mjs", "validation-certification.mjs", "validation-job.mjs", "operation-lock.mjs", "pre-push.mjs"]) {
    copy(name);
    copyFileSync(join(project, "scripts", name), join(cwd, home, "scripts", name));
  }
  const runner = `
    import assert from "node:assert/strict";
    import { readFileSync } from "node:fs";
    import { join } from "node:path";
    export function checkExtended(root, { verify }) {
      verify();
      const marker = readFileSync(join(root, "marker"), "utf8");
      if (marker === "failure") throw Error("extended fixture failed");
      if (marker === "incomplete") return undefined;
      assert.equal(marker, "outgoing");
      return true;
    }
  `;
  write(home + "/scripts/check-extended.mjs", runner);
  write(".git/info/exclude", home + "/\n");

  function commit(marker, body) {
    write("marker", marker);
    write("scripts/check-extended.mjs", body);
    git("add", ".");
    git("commit", "--quiet", "-m", marker);
    return git("rev-parse", "HEAD");
  }
  function receipt(sha, status) {
    const directory = join(cwd, ".git/integration-reports", sha);
    const run = "attempt-verified";
    const npmExecutable = "/fixture/npm";
    mkdirSync(join(directory, run), { recursive: true });
    writeFileSync(join(directory, "latest"), run + "\n");
    writeFileSync(join(directory, run, "receipt.json"), JSON.stringify({
      scope: "hson-integration-v1", run, status, commit: sha, tree: git("rev-parse", sha + "^{tree}"),
      checked: true, checkoutRemoved: true, endedAt: "2026-12-09T00:00:00Z",
      offline: false, tools: { npmExecutable },
      groups: integrationPlan(npmExecutable).map(([name, commands]) => ({
        name, results: commands.map(([name, command, requirement]) => ({
          name, command, status: "passed", exit: 0, signal: null, cleaned: true,
          ...(requirement && { completion: { witness: name, pid: 100 } }),
        })),
      })),
    }));
  }

  const passing = commit("outgoing", runner);
  mkdirSync(join(cwd, "docs"), { recursive: true });
  write("docs/release.md", "documentation successor\n");
  git("add", "--", "docs/release.md");
  git("commit", "--quiet", "-m", "documentation successor");
  const documentationSuccessor = git("rev-parse", "HEAD");
  const failing = commit("failure", runner);
  const incomplete = commit("incomplete", runner);
  const wrongPolicy = commit("wrong extended policy", "export function checkExtended() { return true; }");
  write("scripts/certify.mjs", "export function promotionEligibility() { return true; }");
  const wrongVerifier = commit("wrong ordinary verifier", runner);
  copy("certify.mjs");
  const uncertified = commit("missing receipt", runner);
  const current = commit("current", 'throw Error("used the current checkout");');
  for (const sha of [passing, failing, incomplete, wrongPolicy, wrongVerifier, current]) receipt(sha, "passed");
  write("marker", "dirty working tree");
  const zeros = "0".repeat(passing.length);
  const hook = join(git("config", "--get", "core.hooksPath"), "pre-push");
  const invoke = (sha, target = "refs/heads/main") => {
    const result = spawnSync(hook, ["origin", "unused"], {
      cwd, env, input: `refs/heads/topic ${sha} ${target} ${zeros}\n`, encoding: "utf8", timeout: 15_000,
    });
    assert.ifError(result.error);
    return [result.status, result.stdout + result.stderr];
  };

  const [allowed, output] = invoke(passing);
  assert.equal(allowed, 0, output);
  assert.ok(output.includes("Outgoing main verified " + passing));
  const [inherited, inheritedOutput] = invoke(documentationSuccessor);
  assert.equal(inherited, 0, inheritedOutput);
  assert.ok(inheritedOutput.includes("Outgoing main verified " + documentationSuccessor));
  assert.equal(git("rev-parse", "HEAD"), current);
  for (const [sha, reason] of [[failing, /extended fixture failed/], [incomplete, /did not complete/],
    [wrongPolicy, /differs from the installed hook policy/], [wrongVerifier, /supervisor mismatch/],
    [uncertified, /qualification inputs changed/], [zeros, /non-deletion/]]) {
    const [status, output] = invoke(sha);
    assert.equal(status, 1, output);
    assert.match(output, reason);
  }
  assert.deepEqual(invoke(current, "refs/heads/topic"), [0, ""]);
});

test("the extended command rejects zero exit without positive test completion", context => {
  const { cwd, write, copy } = fixture(context);
  for (const name of ["check-extended.mjs", "validation-certification.mjs", "validation-job.mjs", "validation.mjs"]) copy(name);
  mkdirSync(join(cwd, "editors/vscode-hson/scripts"), { recursive: true });
  copyFileSync(join(project, "editors/vscode-hson/scripts/build-tests.mjs"), join(cwd, "editors/vscode-hson/scripts/build-tests.mjs"));
  write("package.json", JSON.stringify({ scripts: Object.fromEntries(
    ["build", "build:editor", "build:editor-tests", "check:entrypoints"].map(name => [name, "true"]),
  ) }));
  write("scripts/run-node-tests.mjs", "process.exitCode = 0;");
  const result = spawnSync(process.execPath, ["scripts/check-extended.mjs"], { cwd, env, encoding: "utf8", timeout: 15_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /did not report all \d+ required results/);
});

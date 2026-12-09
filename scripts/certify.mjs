import assert from "node:assert/strict";
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { certificationTools, git, identity, installedToolVersions, prepareCommit } from "./validation-certification.mjs";
import { runChild } from "./validation-job.mjs";
import { completedIntegration, completedWitness, integrationPlan } from "./validation.mjs";

const scope = "hson-integration-v1";
const supervisors = ["certify.mjs", "validation.mjs", "validation-certification.mjs", "validation-job.mjs"];

function verifySupervisor(cwd, commit) {
  for (const file of supervisors) {
    const local = fileURLToPath(new URL(file, import.meta.url));
    assert.equal(git(cwd, "hash-object", "--no-filters", "--", local),
      git(cwd, "rev-parse", commit + ":scripts/" + file), "Certification supervisor differs from target: " + file);
  }
}

function reportsAt(cwd, commit) {
  return resolve(git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"), "integration-reports", commit);
}

async function withAttemptLock(directory, action, { invalidate = false } = {}) {
  const active = resolve(directory, "active");
  mkdirSync(active, { mode: 0o700 });
  // Leave the lock in place if invalidation itself fails. A previous pass
  // must stay ineligible once a new attempt owns this commit.
  if (invalidate) rmSync(resolve(directory, "latest"), { force: true });
  try { return await action(); }
  finally { rmdirSync(active); }
}

// The same lock serializes attempts and eligibility reads. No Git ref changes here.
export async function promotionEligibility(target, reviewed, { cwd = process.cwd() } = {}) {
  try {
    const { commit, tree } = identity(cwd, target);
    if (commit !== reviewed) return false;
    const directory = reportsAt(cwd, commit);
    return await withAttemptLock(directory, () => {
      verifySupervisor(cwd, commit);
      const run = readFileSync(resolve(directory, "latest"), "utf8").trim();
      if (!/^attempt-[A-Za-z0-9]+$/.test(run)) return false;
      const receipt = JSON.parse(readFileSync(resolve(directory, run, "receipt.json"), "utf8"));
      return receipt.scope === scope && receipt.run === run && receipt.commit === commit && receipt.tree === tree &&
        receipt.status === "passed" && receipt.checked === true && receipt.checkoutRemoved === true &&
        Number.isFinite(Date.parse(receipt.endedAt)) && typeof receipt.offline === "boolean" &&
        typeof receipt.tools?.npmExecutable === "string" &&
        completedIntegration(integrationPlan(receipt.tools.npmExecutable, { offline: receipt.offline }), receipt.groups) &&
        isDeepStrictEqual(identity(cwd, target), { commit, tree });
    });
  } catch { return false; }
}

function atomic(file, value) {
  writeFileSync(file + ".tmp", value, { mode: 0o600 });
  renameSync(file + ".tmp", file);
}

function superviseAttempt() {
  let signal, stop;
  const handlers = ["SIGINT", "SIGTERM"].map(name => {
    const handle = () => { signal ??= name; stop?.(); };
    process.on(name, handle);
    return [name, handle];
  });
  return {
    get signal() { return signal; },
    supervise(callback) { stop = callback; if (signal) stop?.(); },
    close() { for (const [name, handle] of handlers) process.removeListener(name, handle); },
  };
}

async function execute(plan, { cwd, env, log, job, groups, verify = () => {}, save = () => {} }) {
  for (const [name, commands] of plan) {
    const group = { name, results: [] };
    groups.push(group);
    for (const [name, args, requirement] of commands) {
      if (job.signal) throw Error("Interrupted by " + job.signal);
      verify();
      const started = performance.now();
      console.log(name, JSON.stringify([process.execPath, ...args]));
      const result = await runChild(process.execPath, args, {
        cwd, env, log, native: !!requirement, timeout: 180_000, supervise: job.supervise,
      });
      const cleaned = !result.cleanupError && !result.leftover;
      const completion = requirement && result.messages.length === 1 ? result.messages[0] : undefined;
      const missing = !completedWitness(name, requirement, completion);
      const passed = !job.signal && result.code === 0 && !result.signal && !result.launchError &&
        !result.timedOut && cleaned && !missing;
      group.results.push({ name, command: args, status: passed ? "passed" : "failed", exit: result.code,
        signal: result.signal, cleaned, pid: result.processId, ms: Math.round(performance.now() - started),
        completion, error: result.cleanupError ?? result.launchError ??
          (result.timedOut ? "timed out" : result.leftover ? "owned descendants remained" :
            result.code === 0 && missing ? "missing positive completion" : undefined) });
      save();
      if (!passed) throw Error(name + " failed or did not report completion");
    }
  }
}

export async function certify(target, { cwd = process.cwd(), offlineCache } = {}) {
  const repository = git(cwd, "rev-parse", "--show-toplevel");
  const candidate = identity(repository, target);
  const directory = reportsAt(repository, candidate.commit);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return withAttemptLock(directory, async () => {
    const job = superviseAttempt();
    let temporary, log;
    try {
      const attempt = mkdtempSync(resolve(directory, "attempt-"));
      const receipt = { scope, run: basename(attempt), ...candidate, startedAt: new Date().toISOString(),
        status: "running", offline: !!offlineCache, groups: [], processId: process.pid };
      const save = () => atomic(resolve(attempt, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
      save();
      atomic(resolve(directory, "latest"), receipt.run + "\n");
      try {
        verifySupervisor(repository, candidate.commit);
        temporary = mkdtempSync("/tmp/hson-cert-");
        receipt.checkout = resolve(temporary, "src");
        save();
        const checked = prepareCommit(repository, candidate.commit, receipt.checkout);
        assert.equal(checked.tree, candidate.tree);
        const { npmScript, environment, toolchain } = certificationTools(receipt.checkout, temporary);
        if (offlineCache) environment.npm_config_cache = resolve(offlineCache);
        receipt.tools = toolchain;
        log = openSync(resolve(attempt, "run.log"), "w", 0o600);
        const plan = integrationPlan(npmScript, { offline: receipt.offline });
        await execute(plan, { cwd: receipt.checkout, env: environment, log, job, groups: receipt.groups, verify: checked.verify, save });
        checked.verify();
        assert.deepEqual(identity(repository, target), candidate, "Requested candidate moved during certification");
        assert.ok(completedIntegration(plan, receipt.groups));
        receipt.packages = installedToolVersions(receipt.checkout);
        receipt.checked = true;
        receipt.status = "passed";
      } catch (error) {
        receipt.status = "failed";
        receipt.error = error.stack;
        console.error(error.message);
      } finally {
        try {
          if (log !== undefined) closeSync(log);
          if (temporary) rmSync(temporary, { recursive: true, force: true, maxRetries: 4 });
          receipt.checkoutRemoved = true;
        } catch (error) {
          receipt.status = "failed";
          receipt.cleanupError = error.message;
        }
        if (job.signal) { receipt.status = "interrupted"; receipt.signal = job.signal; }
        receipt.endedAt = new Date().toISOString();
        save();
      }
      console.log(receipt.status, resolve(attempt, "receipt.json"));
      return receipt.status === "passed" ? 0 : 1;
    } finally { job.close(); }
  }, { invalidate: true });
}

async function checkWorkingTree(cwd) {
  const tools = certificationTools(cwd);
  const job = superviseAttempt();
  try {
    const plan = integrationPlan(tools.npmScript, { install: false });
    await execute(plan, { cwd, env: tools.environment, log: "inherit", job, groups: [] });
    return job.signal ? 1 : 0;
  } finally { job.close(); }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    "working-tree": { type: "boolean" }, "verify-promotion": { type: "boolean" }, "offline-cache": { type: "string" },
  } });
  const [target, reviewed] = positionals;
  if (values["working-tree"] && !values["verify-promotion"] && !values["offline-cache"] && !target) {
    process.exitCode = await checkWorkingTree(process.cwd());
  } else if (values["verify-promotion"] && !values["working-tree"] && !values["offline-cache"] && positionals.length === 2) {
    const eligible = await promotionEligibility(target, reviewed);
    console.log(eligible ? "Eligible for promotion" : "Ineligible for promotion");
    process.exitCode = eligible ? 0 : 1;
  } else if (!values["working-tree"] && !values["verify-promotion"] && positionals.length === 1) {
    process.exitCode = await certify(target, { offlineCache: values["offline-cache"] });
  } else {
    console.error("Usage: npm run check:certify -- <reviewed-sha> [--offline-cache <path>] | --verify-promotion <target> <reviewed-sha>");
    process.exitCode = 1;
  }
}

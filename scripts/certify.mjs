import assert from "node:assert/strict";
import { closeSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { certificationTools, git, identity, installedToolVersions, prepareCommit } from "./validation-certification.mjs";
import { OperationLockError, withOperationLock } from "./operation-lock.mjs";
import { runChild } from "./validation-job.mjs";
import { completedWitness, integrationPlan, requireCompletedIntegration, VerificationError } from "./validation.mjs";

const scope = "hson-integration-v1";
const supervisors = ["certify.mjs", "validation.mjs", "validation-certification.mjs", "validation-job.mjs", "operation-lock.mjs"];
const shaPattern = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;

function verifySupervisor(cwd, commit) {
  const entries = new Set(git(cwd, "ls-tree", "--name-only", commit + ":scripts", "--", ...supervisors).split("\n"));
  for (const file of supervisors) {
    const local = fileURLToPath(new URL(file, import.meta.url));
    if (!entries.has(file) || git(cwd, "hash-object", "--no-filters", "--", local) !==
        git(cwd, "rev-parse", commit + ":scripts/" + file)) {
      throw new VerificationError("supervisor mismatch", `Certification policy differs in scripts/${file}. Use the reviewed candidate's supervisor.`);
    }
  }
}

function reportsAt(cwd, commit) {
  return resolve(git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"), "integration-reports", commit);
}

function withAttemptLock(directory, operation, action, { invalidate = false } = {}) {
  return withOperationLock(resolve(directory, "active"), operation, action, {
    before: invalidate ? () => rmSync(resolve(directory, "latest"), { force: true }) : undefined,
  });
}

function readReceiptFile(path) {
  try {
    if (!lstatSync(path).isFile()) throw Error("expected a regular file");
    return readFileSync(path, "utf8");
  } catch (error) {
    throw new VerificationError(error.code === "ENOENT" ? "missing receipt" : "unreadable receipt",
      `${path}: ${error.message}`);
  }
}

function requireReceipt(directory, { commit, tree }) {
  const latest = resolve(directory, "latest");
  const run = readReceiptFile(latest).trim();
  if (!/^attempt-[A-Za-z0-9]+$/.test(run)) throw new VerificationError("malformed receipt", `Invalid attempt pointer in ${latest}`);
  const path = resolve(directory, run, "receipt.json");
  const runLog = resolve(directory, run, "run.log");
  const bytes = readReceiptFile(path);
  let receipt;
  try { receipt = JSON.parse(bytes); }
  catch (error) { throw new VerificationError("malformed receipt", `${path}: ${error.message}`); }

  const reject = (code, detail) => { throw new VerificationError(code, `${detail}. Receipt: ${path}`); };
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) ||
      typeof receipt.scope !== "string" || typeof receipt.commit !== "string" || !shaPattern.test(receipt.commit) ||
      typeof receipt.tree !== "string" || !shaPattern.test(receipt.tree) ||
      receipt.run !== run || !["running", "passed", "failed", "interrupted"].includes(receipt.status)) {
    reject("malformed receipt", "Invalid attempt identity, status or required fields");
  }
  if (receipt.format !== undefined && receipt.format !== 1) reject("unsupported receipt", "Expected receipt format 1");
  if (receipt.scope !== scope) reject("incorrect certification scope", `Expected ${scope}, recorded ${receipt.scope}`);
  if (receipt.commit !== commit) reject("receipt commit mismatch", `Expected ${commit}, recorded ${receipt.commit}`);
  if (receipt.tree !== tree) reject("receipt tree mismatch", `Expected ${tree}, recorded ${receipt.tree}`);
  if (receipt.status === "running") reject("incomplete certification", "The attempt has no terminal result");
  if (receipt.cleanupError || receipt.checkoutRemoved !== true) {
    reject("incomplete checkout cleanup", receipt.cleanupError ?? "Disposable checkout removal was not confirmed");
  }
  const unclean = Array.isArray(receipt.groups) && receipt.groups.flatMap(group =>
    Array.isArray(group?.results) ? group.results : []).find(result => result?.cleaned === false);
  if (unclean) reject("incomplete process cleanup", `${unclean.name}: ${unclean.error ?? "owned process-group cleanup did not pass"}`);
  if (receipt.status === "interrupted") reject("incomplete certification", `Attempt interrupted (${receipt.signal ?? "signal unknown"})`);
  if (receipt.status === "failed") {
    const code = ["failed certification", "incomplete certification", "missing completion evidence",
      "candidate identity changed", "supervisor mismatch", "environment or invocation failure"].includes(receipt.failure?.code)
      ? receipt.failure.code : "failed certification";
    const detail = receipt.failure?.detail ?? receipt.error?.split?.("\n")[0] ?? "Attempt ended unsuccessfully";
    reject(code, `${detail}. Subprocess log: ${runLog}`);
  }
  if (receipt.checked !== true || !Number.isFinite(Date.parse(receipt.endedAt))) {
    reject("incomplete certification", "Final exact-tree check or terminal timestamp is missing");
  }
  if (typeof receipt.offline !== "boolean" || typeof receipt.tools?.npmExecutable !== "string") {
    reject("malformed receipt", "Locked install or toolchain metadata is invalid");
  }
  try {
    requireCompletedIntegration(integrationPlan(receipt.tools.npmExecutable, { offline: receipt.offline }), receipt.groups);
  } catch (error) {
    reject(error.code, error.message);
  }
  return { commit, tree, run, scope, path };
}

// Guarded callers can do their own compare-and-swap on the immutable
// checked commit while this function still holds the per-candidate lock.
export async function withPromotionEligibility(target, reviewed, action, { cwd = process.cwd() } = {}) {
  if (!shaPattern.test(reviewed)) throw new VerificationError("environment or invocation failure", "Supply the full reviewed commit ID");
  const candidate = identity(cwd, target);
  if (candidate.commit !== reviewed) {
    throw new VerificationError("reviewed commit mismatch", `Target ${target} resolves to ${candidate.commit}; reviewed commit is ${reviewed}`);
  }
  const directory = reportsAt(cwd, candidate.commit);
  try {
    lstatSync(directory);
  } catch (error) {
    if (error.code === "ENOENT") {
      const reports = resolve(git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"), "integration-reports");
      let certified;
      try {
        const receiptCommits = new Set(readdirSync(reports, { withFileTypes: true })
          .filter(entry => entry.isDirectory() && shaPattern.test(entry.name)).map(entry => entry.name));
        certified = git(cwd, "rev-list", candidate.commit).split("\n").slice(1).find(commit => receiptCommits.has(commit));
      } catch (readError) {
        if (readError.code !== "ENOENT") throw readError;
      }
      if (!certified) throw new VerificationError("missing receipt", `No exact receipt or certified ancestor for ${candidate.commit}`);
      const ancestor = identity(cwd, certified);
      const ancestorDirectory = reportsAt(cwd, certified);
      return withAttemptLock(ancestorDirectory, "promotion verification", () => {
        verifySupervisor(cwd, candidate.commit);
        const receipt = requireReceipt(ancestorDirectory, ancestor);
        const changed = git(cwd, "diff", "--name-only", ancestor.commit, candidate.commit, "--",
          ".", ":(exclude)docs/**", ":(exclude)project-records/**");
        if (changed) {
          throw new VerificationError("qualification inputs changed",
            `Certified ancestor ${ancestor.commit} differs in qualification inputs: ${changed.split("\n")[0]}`);
        }
        if (!isDeepStrictEqual(identity(cwd, target, { recheck: true }), candidate)) {
          throw new VerificationError("candidate identity changed", `Target ${target} changed during promotion verification. Resolve and review it again.`);
        }
        return action(Object.freeze({ ...receipt, commit: candidate.commit, tree: candidate.tree,
          inheritedFrom: Object.freeze({ commit: ancestor.commit, tree: ancestor.tree }) }));
      });
    }
    throw error;
  }
  return withAttemptLock(directory, "promotion verification", () => {
    verifySupervisor(cwd, candidate.commit);
    const receipt = requireReceipt(directory, candidate);
    if (!isDeepStrictEqual(identity(cwd, target, { recheck: true }), candidate)) {
      throw new VerificationError("candidate identity changed", `Target ${target} changed during promotion verification. Resolve and review it again.`);
    }
    return action(Object.freeze(receipt));
  });
}

export function requirePromotionEligibility(target, reviewed, options) {
  return withPromotionEligibility(target, reviewed, receipt => receipt, options);
}

// Compatibility for callers that only consume an eligibility predicate.
export async function promotionEligibility(target, reviewed, options) {
  try { await requirePromotionEligibility(target, reviewed, options); return true; }
  catch { return false; }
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

async function execute(plan, { cwd, env, log, job, groups, verify = () => {}, save = () => {}, running }) {
  for (const [name, commands] of plan) {
    const group = { name, results: [] };
    groups.push(group);
    for (const [name, args, requirement] of commands) {
      if (job.signal) throw new VerificationError("incomplete certification", "Interrupted by " + job.signal);
      verify();
      const started = performance.now();
      console.log(name, JSON.stringify([process.execPath, ...args]));
      const result = await runChild(process.execPath, args, {
        cwd, env, log, native: !!requirement, timeout: 180_000, supervise: job.supervise,
        onSpawn: pid => running?.({ name, processGroup: pid }),
      });
      const cleaned = !result.cleanupError && !result.leftover;
      const completion = requirement && result.messages.length === 1 ? result.messages[0] : undefined;
      const missing = !completedWitness(name, requirement, completion);
      let failure;
      if (!cleaned) failure = new VerificationError("incomplete process cleanup", result.cleanupError ?? "owned descendants remained");
      else if (job.signal) failure = new VerificationError("incomplete certification", "interrupted by " + job.signal);
      else if (result.launchError) failure = new VerificationError("environment or invocation failure", result.launchError);
      else if (result.timedOut) failure = new VerificationError("failed certification", "timed out");
      else if (result.code !== 0 || result.signal) {
        failure = new VerificationError("failed certification", result.signal ?? "exit " + result.code);
      } else if (missing) failure = new VerificationError("missing completion evidence", "no matching positive completion");
      group.results.push({ name, command: args, status: failure ? "failed" : "passed", exit: result.code,
        signal: result.signal, cleaned, pid: result.processId, ms: Math.round(performance.now() - started),
        completion, error: failure?.message });
      running?.();
      save();
      if (failure) throw new VerificationError(failure.code, `${name}: ${failure.message}`);
    }
  }
}

export async function certify(target, { cwd = process.cwd(), offlineCache } = {}) {
  const repository = git(cwd, "rev-parse", "--show-toplevel");
  const candidate = identity(repository, target);
  const directory = reportsAt(repository, candidate.commit);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  return withAttemptLock(directory, "exact certification", async () => {
    const job = superviseAttempt();
    let temporary, log;
    try {
      const attempt = mkdtempSync(resolve(directory, "attempt-"));
      const receipt = { format: 1, scope, run: basename(attempt), ...candidate, startedAt: new Date().toISOString(),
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
        await execute(plan, { cwd: receipt.checkout, env: environment, log, job, groups: receipt.groups, verify: checked.verify, save,
          running(stage) { receipt.inFlight = stage; if (stage) save(); },
        });
        checked.verify();
        if (!isDeepStrictEqual(identity(repository, target, { recheck: true }), candidate)) {
          throw new VerificationError("candidate identity changed", "Requested candidate moved during certification");
        }
        requireCompletedIntegration(plan, receipt.groups);
        receipt.packages = installedToolVersions(receipt.checkout);
        receipt.checked = true;
        receipt.status = "passed";
      } catch (error) {
        receipt.status = "failed";
        receipt.error = error.stack;
        receipt.failure = diagnostic(error);
        console.error(`[${receipt.failure.code}] ${receipt.failure.detail}`);
      } finally {
        try {
          if (log !== undefined) closeSync(log);
          if (temporary) rmSync(temporary, { recursive: true, force: true, maxRetries: 4 });
          receipt.checkoutRemoved = true;
        } catch (error) {
          receipt.status = "failed";
          receipt.cleanupError = error.message;
          console.error("[incomplete checkout cleanup] " + error.message);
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

function diagnostic(error) {
  const classified = error instanceof VerificationError || error instanceof OperationLockError;
  return { code: classified ? error.code : "environment or invocation failure", detail: error.message };
}

async function cli() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    "working-tree": { type: "boolean" }, "verify-promotion": { type: "boolean" }, "offline-cache": { type: "string" },
  } });
  const [target, reviewed] = positionals;
  const offline = values["offline-cache"];
  if (values["working-tree"] && !values["verify-promotion"] && offline === undefined && positionals.length === 0) {
    return checkWorkingTree(process.cwd());
  }
  if (values["verify-promotion"] && !values["working-tree"] && offline === undefined && positionals.length === 2) {
    const { commit, tree, run, scope, inheritedFrom } = await requirePromotionEligibility(target, reviewed);
    const provenance = inheritedFrom ? `; qualification inherited from ${inheritedFrom.commit} (tree ${inheritedFrom.tree})` : "";
    console.log(`Eligible for promotion: ${commit} (tree ${tree}, ${scope}, ${run}${provenance}). Ref update requires a separate guarded transaction.`);
    return 0;
  }
  if (!values["working-tree"] && !values["verify-promotion"] && positionals.length === 1 && offline !== "") {
    return certify(target, { offlineCache: offline });
  }
  throw Error("Usage: npm run check:certify -- <reviewed-sha> [--offline-cache <path>] | --verify-promotion <target> <reviewed-sha>");
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { process.exitCode = await cli(); }
  catch (error) {
    const { code, detail } = diagnostic(error);
    console.error(error instanceof OperationLockError ? detail : `[${code}] ${detail}`);
    process.exitCode = 1;
  }
}

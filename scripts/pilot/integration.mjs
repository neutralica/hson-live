import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { prepareCommit } from "../certify.mjs";
import { certificationGitEnvironment, certificationTools, installedToolVersions } from "../validation-certification.mjs";
import { runChild } from "../validation-job.mjs";

const scope = "m07-integration-v1";
const witnesses = {
  public: ["construction-and-interchange", "downstream-types"],
  state: ["authority-and-recovery"],
  web: ["native-livehost", "window-and-worker"],
  editor: ["stock-tsserver", "restricted-adapter"],
};
const rows = Object.keys(witnesses);
const native = new Set(["construction-and-interchange", "authority-and-recovery", "native-livehost",
  "window-and-worker", "stock-tsserver", "restricted-adapter"]);
const host = new Set(["native-livehost", "window-and-worker", "stock-tsserver"]);
const completed = (name, result) => !native.has(name) ||
  (result?.witness === name && (!host.has(name) || (Number.isSafeInteger(result.pid) && result.pid > 0)));

function verifyRunner(cwd, commit) {
  for (const path of ["scripts/pilot/integration.mjs", "scripts/certify.mjs",
    "scripts/validation-certification.mjs", "scripts/validation-job.mjs"]) {
    const local = fileURLToPath(new URL("../../" + path, import.meta.url));
    assert.equal(git(cwd, "hash-object", "--no-filters", local),
      git(cwd, "rev-parse", commit + ":" + path), "pilot supervisor must match the candidate: " + path);
  }
}

function git(cwd, ...args) {
  const result = spawnSync("git", ["--no-replace-objects", ...args], {
    cwd, env: certificationGitEnvironment, encoding: "utf8", timeout: 30_000,
  });
  if (result.status !== 0) throw Error(result.error?.message ?? result.stderr.trim());
  return result.stdout.trim();
}

function identity(cwd, target) {
  const commit = git(cwd, "rev-parse", "--verify", "--end-of-options", target + "^{commit}");
  return { commit, tree: git(cwd, "rev-parse", commit + "^{tree}") };
}

function receiptPath(cwd, commit) {
  return resolve(git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"), "m07-integration", commit);
}

function validRow(row, name) {
  return row?.name === name && Array.isArray(row.results) &&
    isDeepStrictEqual(row.results.map(x => x?.name), witnesses[name]) &&
    row.results.every(x => x.status === "passed" && x.exit === 0 && x.signal === null && x.cleaned === true && completed(x.name, x.completion));
}

// Read-only pilot policy. The current promotion tool does not call this.
export function pilotEligible(target, reviewed, { cwd = process.cwd(), reportRoot } = {}) {
  try {
    const { commit, tree } = identity(cwd, target);
    if (commit !== reviewed) return false;
    verifyRunner(cwd, commit);
    const directory = reportRoot ? resolve(reportRoot, commit) : receiptPath(cwd, commit);
    if (existsSync(resolve(directory, "active"))) return false;
    const run = readFileSync(resolve(directory, "latest"), "utf8").trim();
    if (!/^attempt-[A-Za-z0-9]+$/.test(run)) return false;
    const report = JSON.parse(readFileSync(resolve(directory, run, "receipt.json"), "utf8"));
    return report.scope === scope && report.run === run && report.commit === commit && report.tree === tree &&
      report.status === "passed" && report.checkoutRemoved === true && !!report.endedAt &&
      report.controls === undefined && report.rows?.length === rows.length &&
      rows.every((name, i) => validRow(report.rows[i], name)) &&
      readFileSync(resolve(directory, "latest"), "utf8").trim() === run &&
      identity(cwd, target).commit === commit && !existsSync(resolve(directory, "active"));
  } catch { return false; }
}

export async function runCandidate(execute, npmScript, installFlags) {
  const npm = (...args) => [npmScript, ...args];
  const build = command => npm("run", command);
  const node = file => ["--unhandled-rejections=strict", file];
  await execute("prepare", [
    ["root locked install", npm("ci", "--no-audit", "--no-fund", ...installFlags)],
    ["editor locked install", npm("--prefix", "editors/vscode-hson", "ci", "--no-audit", "--no-fund", ...installFlags)],
    ["root build", build("build")],
    ["editor and plugin typecheck", build("check:editor")],
    ["editor and plugin build", build("build:editor")],
    ["adapter fixture build", build("build:editor-tests")],
  ]);
  await execute("public", [
    ["construction-and-interchange", node("tests/pilot/public.mjs"), true],
    ["downstream-types", node("tests/pilot/types.mjs")],
  ]);
  await execute("state", [["authority-and-recovery", node("tests/pilot/state.mjs"), true]]);
  await execute("web", [
    ["native-livehost", node("tests/pilot/web.mjs"), true],
    ["window-and-worker", ["scripts/run-transform-trust-ingress-browser.mjs", "--pilot"], true],
  ]);
  await execute("editor", [
    ["stock-tsserver", node("tests/pilot/tsserver.mjs"), true],
    ["restricted-adapter", ["editors/vscode-hson/.test-dist/local-host-extension.local-host.test.cjs", "--pilot"], true],
  ]);
}

export async function certifyPilot(target, { cwd = process.cwd(), reportRoot, cache, control } = {}) {
  assert.ok(!control || reportRoot, "negative controls require an isolated receipt directory");
  const root = git(cwd, "rev-parse", "--show-toplevel");
  const { commit, tree } = identity(root, target);
  const directory = reportRoot ? resolve(reportRoot, commit) : receiptPath(root, commit);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const active = resolve(directory, "active");
  mkdirSync(active, { mode: 0o700 });
  let temporary, log, stop, signal, attempt, report;
  const handlers = ["SIGINT", "SIGTERM"].map(name => {
    const handler = () => { signal ??= name; stop?.(); };
    process.on(name, handler);
    return [name, handler];
  });
  const atomic = (path, contents) => {
    writeFileSync(path + ".tmp", contents, { mode: 0o600 });
    renameSync(path + ".tmp", path);
  };
  const save = () => atomic(resolve(attempt, "receipt.json"), JSON.stringify(report, null, 2) + "\n");
  try {
    // Invalidate any earlier pass before creating or starting the new attempt.
    atomic(resolve(directory, "latest"), "pending\n");
    attempt = mkdtempSync(resolve(directory, "attempt-"));
    report = { scope, run: attempt.split("/").at(-1), commit, tree, status: "running",
      startedAt: new Date().toISOString(), rows: [], ...(control && { controls: control }) };
    save();
    atomic(resolve(directory, "latest"), report.run + "\n");
    temporary = mkdtempSync("/tmp/hson-m07-attempt-");
    const checkout = resolve(temporary, "src");
    log = openSync(resolve(attempt, "run.log"), "w", 0o600);
    verifyRunner(root, commit);
    const checked = prepareCommit(root, commit, checkout);
    assert.equal(checked.tree, tree);
    const tools = certificationTools(checkout, temporary);
    report.tools = tools.toolchain;
    const candidate = await import(pathToFileURL(resolve(checkout, "scripts/pilot/integration.mjs")));
    await candidate.runCandidate(async (group, commands) => {
      const row = { name: group, results: [] };
      if (group === "prepare") report.preparation = row;
      else report.rows.push(row);
      for (const [name, args, positive] of commands) {
        if (signal) throw Error("Interrupted by " + signal);
        checked.verify();
        const started = performance.now();
        console.log(name, JSON.stringify([process.execPath, ...args]));
        const env = tools.environment("pilot");
        if (cache) Object.assign(env, { npm_config_cache: resolve(cache) });
        if (control) env.HSON_PILOT_CONTROL = control;
        const result = await runChild(process.execPath, args, {
          cwd: checkout, env, log, native: positive, timeout: 180_000,
          supervise(callback) { stop = callback; if (signal) stop?.(); },
        });
        const cleaned = !result.cleanupError && !result.leftover;
        const completion = positive && result.messages.length === 1 ? result.messages[0] : undefined;
        const passed = !signal && result.code === 0 && !result.signal && !result.launchError &&
          !result.timedOut && cleaned && completed(name, completion);
        row.results.push({ name, command: args, status: passed ? "passed" : "failed", exit: result.code,
          signal: result.signal, cleaned, pid: result.processId, ms: Math.round(performance.now() - started),
          completion, error: result.cleanupError ?? result.launchError ??
            (result.timedOut ? "timed out" : result.leftover ? "owned descendants remained" :
              result.code === 0 && !completed(name, completion) ? "missing positive completion" : undefined) });
        save();
        if (!passed) throw Error(name + " failed or did not report completion. See " + resolve(attempt, "run.log"));
      }
    }, tools.npmScript, cache ? ["--offline"] : []);
    checked.verify();
    assert.deepEqual(identity(root, target), { commit, tree }, "Requested candidate moved during the attempt");
    assert.ok(rows.every((name, i) => validRow(report.rows[i], name)));
    report.packages = installedToolVersions(checkout);
    report.status = "passed";
  } catch (error) {
    if (!report) throw error;
    report.status = "failed";
    report.error = error.stack;
    console.error(error.message);
  } finally {
    try {
      if (log !== undefined) closeSync(log);
      if (temporary) rmSync(temporary, { recursive: true, force: true, maxRetries: 4 });
      if (report) report.checkoutRemoved = true;
    } catch (error) {
      if (report) { report.status = "failed"; report.cleanupError = error.message; }
    } finally {
      if (report) {
        if (signal) { report.status = "interrupted"; report.signal = signal; }
        report.endedAt = new Date().toISOString();
        save();
      }
      rmdirSync(active);
      for (const [name, handler] of handlers) process.removeListener(name, handler);
    }
  }
  console.log(report.status, resolve(attempt, "receipt.json"));
  return report.status === "passed" ? 0 : 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [target, ...options] = process.argv.slice(2);
  if (!target || options.length > 1) throw Error("Usage: node scripts/pilot/integration.mjs <candidate> [offline-cache]");
  process.exitCode = await certifyPilot(target, { cache: options[0] });
}

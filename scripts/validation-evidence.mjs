import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync, statfsSync } from "node:fs";
import { hostname, version } from "node:os";
import { delimiter, dirname, resolve, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { findExecutable } from "./validation-certification.mjs";
import { archiveInputs, phasePassed } from "./validation-job.mjs";

export const evidenceProgram = "scripts/validation-evidence.mjs";
export const validRun = run => typeof run === "string" && /^[0-9][A-Za-z0-9.:-]+-[A-Za-z0-9]{6}$/.test(run);
export const latestPath = (reports, commit) => resolve(reports, ".latest-" + commit);
export const activePath = (reports, commit) => resolve(reports, ".active-" + commit);
export const latestRun = (reports, commit) => readFileSync(latestPath(reports, commit), "utf8").trim();
const readRun = (reports, run) => JSON.parse(readFileSync(resolve(reports, run, "certification.json"), "utf8"));
const sha = value => createHash("sha256").update(value).digest("hex");
const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function inputDigest(entry) {
  const hash = createHash("sha256");
  function visit(file, path) {
    const stat = lstatSync(file);
    const add = (kind, content) => hash.update(JSON.stringify([path, stat.mode, kind, content]));
    if (stat.isDirectory()) {
      add("directory");
      for (const name of readdirSync(file).sort()) visit(resolve(file, name), path + "/" + name);
    } else if (stat.isFile()) {
      add("file", sha(readFileSync(file)));
    } else if (stat.isSymbolicLink() && realpathSync(file).startsWith(entry + sep)) {
      add("link", readlinkSync(file));
    } else throw Error("Unsupported certification input: " + file);
  }
  visit(entry, ".");
  return hash.digest("hex");
}

// Only explicitly opted-in local readers use this snapshot. The candidate
// owns their relative commands and sources. Private checkout and cache names
// change each run. Inputs with embedded absolute paths compare byte for byte.
export function snapshotInputs(root, command, args, paths, archives, env, gitInputs = []) {
  try {
    if (Object.keys(env).some(name => /^(?:https?_proxy|all_proxy|no_proxy|SSL_CERT_FILE|SSL_CERT_DIR)$/i.test(name))) return;
    for (let dir = dirname(root); ; dir = dirname(dir)) {
      if (existsSync(resolve(dir, "node_modules"))) return;
      if (dirname(dir) === dir) break;
    }
    const environment = Object.entries(env).filter(([name]) => /^(?:PATH|LANG|LC_\w+|TZ)$/.test(name)).sort();
    const executable = realpathSync(command);
    const search = env.PATH.split(delimiter);
    const git = findExecutable(["git"], search);
    const tar = archives.length && findExecutable(["tar"], search);
    if (!git || (archives.length && !tar)) return;
    const gitVersion = spawnSync(git, ["--version"], { cwd: root, env, encoding: "utf8" });
    if (gitVersion.status !== 0 || !gitVersion.stdout.trim()) return;
    const historical = gitInputs.map(ref => {
      const result = spawnSync(git, ["--no-replace-objects", "cat-file", "blob", ref], { cwd: root, env });
      if (result.status !== 0) throw Error("Historical certification input unavailable");
      return [ref, sha(result.stdout)];
    });
    return sha(JSON.stringify({
      executable, binary: inputDigest(executable), args, environment, platform: process.platform,
      node: process.versions, architecture: process.arch, os: version(), host: hostname(),
      uid: process.geteuid(), gid: process.getegid(), umask: process.umask(),
      git: [git, inputDigest(realpathSync(git)), gitVersion.stdout.trim()], historical,
      filesystems: [statfsSync(root).type, statfsSync(env.TMPDIR).type],
      tar: tar && [tar, inputDigest(realpathSync(tar))],
      paths: paths.map(path => [path, inputDigest(resolve(root, path))]), archives,
    }));
  } catch {
    // An unidentifiable input calls for a fresh execution.
  }
}

export function retainedPhase(step, parent) {
  return {
    name: step.name, status: "passed", exitCode: 0, signal: null, execution: "retained",
    retainedFrom: step.retainedFrom ?? parent.run, inputs: step.inputs,
    ...(step.completion && { completion: step.completion }),
    ...(step.archives && { archives: step.archives }),
  };
}

const terminalStatuses = new Set(["passed", "failed", "skipped", "incomplete", "blocked", "unavailable"]);

export function finalizedRun(report, required, parent) {
  if (report.scope !== "full" || report.checked !== true || report.checkoutRemoved !== true ||
      report.error || report.cleanupError || report.interrupted || report.compromised ||
      !(Date.parse(report.startedAt) <= Date.parse(report.endedAt)) ||
      report.continues !== parent?.run || !required.length || !Array.isArray(report.steps) ||
      report.steps.length !== required.length) return false;
  const seen = new Map();
  let passed = true;
  for (const [index, phase] of required.entries()) {
    const step = report.steps[index];
    if (step?.name !== phase.name || !terminalStatuses.has(step.status) || seen.has(step.name)) return false;
    if (step.status === "passed") {
      if (!phasePassed(phase, step)) return false;
      const prerequisites = (phase.needs ?? []).map(name => seen.get(name) ?? report.hosts?.[name]);
      if (prerequisites.some(need => need?.status !== "passed" && need?.status !== "available")) return false;
      const archives = archiveInputs(prerequisites);
      if (!isDeepStrictEqual(step.archives ?? [], archives)) return false;
      if (step.execution === "retained") {
        const prior = parent?.steps[index];
        if (!phase.retain || phase.outputs?.length || !digest(step.inputs) || prior?.status !== "passed" ||
            !isDeepStrictEqual(step, retainedPhase(prior, parent))) return false;
      } else if (step.execution !== "executed" || step.retainedFrom !== undefined ||
                 !Number.isSafeInteger(step.processId) || step.processId < 1 ||
                 !Number.isSafeInteger(step.wallMs) || step.wallMs < 0 ||
                 (step.inputs !== undefined && (!phase.retain || !digest(step.inputs)))) return false;
    } else {
      if (step.execution === "retained" || step.retainedFrom !== undefined) return false;
      passed = false;
    }
    seen.set(step.name, step);
  }
  return passed ? report.status === "passed" && report.exitCode === 0
    : report.status === "failed" && report.exitCode === 1;
}

// Follow only the explicitly named lineage. Every retained phase must match
// the immediately preceding result, including across repeated continuations.
export function readLineage(reports, run, commit, tree, required) {
  const chain = [];
  const visited = new Set();
  for (let id = run; id !== undefined;) {
    if (!validRun(id) || visited.has(id)) throw Error("Invalid certification run lineage");
    visited.add(id);
    const report = readRun(reports, id);
    if (report.run !== id || report.commit !== commit || report.tree !== tree) {
      throw Error("Certification run candidate identity does not match the requested commit and tree");
    }
    chain.push(report);
    id = report.continues;
  }
  let parent;
  for (const report of chain.reverse()) {
    if (!finalizedRun(report, required, parent) || (parent && Date.parse(parent.endedAt) > Date.parse(report.startedAt))) {
      throw Error("Certification run is incomplete or otherwise ineligible for continuation");
    }
    parent = report;
  }
  return parent;
}

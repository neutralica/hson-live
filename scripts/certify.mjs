import { spawnSync } from "node:child_process";
import { closeSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync,
  renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { certificationGitEnvironment, certificationTools, installedToolVersions } from "./validation-certification.mjs";
import { nativePassed, outputsPassed, validationJob } from "./validation-job.mjs";
import { requiredPhases } from "./validation.mjs";

function git(cwd, ...args) {
  const result = spawnSync("git", ["--no-replace-objects", ...args], { cwd, env: certificationGitEnvironment, encoding: "utf8" });
  if (result.status !== 0) throw Error(result.error?.message || result.stderr?.trim() || "Git failed");
  return result.stdout.trim();
}
const commitAt = (root, ref) => git(root, "rev-parse", "--verify", "--end-of-options", ref + "^{commit}");

export function prepareCommit(repository, commit, checkout) {
  const tree = git(repository, "rev-parse", commit + "^{tree}");
  git(repository, "-c", "init.templateDir=", "clone", "--shared", "--no-checkout", "--quiet", "--", repository, checkout);
  git(checkout, "update-ref", "--no-deref", "HEAD", commit);
  git(checkout, "read-tree", tree);
  if (/^(?:120000|160000) /m.test(git(checkout, "ls-files", "--stage"))) {
    throw Error("Certification requires a complete tracked tree without symlinks or submodules");
  }
  // The higher-precedence checkout attributes preserve the authored Git blobs,
  // including paths that archive would omit or normal checkout would convert.
  const attributesPath = resolve(checkout, ".git/info/attributes");
  const attributes = "* -text -filter -ident -working-tree-encoding\n";
  mkdirSync(resolve(checkout, ".git/info"), { recursive: true });
  writeFileSync(attributesPath, attributes);
  git(checkout, "checkout-index", "--all", "--force", "--index");
  const verify = () => {
    if (git(checkout, "rev-parse", "HEAD") !== commit ||
        git(checkout, "rev-parse", "--symbolic-full-name", "HEAD") !== "HEAD" ||
        git(checkout, "write-tree") !== tree) throw Error("Certification checkout identity changed");
    if (!lstatSync(attributesPath, { throwIfNoEntry: false })?.isFile() ||
        readFileSync(attributesPath, "utf8") !== attributes) throw Error("Certification checkout attributes changed");
    if (git(checkout, "ls-files", "-v", "-z").split("\0").some(entry => entry && !entry.startsWith("H "))) {
      throw Error("Certification checkout index hides tracked paths");
    }
    git(checkout, "-c", "core.fileMode=true", "-c", "core.ignoreStat=false", "-c", "core.fsmonitor=false",
      "diff", "--quiet", "--no-ext-diff", "--no-textconv", commit, "--");
  };
  verify();
  if (git(checkout, "ls-files", "--others", "-z")) throw Error("Certification checkout did not start empty");
  return { tree, verify };
}

export function completedSchedule(required, steps) {
  return Array.isArray(steps) && required.length > 0 && steps.length === required.length &&
    required.every(({ name, native, files, outputs = [] }, index) => {
      const step = steps[index];
      return step?.name === name && step.status === "passed" && step.exitCode === 0 && step.signal === null &&
        (!native || (nativePassed(step.completion) && step.completion.files === files)) &&
        outputsPassed(outputs, step.artifacts);
    });
}

// The caller's validation program must match the one at the target. Derive
// the scope from that program and the target tree without checking out or
// executing a different commit during this read-only check.
export async function promotionEligibility(report, { cwd = process.cwd(), target }) {
  if (report?.scope !== "full" || report.status !== "passed" || report.exitCode !== 0 ||
      report.checked !== true || report.checkoutRemoved !== true || !report.endedAt) return false;
  try {
    const commit = commitAt(cwd, target);
    const tree = git(cwd, "rev-parse", commit + "^{tree}");
    if (report.commit !== commit || report.tree !== tree) return false;
    for (const program of ["scripts/validation.mjs", "scripts/run-node-tests.mjs", "editors/vscode-hson/scripts/build-tests.mjs"]) {
      const local = fileURLToPath(new URL("../" + program, import.meta.url));
      if (git(cwd, "rev-parse", commit + ":" + program) !== git(cwd, "hash-object", "--no-filters", "--", local)) return false;
    }
    const trackedPaths = git(cwd, "ls-tree", "-r", "--name-only", "-z", tree).split("\0").filter(Boolean);
    return completedSchedule(await requiredPhases({ root: cwd, trackedPaths }), report.steps);
  } catch {
    return false;
  }
}

export async function certify(ref, cwd = process.cwd()) {
  if (process.platform === "win32") throw Error("Certification requires POSIX process-group supervision");
  const repository = git(cwd, "rev-parse", "--show-toplevel");
  const commit = commitAt(repository, ref);
  const reports = resolve(git(repository, "rev-parse", "--path-format=absolute", "--git-common-dir"), "validation-reports");
  mkdirSync(reports, { recursive: true, mode: 0o700 });
  const directory = mkdtempSync(resolve(reports, new Date().toISOString().replaceAll(":", "-") + "-"));
  const receipt = resolve(directory, "certification.json");
  const report = { scope: "full", requested: ref, commit, startedAt: new Date().toISOString(), status: "running", exitCode: 1 };
  const save = () => {
    writeFileSync(receipt + ".tmp", JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
    renameSync(receipt + ".tmp", receipt);
  };
  let temporary, log, job, bootstrapInterrupted;
  const interruptBootstrap = signal => () => { bootstrapInterrupted ??= signal; };
  const onInt = interruptBootstrap("SIGINT"), onTerm = interruptBootstrap("SIGTERM");
  process.on("SIGINT", onInt);
  process.on("SIGTERM", onTerm);
  try {
    temporary = realpathSync(mkdtempSync("/tmp/hson-cert-"));
    const root = resolve(temporary, "src");
    report.checkout = root;
    report.tree = git(repository, "rev-parse", commit + "^{tree}");
    save();
    console.log("Certifying " + commit + " (" + report.tree + ") in " + directory);
    const checked = prepareCommit(repository, commit, root);
    if (checked.tree !== report.tree) throw Error("Resolved Git tree changed before checkout");
    const tools = certificationTools(root, temporary);
    report.toolchain = { ...tools.toolchain, git: git(root, "--version") };
    log = openSync(resolve(directory, "run.log"), "w", 0o600);
    job = validationJob({ root, log, environment: tools.environment, assertSource: checked.verify,
      print(message) { console.log(message); writeSync(log, message + "\n"); } });
    const candidate = await import(pathToFileURL(resolve(root, "scripts/validation.mjs")));
    const required = await candidate.requiredPhases({ root });
    if (bootstrapInterrupted) throw Error("Interrupted: " + bootstrapInterrupted);
    report.hosts = await candidate.validate({ root, job, npm: tools.npmScript, probeHosts: tools.probeHosts, full: true });
    report.packages = installedToolVersions(root);
    checked.verify();
    report.checked = true;
    if (job.exitCode === 0 && !completedSchedule(required, job.steps)) {
      throw Error("Required certification phases or receipts are incomplete");
    }
    report.exitCode = job.exitCode;
  } catch (error) {
    report.error = error.stack ?? error.message;
    console.error(report.error);
  } finally {
    report.steps = job?.steps ?? [];
    if (log !== undefined) closeSync(log);
    try {
      if (temporary) rmSync(temporary, { recursive: true, force: true });
      report.checkoutRemoved = true;
    } catch (error) {
      report.cleanupError = error.message;
      report.exitCode = 1;
    }
    await new Promise(done => setImmediate(done));
    const interrupted = job?.interrupted ?? bootstrapInterrupted;
    if (interrupted) {
      report.interrupted = interrupted;
      report.exitCode = interrupted === "SIGINT" ? 130 : 143;
    }
    report.status = interrupted ? "interrupted" : report.exitCode === 0 ? "passed" : "failed";
    report.endedAt = new Date().toISOString();
    try { save(); }
    finally {
      job?.close();
      process.removeListener("SIGINT", onInt);
      process.removeListener("SIGTERM", onTerm);
    }
  }
  console.log("Certification " + report.status + ". Report " + receipt);
  return report.exitCode;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.length !== 3) throw Error("Usage: npm run check:certify -- <commit-or-ref>");
  process.exitCode = await certify(process.argv[2]);
}

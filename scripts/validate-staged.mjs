import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

function git(root, args, env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")))) {
  const result = spawnSync("git", ["--no-replace-objects", ...args], { cwd: root, env, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.error?.message ?? (result.stderr + result.stdout).trim()}`);
  return result.stdout.trim();
}

function resolveCommit(gitFromRoot, revision) {
  if (typeof revision !== "string" || !revision.length) throw new Error("A commit or ref is required");
  return gitFromRoot(["rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`]);
}

function assertTrackedSource(root, head, ...options) {
  git(root, ["diff", ...options, "--exit-code", "--name-only", "--no-ext-diff", "--no-textconv", head, "--"]);
}

export async function runSnapshot(snapshot, reports, cancelled, mode, { runGate, assertSource, certification } = {}) {
  // Sweep policy comes from the invoking tooling, so it can diagnose an older
  // commit. Source, inventory, package scripts and installs come from the checkout.
  const sweep = mode === "sweep";
  if (!sweep && cancelled()) return { exitStatus: 1 };
  const tooling = name => sweep ? `./${name}` : pathToFileURL(resolve(snapshot, "scripts", name)).href;
  const sweepChecks = sweep ? { cancelled, assertSource } : {};
  const packageScripts = () => JSON.parse(readFileSync(resolve(snapshot, "package.json"), "utf8")).scripts;
  async function gateStages(gate, scripts = packageScripts()) {
    const { gateCommands, acceptanceCommand } = await import(pathToFileURL(resolve(snapshot, "scripts/validation-config.mjs")).href);
    return gateCommands(scripts, gate).map(name => ({ name, command: acceptanceCommand?.(scripts, name) ?? scripts[name] }));
  }
  const sweepStages = sweep ? (await gateStages("full")).filter(stage => stage.name !== "check:source") : null;
  let gateNames;
  let planError;
  if (certification) {
    let scripts;
    try {
      scripts = packageScripts();
      if (!scripts || typeof scripts !== "object") throw new Error("Root manifest is missing package scripts");
    } catch (error) { planError = error; }
    if (!planError) {
      gateNames = (await gateStages("full", scripts)).map(stage => stage.name);
      if (!gateNames.includes("check:source")) throw new Error("The selected commit's full gate does not include check:source");
    }
  }
  const { runStages } = await import(tooling("validation-execution.mjs"));
  // Dependency installs are private and fully logged.
  // Never symlink the developer's node_modules or reuse their generated output.
  const installStages = [
    { name: "install-root", command: "npm ci --no-audit --no-fund", executable: "npm", args: ["ci", "--no-audit", "--no-fund"] },
    { name: "install-editor", command: "npm --prefix editors/vscode-hson ci --no-audit --no-fund", executable: "npm", args: ["--prefix", "editors/vscode-hson", "ci", "--no-audit", "--no-fund"] },
  ];
  const packages = {};
  if (certification) {
    const { installedToolVersions } = await import("./validation-certification.mjs");
    for (const [index, stage] of installStages.entries()) {
      const scope = index === 0 ? "root" : "editor";
      stage.cwd = scope === "root" ? snapshot : resolve(snapshot, "editors/vscode-hson");
      stage.environment = certification.environment(stage.name);
      const args = ["ci", "--include=dev", "--include=optional", "--ignore-scripts=false", "--no-audit", "--no-fund"];
      stage.args = [certification.npmScript, "--prefix", stage.cwd, ...args];
      stage.executable = process.execPath;
      stage.command = "npm --prefix " + JSON.stringify(stage.cwd) + " " + args.join(" ");

      // Capture availability before either install can produce untracked files.
      // The coordinator has already checked that this checkout is initially clean.
      const missing = ["package.json", "package-lock.json"].filter(name => {
        const path = resolve(stage.cwd, name);
        return !existsSync(path) || !lstatSync(path).isFile();
      });
      stage.beforeLaunch = () => {
        if (missing.length) throw new Error("Missing committed " + scope + " preparation files: " + missing.join(", "));
      };
      stage.afterSuccess = () => { packages[scope] = installedToolVersions(stage.cwd); };
    }
  }
  const setup = await runStages({ root: snapshot, mode: `${mode}-setup`, identity: { snapshot },
    configuration: {}, collectAll: !sweep, captureOutput: true, reportRoot: reports,
    ...sweepChecks, ...(certification ? { cancelled, assertSource } : {}), stages: installStages });
  if (!sweep && (cancelled() || setup.report.stages.some(row => row.cleanup?.status === "incomplete"))) {
    return { exitStatus: setup.exitStatus || 1, setupReport: setup.reportPath, gateNames, packages };
  }
  const rootReady = setup.report.stages.find(row => row.name === "install-root").status === "passed";
  const editorReady = setup.report.stages.find(row => row.name === "install-editor").status === "passed";
  const collectAll = mode === "commit" || Boolean(certification);
  let gate;
  if (certification) {
    try { assertSource(); }
    catch (error) {
      return { exitStatus: 1, setupReport: setup.reportPath, gateNames,
        packages, completion: { status: "incomplete", issues: [{ status: "checkout-integrity", reason: error.message }] } };
    }
    if (planError) {
      return { exitStatus: setup.exitStatus || 1, setupReport: setup.reportPath, packages,
        completion: { status: "incomplete", issues: [{ status: "missing", reason: "Cannot read the committed gate plan: " + planError.message }] } };
    }
    const { certificationCompletion } = await import("./validation-certification.mjs");
    const { runAcceptance } = await import(tooling("run-current-acceptance.mjs"));
    gate = await runAcceptance(mode, { collectAll, captureOutput: true, reportRoot: reports, cancelled, assertSource,
      certification: { ...certification, rootReady, editorReady, packages } });
    return { exitStatus: setup.exitStatus || gate.exitStatus, setupReport: setup.reportPath, gateReport: gate.reportPath,
      gateNames, packages, completion: certificationCompletion(setup, gate, gateNames) };
  }
  if (!cancelled() && rootReady && (editorReady || collectAll) && (!sweep || setup.exitStatus === 0)) {
    // The sweep CLI is still awaiting this run. Use its supplied runner directly.
    const runAcceptance = sweep ? runGate : (await import(tooling("run-current-acceptance.mjs"))).runAcceptance;
    if (!sweep && cancelled()) return { exitStatus: 1, setupReport: setup.reportPath };
    gate = await runAcceptance(mode, { collectAll, captureOutput: true, reportRoot: reports,
      ...(sweep ? { root: snapshot, ...sweepChecks } : {}),
      blockedStages: editorReady ? {} : { "check:editor": ["install-editor"] } });
  } else {
    const stages = sweepStages ?? await gateStages(mode);
    if (!sweep && cancelled()) return { exitStatus: 1, setupReport: setup.reportPath };
    const blockedBy = setup.report.stages.filter(row => ["failed", "cancelled"].includes(row.status)).map(row => row.name);
    gate = await runStages({ root: snapshot, mode, identity: { snapshot }, configuration: {},
      reportRoot: reports, stages, blockedStages: Object.fromEntries(stages.map(({ name }) => [name, blockedBy])),
      ...(sweep ? { cancelled } : {}),
      preflightSkippedBecause: `Dependency setup failed: ${blockedBy.join(", ")}` });
  }
  return { exitStatus: setup.exitStatus || gate.exitStatus, setupReport: setup.reportPath, gateReport: gate.reportPath };
}

// The callback is a module API for short orchestration tests, never a CLI/env
// override that could accidentally weaken the installed hook.
export async function validateStaged({ cwd = process.cwd(), validateSnapshot, expected } = {}) {
  return validateCheckout(cwd, "commit", validateSnapshot, expected);
}

export async function validateCommitted({ cwd = process.cwd(), revision = "HEAD", validateSnapshot } = {}) {
  return validateCheckout(cwd, "full", validateSnapshot ?? runSnapshot, undefined, undefined, revision, Boolean(validateSnapshot));
}

// An eligibility check is read-only. Resolve the intended target at the point
// of use, since the ref may have moved after the tested commit was captured.
export async function promotionEligibility(report, { cwd = process.cwd(), target } = {}) {
  if (report?.schemaVersion !== 2 || report.scope?.type !== "full" || !report.scope.stages?.length
    || report.status !== "passed" || report.completion?.status !== "passed"
    || !report.checkoutVerified || !report.checkoutRemoved || report.exitStatus !== 0) {
    return { eligible: false, reason: "required-certification-incomplete" };
  }
  const { certificationGitEnvironment } = await import("./validation-certification.mjs");
  const localGit = args => git(cwd, args, certificationGitEnvironment);
  try {
    const targetCommit = resolveCommit(localGit, target);
    if (targetCommit !== report.head) return { eligible: false, reason: "target-moved", targetCommit, testedCommit: report.head };
    if (localGit(["rev-parse", targetCommit + "^{tree}"]) !== report.committedTree) return { eligible: false, reason: "tree-mismatch", targetCommit };
    return { eligible: true, targetCommit };
  } catch (error) { return { eligible: false, reason: "unresolvable-target", error: error.message }; }
}

export async function validateSweep(runGate, { cwd = process.cwd() } = {}) {
  console.log("DIAGNOSTIC — NOT CERTIFICATION");
  return validateCheckout(cwd, "sweep", runSnapshot, undefined, runGate);
}

async function validateCheckout(cwd, mode, validateSnapshot, expected, runGate, revision, focused) {
  const staged = mode === "commit";
  const sweep = mode === "sweep";
  const label = staged ? "Candidate" : sweep ? "DIAGNOSTIC — NOT CERTIFICATION" : "Certification";
  const full = mode === "full";
  // The hook imports this coordinator from a standalone staged blob. Only the
  // full entry point uses the adjacent certification module at bootstrap.
  const exact = full ? await import("./validation-certification.mjs") : null;
  const originalEnv = full ? exact.certificationGitEnvironment : { ...process.env };
  const checkoutGit = (root, args) => git(root, args, full ? originalEnv : undefined);
  if (originalEnv.GIT_INDEX_FILE) originalEnv.GIT_INDEX_FILE = resolve(cwd, originalEnv.GIT_INDEX_FILE);
  const root = git(cwd, ["rev-parse", "--show-toplevel"], originalEnv);
  const original = args => git(root, args, originalEnv);
  const head = () => original(["rev-parse", "--verify", "HEAD"]);
  const headRef = () => original(["rev-parse", "--symbolic-full-name", "HEAD"]);
  const parent = resolve(original(["rev-parse", "--path-format=absolute", "--git-common-dir"]), sweep ? "diagnostic-reports" : "validation-reports");
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const reports = mkdtempSync(resolve(parent, `${new Date().toISOString().replaceAll(":", "-")}-`));
  const reportPath = resolve(reports, staged ? "candidate.json" : sweep ? "diagnostic.json" : "certification.json");
  const indexTree = name => {
    const activeIndex = originalEnv.GIT_INDEX_FILE ?? original(["rev-parse", "--path-format=absolute", "--git-path", "index"]);
    const index = resolve(reports, `${name}.index`);
    // Git publishes index updates by rename. One read freezes either complete
    // version, without taking the developer's index.lock or updating its cache.
    writeFileSync(index, readFileSync(activeIndex), { mode: 0o600 });
    return git(root, ["-c", "core.splitIndex=false", "write-tree"], { ...originalEnv, GIT_INDEX_FILE: index });
  };
  const report = { schemaVersion: 1, mode, status: "running", startedAt: new Date().toISOString(), root };
  if (sweep) report.label = label;
  if (full) {
    report.schemaVersion = 2;
    report.requestedRevision = revision;
    report.scope = { type: focused ? "focused" : "full" };
    report.completion = { status: "incomplete", issues: [{ status: "missing", reason: "No required completion ledger" }] };
  }
  const save = () => {
    writeFileSync(reportPath + ".tmp", JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
    renameSync(reportPath + ".tmp", reportPath);
  };
  let temporary;
  let cancellation;
  const handlers = new Map(["SIGINT", "SIGTERM"].map(signal => [signal, () => { cancellation ??= signal; }]));
  for (const [signal, handler] of handlers) process.on(signal, handler);
  try {
    save();
    console.log(`${label} report: ${reportPath}`);
    report.head = full ? resolveCommit(original, revision) : head();
    let tree;
    if (staged) {
      report.headRef = headRef();
      report.candidateTree = tree = indexTree("candidate");
      if (head() !== report.head || headRef() !== report.headRef) throw new Error("HEAD changed during candidate capture");
      if (expected && (tree !== expected.tree || report.head !== expected.head || report.headRef !== expected.ref)) {
        throw new Error("Staged candidate or HEAD changed after the hook bootstrap; rerun validation");
      }
    } else {
      report.committedTree = tree = original(["rev-parse", `${report.head}^{tree}`]);
      console.log(`${sweep ? "Diagnosing" : "Certifying"} commit ${report.head} (tree ${tree})`);
    }
    save();
    if (full && process.platform === "win32") throw new Error("Certification requires owned POSIX process-group cleanup");
    temporary = mkdtempSync(resolve(full ? "/tmp" : tmpdir(), "hson-validation-"));
    const snapshot = resolve(sweep || full ? realpathSync(temporary) : temporary, "checkout");
    const certification = full ? exact.certificationTools(root, realpathSync(temporary)) : null;
    if (full) report.toolchain = { ...certification.toolchain, git: checkoutGit(root, ["--version"]) };
    report.checkout = snapshot; save();
    checkoutGit(temporary, ["-c", "init.templateDir=", "clone", "--shared", "--no-checkout", "--quiet", "--", root, snapshot]);
    checkoutGit(snapshot, ["update-ref", "--no-deref", "HEAD", report.head]);
    checkoutGit(snapshot, ["read-tree", tree]);
    if (staged) checkoutGit(snapshot, ["diff", "--cached", "--check", "--no-ext-diff", "--no-textconv", report.head, "--"]);
    // A submodule or authored symlink can make files escape checkout isolation.
    // Fail explicitly rather than silently validate an incomplete/aliased tree.
    if (/^(?:120000|160000) /m.test(checkoutGit(snapshot, ["ls-files", "--stage"]))) throw new Error("Validation checkout does not support tracked symlinks or submodules");
    // Validate repository blobs, without smudge filters, EOL/encoding conversion,
    // or ident expansion changing the bytes the tools will execute.
    mkdirSync(resolve(snapshot, ".git/info"), { recursive: true });
    const attributesPath = resolve(snapshot, ".git/info/attributes");
    const attributes = "* -text -filter -ident -working-tree-encoding\n";
    writeFileSync(attributesPath, attributes);
    checkoutGit(snapshot, ["checkout-index", "--all", "--force", "--index"]);
    checkoutGit(snapshot, ["diff-files", "--quiet"]);
    if (checkoutGit(snapshot, ["write-tree"]) !== tree) throw new Error("Validation checkout tree mismatch");
    function assertExactSource() {
      if (!lstatSync(attributesPath, { throwIfNoEntry: false })?.isFile() || readFileSync(attributesPath, "utf8") !== attributes) {
        throw new Error("Certification checkout attributes changed");
      }
      if (checkoutGit(snapshot, ["rev-parse", "HEAD"]) !== report.head
        || checkoutGit(snapshot, ["rev-parse", "--symbolic-full-name", "HEAD"]) !== "HEAD"
        || checkoutGit(snapshot, ["write-tree"]) !== tree) throw new Error("Certification checkout revision changed");
      const files = checkoutGit(snapshot, ["ls-files", "-v", "-z"]).split("\0").filter(Boolean);
      if (files.some(file => !file.startsWith("H "))) throw new Error("Certification checkout index hides tracked files");
      checkoutGit(snapshot, ["-c", "core.fsmonitor=false", "-c", "core.ignoreStat=false", "-c", "core.fileMode=true",
        "diff", "--exit-code", "--name-only", "--no-ext-diff", "--no-textconv", report.head, "--"]);
    }
    if (full) {
      assertExactSource();
      if (checkoutGit(snapshot, ["ls-files", "--others", "-z"])) throw new Error("Certification checkout is not initially clean");
    }
    if (cancellation) throw new Error(`Interrupted: ${cancellation}`);
    // The hook loads the staged coordinator as a single blob. From this point
    // the commit gate and its setup code load from the complete checkout.
    const run = validateSnapshot ?? (await import(pathToFileURL(resolve(snapshot, "scripts/validate-staged.mjs")).href)).runSnapshot;
    const args = [snapshot, reports, () => cancellation, mode];
    const result = sweep ? await run(...args, { runGate, assertSource() {
      if (git(snapshot, ["rev-parse", "HEAD"]) !== report.head) throw new Error("Private checkout revision changed");
      assertTrackedSource(snapshot, report.head);
      assertTrackedSource(snapshot, report.head, "--cached");
    } }) : await run(...args, full ? { certification, assertSource: assertExactSource } : undefined);
    report.exitStatus = Number.isInteger(result.exitStatus) && result.exitStatus >= 0 ? result.exitStatus : 1;
    report.setupReport = result.setupReport;
    report.gateReport = result.gateReport ?? result.reportPath;
    if (full) {
      report.scope.stages = result.gateNames;
      report.toolchain.packages = result.packages;
      if (result.completion) report.completion = result.completion;
      assertExactSource();
      report.checkoutVerified = true;
      if (report.completion.status !== "passed") report.exitStatus ||= 1;
    }
    report.status = report.exitStatus === 0 ? "passed" : "failed";
  } catch (error) {
    report.status = "failed"; report.error = error.stack ?? error.message; report.exitStatus = 1;
  } finally {
    try {
      if (temporary) rmSync(temporary, { recursive: true, force: true });
      report.checkoutRemoved = true;
    } catch (error) {
      report.cleanupError = error.message; report.status = "failed"; report.exitStatus = 1;
    }
    await new Promise(done => setImmediate(done));
    // Check after removing potentially large dependency trees, as close to hook
    // return as possible. Git offers no lock spanning hook return and commit.
    if (report.candidateTree) {
      try {
        report.finalTree = indexTree("final");
        report.finalHead = head(); report.finalHeadRef = headRef();
        report.candidateUnchanged = report.finalTree === report.candidateTree
          && report.finalHead === report.head && report.finalHeadRef === report.headRef;
        if (!report.candidateUnchanged) throw new Error("Staged candidate or HEAD changed during validation; rerun validation for the new candidate");
      } catch (error) { report.status = "failed"; report.error = error.stack ?? error.message; report.exitStatus = 1; }
    }
    if (cancellation) {
      report.status = "cancelled"; report.cancellationSignal = cancellation;
      report.exitStatus = cancellation === "SIGINT" ? 130 : 143;
    }
    report.endedAt = new Date().toISOString();
    try { save(); }
    finally { for (const [signal, handler] of handlers) process.removeListener(signal, handler); }
  }
  console.log(`${label} ${(staged ? report.candidateTree : report.head) ?? "capture"}: ${report.status}. Report: ${reportPath}`);
  if (report.error) console.error(report.error);
  return { exitStatus: report.exitStatus, report, reportPath };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try { process.exitCode = (await validateStaged()).exitStatus; }
  catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; }
}

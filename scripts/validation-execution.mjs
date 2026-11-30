import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { delimiter, dirname, resolve, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { assertRootBuildPublication } from "./validation-build-publication.mjs";

const hash = input => createHash("sha256").update(input).digest("hex");
const fileIdentity = stat => [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");

// Compare the same private checkout around a candidate assertion failure.
// Metadata covers ignored build outputs and installed packages as well as source.
function checkoutIdentity(root) {
  const digest = createHash("sha256");
  function visit(path) {
    const stat = lstatSync(path, { bigint: true });
    digest.update(path + "\0" + fileIdentity(stat) + "\0");
    if (stat.isDirectory()) {
      for (const name of readdirSync(path).sort()) visit(resolve(path, name));
    } else if (stat.isSymbolicLink()) {
      const target = readlinkSync(path);
      if (!resolve(dirname(path), target).startsWith(root + sep)) throw new Error(`Link escapes private checkout: ${relative(root, path)}`);
      digest.update(target + "\0");
    } else if (!stat.isFile()) throw new Error(`Unexpected checkout entry: ${relative(root, path)}`);
  }
  visit(root);
  return digest.digest("hex");
}
// Hook-local Git variables (especially GIT_INDEX_FILE) must never redirect a
// validation child back into the developer's checkout.
export function validationEnvironment() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !name.startsWith("GIT_") && !/^npm_config_(?:prefix|local_prefix|workspace|workspaces)$/i.test(name)));
  // npm run prepends the caller's dependency binaries. The isolated npm
  // processes add their own paths, so remove the paths from the outer checkout.
  const inheritedBins = new Set();
  for (let dir = process.env.npm_config_local_prefix; dir; dir = dirname(dir)) {
    inheritedBins.add(resolve(dir, "node_modules/.bin"));
    if (dirname(dir) === dir) break;
  }
  if (env.PATH && inheritedBins.size) env.PATH = env.PATH.split(delimiter).filter(dir => !inheritedBins.has(dir)).join(delimiter);
  return env;
}
export function sourceIdentity(root, env = validationEnvironment(), npmVersion) {
  const git = args => spawnSync("git", args, { cwd: root, encoding: "utf8", env });
  const head = git(["rev-parse", "HEAD"]);
  const listing = git(["ls-files", "-co", "--exclude-standard", "-z"]);
  if (head.status !== 0 || listing.status !== 0) throw new Error("Cannot record validation source identity");
  const digest = createHash("sha256");
  // Contents, not absolute paths or personal Git settings. Include unstaged and
  // untracked inputs. README is human-owned and outside validation configuration.
  for (const file of [...new Set(listing.stdout.split("\0").filter(Boolean))].sort()) {
    if (/(^|\/)README\.md$/.test(file)) continue;
    const path = resolve(root, file);
    digest.update(file + "\0");
    digest.update(existsSync(path) ? readFileSync(path) : "<deleted>");
  }
  const version = name => {
    const file = resolve(root, `node_modules/${name}/package.json`);
    return npmVersion && !existsSync(file) ? undefined : JSON.parse(readFileSync(file, "utf8")).version;
  };
  return { recordedAt: new Date().toISOString(), head: head.stdout.trim(), sourceSha256: digest.digest("hex"), node: process.version,
    platform: process.platform, architecture: process.arch, typescript: version("typescript"), tsx: version("tsx"), esbuild: version("esbuild"),
    npm: npmVersion ?? spawnSync("npm", ["--version"], { cwd: root, encoding: "utf8", env }).stdout?.trim() };
}

// Capture both complete output trees, including file membership and replacement
// metadata. Equal bytes rewritten by another writer are still a conflict. This
// digest is an invocation-local guard, never a saved success/reuse permission.
function rootBuildArtifacts(root) {
  for (const path of ["dist/index.js", "dist/index.d.ts", "dist/hson-schema.mjs",
    ".hson/compiler-input/tsconfig.json/tsconfig.json", ".hson/compiler-input/tsconfig.json/manifest.json"]) {
    if (!existsSync(resolve(root, path))) throw new Error(`Missing root build prerequisite artifact: ${path}`);
  }
  const digest = createHash("sha256");
  function visit(path) {
    const file = resolve(root, path);
    const before = lstatSync(file, { bigint: true });
    if (before.isSymbolicLink() || !before.isDirectory() && !before.isFile()) throw new Error(`Unsafe root build artifact: ${path}`);
    if (path.endsWith("/.publishing.json")) throw new Error("Root build publication is incomplete");
    digest.update(path + "\0" + fileIdentity(before) + "\0");
    if (before.isDirectory()) for (const name of readdirSync(file).sort()) visit(`${path}/${name}`);
    else digest.update(readFileSync(file));
    if (fileIdentity(before) !== fileIdentity(lstatSync(file, { bigint: true }))) throw new Error(`Root build artifact changed during capture: ${path}`);
  }
  visit("dist"); visit(".hson/compiler-input/tsconfig.json");
  return digest.digest("hex");
}

// Process-level wall durations only. No per-test or CPU-time claims are made.
// Output can be inherited or captured in full; exit semantics stay with the caller.
export async function runStages({ root, mode, stages, preflight, checkInventory, preflightSkippedBecause = "Not applicable to setup", configuration, certification,
  identify = () => sourceIdentity(root, certification?.environment("gate"), certification?.toolchain.npm), identity = identify(), execute,
  rootBuildPrerequisites = {}, collectAll = false, reportRoot, captureOutput = false, blockedStages = {}, cancelled = () => null, assertSource }) {
  const diagnostic = mode === "sweep" || mode === "sweep-setup";
  const parent = reportRoot ?? resolve(root, "tmp/validation-timing");
  mkdirSync(parent, { recursive: true });
  const folder = mkdtempSync(resolve(parent, `${new Date().toISOString().replaceAll(":", "-")}-${process.pid}-`));
  const eventFile = resolve(folder, "events.jsonl");
  const publicationFile = resolve(folder, "root-build-publication.jsonl");
  writeFileSync(eventFile, "");
  const reportPath = resolve(folder, "report.json");
  const report = { schemaVersion: 1, mode, clock: "wall (monotonic durations; UTC timestamps)", identity,
    configuration, configurationSha256: hash(JSON.stringify(configuration)), startedAt: new Date().toISOString(),
    stages: [{ name: "inventory-preflight", status: "pending" }, ...stages.map(stage => ({ name: stage.name, command: stage.command, status: "pending" }))],
    nestedObservation: "Node preload observes child_process calls and Node process lifetimes. Non-Node descendants and explicitly replaced environments may be unobservable; missing end events remain incomplete.",
    cancellationPolicy: process.platform === "win32" ? "Terminate and reap the direct child; descendant cleanup is incomplete on Windows."
      : "Each stage owns a new process group. On cancellation, timeout, abnormal exit or surviving descendants send SIGTERM, then SIGKILL after 1000 ms, only to that group; reap the direct child.",
    rootBuildInvocations: 0, rootBuildReuses: 0 };
  if (diagnostic) report.label = "DIAGNOSTIC — NOT CERTIFICATION";
  const save = () => {
    writeFileSync(reportPath + ".tmp", JSON.stringify(report, null, 2) + "\n");
    renameSync(reportPath + ".tmp", reportPath);
  };
  save();
  const runStart = performance.now();
  let stoppedBy = null;
  let exitStatus = 0;
  let inventory;
  let typeOnlySuites = new Set();
  const fallbackRegistrations = new Map(stages.filter(stage => stage.fallbackRegistration).map(stage => [stage.name, stage.fallbackRegistration]));
  const registrationFor = name => inventory?.commands?.[name] ?? fallbackRegistrations.get(name);
  const events = [];
  const eventsByStage = new Map();
  let eventOffset = 0;
  const collectEvents = () => {
    const contents = readFileSync(eventFile, "utf8");
    for (const line of contents.slice(eventOffset).split("\n").filter(Boolean)) {
      try {
        const event = JSON.parse(line);
        if (!eventsByStage.has(event.stage)) eventsByStage.set(event.stage, []);
        eventsByStage.get(event.stage).push(event);
        events.push(event);
      }
      catch { report.observationIncomplete = true; exitStatus ||= 1; }
    }
    eventOffset = contents.length;
  };
  const caseCompletionFor = (name, processId) => {
    const stageEvents = eventsByStage.get(name) ?? [];
    const registration = registrationFor(name);
    const registeredEntrypoints = new Set(registration?.suites?.filter(path => !typeOnlySuites.has(path))
      .map(path => `<repo>/${path.split(sep).join("/")}`));
    const processThread = event => `${event.pid}:${event.threadId}`;
    const registeredReporters = new Set(stageEvents.filter(event =>
      event.type === "process-start" && registeredEntrypoints.has(event.entrypoint?.split(sep).join("/"))).map(processThread));
    // Descendants share the observation stream. Only the stage leader and
    // processes or threads executing a registered entrypoint count as results.
    const reportsResult = event => event.pid === processId && event.threadId === 0
      || registeredReporters.has(processThread(event));
    const starts = stageEvents.filter(event => event.type === "suite-start" && reportsResult(event));
    const ends = stageEvents.filter(event => event.type === "suite-end" && reportsResult(event));
    // terminal() requires completed cases, no active cases, and a consistent
    // status. Another suite/process/thread cannot complete this emitter.
    const sameEmitter = (start, end) => start.id === end.id && start.pid === end.pid && start.threadId === end.threadId;
    const incomplete = starts.some(start => ends.filter(end => sameEmitter(start, end)).length !== 1)
      || ends.some(end => !starts.some(start => sameEmitter(start, end)))
      || Boolean(registration?.caseReporting && starts.length === 0);
    const failed = ends.some(end => !["pass", "skip", "unsupported"].includes(end.status));
    const suites = starts.map(start => {
      const emitted = stageEvents.filter(event => sameEmitter(start, event));
      const begun = emitted.filter(event => event.type === "case-start");
      const finished = new Map(emitted.filter(event => event.type === "case-end").map(event => [event.caseId, event.status]));
      const reached = new Set(begun.map(event => event.caseId));
      return { suiteId: start.suiteId, pid: start.pid, threadId: start.threadId, emitterId: start.id,
        status: emitted.find(event => event.type === "suite-end")?.status ?? "aborted",
        casesStarted: begun.length, casesCompleted: finished.size,
        ...(certification ? { skippedCases: [...finished].filter(([, status]) => ["skip", "unsupported"].includes(status))
          .map(([caseId, status]) => ({ caseId, status })) } : {}),
        unfinished: begun.filter(event => !finished.has(event.caseId)).map(event => event.caseId),
        failedCases: [...finished].filter(([, status]) => ["fail", "error", "cancelled"].includes(status))
          .map(([caseId, status]) => ({ caseId, status })),
        notReached: start.plannedCases?.filter(caseId => !reached.has(caseId)) ?? null };
    });
    return { status: incomplete ? "incomplete" : failed ? "failed" : starts.length ? "passed" : "not-required",
      suitesStarted: starts.length, suitesCompleted: ends.length, suites };
  };
  function requiredCompletion(row, registration, result, stage) {
    const cases = row.caseCompletion;
    if (cases.status === "incomplete") return { status: "incomplete", reason: "Required suite did not emit its terminal result" };
    if (cases.status === "failed") return { status: "failed", reason: "Required suite reported failure" };
    if (cases.suites.some(suite => suite.status === "unsupported" || suite.skippedCases.some(test => test.status === "unsupported"))) {
      return { status: "unavailable", reason: "Required suite or case was unsupported" };
    }
    if (cases.suites.some(suite => suite.status === "skip" || suite.skippedCases.length)) {
      return { status: "skipped", reason: "Required suite or case was skipped" };
    }
    if (registration?.usesNativeTests) return { status: "unknown", reason: "Required native tests need a producer-bound completion witness" };
    if (cases.suites.length) {
      if (cases.suites.some(suite => !suite.casesCompleted || suite.unfinished.length || suite.notReached?.length)) {
        return { status: "incomplete", reason: "Required suite did not complete its cases" };
      }
      // A terminal attests to its selected Node producer. A composite npm
      // command only qualifies when every leg has its own attributable witness.
      const commands = (row.executedCommand ?? row.command).split(/\s+&&\s+/);
      const entrypoints = commands.map(command => {
        const direct = /^node (?:--import=tsx )?([./\w-]+\.(?:mts|mjs|cjs|ts))(?: [./\w=:-]+)*$/.exec(command);
        return direct && "<repo>/" + relative(root, resolve(root, direct[1])).split(sep).join("/");
      });
      const starts = (eventsByStage.get(row.name) ?? []).filter(event => event.type === "process-start" && event.threadId === 0);
      if (!stage.hasLifecycle && new Set(entrypoints).size === commands.length && entrypoints.every(entrypoint => {
        if (!entrypoint) return false;
        const owners = starts.filter(event => event.entrypoint === entrypoint);
        return owners.length === 1 && cases.suites.some(suite => suite.pid === owners[0].pid && suite.threadId === 0);
      })) {
        return { status: "passed", witness: "suite-terminal" };
      }
      return { status: "unknown", reason: "A suite terminal does not establish all command legs completed" };
    }
    if (row.rootBuildPublication) return { status: "passed", witness: "root-build-publication" };
    if (stage.hasLifecycle || !/^tsc -p [./\w-]+\.json(?: --noEmit)?$/.test(row.command)) {
      return { status: "unknown", reason: "Required command has no supported producer completion witness" };
    }

    const observed = eventsByStage.get(row.name) ?? [];
    const owner = event => event.pid === result.processId && event.threadId === 0;
    const dispatch = observed.find(event => owner(event) && event.type === "command-start"
      && event.arguments?.[0] === "-c" && event.arguments[1] === row.command);
    const compiler = "node_modules/typescript/bin/tsc";
    const executable = "node_modules/.bin/tsc";
    const localBinary = resolve(root, executable);
    const producers = observed.filter(event => event.type === "process-start" && event.threadId === 0
      && ["<repo>/" + executable, "<repo>/" + compiler].includes(event.entrypoint));
    if (dispatch && observed.some(event => event.type === "command-end" && event.id === dispatch.id && event.exitStatus === 0)
      && existsSync(localBinary) && realpathSync(localBinary) === resolve(root, compiler)
      && producers.length === 1 && observed.some(event => event.type === "process-end" && event.threadId === 0
        && event.pid === producers[0].pid && event.exitStatus === 0)) {
      return { status: "passed", witness: "typescript-compiler" };
    }
    return { status: "incomplete", reason: "Required TypeScript compiler did not report completed dispatch" };
  }
  function classifyFailure(row) {
    if (row.name === "inventory-preflight") return "inventory";
    if (["incomplete", "unknown", "skipped", "unavailable"].includes(row.completion?.status)) return "required-completion";
    if (row.error || row.signal || row.cleanup?.status === "incomplete"
      || row.name.startsWith("install-")) return "environment-or-setup";
    if (row.caseCompletion?.suites.some(suite => ["fail", "error"].includes(suite.status)
      && suite.failedCases.some(test => test.status === "fail"))) return "assertion";
    // A monitor event describes the process that emitted it. A descendant's
    // failure can be handled by its parent, even if their exit codes match.
    const fatal = row.exitStatus === 1 && (eventsByStage.get(row.name) ?? []).find(event =>
      event.type === "uncaught-error" && event.pid === row.processId && event.threadId === 0 && event.fatalByDefault);
    if (fatal) return fatal.kind;
    if (row.exitStatus === 0 && row.caseCompletion?.status === "incomplete") return "incomplete-suite";
    return "unclassified-process";
  }
  function registeredTestFailure(row, entrypoint) {
    if (!entrypoint || row.status !== "failed" || row.error || row.signal || row.cleanup
      || row.diagnosticStopReason || report.observationIncomplete) return;
    const suites = row.caseCompletion?.suites ?? [];
    if (suites.some(suite => suite.status === "error" || suite.failedCases.some(testCase => testCase.status === "error"))) {
      return "environment-or-setup";
    }
    if (row.caseCompletion?.status === "incomplete" || suites.some(suite =>
      suite.unfinished.length || suite.status === "cancelled" || suite.failedCases.some(testCase => testCase.status === "cancelled"))) {
      return "incomplete-suite";
    }
    if (row.exitStatus !== 1) return;
    const observed = eventsByStage.get(row.name) ?? [];
    const starts = observed.filter(event => event.type === "process-start");
    const ends = observed.filter(event => event.type === "process-end");
    const commands = observed.filter(event => event.type === "command-start");
    const results = observed.filter(event => event.type === "command-end");
    const test = starts.find(event => event.entrypoint === `<repo>/${entrypoint}` && event.pid !== row.processId);
    if (!test || starts.length !== 2 || ends.length !== 2 || !starts.some(event => event.pid === row.processId)
      || starts.some(event => event.threadId !== 0)
      || ![row.processId, test.pid].every(pid => ends.some(event => event.pid === pid && event.threadId === 0 && event.exitStatus === 1))
      || commands.length !== 1 || results.length !== 1 || commands[0].pid !== row.processId
      || commands[0].arguments?.length !== 2 || commands[0].arguments[0] !== "-c" || commands[0].arguments[1] !== row.command
      || results[0].id !== commands[0].id || results[0].exitStatus !== 1 || results[0].signal || results[0].error) return;
    const errors = observed.filter(event => event.type === "uncaught-error");
    if (errors.length) {
      const [error] = errors;
      return errors.length === 1 && error.pid === test.pid && error.threadId === 0 && error.fatalByDefault
        ? error.kind : "unclassified-process";
    }
    if (suites.some(suite => suite.pid === test.pid && suite.status === "fail"
      && suite.failedCases.some(testCase => testCase.status === "fail"))) return "assertion";
  }
  let rootBuild = null;
  const reuseEnabled = stages.some(stage => Object.hasOwn(rootBuildPrerequisites, stage.name));
  const identityHash = value => {
    const { recordedAt, ...current } = value;
    return hash(JSON.stringify(current));
  };
  const inputIdentity = () => identityHash(identify());
  function assertRootBuild() {
    if (!rootBuild) throw new Error("Missing successful root build prerequisite in this validation invocation");
    if (inputIdentity() !== rootBuild.inputs) throw new Error("Root build prerequisite is stale: source, configuration or tooling changed");
    if (rootBuildArtifacts(root) !== rootBuild.artifacts) throw new Error("Root build prerequisite artifacts changed: conflicting writer");
    // The existing verifier also replays compiler dependency reads, failed
    // lookups and glob membership, including inputs ignored by Git.
    rootBuild.verify(resolve(root, "tsconfig.json"));
  }
  const observe = pathToFileURL(resolve(import.meta.dirname, "validation-observer.mjs")).href;
  const observePublication = pathToFileURL(resolve(import.meta.dirname, "validation-build-publication.mjs")).href;
  let cancellation = cancelled();
  let active = null;
  const handlers = new Map();
  for (const signal of ["SIGINT", "SIGTERM"]) {
    const handler = () => {
      cancellation ??= signal;
      active?.stop();
    };
    handlers.set(signal, handler);
    process.on(signal, handler);
  }
  function launch(executable, args, options) {
    return new Promise(resolveResult => {
      // A private POSIX group also contains npm's shell and its children. Never
      // enumerate or signal unrelated processes, or the runner's own group.
      const grouped = process.platform !== "win32";
      const { timeout, ...spawnOptions } = options;
      const child = spawn(executable, args, { ...spawnOptions, detached: grouped });
      let error;
      let deadline;
      let escalation;
      let escalationDone;
      let stopping = false;
      let cleanupError;
      const signal = name => {
        try {
          if (grouped && child.pid) process.kill(-child.pid, name);
          else child.kill(name);
        } catch (failure) { if (failure.code !== "ESRCH") cleanupError ??= failure; }
      };
      const stop = () => {
        if (stopping) return;
        stopping = true;
        signal("SIGTERM");
        // Keep this timer even if the group leader exits first: its descendants
        // may still hold the group and ignore SIGTERM.
        escalationDone = new Promise(done => {
          escalation = setTimeout(() => { signal("SIGKILL"); done(); }, 1000);
        });
      };
      active = { stop };
      if (timeout) deadline = setTimeout(() => { error = new Error("Stage timed out"); stop(); }, timeout);
      child.once("error", failure => { error ??= failure; if (child.pid) stop(); });
      // 'exit' reaps the leader before 'close'. Descendants may still own stdio
      // or the group, so begin cleanup here and finish it before the next stage.
      child.once("exit", (status, childSignal) => {
        // In a sweep a nonzero exit can be ordinary if the group is already gone.
        if ((!diagnostic && status !== 0) || childSignal) stop();
        else if (grouped && child.pid) {
          // Successful shells can also leave background writers behind.
          try { process.kill(-child.pid, 0); stop(); }
          catch (failure) { if (failure.code !== "ESRCH") { cleanupError ??= failure; stop(); } }
        }
      });
      child.once("close", async (status, childSignal) => {
        clearTimeout(deadline);
        if (child.pid && ((!diagnostic && status !== 0) || childSignal || error)) stop();
        if (stopping) await escalationDone;
        clearTimeout(escalation);
        // kill() only queues a signal. Do not release the stage while the owned
        // group still exists; the OS may not have scheduled/reaped its members.
        if (stopping && grouped && child.pid) {
          const until = performance.now() + 1000;
          let groupError;
          while (true) {
            try { process.kill(-child.pid, 0); }
            catch (failure) {
              if (failure.code === "ESRCH") break;
              // Darwin can report EPERM during reaping. It is not evidence of
              // absence: retry within the bound, then report incomplete cleanup.
              groupError = failure;
            }
            if (performance.now() >= until) {
              cleanupError ??= groupError ?? new Error("Owned process group remains after SIGKILL");
              break;
            }
            await new Promise(done => setTimeout(done, 10));
          }
        }
        active = null;
        resolveResult({ status, signal: childSignal, error, processId: child.pid,
          ...(stopping ? { cleanup: { scope: grouped ? "owned-process-group" : "direct-child",
            status: cleanupError ? "incomplete" : grouped ? "complete" : "descendants-unverified",
            ...(cleanupError ? { error: cleanupError.message } : {}) } } : {}) });
      });
      if (cancellation) stop();
    });
  }
  async function timed(row, run) {
    row.startedAt = new Date().toISOString(); row.status = "running"; save();
    const begin = performance.now();
    try {
      const result = await run();
      row.exitStatus = result.status; row.signal = result.signal ?? null;
      if (result.processId !== undefined) row.processId = result.processId;
      if (result.error) row.error = result.error.message;
      if (result.cleanup) row.cleanup = result.cleanup;
      const completed = !certification || row.completion?.status === "passed";
      row.status = cancellation ? "cancelled" : completed && result.status === 0 && !result.signal && !result.error && result.cleanup?.status !== "incomplete"
        && !(diagnostic && (result.cleanup || report.observationIncomplete))
        && !["failed", "incomplete"].includes(row.caseCompletion?.status) ? "passed" : "failed";
    } catch (error) { row.status = "failed"; row.exitStatus = 1; row.error = error.message; }
    try { assertSource?.(); }
    catch (error) {
      if (row.status !== "cancelled") row.status = "failed";
      row.failureKind = "checkout-integrity";
      row.diagnosticStopReason = `Cannot verify captured tracked source: ${error.message}`;
    }
    row.endedAt = new Date().toISOString(); row.wallMs = performance.now() - begin;
    save();
    return row.status === "passed";
  }
  try {
    if (!preflight) {
      Object.assign(report.stages[0], certification && !certification.rootReady
        ? { status: "blocked", blockedBecause: ["install-root"] }
        : { status: "skipped", skippedBecause: preflightSkippedBecause });
      save();
    } else if (!await timed(report.stages[0], async () => {
      inventory = await preflight();
      if (inventory) {
        typeOnlySuites = new Set(inventory.suites?.filter(suite => suite.context === "typescript-project").map(suite => suite.identity));
        const contents = JSON.stringify(inventory, null, 2) + "\n";
        const inventoryPath = resolve(folder, "inventory.json");
        writeFileSync(inventoryPath, contents);
        report.inventory = { path: relative(reportRoot ? folder : root, inventoryPath), sha256: hash(contents) };
      }
      if (certification && inventory) {
        const requirements = new Set(stages.flatMap(stage => inventory.commands?.[stage.name]?.requirements ?? []));
        report.hosts = await certification.probeHosts(requirements);
      }
      checkInventory?.(inventory);
      if (certification && !inventory) throw new Error("Required inventory produced no result");
      if (certification) report.stages[0].completion = { status: "passed", witness: "validated-inventory" };
      return { status: 0 };
    })) {
      if (diagnostic || !collectAll || report.stages[0].failureKind === "checkout-integrity") stoppedBy = "inventory-preflight";
      exitStatus = 1;
      console.error(report.stages[0].error ?? report.stages[0].diagnosticStopReason);
    }
    for (const [index, stage] of stages.entries()) {
      const row = report.stages[index + 1];
      // Yield between stages so pending signals are handled before another launch.
      await new Promise(done => setImmediate(done));
      cancellation ??= cancelled();
      if (cancellation) { stoppedBy = `cancelled: ${cancellation}`; exitStatus = cancellation === "SIGINT" ? 130 : 143; }
      if (stoppedBy) { row.status = "skipped"; row.skippedBecause = stoppedBy; save(); continue; }
      const registration = registrationFor(stage.name);
      const preparations = [...(stage.preparation ?? [])];
      if (certification && registration?.nestedCommands?.some(command => command.startsWith("editors/vscode-hson:"))) {
        preparations.push("install-editor");
      }
      const dependencies = [...(stage.dependsOn ?? [])];
      if (collectAll && stage.name !== "build" && (Object.hasOwn(rootBuildPrerequisites, stage.name)
        || inventory?.commands?.[stage.name]?.prerequisites?.includes("root build output"))) dependencies.push("build");
      row.dependsOn = [...new Set(dependencies)];
      const blocked = row.dependsOn.filter(name => report.stages.find(prior => prior.name === name)?.status !== "passed");
      if (certification) {
        const failedPreparations = [...new Set(preparations)].filter(name =>
          name === "install-root" ? !certification.rootReady : !certification.editorReady);
        if (failedPreparations.length) blocked.unshift(...failedPreparations);
      }
      if (Object.hasOwn(blockedStages, stage.name) || blocked.length) {
        row.status = diagnostic ? "skipped" : "blocked";
        row.blockedBecause = Object.hasOwn(blockedStages, stage.name) ? blockedStages[stage.name] : blocked;
        exitStatus ||= 1; save(); continue;
      }
      const unavailable = registration?.requirements?.filter(name => report.hosts?.[name]?.status === "unavailable");
      if (unavailable?.length) {
        row.status = "unavailable";
        row.unavailableBecause = Object.fromEntries(unavailable.map(name => [name, report.hosts[name].reason]));
        exitStatus ||= 1; save(); continue;
      }
      console.log(`[${index + 1}/${stages.length}] ${stage.name}`);
      const candidate = mode === "sweep" && stage.name.startsWith("test:") &&
        /^node (?:--import=tsx )?(tests\/[\w-]+\.acceptance\.m[jt]s)$/.exec(stage.command)?.[1];
      const entrypoint = candidate && registration?.suites.includes(candidate)
        && registration.requirements.every(requirement => ["node", "typescript-tooling"].includes(requirement)) ? candidate : null;
      let before, integrityError;
      const passed = await timed(row, async () => {
        if (diagnostic && process.platform === "win32") throw new Error("Owned process-group cleanup is unavailable");
        if (entrypoint) {
          try { before = checkoutIdentity(root); }
          catch (error) { integrityError = error.message; }
        }
        let executable = stage.executable ?? (certification ? process.execPath : "npm");
        let args = stage.args ?? [...(certification ? [certification.npmScript] : []), "run", stage.name];
        const body = Object.hasOwn(rootBuildPrerequisites, stage.name) ? rootBuildPrerequisites[stage.name] : undefined;
        const building = reuseEnabled && stage.name === "build";
        let inputs;
        if (building) {
          rootBuild = null;
          if (stage.executable || stage.args) throw new Error("Root build prerequisite requires the registered npm build");
          inputs = inputIdentity();
          if (inputs !== identityHash(identity)) throw new Error("Root build prerequisite inputs changed since validation started");
          writeFileSync(publicationFile, "");
        }
        if (body) {
          if (stage.command !== `npm run build && ${body}` || stage.executable || stage.args
            || !/^node --import=tsx tests\/[\w-]+\.acceptance\.mts$/.test(body)) throw new Error(`Root build prerequisite wrapper changed: ${stage.name}`);
          assertRootBuild();
          executable = process.execPath; args = body.split(" ").slice(1);
          row.executedCommand = body;
          row.rootBuildPrerequisite = { stage: "build", inputsSha256: rootBuild.inputs, artifactsSha256: rootBuild.artifacts };
        }
        stage.beforeLaunch?.();
        let log;
        let result;
        try {
          if (captureOutput) {
            row.log = `${index + 1}.log`;
            log = openSync(resolve(folder, row.log), "w", 0o600);
            save();
          }
          const environment = stage.environment ?? (certification ? certification.environment("gate") : validationEnvironment());
          const cwd = stage.cwd ?? root;
          result = await (execute ?? launch)(executable, args, {
            cwd, stdio: log === undefined ? "inherit" : ["ignore", log, log], ...(stage.timeout ? { timeout: stage.timeout } : {}),
            env: { ...environment, PWD: cwd, INIT_CWD: cwd,
              HSON_VALIDATION_EVENTS: eventFile, HSON_VALIDATION_ROOT: root, HSON_VALIDATION_STAGE: stage.name,
              HSON_VALIDATION_BUILD_PUBLICATION: building ? publicationFile : "",
              NODE_OPTIONS: `${environment.NODE_OPTIONS ?? ""} --import=${observe}${building ? ` --import=${observePublication}` : ""}`.trim() },
          });
        } finally { if (log !== undefined) closeSync(log); }
        collectEvents();
        row.caseCompletion = caseCompletionFor(stage.name, result.processId);
        if (result.status === 0 && !result.signal && !result.error && !cancellation) {
          stage.afterSuccess?.();
          if (building) {
            const artifacts = rootBuildArtifacts(root);
            // Independent producer evidence must agree with disk before this
            // snapshot can authorize reuse. assertRootBuild below then fences
            // changes between the snapshot, evidence check and admission.
            assertRootBuildPublication(root, publicationFile);
            if (inputIdentity() !== inputs) throw new Error("Root build prerequisite inputs changed during build");
            const { verify_schema_compiler_project: verify } = await import(pathToFileURL(resolve(root, "dist/internal/hson-schema/compiler-project-watch.js")).href);
            rootBuild = { inputs, artifacts, verify };
            assertRootBuild();
            if (certification) row.rootBuildPublication = { artifactsSha256: artifacts };
          }
          if (body) { assertRootBuild(); report.rootBuildReuses++; }
          if (certification) row.completion = requiredCompletion(row, registration, result, stage);
        }
        return result;
      });
      if (!passed) {
        const testFailure = registeredTestFailure(row, entrypoint);
        if (testFailure) row.failureKind = testFailure;
        if (testFailure === "environment-or-setup") row.diagnosticStopReason = "Registered test reported a setup or execution error";
        if (testFailure === "incomplete-suite") row.diagnosticStopReason = "Registered test result was incomplete or cancelled";
        if (testFailure === "assertion") {
          try {
            if (!before) throw new Error(integrityError ?? "Private checkout integrity could not be confirmed");
            if (checkoutIdentity(root) !== before) throw new Error("Private checkout changed during the failed test");
            row.diagnosticContinuation = "verified-assertion";
          } catch (error) { row.diagnosticStopReason = error.message; }
        }
        if ((!collectAll || stage.name === "build") && !row.diagnosticContinuation) rootBuild = null;
        exitStatus = row.exitStatus || 1;
        if (diagnostic && !row.diagnosticContinuation) {
          row.diagnosticStopReason ??= row.error ?? row.cleanup?.error ?? (row.cleanup ? "Process cleanup was required"
            : entrypoint ? "Ordinary assertion failure and environment integrity could not be confirmed" : "Required or composite command failed");
          stoppedBy = stage.name;
        } else if (!diagnostic && ((!collectAll && !stage.continueOnFailure)
          || row.cleanup?.status === "incomplete" || row.failureKind === "checkout-integrity")) stoppedBy = stage.name;
      }
    }
    collectEvents();
    // Include late observable evidence from descendants without extending their
    // lifetime or changing process ownership. Earlier failures stay failures.
    for (const [index, stage] of stages.entries()) {
      const row = report.stages[index + 1];
      if (!row.caseCompletion) continue;
      row.caseCompletion = caseCompletionFor(row.name, row.processId);
      if (row.status === "passed" && certification) row.completion = requiredCompletion(row, registrationFor(row.name), row, stage);
      if (row.status === "passed" && (["failed", "incomplete"].includes(row.caseCompletion.status)
        || certification && row.completion?.status !== "passed")) {
        row.status = "failed"; exitStatus ||= 1;
      }
    }
    for (const row of report.stages.filter(row => row.status === "failed")) row.failureKind ??= classifyFailure(row);
    report.stageCounts = Object.fromEntries(["passed", "failed", "skipped", "blocked", "cancelled", ...(certification ? ["unavailable"] : [])]
      .map(status => [status, report.stages.filter(row => row.status === status).length]));
    report.rootBuildInvocations = events.filter(event => event.type === "process-start" && event.rootBuild).length;
    if (cancellation) exitStatus = cancellation === "SIGINT" ? 130 : 143;
    report.status = cancellation ? "cancelled" : exitStatus === 0 ? "passed" : "failed";
    if (cancellation) report.cancellationSignal = cancellation;
    report.endedAt = new Date().toISOString(); report.wallMs = performance.now() - runStart; report.exitStatus = exitStatus;
    report.events = relative(reportRoot ? folder : root, eventFile);
    report.nestedCommands = events.filter(event => event.type === "command-start").length;
    save();
    console.log(`Validation report: ${relative(root, reportPath)} (${report.rootBuildInvocations} root build invocations)`);
    return { exitStatus, report, reportPath, eventFile };
  } finally {
    for (const [signal, handler] of handlers) process.removeListener(signal, handler);
  }
}

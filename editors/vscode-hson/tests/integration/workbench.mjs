import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, constants, openSync } from "node:fs";
import { access, lstat, mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { runChild } from "../../../../scripts/validation-job.mjs";
import { monitor_appearance_ui } from "./appearance-driver.mjs";
import { monitor_binding_colors } from "./binding-colors.mjs";
import { createRenderer } from "./workbench-renderer.mjs";

export const editorExecutable = "/Applications/Visual Studio Code.app/Contents/MacOS/Code";
const testedVersion = "1.148.0";
const testedCommit = "661626d0e72f97806550790a98fb87116c9db825";

function preflightError(stage, detail) {
  return new Error(`[${stage}] ${detail}`);
}

export async function verifyEditorExecutable(path = process.env.HSON_VSCODE_EXECUTABLE ?? editorExecutable) {
  if (process.platform !== "darwin" || process.arch !== "arm64") {
    throw preflightError("wrong workbench host", "Hidden verification requires Apple silicon macOS");
  }
  let executable;
  try {
    executable = await realpath(path);
    if (executable.split("/").slice(-3).join("/") !== "Contents/MacOS/Code" || !(await stat(executable)).isFile()) {
      throw Error("expected a regular executable at Contents/MacOS/Code");
    }
    await access(executable, constants.X_OK);
  } catch (error) {
    throw preflightError(error.code === "ENOENT" ? "missing workbench" : "invalid workbench executable",
      `${path}: ${error.message}. Set HSON_VSCODE_EXECUTABLE to the signed ${testedVersion} app executable.`);
  }

  const contents = resolve(dirname(executable), "..");
  const app = dirname(contents);
  const appRoot = join(contents, "Resources/app");
  let product;
  try { product = JSON.parse(await readFile(join(appRoot, "product.json"), "utf8")); }
  catch (error) { throw preflightError("invalid workbench executable", `${app}: cannot read product identity: ${error.message}`); }
  if (product?.version !== testedVersion || product?.commit !== testedCommit) {
    throw preflightError("wrong workbench identity",
      `${app} is ${product?.version ?? "unknown version"}/${product?.commit ?? "unknown commit"}. Expected ${testedVersion}/${testedCommit}.`);
  }

  const signature = spawnSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", app], { encoding: "utf8", timeout: 15000 });
  if (signature.status !== 0) {
    throw preflightError("workbench signature verification failed",
      `${app}: cannot verify code signature: ${signature.error?.message ?? signature.stderr?.trim() ?? signature.status}`);
  }
  // Display mode writes its identity to stderr, even on success.
  const publisher = spawnSync("/usr/bin/codesign", ["-dvv", app], { encoding: "utf8", timeout: 5000 });
  if (publisher.status !== 0) {
    throw preflightError("workbench signature verification failed", `${app}: cannot read signer: ${publisher.error?.message ?? publisher.stderr?.trim()}`);
  }
  if (!/^Authority=Developer ID Application: Microsoft Corporation \(UBF8T346G9\)$/m.test(publisher.stderr ?? "")) {
    throw preflightError("wrong workbench identity",
      `${app}: the required Microsoft Corporation signing identity could not be verified (${publisher.error?.message ?? "check the app signature"})`);
  }
  // The pinned VS Code also checks for Portable Mode beside the app
  // after inherited VSCODE_PORTABLE has been cleared.
  const portableData = "target" in product ? undefined
    : join(dirname(app), product.portable || `${product.applicationName}-portable-data`);
  return { executable, appRoot, portableData, version: product.version, commit: product.commit };
}

function below(root, path) {
  const child = relative(root, path);
  return child && child !== ".." && !child.startsWith(".." + sep) && !isAbsolute(child);
}

// Inspect every writable component before creating any of the directories.
async function checkOwnedPath(root, path, { file = false, existing = false } = {}) {
  const target = resolve(path);
  assert(below(root, target), "Test path escaped its owned root: " + target);
  let current = root;
  for (const part of relative(root, target).split(sep)) {
    current = join(current, part);
    const info = await lstat(current).catch(error => {
      if (error.code !== "ENOENT" || existing) throw error;
    });
    if (info) {
      const valid = file && current === target ? info.isFile() && info.nlink === 1 : info.isDirectory();
      assert(valid, "Unsafe writable test path: " + current);
    }
  }
}

function environment(root, extra) {
  const cleared = Object.fromEntries(Object.entries({ ...process.env, ...extra }).filter(([name]) =>
    !/^(VSCODE_|ELECTRON_|DYLD_|NODE_OPTIONS$|NODE_PATH$|NODE_REPL_EXTERNAL_MODULE$)/.test(name)));
  return { ...cleared, TMPDIR: root };
}

function requireSeparateRoots(distinct) {
  for (const [index, path] of distinct.entries()) {
    assert(!distinct.slice(index + 1).some(other => path === other || below(path, other) || below(other, path)),
      "Workspace, user and extension directories must be separate: " + path);
  }
}

async function isolation({ root, user, extensions, workspace, portableData }) {
  const run = activeRun;
  assert(run && !run.interruption, "Launch requires an active, uninterrupted editor verification run");
  processTable();
  if (portableData) {
    const portable = await lstat(portableData).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    assert(!portable, "VS Code Portable Mode can override private profiles: " + portableData);
  }
  assert((await stat(root)).isDirectory(), "Expected a private run directory: " + root);
  requireSeparateRoots([user, extensions, ...(workspace === undefined ? [] : [workspace])]);
  const data = ["shared", "downloads", "agents-user", "agents-extensions", "agents-plugins"];
  const paths = [user, extensions, ...data.map(name => join(user, name))];
  for (const path of paths) await checkOwnedPath(root, path);
  if (workspace) {
    await checkOwnedPath(root, workspace, { existing: true });
    await checkOwnedPath(root, join(workspace, ".vscode", "settings.json"), { file: true });
    await checkOwnedPath(root, join(user, "User", "settings.json"), { file: true });
  }
  const names = ["user-data-dir", "extensions-dir", "shared-data-dir", "extensions-download-dir",
    "agents-user-data-dir", "agents-extensions-dir", "agent-plugins-dir"];
  for (const path of paths) await mkdir(path, { recursive: true, mode: 0o700 });
  const actual = await Promise.all(paths.map(path => realpath(path)));
  const workspacePath = workspace === undefined ? [] : [await realpath(workspace)];
  requireSeparateRoots([actual[0], actual[1], ...workspacePath]);
  for (const path of actual) assert(below(root, path), "Test path escaped its owned root: " + path);
  return actual.map((path, index) => `--${names[index]}=${path}`);
}

async function isolationPreflight(action) {
  try { return await action(); }
  catch (error) { throw preflightError("workbench isolation prerequisites failed", error.message); }
}

function processTable() {
  return execFileSync("/bin/ps", ["-axo", "pid=,ppid=,pgid=,lstart="], { encoding: "utf8", timeout: 4000 })
    .trim().split("\n").map(line => {
      const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S.*)$/.exec(line);
      if (!match) throw Error("Could not read owned-process birth times");
      return { pid: Number(match[1]), parent: Number(match[2]), group: Number(match[3]), birth: match[4] };
    });
}

function trackTree(rootPid, owned, snapshot) {
  // ps normally emits children in PID order. Iterate so children created before
  // a PID wrap are tracked as well.
  let changed;
  do {
    changed = false;
    const alive = new Set(snapshot.filter(({ pid, birth }) => owned.get(pid) === birth).map(({ pid }) => pid));
    for (const { pid, parent, group, birth } of snapshot) {
      if (owned.has(pid) || pid === process.pid || !(pid === rootPid || group === rootPid || alive.has(parent))) continue;
      owned.set(pid, birth);
      changed = true;
    }
  } while (changed);
}

async function reapDescendants(owned) {
  const live = () => processTable().filter(({ pid, birth }) => owned.get(pid) === birth);
  const signal = (name) => {
    for (const { pid } of live()) {
      try { process.kill(pid, name); }
      catch (error) { if (error.code !== "ESRCH") throw error; }
    }
  };
  // VS Code can finish while a detached fixture watcher is still handling
  // the extension's shutdown signal. Give it a bounded chance to exit itself.
  for (let count = 0; count < 10 && live().length; count++) await pause(75);
  const leftovers = live().map(({ pid }) => pid);
  if (leftovers.length) {
    signal("SIGTERM");
    for (let count = 0; count < 10 && live().length; count++) await pause(75);
    signal("SIGKILL");
    for (let count = 0; count < 10 && live().length; count++) await pause(75);
    assert.equal(live().length, 0, "Test descendants survived cleanup");
  }
  return leftovers;
}

let activeRun;

export async function withEditorRun(task) {
  assert(!activeRun, "Editor verification runs must have independent process owners");
  const run = activeRun = { cleanups: [] };
  const handlers = ["SIGINT", "SIGTERM"].map(signal => [signal, () => {
    run.interruption ??= signal;
    run.stop?.();
  }]);
  for (const [signal, handler] of handlers) process.on(signal, handler);
  try {
    await task(cleanup => run.cleanups.push(cleanup));
  } finally {
    try {
      for (const cleanup of run.cleanups.reverse()) await cleanup();
    } finally {
      for (const [signal, handler] of handlers) process.off(signal, handler);
      activeRun = undefined;
    }
  }
  assert(!run.interruption, "Editor verification interrupted by " + run.interruption);
}

async function supervised(command, args, { root, env, timeout, logPath, onSpawn, onStart, finish }) {
  const run = activeRun;
  assert(run && !run.interruption, "Launch requires an active, uninterrupted editor verification run");
  const owned = new Map();
  let interval, observerError;
  const log = logPath === undefined ? "inherit" : openSync(logPath, "wx", 0o600);
  let outcome;
  try {
    outcome = await runChild(command, args, {
      cwd: root, env, log, timeout, exitDrainMs: 750,
      supervise(callback) { run.stop = callback; if (run.interruption) run.stop?.(); },
      onSpawn(pid) {
        const collect = () => {
          try { trackTree(pid, owned, processTable()); }
          catch (error) { observerError ??= error; run.stop?.(); }
        };
        collect();
        interval = setInterval(collect, 75);
        onSpawn?.(pid);
        onStart?.();
      },
    });
  } catch (error) {
    throw preflightError("workbench launch failed", `${command}: ${error.message}`);
  } finally {
    clearInterval(interval);
    try {
      await finish?.();
    } finally {
      try {
        const leftovers = await reapDescendants(owned);
        if (leftovers.length) throw preflightError("workbench process cleanup incomplete", "Detached descendants required cleanup: " + leftovers.join(", "));
      } finally {
        if (logPath !== undefined) {
          closeSync(log);
          process.stdout.write(await readFile(logPath, "utf8"));
        }
      }
    }
  }
  if (outcome.launchError) throw preflightError("workbench launch failed", `${command}: ${outcome.launchError}`);
  if (observerError) throw preflightError("workbench process cleanup incomplete", observerError.message);
  if (outcome.cleanupError || outcome.leftover) {
    throw preflightError("workbench process cleanup incomplete", outcome.cleanupError ?? "Owned process group outlived the workbench");
  }
  const failure = run.interruption ?? (outcome.timedOut ? `timed out after ${timeout} ms` : outcome.signal);
  if (failure || outcome.code !== 0) {
    throw preflightError("workbench execution failed", `${command}: ${failure ?? "exit " + outcome.code}`);
  }
  return outcome.processId;
}

export async function installEditorVsix({ executable, root, user, extensions, archive }) {
  const editor = await verifyEditorExecutable(executable);
  const flags = await isolationPreflight(async () => {
    root = await realpath(root);
    user = resolve(user);
    extensions = resolve(extensions);
    const cli = join(editor.appRoot, "out/cli.js");
    assert((await stat(cli)).isFile(), "Missing workbench installer entry: " + cli);
    return isolation({ root, user, extensions, portableData: editor.portableData });
  });
  return supervised(editor.executable, [join(editor.appRoot, "out/cli.js"), ...flags,
    "--use-inmemory-secretstorage", "--disable-telemetry", "--install-extension", archive, "--force"], {
    root, env: { ...environment(root), ELECTRON_RUN_AS_NODE: "1" }, timeout: 90000,
  });
}

export async function runEditorWorkbench({
  executable, root, workspace, user, extensions, development, tests, trusted = true,
  ui = false, colors = false, env = {}, timeout = 180000, reservedDurability = false,
}) {
  const editor = await verifyEditorExecutable(executable);
  const nonce = "HSON Verification " + randomUUID();
  const flags = await isolationPreflight(async () => {
    root = await realpath(root);
    assert(typeof workspace === "string" && workspace.length > 0, "The workbench requires a private workspace path");
    workspace = resolve(workspace);
    user = resolve(user);
    extensions = resolve(extensions);
    assert(tests || reservedDurability, "The stock hidden workbench requires an extension test entry point");
    assert(!tests || !reservedDurability, "Durability requires normal startup with real persistent storage");
    if (tests) {
      tests = resolve(tests);
      assert((await stat(tests)).isFile(), "Invalid extension test entry point: " + tests);
    }
    development = [development].flat().map(path => resolve(path));
    if (reservedDurability) {
      const console = execFileSync("/usr/sbin/ioreg", ["-n", "Root", "-d1"], { encoding: "utf8", timeout: 5000 });
      assert(console.includes('"kCGSSessionOnConsoleKey"=Yes') && !console.includes('"CGSSessionScreenIsLocked"=Yes'),
        "Durability requires a separately reserved unlocked console");
    }
    const flags = await isolation({ root, user, extensions, workspace, portableData: editor.portableData });
    async function settings(path, overrides) {
      await mkdir(dirname(path), { recursive: true });
      const prior = await readFile(path, "utf8").then(JSON.parse).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return {};
      });
      await writeFile(path, JSON.stringify({ ...prior, ...overrides }));
    }
    await settings(join(user, "User", "settings.json"), {
      "window.dialogStyle": "custom", "files.simpleDialog.enable": true,
      "window.restoreWindows": "none", "window.nativeTabs": false,
    });
    await settings(join(workspace, ".vscode", "settings.json"), {
      "window.title": nonce,
      "workbench.startupEditor": "none", "chat.disableAIFeatures": true,
      "security.workspace.trust.startupPrompt": "never", "git.enabled": false,
      "extensions.autoCheckUpdates": false, "extensions.autoUpdate": false,
    });
    return flags;
  });
  const logPath = join(root, randomUUID() + ".log");
  const renderer = ui || colors ? createRenderer({ logPath, nonce }) : undefined;
  const monitors = [];
  try {
    return await supervised(editor.executable, [
      ...flags, workspace, "--new-window", "--skip-welcome", "--skip-release-notes", "--skip-add-to-recently-opened",
      "--disable-updates", "--disable-telemetry", "--disable-crash-reporter", "--disable-experiments", "--disable-layout-restore",
      "--use-inmemory-secretstorage", "--use-mock-keychain",
      ...(trusted ? ["--disable-workspace-trust"] : []),
      ...(renderer ? ["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1"] : []),
      ...(tests ? ["--hidden-window", "--extensionTestsPath=" + tests] : []),
      ...development.map(path => "--extensionDevelopmentPath=" + path),
    ], {
      root, env: environment(root, { ...env, HSON_WORKBENCH_MODE: tests ? "hidden" : "reserved" }), logPath, timeout,
      onSpawn(pid) { console.log("HSON_WORKBENCH_STARTED " + JSON.stringify({ pid, hidden: !!tests, trusted, vscode: editor.version })); },
      onStart() {
        if (ui) monitors.push(monitor_appearance_ui(workspace, renderer));
        if (colors) monitors.push(monitor_binding_colors(workspace, renderer));
        // Install handlers immediately so an I/O error cannot become an
        // unhandled rejection while the child is still running.
        for (const monitor of monitors) void monitor.done.catch(() => {});
      },
      async finish() {
        for (const monitor of monitors) monitor.stop();
        renderer?.close();
        await Promise.all(monitors.map(monitor => monitor.done));
      },
    });
  } finally {
    renderer?.close();
    await rm(logPath, { force: true });
  }
}

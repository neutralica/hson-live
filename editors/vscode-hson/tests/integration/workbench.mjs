import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, openSync } from "node:fs";
import { mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { runChild } from "../../../../scripts/validation-job.mjs";
import { monitor_appearance_ui } from "./appearance-driver.mjs";
import { monitor_binding_colors } from "./binding-colors.mjs";
import { createRenderer } from "./workbench-renderer.mjs";

export const editorExecutable = "/Applications/Visual Studio Code.app/Contents/MacOS/Code";
const testedVersion = "1.148.0";
const testedCommit = "661626d0e72f97806550790a98fb87116c9db825";

export async function verifyEditorExecutable(path = process.env.HSON_VSCODE_EXECUTABLE ?? editorExecutable) {
  assert(process.platform === "darwin" && process.arch === "arm64",
    "Hidden editor verification requires the qualified Apple silicon macOS host");
  const executable = await realpath(path);
  const contents = resolve(dirname(executable), "..");
  const app = dirname(contents);
  assert.equal(basenameForExecutable(executable), "Contents/MacOS/Code", "Expected a macOS VS Code app executable");
  const appRoot = join(contents, "Resources/app");
  const product = JSON.parse(await readFile(join(appRoot, "product.json"), "utf8"));
  assert.deepEqual([product.version, product.commit], [testedVersion, testedCommit],
    "Hidden editor verification requires the qualified VS Code build");
  const signature = spawnSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", app], { encoding: "utf8", timeout: 15000 });
  assert.equal(signature.status, 0, "Unable to verify the VS Code signature: " + (signature.stderr ?? signature.error));
  // Display mode writes its identity to stderr, even on success.
  const publisher = spawnSync("/usr/bin/codesign", ["-dvv", app], { encoding: "utf8", timeout: 5000 });
  assert.match(publisher.stderr, /Authority=Developer ID Application: Microsoft Corporation \(UBF8T346G9\)/);
  return { executable, appRoot, version: product.version, commit: product.commit };
}

function basenameForExecutable(executable) {
  return executable.split("/").slice(-3).join("/");
}

async function ownedPath(root, path) {
  const target = await realpath(path);
  const below = relative(root, target);
  assert(below && !isAbsolute(below) && !below.startsWith(".."), "Test path escaped its owned root: " + target);
  return target;
}

function environment(root, extra) {
  const cleared = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(VSCODE_|ELECTRON_|DYLD_|NODE_OPTIONS$|NODE_PATH$|NODE_REPL_EXTERNAL_MODULE$)/.test(name)));
  return { ...cleared, ...extra, TMPDIR: root };
}

async function isolation({ root, user, extensions }) {
  const data = ["user", "extensions", "shared", "downloads", "agents-user", "agents-extensions", "agents-plugins"];
  const names = ["user-data-dir", "extensions-dir", "shared-data-dir", "extensions-download-dir",
    "agents-user-data-dir", "agents-extensions-dir", "agent-plugins-dir"];
  return Promise.all(data.map(async (name, index) => {
    const path = index === 0 ? user : index === 1 ? extensions : join(user, name);
    await mkdir(path, { recursive: true });
    return "--" + names[index] + "=" + await ownedPath(root, path);
  }));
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
  // Check that process inspection is available before a workbench can start.
  processTable();
  const owned = new Map();
  let interval, observerError;
  const log = logPath === undefined ? "inherit" : openSync(logPath, "wx", 0o600);
  let outcome;
  try {
    outcome = await runChild(command, args, {
      cwd: root, env: environment(root, env), log, timeout,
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
  } finally {
    clearInterval(interval);
    try {
      await finish?.();
    } finally {
      try {
        const leftovers = await reapDescendants(owned);
        assert.deepEqual(leftovers, [], "Test workbench left detached descendants");
      } finally {
        if (logPath !== undefined) {
          closeSync(log);
          process.stdout.write(await readFile(logPath, "utf8"));
        }
      }
    }
  }
  assert(!observerError, String(observerError));
  assert.deepEqual([outcome.code, outcome.signal, run.interruption, outcome.timedOut, outcome.launchError, outcome.leftover, outcome.cleanupError],
    [0, null, undefined, undefined, undefined, false, undefined], "Unsuccessful or incomplete VS Code process");
  return outcome.processId;
}

export async function installEditorVsix({ executable, root, user, extensions, archive }) {
  root = await realpath(root);
  const flags = await isolation({ root, user, extensions });
  const editor = await verifyEditorExecutable(executable);
  return supervised(editor.executable, [join(editor.appRoot, "out/cli.js"), ...flags,
    "--use-inmemory-secretstorage", "--disable-telemetry", "--install-extension", archive, "--force"], {
    root, env: { ELECTRON_RUN_AS_NODE: "1" }, timeout: 90000,
  });
}

export async function runEditorWorkbench({
  executable, root, workspace, user, extensions, development, tests, trusted = true,
  ui = false, colors = false, env = {}, timeout = 180000, reservedDurability = false,
}) {
  root = await realpath(root);
  workspace = await ownedPath(root, workspace);
  assert(tests || reservedDurability, "The stock hidden workbench requires an extension test entry point");
  assert(!tests || !reservedDurability, "Durability requires normal startup with real persistent storage");
  if (tests) await stat(tests);
  if (reservedDurability) {
    const console = execFileSync("/usr/sbin/ioreg", ["-n", "Root", "-d1"], { encoding: "utf8", timeout: 5000 });
    assert(console.includes('"kCGSSessionOnConsoleKey"=Yes') && !console.includes('"CGSSessionScreenIsLocked"=Yes'),
      "Durability requires a separately reserved unlocked console");
  }
  const flags = await isolation({ root, user, extensions });
  const userSettingsPath = join(user, "User", "settings.json");
  await mkdir(dirname(userSettingsPath), { recursive: true });
  const userSettings = await readFile(userSettingsPath, "utf8").then(JSON.parse).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return {};
  });
  await writeFile(userSettingsPath, JSON.stringify({
    ...userSettings, "window.dialogStyle": "custom", "files.simpleDialog.enable": true,
    "window.restoreWindows": "none", "window.nativeTabs": false,
  }));
  const nonce = "HSON Verification " + randomUUID();
  await mkdir(join(workspace, ".vscode"), { recursive: true });
  const settingsPath = join(workspace, ".vscode", "settings.json");
  const settings = await readFile(settingsPath, "utf8").then(JSON.parse).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return {};
  });
  Object.assign(settings, {
    "window.title": nonce,
    "workbench.startupEditor": "none", "chat.disableAIFeatures": true,
    "security.workspace.trust.startupPrompt": "never", "git.enabled": false,
    "extensions.autoCheckUpdates": false, "extensions.autoUpdate": false,
  });
  await writeFile(settingsPath, JSON.stringify(settings));
  const logPath = join(root, randomUUID() + ".log");
  const renderer = ui || colors ? createRenderer({ logPath, nonce }) : undefined;
  const monitors = [];
  try {
    const editor = await verifyEditorExecutable(executable);
    return await supervised(editor.executable, [
      ...flags, workspace, "--new-window", "--skip-welcome", "--skip-release-notes", "--skip-add-to-recently-opened",
      "--disable-updates", "--disable-telemetry", "--disable-crash-reporter", "--disable-experiments", "--disable-layout-restore",
      "--use-inmemory-secretstorage", "--use-mock-keychain",
      ...(trusted ? ["--disable-workspace-trust"] : []),
      ...(renderer ? ["--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1"] : []),
      ...(tests ? ["--hidden-window", "--extensionTestsPath=" + tests] : []),
      ...[development].flat().map(path => "--extensionDevelopmentPath=" + path),
    ], {
      root, env: { ...env, HSON_WORKBENCH_MODE: tests ? "hidden" : "reserved" }, logPath, timeout,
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

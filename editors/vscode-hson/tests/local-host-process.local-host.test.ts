import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { LocalHostController, launch_local_host_child } from "../src/local-host-controller.js";
import { local_process, own_local_process } from "../src/local-host-process.js";
import { parse_local_host_child_message, type LocalHostChildMessage } from "../src/local-host-protocol.js";
import { resolve_local_host_project, type ResolvedLocalHostProject } from "../src/local-host-project.js";

const extensionRoot = resolve(__dirname, "..");
const repositoryRoot = resolve(__dirname, "../../..");
const runnerPath = join(extensionRoot, "dist", "local-host-runner.cjs");
const temporaryRoots: string[] = [];

function workspace(name: string, disposeBody = ""): string {
  const root = mkdtempSync(join(tmpdir(), `hson-local-host-${name}-`));
  temporaryRoots.push(root);
  mkdirSync(join(root, "dist"), { recursive: true });
  mkdirSync(join(root, "node_modules"), { recursive: true });
  symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
  writeFileSync(join(root, "dist", "app.mjs"), `
export const application = {
  name: ${JSON.stringify(name)},
  requests: [
    { method: "GET", path: "/hello", handle() { return new Response(${JSON.stringify(`hello:${name}`)}); } },
    { method: "GET", path: "/pid", handle() { return new Response(String(process.pid)); } }
  ],
  dispose() { ${disposeBody} }
};
`);
  return root;
}

function lines(path: string): string[] {
  try { return readFileSync(path, "utf8").trim().split("\n").filter(Boolean); } catch { return []; }
}

function gatedWorkspace(name: string, applicationSource: (log: string) => string): Readonly<{ root: string; log: string }> {
  const root = mkdtempSync(join(tmpdir(), `hson-local-host-${name}-`));
  temporaryRoots.push(root);
  const log = join(root, "lifecycle.txt");
  mkdirSync(join(root, "dist"), { recursive: true });
  mkdirSync(join(root, "node_modules"), { recursive: true });
  symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
  writeFileSync(join(root, "dist", "app.mjs"), applicationSource(log));
  return Object.freeze({ root, log });
}

function fakeDelayedLiveHost(root: string, log: string): void {
  const packageRoot = join(root, "node_modules", "hson-live");
  mkdirSync(join(packageRoot, "dist"), { recursive: true });
  writeFileSync(join(packageRoot, "package.json"), JSON.stringify({ name: "hson-live", version: "9.0.0-test", type: "module", exports: { "./livehost/node": { import: "./dist/node.js" } } }));
  writeFileSync(join(packageRoot, "dist", "node.js"), `
import { appendFileSync } from "node:fs";
const log = ${JSON.stringify(log)};
export function assert_supported_livehost_node_runtime() {}
export async function start_node_application_host({ applications }) {
  appendFileSync(log, "host-start\\n");
  await new Promise(resolve => process.on("message", message => {
    if (message?.type === "stop") { appendFileSync(log, "host-stop-observed\\n"); resolve(); }
  }));
  return {
    httpUrl: "http://127.0.0.1:47891", port: 47891,
    async dispose() {
      appendFileSync(log, "host-dispose\\n");
      for (const application of applications) await application.dispose();
    }
  };
}
`);
}

async function resolved(root: string): Promise<ResolvedLocalHostProject> {
  return resolve_local_host_project(root, root, { entry: "dist/app.mjs", applicationExport: "application", nodeExecutable: process.execPath, port: 0 });
}

async function waitFor(condition: () => boolean, message: string, timeout = 5_000): Promise<void> {
  const deadline = Date.now() + timeout;
  while (!condition()) {
    if (Date.now() >= deadline) throw new Error(message);
    await new Promise(resolveWait => setTimeout(resolveWait, 20));
  }
}

function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function main(): Promise<void> {
try {
  const firstRoot = workspace("first");
  const pids: number[] = [];
  const controller = new LocalHostController(firstRoot, {
    runnerPath,
    launch(project, runner) {
      const child = launch_local_host_child(project, runner);
      if (child.pid !== undefined) pids.push(child.pid);
      return child;
    },
  });
  const first = await controller.start(await resolved(firstRoot));
  assert.equal(first.state, "running");
  assert.ok(first.httpUrl); assert.ok(first.port && first.port > 0);
  assert.deepEqual(await (await fetch(`${first.httpUrl}/healthz`)).json(), { ready: true, applications: [{ name: "first", ready: true }] });
  assert.equal(await (await fetch(`${first.httpUrl}/hello`)).text(), "hello:first");
  const restarted = await controller.restart(await resolved(firstRoot));
  assert.equal(restarted.state, "running");
  assert.equal(pids.length, 2); assert.notEqual(pids[0], pids[1]);
  await controller.stop();
  await waitFor(() => pids.every(pid => !alive(pid)), "stopped and restarted children remained alive");

  const reservation = createServer();
  await new Promise<void>(resolveListen => reservation.listen(0, "127.0.0.1", resolveListen));
  const reserved = reservation.address();
  assert.ok(reserved && typeof reserved !== "string");
  const stablePort = reserved.port;
  await new Promise<void>(resolveClose => reservation.close(() => resolveClose()));
  const stableRoot = workspace("stable-port");
  const stableProject = await resolve_local_host_project(stableRoot, stableRoot, { entry: "dist/app.mjs", applicationExport: "application", nodeExecutable: process.execPath, port: stablePort });
  const stable = new LocalHostController(stableRoot, { runnerPath });
  const stableFirst = await stable.start(stableProject);
  assert.equal(stableFirst.httpUrl, `http://127.0.0.1:${stablePort}`);
  const conflictingRoot = workspace("port-conflict");
  const conflictingProject = await resolve_local_host_project(conflictingRoot, conflictingRoot, { entry: "dist/app.mjs", applicationExport: "application", nodeExecutable: process.execPath, port: stablePort });
  const conflicting = new LocalHostController(conflictingRoot, { runnerPath });
  await assert.rejects(conflicting.start(conflictingProject), new RegExp(`port ${stablePort} is already in use`));
  assert.equal(conflicting.snapshot.failure?.evidence.code, "EADDRINUSE");
  assert.equal(conflicting.snapshot.failure?.evidence.cause?.code, "EADDRINUSE");
  assert.match(conflicting.snapshot.failure?.evidence.cause?.stack ?? "", /listen/);
  await conflicting.dispose();
  const stableSecond = await stable.restart(stableProject);
  assert.equal(stableSecond.httpUrl, stableFirst.httpUrl);
  await stable.dispose();

  const alphaRoot = workspace("alpha"), betaRoot = workspace("beta");
  const alphaPids: number[] = [], betaPids: number[] = [];
  const make = (root: string, observed: number[]) => new LocalHostController(root, { runnerPath, launch(project, runner) { const child = launch_local_host_child(project, runner); if (child.pid !== undefined) observed.push(child.pid); return child; } });
  const alpha = make(alphaRoot, alphaPids), beta = make(betaRoot, betaPids);
  const [alphaReady, betaReady] = await Promise.all([alpha.start(await resolved(alphaRoot)), beta.start(await resolved(betaRoot))]);
  assert.notEqual(alphaReady.port, betaReady.port);
  assert.equal(await (await fetch(`${alphaReady.httpUrl}/hello`)).text(), "hello:alpha");
  assert.equal(await (await fetch(`${betaReady.httpUrl}/hello`)).text(), "hello:beta");
  process.kill(alphaPids[0]!, "SIGKILL");
  await waitFor(() => alpha.snapshot.state === "failed", "crashed child did not enter failed state");
  assert.equal(beta.snapshot.state, "running");
  await Promise.all([alpha.dispose(), beta.dispose()]);
  await waitFor(() => [...alphaPids, ...betaPids].every(pid => !alive(pid)), "multi-project child remained alive after disposal");

  const hungRoot = workspace("hung", "return new Promise(() => {});");
  let hungChild: ChildProcess | undefined;
  const logs: string[] = [];
  const hung = new LocalHostController(hungRoot, { runnerPath, shutdownTimeoutMs: 50, forceExitTimeoutMs: 250, output: (_channel, text) => logs.push(text), launch(project, runner) { hungChild = launch_local_host_child(project, runner); return hungChild; } });
  await hung.start(await resolved(hungRoot));
  const hungPid = hungChild?.pid;
  assert.ok(hungPid);
  await hung.dispose();
  await waitFor(() => !alive(hungPid), "forced child remained alive after controller disposal");
  assert.ok(logs.some(line => line.includes("forcing termination")));

  const moduleGate = gatedWorkspace("module-gate", log => `
import { appendFileSync } from "node:fs";
const log = ${JSON.stringify(log)};
appendFileSync(log, "module-start\\n");
await new Promise(resolve => process.on("message", message => {
  if (message?.type === "stop") { appendFileSync(log, "module-stop-observed\\n"); resolve(); }
}));
appendFileSync(log, "module-finished\\n");
export function application() {
  appendFileSync(log, "factory-called\\n");
  return { name: "module-gate", dispose() { appendFileSync(log, "application-dispose\\n"); } };
}
`);
  const moduleController = new LocalHostController(moduleGate.root, { runnerPath });
  const moduleStart = assert.rejects(moduleController.start(await resolved(moduleGate.root)), /stopped before readiness/);
  await waitFor(() => lines(moduleGate.log).includes("module-start"), "module loading gate did not start");
  await moduleController.stop(); await moduleStart;
  assert.deepEqual(lines(moduleGate.log), ["module-start", "module-stop-observed", "module-finished"]);

  const directGate = gatedWorkspace("direct-gate", log => `
import { appendFileSync } from "node:fs";
const log = ${JSON.stringify(log)};
export const application = { name: "direct-gate", dispose() { appendFileSync(log, "application-dispose\\n"); } };
appendFileSync(log, "module-start\\n");
await new Promise(resolve => process.on("message", message => {
  if (message?.type === "stop") { appendFileSync(log, "module-stop-observed\\n"); resolve(); }
}));
appendFileSync(log, "module-finished\\n");
`);
  const directController = new LocalHostController(directGate.root, { runnerPath });
  const directStart = assert.rejects(directController.start(await resolved(directGate.root)), /stopped before readiness/);
  await waitFor(() => lines(directGate.log).includes("module-start"), "direct application loading gate did not start");
  await directController.stop(); await directStart;
  assert.deepEqual(lines(directGate.log), ["module-start", "module-stop-observed", "module-finished", "application-dispose"]);

  const invalidBatch = gatedWorkspace("invalid-batch", log => `
import { appendFileSync } from "node:fs";
const log = ${JSON.stringify(log)};
const valid = { name: "valid", dispose() { appendFileSync(log, "application-dispose\\n"); } };
export const application = [valid, {}, valid];
`);
  const invalidController = new LocalHostController(invalidBatch.root, { runnerPath });
  await assert.rejects(invalidController.start(await resolved(invalidBatch.root)), /must be a LiveHostApplication/);
  await waitFor(() => lines(invalidBatch.log).includes("application-dispose"), "valid Application from failed batch was abandoned");
  await invalidController.dispose();
  assert.deepEqual(lines(invalidBatch.log), ["application-dispose"]);

  const factoryGate = gatedWorkspace("factory-gate", log => `
import { appendFileSync } from "node:fs";
const log = ${JSON.stringify(log)};
export async function application() {
  appendFileSync(log, "factory-start\\n");
  await new Promise(resolve => process.on("message", message => {
    if (message?.type === "stop") { appendFileSync(log, "factory-stop-observed\\n"); resolve(); }
  }));
  return { name: "factory-gate", dispose() { appendFileSync(log, "application-dispose\\n"); } };
}
`);
  const factoryController = new LocalHostController(factoryGate.root, { runnerPath });
  const factoryStart = assert.rejects(factoryController.start(await resolved(factoryGate.root)), /stopped before readiness/);
  await waitFor(() => lines(factoryGate.log).includes("factory-start"), "async factory gate did not start");
  await factoryController.stop(); await factoryStart;
  assert.deepEqual(lines(factoryGate.log), ["factory-start", "factory-stop-observed", "application-dispose"]);

  const hostRoot = mkdtempSync(join(tmpdir(), "hson-local-host-host-gate-"));
  temporaryRoots.push(hostRoot);
  const hostLog = join(hostRoot, "lifecycle.txt");
  mkdirSync(join(hostRoot, "dist"), { recursive: true });
  writeFileSync(join(hostRoot, "dist", "app.mjs"), `
import { appendFileSync } from "node:fs";
const log = ${JSON.stringify(hostLog)};
export const application = { name: "host-gate", dispose() { appendFileSync(log, "application-dispose\\n"); } };
`);
  fakeDelayedLiveHost(hostRoot, hostLog);
  const hostController = new LocalHostController(hostRoot, { runnerPath });
  const hostStart = assert.rejects(hostController.start(await resolved(hostRoot)), /stopped before readiness/);
  await waitFor(() => lines(hostLog).includes("host-start"), "LiveHost startup gate did not start");
  await hostController.stop(); await hostStart;
  assert.deepEqual(lines(hostLog), ["host-start", "host-stop-observed", "host-dispose", "application-dispose"]);

  const cancelHost = gatedWorkspace("cancel-host", log => `
import { appendFileSync } from "node:fs";
const log = ${JSON.stringify(log)};
export const application = { name: "cancel-host", dispose() { appendFileSync(log, "application-dispose\\n"); } };
`);
  // Replace the package symlink with a local stub that pauses after accepting custody.
  rmSync(join(cancelHost.root, "node_modules", "hson-live"));
  fakeDelayedLiveHost(cancelHost.root, cancelHost.log);
  writeFileSync(join(cancelHost.root, "node_modules/hson-live/dist/node.js"), `
import { appendFileSync } from "node:fs";
const log = ${JSON.stringify(cancelHost.log)};
export function assert_supported_livehost_node_runtime() {}
export async function start_node_application_host({ applications, signal }) {
  appendFileSync(log, "host-accepted\\n");
  await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
  appendFileSync(log, "host-aborted\\n");
  for (const application of applications) await application.dispose();
  throw signal.reason;
}
`);
  const cancelFailures: unknown[] = [];
  const cancelController = new LocalHostController(cancelHost.root, { runnerPath, onFailure: failure => cancelFailures.push(failure) });
  const cancelStart = assert.rejects(cancelController.start(await resolved(cancelHost.root)), /stopped before readiness/);
  await waitFor(() => lines(cancelHost.log).includes("host-accepted"), "cancellation-aware host did not accept custody");
  await cancelController.stop(); await cancelStart;
  assert.deepEqual(lines(cancelHost.log), ["host-accepted", "host-aborted", "application-dispose"]);
  assert.deepEqual(cancelFailures, []);

  if (process.platform !== "win32") {
    const wrapperRoot = workspace("wrapper", "while (true) {}");
    const wrapper = join(wrapperRoot, "node-wrapper.sh");
    writeFileSync(wrapper, `#!/bin/sh\n${JSON.stringify(process.execPath)} "$@"\n`);
    chmodSync(wrapper, 0o755);
    const wrapperProject = await resolve_local_host_project(wrapperRoot, wrapperRoot, { entry: "dist/app.mjs", applicationExport: "application", nodeExecutable: wrapper, port: 0 });
    assert.equal(wrapperProject.nodeExecutable, process.execPath);
    let actualChild: ChildProcess | undefined;
    const wrapperController = new LocalHostController(wrapperRoot, { runnerPath, shutdownTimeoutMs: 50, forceExitTimeoutMs: 250, launch(project, runner) { actualChild = launch_local_host_child(project, runner); return actualChild; } });
    const wrapperReady = await wrapperController.start(wrapperProject);
    assert.equal(Number(await (await fetch(`${wrapperReady.httpUrl}/pid`)).text()), actualChild?.pid);
    const actualPid = actualChild?.pid; assert.ok(actualPid);
    await wrapperController.stop();
    await waitFor(() => !alive(actualPid), "canonical runner survived forced termination");
  }

  const parentLossRoot = workspace("parent-loss");
  let parentLossChild: ChildProcess | undefined;
  const parentLossController = new LocalHostController(parentLossRoot, { runnerPath, launch(project, runner) { parentLossChild = launch_local_host_child(project, runner); return parentLossChild; } });
  await parentLossController.start(await resolved(parentLossRoot));
  const parentLossPid = parentLossChild?.pid; assert.ok(parentLossPid);
  parentLossChild?.disconnect();
  await waitFor(() => !alive(parentLossPid) && parentLossController.snapshot.state === "failed", "runner survived parent IPC loss or controller missed its close");
  assert.equal(parentLossController.snapshot.state, "failed");

  const cjsRoot = workspace("cjs-default");
  writeFileSync(join(cjsRoot, "dist", "app.cjs"), `module.exports = {
    name: "cjs-default",
    requests: [{ method: "GET", path: "/cjs", handle() { return new Response("cjs-ok"); } }],
    dispose() {}
  };\n`);
  const cjsProject = await resolve_local_host_project(cjsRoot, cjsRoot, { entry: "dist/app.cjs", applicationExport: "default", nodeExecutable: process.execPath, port: 0 });
  const cjsController = new LocalHostController(cjsRoot, { runnerPath });
  const cjsReady = await cjsController.start(cjsProject);
  assert.equal(await (await fetch(`${cjsReady.httpUrl}/cjs`)).text(), "cjs-ok");
  await cjsController.stop();

  const errorRoot = workspace("load-error");
  writeFileSync(join(errorRoot, "dist", "app.mjs"), 'throw new Error("application-load-probe");\n');
  let errorChild: ChildProcess | undefined;
  const errorController = new LocalHostController(errorRoot, { runnerPath, launch(project, runner) { errorChild = launch_local_host_child(project, runner); return errorChild; } });
  await assert.rejects(errorController.start(await resolved(errorRoot)), /application-load-probe/);
  assert.match(errorController.snapshot.failure?.stack ?? "", /app\.mjs:1/);
  assert.doesNotMatch(errorController.snapshot.failure?.stack ?? "", /settleFailure|local-host-controller/);
  assert.equal(errorController.snapshot.failure?.evidence.details, undefined);
  const errorPid = errorChild?.pid; assert.ok(errorPid);
  await waitFor(() => !alive(errorPid), "application-load failure left its runner alive");
  assert.equal(errorController.snapshot.state, "failed");

  const cleanupRoot = workspace("runtime-cleanup", 'throw new Error("distinct-cleanup-probe");');
  writeFileSync(join(cleanupRoot, "dist", "app.mjs"), readFileSync(join(cleanupRoot, "dist", "app.mjs"), "utf8") + `
process.on("message", message => { if (message === "trigger-failure") throw new Error("primary-runtime-probe", { cause: new TypeError("underlying-runtime-probe") }); });`);
  let cleanupChild: ChildProcess | undefined;
  const failures: string[] = [];
  const cleanupController = new LocalHostController(cleanupRoot, { runnerPath,
    launch(project, runner) { cleanupChild = launch_local_host_child(project, runner); return cleanupChild; },
    onFailure: failure => failures.push(failure.message) });
  await cleanupController.start(await resolved(cleanupRoot));
  cleanupChild?.send("trigger-failure");
  await waitFor(() => failures.length === 2 && cleanupChild?.exitCode !== null, "Runtime or distinct cleanup evidence was lost");
  assert.equal(cleanupController.snapshot.failure?.message, "primary-runtime-probe");
  assert.equal(cleanupController.snapshot.failure?.evidence.cause?.message, "underlying-runtime-probe");
  assert.match(JSON.stringify(cleanupController.snapshot.failure?.additional[0]?.evidence), /distinct-cleanup-probe/);
  assert.equal(failures.length, 2, "One runtime primary and one distinct shutdown record");
  await cleanupController.dispose();

  const parsingRoot = workspace("parsing-error");
  writeFileSync(join(parsingRoot, "dist", "app.mjs"), 'import { Hson } from "hson-live"; Hson.document`<main`;');
  const parsing = new LocalHostController(parsingRoot, { runnerPath });
  await assert.rejects(parsing.start(await resolved(parsingRoot)), error => error === parsing.snapshot.failure);
  assert.equal(parsing.snapshot.state, "failed");
  assert.equal(parsing.snapshot.failure?.evidence.code, "HSON_CONTAINER_UNTERMINATED");
  assert.deepEqual(JSON.parse(JSON.stringify(parsing.snapshot.failure?.evidence.details)), { source: { index: 0, line: 1, column: 1 }, operation: "tokenize-hson", stage: "tokenization" });
  await parsing.dispose();

  // These exercise the real IPC socket, including backpressure, not a send stub.
  for (const [name, source] of [
    ["small", 'throw new Error("small-original");'],
    ["unicode", 'throw Object.assign(new Error("unicode-original"), { stack: "original-stack", issues: Array.from({ length: 4 }, () => ({ message: "漢".repeat(16000) })) });'],
    ["near-limit", 'throw Object.assign(new Error("near-limit-original"), { stack: "original-stack", issues: Array.from({ length: 8 }, () => ({ message: "漢".repeat(16000) })) });'],
    ["pending-cleanup", 'export async function application() { queueMicrotask(() => { throw Object.assign(new Error("pending-primary"), { issues: Array.from({ length: 4 }, () => ({ message: "漢".repeat(16000) })) }); }); await new Promise(resolve => setImmediate(resolve)); return { name: "cleanup", dispose() { throw new Error("pending-secondary"); } }; }'],
  ]) {
    const root = workspace("ipc-" + name); writeFileSync(join(root, "dist/app.mjs"), source!);
    const messages: LocalHostChildMessage[] = [], failures: unknown[] = [];
    let child: ChildProcess | undefined;
    const controller = new LocalHostController(root, { runnerPath, launch(project, runner) {
      child = launch_local_host_child(project, runner);
      child.on("message", value => { const message = parse_local_host_child_message(value); assert.ok(message, "Every received record must pass admission"); messages.push(message); });
      return child;
    }, onFailure: failure => failures.push(failure) });
    await assert.rejects(controller.start(await resolved(root)), error => error === controller.snapshot.failure);
    await waitFor(() => child?.exitCode !== null, "IPC runner did not exit");
    assert.equal(child?.exitCode, 1); assert.equal(child?.signalCode, null);
    assert.deepEqual(messages.map(message => message.type), name === "pending-cleanup" ? ["starting", "failure", "failure", "stopped"] : ["starting", "failure", "stopped"]);
    const primary = messages.find(message => message.type === "failure"); assert.ok(primary?.type === "failure");
    assert.equal(controller.snapshot.failure?.evidence, primary.error);
    assert.doesNotMatch(primary.error.message, /disconnect/);
    if (name === "unicode") {
      assert.ok(Buffer.byteLength(JSON.stringify(primary)) > 190_000);
      assert.equal(Array.isArray(primary.error.issues) && primary.error.issues.length, 4);
      assert.equal(JSON.stringify(primary.error.issues), JSON.stringify(Array.from({ length: 4 }, () => ({ message: "漢".repeat(16000) }))));
    }
    if (name === "pending-cleanup") {
      assert.equal(failures.length, 2);
      assert.match(JSON.stringify(controller.snapshot.failure?.additional), /pending-secondary/);
    }
    await controller.dispose();
  }
  for (const mode of ["disconnect", "send-failure", "stop-pending", "unavailable"]) {
    const root = workspace("delivery-" + mode), exitFile = join(root, "exit.txt");
    writeFileSync(join(root, "dist/app.mjs"), `import { writeFileSync } from "node:fs";
      process.on("exit", () => writeFileSync(${JSON.stringify(exitFile)}, String(Date.now())));
      ${mode === "send-failure" ? `const send = process.send; process.send = (message, callback) => send.call(process, message.type === "failure" ? { ...message, invalid: 1n } : message, callback);` : ''}
      throw Object.assign(new Error("delivery-primary"), { stack: "original-stack", issues: Array.from({ length: 8 }, () => ({ message: "漢".repeat(16000) })) });`);
    const child = launch_local_host_child(await resolved(root), runnerPath);
    let stderr = ""; child.stderr?.on("data", chunk => { stderr += chunk; });
    const began = Date.now();
    child.on("message", value => {
      const message = parse_local_host_child_message(value);
      if (message?.type !== "starting") return;
      if (mode === "disconnect" || mode === "stop-pending") {
        const symbol = Object.getOwnPropertySymbols(child).find(key => key.description === "kChannelHandle"); assert.ok(symbol);
        const handle: { readStop(): void; readStart(): void } = Reflect.get(child, symbol);
        handle.readStop();
        setTimeout(() => {
          if (mode === "disconnect") child.disconnect();
          else { child.send({ type: "stop" }, () => undefined); setTimeout(() => handle.readStart(), 100); }
        }, 100);
      }
    });
    if (mode === "unavailable") {
      // Keep the parent alive but prevent its IPC socket from reading. Node's
      // channel handle is used only here to impose deterministic backpressure.
      const symbol = Object.getOwnPropertySymbols(child).find(key => key.description === "kChannelHandle");
      assert.ok(symbol);
      const handle: { readStop(): void } = Reflect.get(child, symbol);
      handle.readStop();
    }
    await waitFor(() => { try { return Number(readFileSync(exitFile, "utf8")) > 0; } catch { return false; } }, "Unavailable receiver held runner beyond drain deadline", 7_000);
    const elapsed = Number(readFileSync(exitFile, "utf8")) - began;
    assert.ok(elapsed < 6_500);
    if (mode === "unavailable") { assert.ok(elapsed >= 4_500, "Expected drain deadline, not dropped queued evidence"); child.disconnect(); }
    await waitFor(() => child.exitCode !== null, "Delivery runner remained alive", 7_000);
    assert.doesNotMatch(stderr, /unhandled|ERR_IPC|MaxListeners/);
  }

  process.stdout.write("ok - real child startup, ESM/CJS loading, startup-stop disposal gates, canonical Node ownership, parent loss, restart, crash, forced stop, and two-project isolation passed\n");
} finally {
  for (const root of temporaryRoots) rmSync(root, { recursive: true, force: true });
}
}

void test("Isolated local host process", main);

void test("Local App waits for its process group across restart, failure, and disposal", { timeout: 15_000 }, async () => {
  if (process.platform === "win32") return;
  const root = mkdtempSync(join(tmpdir(), "hson-local-host-custody-"));
  mkdirSync(join(root, "dist"));
  mkdirSync(join(root, "node_modules"));
  symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
  const leafProgram = 'process.on("SIGTERM", () => {}); setTimeout(() => {}, 10000); process.send("ready", () => process.disconnect());';
  const sentinel = spawn(process.execPath, ["-e", "setTimeout(() => {}, 15000)"], { detached: true, stdio: "ignore" });
  const entry = join(root, "dist", "app.mjs");
  const pids = join(root, "pids");
  const controller = new LocalHostController(root, { runnerPath });
  function fixture(fail = false): void {
    writeFileSync(entry, `
      import { spawn } from "node:child_process";
      import { appendFileSync } from "node:fs";
      const leaf = spawn(process.execPath, ["-e", ${JSON.stringify(leafProgram)}], {
        stdio: ["ignore", "inherit", "inherit", "ipc"]
      });
      await new Promise(resolve => leaf.once("message", resolve));
      leaf.unref();
      appendFileSync(${JSON.stringify(pids)}, process.pid + "\\n");
      ${fail ? 'throw new Error("partial application startup");' : ''}
      export const application = { name: "custody", dispose() {} };
    `);
  }
  function lastGroup(): number {
    const pid = Number(lines(pids).at(-1));
    assert.ok(pid > 0);
    return pid;
  }
  function groupGone(pid: number): void {
    assert.throws(() => process.kill(-pid, 0), { code: "ESRCH" });
    assert.ok(sentinel.pid && alive(sentinel.pid), "Unrelated process was affected");
  }
  try {
    fixture(true);
    const project = await resolved(root);
    await assert.rejects(controller.start(project), /partial application startup/);
    assert.equal(controller.hasChild, false);
    groupGone(lastGroup());

    fixture();
    assert.equal((await controller.start(project)).state, "running");
    const first = lastGroup();
    assert.equal((await controller.restart(project)).state, "running");
    groupGone(first);

    const crashed = lastGroup();
    process.kill(crashed, "SIGKILL");
    await waitFor(() => controller.snapshot.state === "failed" && !controller.hasChild, "Unexpected exit failed to drain its group");
    groupGone(crashed);

    await controller.start(project);
    const stopped = lastGroup();
    await controller.stop();
    assert.equal(controller.snapshot.state, "stopped");
    groupGone(stopped);

    await controller.start(project);
    const disposed = lastGroup();
    await controller.dispose();
    assert.equal(controller.snapshot.state, "stopped");
    groupGone(disposed);
    await assert.rejects(controller.restart(project), /disposed/);
  } finally {
    try { await controller.dispose(); }
    finally {
      sentinel.kill("SIGKILL");
      rmSync(root, { recursive: true, force: true });
    }
  }
});

void test("Darwin keeps group custody after a denied post-exit probe until ESRCH", async t => {
  if (process.platform !== "darwin") return;
  const child = own_local_process(spawn(process.execPath, ["-e", ""], { detached: true, stdio: "ignore" }));
  const owned = local_process(child);
  const pid = child.pid;
  assert.ok(pid);
  assert.equal((await owned.exit).code, 0);
  const kill = process.kill;
  const denied = Object.assign(new Error("permission denied"), { code: "EPERM" });
  const gone = Object.assign(new Error("group absent"), { code: "ESRCH" });
  let result: Error | undefined = denied;
  let probes = 0;
  t.mock.method(process, "kill", (target: number, signal?: NodeJS.Signals | number) => {
    if (target !== -pid) return kill(target, signal);
    assert.equal(signal, 0, "An unconfirmed group must not receive a signal");
    probes++;
    if (result) throw result;
    return true;
  });

  await assert.rejects(owned.terminate(0, 20), error => error === denied);
  assert.ok(probes > 1);
  // A subsequently successful signal-zero probe still doesn't confirm absence.
  result = undefined;
  await assert.rejects(owned.terminate(0, 20), error => error === denied);
  result = gone;
  assert.equal(await owned.terminate(0, 20), false);
  const settledProbes = probes;
  assert.equal(await owned.terminate(0, 20), false);
  assert.equal(probes, settledProbes);
});

void test("Local App links a statically imported local Action after an ordinary TypeScript build", async () => {
  const root = mkdtempSync(join(tmpdir(), "hson-local-action-"));
  const controller = new LocalHostController(root, { runnerPath });
  try {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    writeFileSync(join(root, "browser.mts"), `
export function clicked(x: number, pressed: boolean) {
  if (x !== 7 || pressed !== false) throw new TypeError("Event did not forward its positional arguments.");
  Reflect.set(globalThis, "__testClicked", "yes");
  Reflect.set(globalThis, "__testBeforePublication", document.querySelector("#go")?.textContent);
  return new Promise<null>(() => {});
}
`);
    writeFileSync(join(root, "app.mts"), `
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { clicked as click } from "./browser.mjs";
let allowClick = true;
let allowInformation = true;
let received: unknown;
const locus = hsonLiveMap.locus.create({
  ui: { parts: { button: Hson.part\`<button hson:part id="go"
    event:go={<hson:event on:click num:x=^{click.clientX} :x:num=^{x} {local:CLICK(^{x} false)}
      when={^{click.detail} IS 1} :last:num=^{x}>} "Go: ?{go «x» OR 0}"/>\`,
    hostText: Hson.part\`<output hson:part id="host-sample" "Hosted: ?{page/submit «n» OR 0}"/>\`,
  } },
  page: {
    document: Hson.document\`<html <head/> <body <hson-part lib:at=ui/button/> <hson-part lib:at=ui/hostText/>/>/>\`,
    events: { submit: Hson.event\`<hson:event on="submit-sample" :n:num=^{event.detail.n} {host:SUBMIT(0 false)}>\` },
    access: "shared",
  },
}, { authorizeProjection: ({requested, localActions}) => ({
  ...requested, localActions: allowClick && localActions?.names.includes("CLICK") === true, eventInformation: allowInformation,
}) });
export const application = hsonLiveHost.create({ name: "local-click",
  actions: { CLICK: {
    target: "local", handler: click,
    signature: { parameters: [{ name: "x", type: "num" }, { name: "pressed", type: "bool" }], result: "data", successive: false },
  }, SUBMIT: {
    target: "host", authority: "locus", authorize: () => true,
    signature: { parameters: [{ name: "n", type: "num" }, { name: "enabled", type: "bool" }], result: "data", successive: false },
    handler: (_context, data) => { received = data?.materialize(); },
  } },
  dispose: () => locus.dispose(),
});
application.bind(locus);
application.GET("/", locus.doc.must("page"));
application.GET("/received", () => Response.json(received ?? null));
application.POST("/host-only", () => { allowClick = false; allowInformation = false; return new Response(null, {status: 204}); });
application.POST("/deny-click", () => { allowClick = false; return new Response(null, {status: 204}); });
application.POST("/execution-only", () => {
  allowClick = true;
  allowInformation = false;
  return new Response(null, {status: 204});
});
`);
    execFileSync(process.execPath, [
      join(repositoryRoot, "node_modules/typescript/bin/tsc"), "app.mts", "browser.mts",
      "--module", "NodeNext", "--target", "ES2022", "--strict", "--skipLibCheck", "--outDir", "dist",
    ], { cwd: root, stdio: "inherit" });

    const started = await controller.start(await resolved(root));
    assert.ok(started.httpUrl);
    const { withChrome } = await import(pathToFileURL(join(repositoryRoot, "scripts/pilot/chrome.mjs")).href);
    await withChrome(async ({command, evaluate, until}: {
      command(method: string, options: {url: string}): Promise<unknown>;
      evaluate(expression: string): Promise<unknown>;
      until(expression: string, label: string): Promise<void>;
    }) => {
      await command("Page.navigate", { url: started.httpUrl! });
      await until('globalThis.__p14?.phase === "ready"', "linked Local App receiver ready");
      assert.equal(await evaluate("globalThis.__testClicked"), undefined);
      await evaluate('document.querySelector("#go").dispatchEvent(new MouseEvent("click", { clientX: 7 }))');
      await until('globalThis.__testClicked === "yes" && document.querySelector("#go").textContent === "Go: 0"',
        "an interleaved Action runs but a failed later condition leaves the packet unpublished");
      await evaluate('document.querySelector("#go").dispatchEvent(new MouseEvent("click", { clientX: 7, detail: 1 }))');
      try {
        await until('globalThis.__testBeforePublication === "Go: 0" && document.querySelector("#go").textContent === "Go: 7"',
          "registered local Action ran and the same occurrence published its outgoing field");
      } catch (cause) {
        assert.deepEqual(await evaluate('[globalThis.__testClicked ?? null, document.querySelector("#go").textContent, globalThis.__p14?.errors]'),
          ["yes", "Go: 7", []], String(cause));
      }
      const denied = await fetch(new URL("/deny-click", started.httpUrl), { method: "POST" });
      assert.equal(denied.status, 204);
      await command("Page.navigate", { url: started.httpUrl! });
      await until('globalThis.__p14?.phase === "ready"', "Document read remains granted");
      assert.equal(await evaluate('document.querySelector("#go").textContent'), "Go: 0");
      await evaluate('document.querySelector("#go").dispatchEvent(new MouseEvent("click", { clientX: 9, detail: 1 }))');
      await until('document.querySelector("#go").textContent === "Go: 9"', "information stays available after local execution was withheld");
      assert.equal(await evaluate('globalThis.__testClicked'), undefined);
      const executionOnly = await fetch(new URL("/execution-only", started.httpUrl), {method: "POST"});
      assert.equal(executionOnly.status, 204);
      await command("Page.navigate", { url: started.httpUrl! });
      await until('globalThis.__p14?.phase === "ready"', "execution-only grant ready");
      await evaluate('document.querySelector("#go").dispatchEvent(new MouseEvent("click", { clientX: 7 }))');
      await until('globalThis.__testClicked === "yes"', "Action remains authorized without publication");
      assert.equal(await evaluate('document.querySelector("#go").textContent'), "Go: 0");
      assert.deepEqual(await evaluate('globalThis.__p14?.errors'), []);

      const hostOnly = await fetch(new URL("/host-only", started.httpUrl), {method: "POST"});
      assert.equal(hostOnly.status, 204);
      await command("Page.navigate", { url: started.httpUrl! });
      await until('globalThis.__p14?.phase === "ready"', "host Action grant without either browser-local lane");
      await evaluate('document.dispatchEvent(new CustomEvent("submit-sample", { detail: {} }))');
      await until('fetch("/received").then(r => r.json()).then(v => v?.n === 0 && v?.enabled === false)',
        "host Action received explicit arguments without evaluating its withheld outgoing operand");
      assert.equal(await evaluate('document.querySelector("#host-sample").textContent'), "Hosted: 0");
      assert.deepEqual(await evaluate('globalThis.__p14?.errors'), []);
    });
    await controller.stop();

    const app = join(root, "dist", "app.mjs");
    writeFileSync(app, readFileSync(app, "utf8").replace("{local:CLICK(", "{local:MISSING("));
    await assert.rejects(controller.start(await resolved(root)), /unresolved local Action "MISSING"/);
  } finally {
    await controller.dispose();
    rmSync(root, { recursive: true, force: true });
  }
});

void test("ordinary Local App hosts independent executable Query answers in two browsers", async () => {
  const root = mkdtempSync(join(tmpdir(), "hson-local-query-"));
  const controller = new LocalHostController(root, { runnerPath });
  try {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    writeFileSync(join(root, "browser.mts"), `
const releases = new Map<string, () => void>();
const resumed = new Set<string>();
Object.assign(globalThis, { releaseQuery: (title: string) => releases.get(title)?.(), queryResumed: resumed });
export async function* write(title: string) {
  const next = new Promise<void>(resolve => releases.set(title, resolve));
  yield title.slice(0, 1);
  await next;
  resumed.add(title);
  yield title.slice(0, 2);
}
`);
    writeFileSync(join(root, "app.mts"), `
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { write } from "./browser.mjs";
let allowed = true;
const locus = hsonLiveMap.locus.create({
  input: {json: {title:"Alpha", undisclosed:"secret"}, access:"shared"},
  view: {queries: {
    source: Hson.query\`<hson:query ?{input}>\`,
    title: Hson.query\`<hson:query ?{local:WRITE(?{view/source «title»}) OR "Waiting"}>\`,
    mirror: Hson.query\`<hson:query ?{view/title}>\`,
  }},
  ui: {parts: {
    title: Hson.part\`<h1 hson:part "?{view/title}"/>\`,
    mirror: Hson.part\`<p hson:part "?{view/mirror}"/>\`,
  }},
  page: {document: Hson.document\`<html <head/> <body <hson-part lib:at=ui/title/> <hson-part lib:at=ui/mirror/>/>/>\`, access:"shared"},
}, {authorizeProjection: ({requested, localActions}) => ({...requested,
  localActions: allowed && localActions?.names.includes("WRITE") === true})});
export const application = hsonLiveHost.create({name:"local-query", actions:{WRITE:{target:"local", handler:write}},
  dispose: () => locus.dispose()});
application.bind(locus);
application.GET("/", locus.doc.must("page"));
const state = () => Response.json({rev: locus.rev, input: locus.data.must("input").snap(), html: locus.doc.must("page").render()});
application.GET("/state", state);
application.POST("/change", async request => {
  const change = await request.json();
  if (typeof change.title === "string") await locus.stage(stage => stage.data.must("input").at(["title"]).set(change.title));
  if (typeof change.allowed === "boolean") {
    allowed = change.allowed;
    for (const {sessionId, state} of locus.session.debug().sessions) {
      if (state === "attached") await locus.session.get(sessionId)?.update({libraries:["page", "input"], systemFeatures:["interactions"]});
    }
  }
  return state();
});
`);
    execFileSync(process.execPath, [join(repositoryRoot, "node_modules/typescript/bin/tsc"), "app.mts", "browser.mts",
      "--module", "NodeNext", "--target", "ES2022", "--strict", "--skipLibCheck", "--outDir", "dist"],
    {cwd: root, stdio: "inherit"});
    const started = await controller.start(await resolved(root));
    assert.ok(started.httpUrl);
    const url = started.httpUrl;
    const shell = await fetch(url);
    assert.equal(shell.status, 200);
    assert.doesNotMatch(await shell.text(), /undisclosed|secret/);
    const request = async (path: string, change?: object) => {
      const response = await fetch(new URL(path, url), change === undefined ? undefined : {
        method: "POST", body: JSON.stringify(change), headers: {"content-type": "application/json"},
      });
      assert.equal(response.status, 200, await response.clone().text());
      return response.json();
    };
    const { withChrome } = await import(pathToFileURL(join(repositoryRoot, "scripts/pilot/chrome.mjs")).href);
    type Browser = {
      command(method: string, options?: object): Promise<unknown>;
      evaluate(expression: string): Promise<unknown>;
      until(expression: string, label: string): Promise<void>;
      events: Map<string, unknown[]>;
    };
    await withChrome((first: Browser) => withChrome(async (second: Browser) => {
      const open = async (browser: Browser) => {
        const traffic: unknown[] = [];
        for (const event of ["requestWillBeSent", "webSocketFrameSent", "webSocketFrameReceived", "dataReceived"]) {
          browser.events.set(`Network.${event}`, traffic);
        }
        await browser.command("Network.enable");
        await browser.command("Page.navigate", {url});
        return traffic;
      };
      const answer = (browser: Browser, text: string, rev: number) => browser.until(`
        globalThis.__p14?.phase === "ready" && __p14.acceptedRev === ${rev} && __p14.realizedRev === ${rev}
        && JSON.stringify(__p14.queryText) === ${JSON.stringify(JSON.stringify([text, text]))}
        && document.querySelector("h1").textContent === ${JSON.stringify(text)}
        && document.querySelector("p").textContent === ${JSON.stringify(text)}`, `both HSON text slots and native consumers read ${text} at ${rev}`);
      const traffic = await Promise.all([open(first), open(second)]);
      await Promise.all([answer(first, "A", 0), answer(second, "A", 0)]);
      const initial = await request("/state");
      assert.deepEqual(initial.input, {title:"Alpha", undisclosed:"secret"});
      assert.equal(initial.rev, 0);
      assert.match(initial.html, /<h1>Waiting<\/h1>/);
      const quiet = traffic.map(records => records.length);
      await first.evaluate('releaseQuery("Alpha")');
      await Promise.all([answer(first, "Al", 0), answer(second, "A", 0)]);
      assert.deepEqual(traffic.map(records => records.length), quiet);
      assert.deepEqual(await request("/state"), initial);
      const edited = await request("/change", {title:"Deck"});
      assert.equal(edited.rev, 1);
      await Promise.all([answer(first, "D", 1), answer(second, "D", 1)]);
      const afterEdit = traffic.map(records => records.length);
      await second.evaluate('releaseQuery("Alpha")');
      await second.until('queryResumed.has("Alpha")', "superseded iterator reached its late yield");
      await answer(second, "D", 1);
      await second.evaluate('releaseQuery("Deck")');
      await Promise.all([answer(first, "D", 1), answer(second, "De", 1)]);
      assert.deepEqual(traffic.map(records => records.length), afterEdit);
      assert.deepEqual(await request("/state"), edited);

      assert.deepEqual(await request("/change", {allowed:false}), edited);
      await Promise.all([answer(first, "Waiting", 1), answer(second, "Waiting", 1)]);
      await first.evaluate('releaseQuery("Deck")');
      await first.until('queryResumed.has("Deck")', "withdrawn iterator reached its late yield");
      await answer(first, "Waiting", 1);
      assert.deepEqual(await request("/change", {allowed:true}), edited);
      await Promise.all([answer(first, "D", 1), answer(second, "D", 1)]);
      await first.evaluate('releaseQuery("Deck")');
      await answer(first, "De", 1);
      assert.deepEqual(await request("/state"), edited);
    }));
  } finally {
    await controller.dispose();
    rmSync(root, {recursive: true, force: true});
  }
});

void test("ordinary Local App hosts informational pointer packets and typed dependent Queries", async () => {
  const root = mkdtempSync(join(tmpdir(), "hson-local-pointer-"));
  const controller = new LocalHostController(root, { runnerPath });
  try {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    writeFileSync(join(root, "browser.mts"), `
const trace = { distances: 0, resumed: false, release: () => {} };
Object.assign(globalThis, { pointerProbe: trace });
export function vector(point: { x: number; y: number }) {
  return { coordinates: [point.x, point.y] };
}
export async function* distance(coordinates: readonly number[], _calibration: string) {
  trace.distances++;
  if (coordinates[0] === 12) {
    await new Promise<void>(resolve => { trace.release = resolve; });
    trace.resumed = true;
  }
  yield Math.hypot(...coordinates);
}
export function pair(coordinates: readonly number[]) {
  return [...coordinates];
}
`);
    writeFileSync(join(root, "app.mts"), `
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { distance, pair, vector } from "./browser.mjs";
let allowed = true, disclose = true;
const locus = hsonLiveMap.locus.create({
  caption: {json:{label:"X:"},access:"shared"},
  calibration: {json:{label:"executable input only"},access:"shared"},
  view: {queries: {
    vector: Hson.query\`<hson:query ?{local:VECTOR(?{page/move}) OR <coordinates «0,0»>}>\`,
    distance: Hson.query\`<hson:query ?{local:DISTANCE(?{view/vector «coordinates»} ?{calibration «label»})}>\`,
    pair: Hson.query\`<hson:query ?{local:PAIR(?{view/vector «coordinates»}) OR «0,0»}>\`,
    packet: Hson.query\`<hson:query ?{page/move}>\`,
    y: Hson.query\`<hson:query ?{view/packet «y» OR 0}>\`,
  }},
  ui: {parts: { tracker: Hson.part\`<main hson:part num:distance=?{view/distance OR 0}
    <p id="tracker" "?{caption «label»} ?{page/move «x» OR 0}, Y: ?{page/move «y» OR 0}. Pair: ?{view/pair «1»}. Distance: ^{distance}."/>
    <p id="y" "?{view/y}"/>
  />\` }},
  page: {access:"shared", document:Hson.document\`<html <head/> <body <hson-part lib:at=ui/tracker/>/>/>\`,
    events:{move:Hson.event\`<hson:event on:pointer:move window passive :x:num=^{pointer.clientX} :y:num=^{pointer.clientY} throttle=16>\`}},
}, { authorizeProjection: ({requested, localActions}) => ({
  ...requested, systemFeatures: disclose ? requested.systemFeatures : [],
  localActions: allowed && localActions?.names.includes("DISTANCE") === true,
}) });
const array = {array:"num"} as const;
const coordinates = [{name:"coordinates",type:array}] as const;
export const application = hsonLiveHost.create({name:"pointer-tracker",actions:{
  VECTOR:{target:"local",handler:vector,signature:{parameters:[{name:"point",type:{object:[{name:"x",type:"num"},{name:"y",type:"num"}]}}],
    result:{object:coordinates},successive:false}},
  DISTANCE:{target:"local",handler:distance,signature:{parameters:[...coordinates,{name:"calibration",type:"str"}],result:"num",successive:true}},
  PAIR:{target:"local",handler:pair,signature:{parameters:coordinates,result:array,successive:false}},
},dispose:()=>locus.dispose()});
application.bind(locus);
application.GET("/",locus.doc.must("page"));
application.GET("/state",()=>Response.json({revision:locus.rev, html:locus.doc.must("page").render()}));
application.POST("/grant",async request=>{
  ({allowed,disclose} = await request.json());
  for (const {sessionId,state} of locus.session.debug().sessions) {
    if (state === "attached") await locus.session.get(sessionId)?.update({libraries:["page","caption","calibration"],systemFeatures:["interactions"]});
  }
  return new Response(null,{status:204});
});
`);
    execFileSync(process.execPath, [join(repositoryRoot, "node_modules/typescript/bin/tsc"), "app.mts", "browser.mts",
      "--module", "NodeNext", "--target", "ES2022", "--strict", "--skipLibCheck", "--outDir", "dist"],
    {cwd: root, stdio: "inherit"});
    const {httpUrl: url} = await controller.start(await resolved(root));
    assert.ok(url);
    const state = async () => (await fetch(new URL("/state", url))).json();
    const grant = async (allowed: boolean, disclose = true) => assert.equal((await fetch(new URL("/grant", url), {
      method: "POST", headers: {"content-type":"application/json"}, body:JSON.stringify({allowed,disclose}),
    })).status, 204);
    const initial = await state();
    assert.equal(initial.revision, 0);
    const readout = ([x, y, pair, distance]: readonly number[]) => `X: ${x}, Y: ${y}. Pair: ${pair}. Distance: ${distance}.`;
    const absent = [0,0,0,0];
    assert.ok(initial.html.includes(`<p id="tracker">${readout(absent)}</p>`));

    const { withChrome } = await import(pathToFileURL(join(repositoryRoot, "scripts/pilot/chrome.mjs")).href);
    type Browser = {
      command(method: string, options?: object): Promise<unknown>;
      evaluate(expression: string): Promise<unknown>;
      until(expression: string, label: string): Promise<void>;
      events: Map<string, unknown[]>;
    };
    await withChrome((a: Browser) => withChrome(async (b: Browser) => {
      const select = 'document.getElementById("tracker")';
      const values = (browser: Browser, expected: number[], phase = "ready") => browser.until(
        `globalThis.__p14?.phase === "${phase}" && __p14.acceptedRev === 0 && __p14.realizedRev === 0
          && ${select}.textContent === ${JSON.stringify(readout(expected))}
          && ${select}.childNodes.length === 1 && ${select}.firstChild.nodeType === Node.TEXT_NODE
          && document.getElementById("y").textContent === ${JSON.stringify(String(expected[1]))}`,
        `${phase} pointer tracker displays ${expected}`);
      const open = async (browser: Browser) => {
        const traffic: unknown[] = [];
        for (const event of ["requestWillBeSent", "webSocketFrameSent", "webSocketFrameReceived", "dataReceived"]) {
          browser.events.set(`Network.${event}`, traffic);
        }
        await browser.command("Network.enable");
        await browser.command("Page.navigate", {url});
        return traffic;
      };
      const move = (browser: Browser, x: number, y: number) => browser.command("Input.dispatchMouseEvent", {type:"mouseMoved",x,y});
      const traffic = await Promise.all([open(a), open(b)]);
      await Promise.all([values(a, absent), values(b, absent)]);
      assert.deepEqual(await Promise.all([a.evaluate("pointerProbe.distances"),b.evaluate("pointerProbe.distances")]), [0,0]);
      const quiet = traffic.map(entries => entries.length);
      await move(a, 3, 4);
      await Promise.all([values(a,[3,4,4,5]), values(b,absent)]);
      await move(b, 6, 8);
      await Promise.all([values(a,[3,4,4,5]), values(b,[6,8,8,10])]);
      await new Promise(resolve => setTimeout(resolve, 20));
      await move(b, 0, 9);
      await values(b,[0,9,9,9]);
      assert.deepEqual(traffic.map(entries => entries.length), quiet);
      assert.deepEqual(await state(), initial);

      await grant(false);
      await Promise.all([values(a,absent), values(b,absent)]);
      await move(a, 9, 12);
      await values(a,[9,12,0,0]);
      assert.equal(await a.evaluate("pointerProbe.distances"), 1);
      const html = await (await fetch(url)).text();
      const carrier = html.match(/data-hson-ignition="([^"]+)"/);
      assert.ok(carrier);
      const passive = JSON.parse(Buffer.from(carrier[1], "base64url").toString()).grant;
      assert.equal(passive.standingExecution, undefined);
      assert.ok(passive.queryInputs.includes(JSON.stringify("X:")));
      assert.ok(!passive.queryInputs.includes(JSON.stringify("executable input only")));

      await grant(true, false);
      await Promise.all([values(a,absent), values(b,absent)]);
      await move(a, 10, 11);
      assert.equal(await a.evaluate("pointerProbe.distances"), 1);
      await values(a,absent);
      await grant(true);
      await Promise.all([values(a,absent), values(b,absent)]);
      await move(a, 12, 5);
      await a.until('pointerProbe.distances === 2', "new packet started the distance Query");
      await values(a,[12,5,5,0]);
      await a.evaluate('window.dispatchEvent(new PageTransitionEvent("pagehide", {persisted:false}))');
      await values(a,absent,"disposed");
      await a.evaluate("pointerProbe.release()");
      await a.until("pointerProbe.resumed", "disposed attempt resumed");
      await move(a, 15, 20);
      assert.equal(await a.evaluate("pointerProbe.distances"), 2);
      await values(a,absent,"disposed");
      await move(b, 9, 12);
      await values(b,[9,12,12,15]);
      assert.deepEqual(await state(), initial);
    }));
  } finally {
    await controller.dispose();
    rmSync(root, {recursive:true,force:true});
  }
});

void test("ordinary Local App links interpolated Event text without an Action", async () => {
  const root = mkdtempSync(join(tmpdir(), "hson-local-event-text-"));
  const output: string[] = [];
  const controller = new LocalHostController(root, {runnerPath, output: (_channel, line) => output.push(line)});
  try {
    mkdirSync(join(root, "node_modules"));
    mkdirSync(join(root, "dist"));
    symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
    const entry = join(root, "dist", "app.mjs");
    const text = "X: ?{page/move «x» OR 0}, Y: ?{page/move «y» OR 0}";
    const source = (parts: string) => `
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
const locus = hsonLiveMap.locus.create({
  page: {
    access: "shared",
    document: "<hson-part lib:at=ui/coordinates/>",
    events: {move: "<hson:event on:pointer:move :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>"},
  },
  ui: {parts: {${parts}}},
}, {authorizeProjection: ({requested,localActions}) => {
  if (localActions !== undefined) throw new Error("Capture-only routes must have no Action offer.");
  return requested;
}});
export const application = hsonLiveHost.create({name:"coordinates",dispose:()=>locus.dispose()});
application.GET("/",locus.doc.must("page"));
`;
    writeFileSync(entry, source(`coordinates: Hson.part\`<p hson:part "${text}"/>\``));
    const {httpUrl: url} = await controller.start(await resolved(root));
    assert.ok(url);
    const { withChrome } = await import(pathToFileURL(join(repositoryRoot, "scripts/pilot/chrome.mjs")).href);
    await withChrome(async ({command, until}: {
      command(method: string, options: object): Promise<unknown>;
      until(expression: string, label: string): Promise<void>;
    }) => {
      await command("Page.navigate", {url});
      const rendered = (expected: string) => until(`
        globalThis.__p14?.phase === "ready" && __p14.acceptedRev === 0
        && document.querySelector("p").childNodes.length === 1
        && document.querySelector("p").firstChild.nodeValue === ${JSON.stringify(expected)}`, expected);
      await rendered("X: 0, Y: 0");
      await command("Input.dispatchMouseEvent", {type:"mouseMoved",x:3,y:4});
      await rendered("X: 3, Y: 4");
      await command("Input.dispatchMouseEvent", {type:"mouseMoved",x:8,y:6});
      await rendered("X: 8, Y: 6");
    });

    await controller.stop();
    assert.doesNotMatch(output.join("\n"), /omitted local Action ""/);
    const forwarded = (caption: string) => source(`
      coordinates: Hson.part\`<section hson:part <hson-part lib:at=ui/label ${caption}/>/>\`,
      label: Hson.part\`<p hson:part "%{caption}"/>\`,
    `);
    writeFileSync(entry, forwarded(`:caption:str="${text}"`));
    const {httpUrl: forwardedUrl} = await controller.start(await resolved(root));
    assert.ok(forwardedUrl);
    await withChrome(async ({command, until}: {
      command(method: string, options?: object): Promise<unknown>;
      until(expression: string, label: string): Promise<void>;
    }) => {
      await command("Page.navigate", {url: forwardedUrl});
      await until('globalThis.__p14?.phase === "ready" && document.querySelector("p").textContent === "X: 0, Y: 0"', "forwarded Event text fallback");
      await command("Input.dispatchMouseEvent", {type:"mouseMoved",x:7,y:9});
      await until('__p14.acceptedRev === 0 && document.querySelector("p").textContent === "X: 7, Y: 9"', "forwarded informational Event text");
    });
    await controller.stop();
    writeFileSync(entry, forwarded(':caption:num="1"'));
    await assert.rejects(controller.start(await resolved(root)), /bare finite number/);
  } finally {
    await controller.dispose();
    rmSync(root, {recursive:true,force:true});
  }
});

void test("ordinary Local App transports only granted maintained Event placements", async () => {
  const root = mkdtempSync(join(tmpdir(), "hson-local-moving-event-text-"));
  const output: string[] = [];
  const controller = new LocalHostController(root, {runnerPath, output: (_channel, line) => output.push(line)});
  try {
    mkdirSync(join(root, "dist"));
    mkdirSync(join(root, "node_modules"));
    symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
    writeFileSync(join(root, "dist", "browser.mjs"), `
export function track(n) {
  (globalThis.calls ??= []).push(n);
  if (n >= 90) return new Promise(resolve => { globalThis.finish = () => resolve(null); });
  return null;
}
`);
    writeFileSync(join(root, "dist", "app.mjs"), `
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { track } from "./browser.mjs";
let continuity = true, information = true, execute = true;
const row = label => ({label, left: "A", right: "X: 0 / B"});
const locus = hsonLiveMap.locus.create({
  data: {json: {rows: [row("A"), row("B")]}},
  ui: {parts: {rows: Hson.part\`<section hson:part data:rows=?{data «rows»}
    <article for:row=^{rows} <span "^{row.label}"/>
      <button class="later" event:later={<hson:event on:click num:n=^{click.detail} :n:num=^{n} debounce=300 {local:TRACK(^{n})} :final:num=^{n}>} "?{later «n» OR 0}"/>
      <button class="once" event:once={<hson:event on:click num:n=^{click.detail} once :n:num=^{n} throttle=1000 {local:TRACK(^{n})}>} "?{once «n» OR 0}"/>
      <button class="early" event:early={<hson:event on:click num:n=^{click.detail} :n:num=^{n} debounce=300 {local:TRACK(^{n})}>} "?{early «n» OR 0}"/>
      <button class="boundary" event:boundary={<hson:event on:click num:n=^{click.detail} :n:num=^{n}>} "^{row.left}: ?{boundary «n» OR 0} / ^{row.right}"/>
      <button class="mixed" event:mixed={<hson:event on:click num:n=^{click.detail} :n:num=^{n}>} "^{row.label}: ?{mixed «n» OR 0} / ^{row.label}"/>
    /> />\`}},
  page: {access: "shared", document: "<main <hson-part lib:at=ui/rows/>/>"},
}, {authorizeProjection: ({requested, eventContinuity, localActions}) => ({...requested,
  eventContinuity: continuity && eventContinuity?.document === "page",
  eventInformation: information,
  localActions: execute && localActions?.names.includes("TRACK") === true,
})});
export const application = hsonLiveHost.create({name:"moving-event-text", actions:{TRACK:{target:"local",handler:track,
  signature:{parameters:[{name:"n",type:"num"}],result:"data",successive:false}}}, dispose:()=>locus.dispose()});
application.bind(locus);
application.GET("/", locus.doc.must("page"));
application.POST("/change", async request => {
  const change = await request.json();
  if (change.grants) [continuity, information, execute] = change.grants;
  if (change.move !== undefined) await locus.stage(writer => writer.data.must("data").at(["rows"]).asArray().array.move(change.move, 1-change.move));
  if (change.replace) await locus.stage(writer => writer.data.must("data").at(["rows",1]).replace(row(change.replace)));
  if (change.rename) await locus.stage(writer => writer.data.must("data").at(["rows",0,"label"]).set(change.rename));
  if (change.split) await locus.stage(writer => {
    writer.data.must("data").at(["rows",0,"left"]).set("A: 0 / X");
    writer.data.must("data").at(["rows",0,"right"]).set("B");
  });
  if (change.insert) await locus.stage(writer => writer.data.must("data").at(["rows"]).asArray().array.splice(2,0,row(change.insert)));
  return Response.json(locus.rev);
});
`);
    const {httpUrl: url} = await controller.start(await resolved(root));
    assert.ok(url);
    const change = async (value: object) => {
      const response = await fetch(new URL("/change", url), {method:"POST", body:JSON.stringify(value)});
      const body = await response.text();
      assert.ok(response.ok, body);
      locusRevision = Number(body);
    };
    let locusRevision = 0;
    const asset = async () => {
      const html = await (await fetch(url)).text();
      const path = /<script type="module" src="([^"]+)"/u.exec(html)?.[1];
      assert.ok(path, "ordinary delivery selected a closed receiver");
      const source = await (await fetch(new URL(path, url))).text();
      assert.doesNotMatch(source, /event-[a-f0-9]{32}\/part\/[a-f0-9]{32}\/[a-f0-9]{64}/u,
        "the linked asset cannot disclose concrete occurrence IDs");
      return path;
    };
    const linkedAsset = await asset();
    const {withChrome} = await import(pathToFileURL(join(repositoryRoot,"scripts/pilot/chrome.mjs")).href);
    await withChrome(async ({command, until, evaluate: read}: {
      command(method: string, options: object): Promise<unknown>;
      until(expression: string, label: string): Promise<void>;
      evaluate(expression: string): Promise<unknown>;
    }) => {
      const evaluate = async (expression: string) => {
        const reply = await command("Runtime.evaluate", {expression}) as {exceptionDetails?: unknown};
        assert.equal(reply.exceptionDetails, undefined, expression);
      };
      const ready = async (condition: string, label: string) => {
        try { await until(`globalThis.__p14?.phase === "ready" && __p14.realizedRev === ${locusRevision} && (${condition})`,label); }
        catch (cause) {
          throw new Error(label + " " + JSON.stringify(await read('({status:globalThis.__p14, calls:globalThis.calls, text:document.body.innerText})')), {cause});
        }
      };
      const open = async (count = 2) => {
        await command("Page.navigate", {url});
        await ready(`document.querySelectorAll("article").length === ${count}`,"hosted iterator ready");
        await evaluate(`
          globalThis.rows = () => [...document.querySelectorAll("article")];
          globalThis.sample = (row, kind) => row.querySelector("." + kind).textContent;
          globalThis.click = (row, kind, detail) => row.querySelector("." + kind).dispatchEvent(new MouseEvent("click",{detail}));
          globalThis.a = rows().find(row => row.querySelector("span").textContent === "A");
          globalThis.b = rows().find(row => row.querySelector("span").textContent === "B");
        `);
      };
      await open();
      assert.deepEqual(await read('[sample(a,"mixed"), sample(b,"mixed")]'), ["A: 0 / A", "B: 0 / B"]);
      await evaluate('click(a,"mixed",3); click(b,"mixed",5); click(a,"once",7); click(b,"later",19)');
      await ready('sample(a,"mixed")==="A: 3 / A" && sample(b,"mixed")==="B: 5 / B"',
        "heterogeneous rows share the authored text recipe");
      await ready('sample(a,"once")==="7" && sample(b,"later")==="19"',"independent Event samples");
      await evaluate('globalThis.adds = __p14.metrics.listenerAdds; click(a,"later",31)');
      assert.equal(await read('sample(a,"later")'), "0", "a packet spanning timing remains unpublished in the prefix");
      await change({move:0});
      await ready('rows()[0]===b && rows()[1]===a && sample(b,"later")==="19" && sample(a,"once")==="7" && __p14.metrics.listenerAdds===adds',"qualified movement keeps native rows, listeners and samples");
      await ready('sample(a,"later")==="31" && sample(a,"mixed")==="A: 3 / A" && sample(b,"mixed")==="B: 5 / B"',
        "pending dispatch and mixed text samples follow their rows");
      await evaluate('click(a,"once",8); click(a,"later",91)');
      await ready('sample(a,"once")==="7" && globalThis.calls?.join(",")==="7,19,31,91" && typeof finish === "function"',"once remains consumed and Action stays pending");
      await change({move:1});
      await ready('rows()[0]===a && sample(a,"later")==="91"',"pending Action follows the continuing row");
      await evaluate('finish()');
      await ready('__p14.local.length===4 && __p14.local.every(action => action.execution === "succeeded")',"continuing Action can settle");
      await change({move:0});
      await ready('rows()[1]===a',"later move keeps continuity");
      await evaluate('click(a,"later",92)');
      await ready('sample(a,"later")==="92" && globalThis.calls?.at(-1)===92',"replacement has outstanding work to fence");
      await change({replace:"A"});
      await ready('rows()[0]===b && rows()[1]!==a && sample(rows()[1],"later")==="0" && sample(b,"later")==="19"',"equal replacement retires only the replaced row");
      await read('(async () => { finish(); click(a,"once",8); await new Promise(resolve => setTimeout(resolve, 0)); })()');
      await ready('sample(rows()[1],"once")==="0" && globalThis.calls?.join(",")==="7,19,31,91,92" && __p14.local.length===5 && __p14.local.at(-1).execution==="cancelled"',
        "the retired listener and Action cannot act on their replacement");
      await evaluate('click(rows()[1],"once",9)');
      await ready('sample(rows()[1],"once")==="9" && globalThis.calls?.at(-1)===9',"the replacement owns a functional fresh lifetime");

      await change({grants:[true,true,false]});
      await open();
      await evaluate('click(b,"once",12)');
      await ready('sample(b,"once")==="12" && globalThis.calls===undefined',"information grant without execution");
      await change({grants:[true,false,true]});
      await open();
      await evaluate('click(b,"once",13)');
      await ready('sample(b,"once")==="0" && globalThis.calls?.join(",")==="13"',"execution grant without information");
      await change({grants:[false,true,true]});
      assert.equal(await asset(), linkedAsset, "continuity authorization is applied at delivery using the same recipe asset");
      await open();
      await change({move:0});
      await ready('rows()[0]!==a && rows()[1]!==b && rows()[1].querySelector("span").textContent==="B"',"withheld continuity uses ordinary page-only replacement");
      await evaluate('click(rows()[1],"once",15)');
      await ready('sample(rows()[1],"once")==="15" && globalThis.calls?.join(",")==="15"',
        "the replacement can execute and publish without source-item continuity");
      await change({replace:"B"});
      await ready('sample(rows()[1],"once")==="0"',"equal replacement resets the relationship without disclosing a source move");
      await evaluate('click(rows()[1],"once",16)');
      await ready('sample(rows()[1],"once")==="16" && globalThis.calls?.at(-1)===16',"equal replacement owns a fresh once state");

      await change({grants:[true,true,true]});
      await open();
      await change({insert:"C"});
      await ready('rows().length===3 && rows()[2].querySelector("span").textContent==="C"',"new row appears live");
      await evaluate('click(rows()[2],"once",17); click(rows()[2],"mixed",4)');
      await ready('sample(rows()[2],"once")==="17" && globalThis.calls?.at(-1)===17 && sample(rows()[2],"mixed")==="C: 4 / C"',
        "inserted row can independently execute and publish in the mixed text recipe");
      await open(3);
      await evaluate('click(rows()[2],"once",18); click(b,"once",20); click(rows()[2],"mixed",6)');
      await ready('sample(rows()[2],"once")==="18" && sample(b,"once")==="20" && globalThis.calls?.join(",")==="18,20"'
        + ' && sample(rows()[2],"mixed")==="C: 6 / C"', "fresh cut qualifies inserted and replaced occurrences");

      await change({grants:[false,true,false]});
      await open(3);
      await evaluate('click(rows()[2],"once",22)');
      await ready('sample(rows()[2],"once")==="22" && globalThis.calls===undefined',
        "information alone is sufficient without continuity");
      await change({grants:[false,false,true]});
      await open(3);
      await evaluate('click(rows()[2],"once",23)');
      await ready('sample(rows()[2],"once")==="0" && globalThis.calls?.join(",")==="23"',
        "execution alone is sufficient without continuity");

      await change({grants:[true,true,true]});
      await open(3);
      assert.equal(await read('click(rows()[2],"early",24); sample(rows()[2],"early")==="24" && globalThis.calls===undefined'), true,
        "the completed prefix packet publishes before a deferred application");
      await ready('globalThis.calls?.join(",")==="24"', "the selected Action runs after the debounce");
      const firstLabel = await read('rows()[0].querySelector("span").textContent');
      await evaluate('globalThis.first = rows()[0]; click(first,"mixed",26)');
      await ready('sample(first,"mixed")===' + JSON.stringify(`${firstLabel}: 26 / ${firstLabel}`), "first row has a maintained packet");
      await change({rename: "New: 0 / label"});
      await ready('rows()[0]===first && sample(first,"mixed")==="New: 0 / label: 26 / New: 0 / label"',
        "label edit updates both lexical slices and preserves the Event packet");
      await open(3);
      await ready('sample(rows()[0],"mixed")==="New: 0 / label: 0 / New: 0 / label"', "fresh cut reads the edited label");
      await evaluate('click(rows()[0],"mixed",28)');
      await ready('sample(rows()[0],"mixed")==="New: 0 / label: 28 / New: 0 / label"', "edited row publishes after a fresh cut");

      await evaluate('globalThis.boundaryRow = rows()[0]; globalThis.boundaryAdds = __p14.metrics.listenerAdds; globalThis.boundaryCuts = __p14.metrics.cuts');
      assert.equal(await read('sample(boundaryRow,"boundary")'), "A: 0 / X: 0 / B");
      await evaluate('click(boundaryRow,"boundary",7)');
      await ready('sample(boundaryRow,"boundary")==="A: 7 / X: 0 / B"', "sample uses the first lexical boundary");
      await change({split:true});
      await ready('rows()[0]===boundaryRow && sample(boundaryRow,"boundary")==="A: 0 / X: 7 / B"'
        + ' && __p14.metrics.cuts===boundaryCuts && __p14.metrics.listenerAdds===boundaryAdds',
      "placement-only progress recomposes the retained sample and preserves the listener");
      await evaluate('click(boundaryRow,"boundary",8)');
      await ready('sample(boundaryRow,"boundary")==="A: 0 / X: 8 / B"', "next packet uses the live lexical boundary");
    });
  } catch (cause) {
    throw new Error(String(cause) + "\n" + output.join("\n"), {cause});
  } finally {
    await controller.dispose();
    rmSync(root, {recursive:true,force:true});
  }
});

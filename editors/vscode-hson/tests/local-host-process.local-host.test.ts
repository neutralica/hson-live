import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { LocalHostController, launch_local_host_child } from "../src/local-host-controller.js";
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
  await assert.rejects(parsing.start(await resolved(parsingRoot)), /unterminated angle construct/);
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

void test("Local App links a statically imported local Action after an ordinary TypeScript build", async () => {
  const root = mkdtempSync(join(tmpdir(), "hson-local-action-"));
  const controller = new LocalHostController(root, { runnerPath });
  try {
    mkdirSync(join(root, "node_modules"));
    symlinkSync(repositoryRoot, join(root, "node_modules", "hson-live"), "dir");
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    writeFileSync(join(root, "browser.mts"), `
export function clicked({signal}: {signal: AbortSignal}) {
  if (!signal.aborted) globalThis.document.documentElement.dataset.clicked = "yes";
}
`);
    writeFileSync(join(root, "app.mts"), `
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { clicked as click } from "./browser.mjs";
let allowClick = true;
const locus = hsonLiveMap.locus.create({
  ui: { parts: { button: Hson.part\`<button hson:part id="go"
    event:go={<hson:event on:click {local:CLICK}>} "Go"/>\` } },
  page: {
    document: Hson.document\`<html <head/> <body <hson-part at=ui/button/>/>/>\`,
    access: "shared",
  },
}, { authorizeProjection: ({requested, localActions}) => ({
  ...requested, localActions: allowClick && localActions?.names.includes("CLICK") === true,
}) });
export const application = hsonLiveHost.create({ name: "local-click",
  actions: { CLICK: { target: "local", handler: click } },
  dispose: () => locus.dispose(),
});
application.bind(locus);
application.GET("/", locus.doc.must("page"));
application.POST("/deny-click", () => { allowClick = false; return new Response(null, {status: 204}); });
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
      assert.equal(await evaluate("document.documentElement.dataset.clicked"), undefined);
      await evaluate('document.querySelector("#go").click()');
      await until('document.documentElement.dataset.clicked === "yes"', "registered local Action ran");
      const denied = await fetch(new URL("/deny-click", started.httpUrl), { method: "POST" });
      assert.equal(denied.status, 204);
      await command("Page.navigate", { url: started.httpUrl! });
      await until('globalThis.__p14?.phase === "ready"', "Document read remains granted");
      assert.equal(await evaluate('document.querySelector("#go").textContent'), "Go");
      assert.equal(await evaluate('document.querySelector("#go").click(); document.documentElement.dataset.clicked'), undefined);
    });
    await controller.stop();

    const app = join(root, "dist", "app.mjs");
    writeFileSync(app, readFileSync(app, "utf8").replace("{local:CLICK}", "{local:MISSING}"));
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
  page: {document: Hson.document\`<html <head/> <body <hson-part at=ui/title/> <hson-part at=ui/mirror/>/>/>\`, access:"shared"},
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
  page: {access:"shared", document:Hson.document\`<html <head/> <body <hson-part at=ui/tracker/>/>/>\`,
    events:{move:Hson.event\`<hson:event on:pointer:move window passive :x:num=^{pointer.clientX} :y:num=^{pointer.clientY} throttle="16">\`}},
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
    document: "<hson-part at=ui/coordinates/>",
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
    writeFileSync(entry, source(`
      coordinates: Hson.part\`<section hson:part <hson-part at=ui/label :caption:str="${text}"/>/>\`,
      label: Hson.part\`<p hson:part "%{caption}"/>\`,
    `));
    await assert.rejects(controller.start(await resolved(root)), /Hosted Query text requires individually qualified scalar references/);
  } finally {
    await controller.dispose();
    rmSync(root, {recursive:true,force:true});
  }
});

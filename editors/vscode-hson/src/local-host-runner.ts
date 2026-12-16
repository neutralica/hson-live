import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { capture_local_host_error, parse_local_host_stop_request, type LocalHostChildMessage } from "./local-host-protocol.js";

type RunnerConfig = Readonly<{
  projectId: string;
  workspaceFolder: string;
  applicationEntry: string;
  applicationExport: string;
  hsonLiveRoot: string;
  hsonLiveNodeEntry: string;
  hsonLiveVersion: string;
  port: number;
}>;

type Application = Readonly<{ name: string; dispose(): void | Promise<void> }>;
type ApplicationFactory = () => Application | readonly Application[] | Promise<Application | readonly Application[]>;
type NodeApplicationHost = Readonly<{ httpUrl: string; port: number; dispose(): void | Promise<void> }>;
type LiveHostNodeModule = Readonly<{
  assert_supported_livehost_node_runtime(): void;
  start_node_application_host(options: Readonly<{ host: string; port: number; applications: readonly Application[]; signal?: AbortSignal }>): Promise<NodeApplicationHost>;
}>;

let config: RunnerConfig;
let host: NodeApplicationHost | undefined;
let applications: readonly Application[] | undefined;
const startup = new AbortController();
let stopping = false;
let finished = false;
let startupSettled: Promise<void>;
let settleStartup: () => void;
let shutdownPromise: Promise<void> | undefined;
let pendingSend: Promise<void> = Promise.resolve();

{
  let settle: (() => void) | undefined;
  startupSettled = new Promise(resolve => { settle = resolve; });
  settleStartup = () => settle?.();
}

function send(message: LocalHostChildMessage): void {
  // Calls enqueue immediately in Node's ordered IPC channel. The callback means
  // the write completed, not that the parent handled the message. No application
  // acknowledgment is needed before disconnecting this side of the channel.
  const delivery = new Promise<void>(resolve => {
    if (typeof process.send !== "function" || !process.connected) return resolve();
    const finish = (): void => { process.off("disconnect", finish); resolve(); };
    process.once("disconnect", finish);
    try { process.send(message, finish); } catch { finish(); }
  });
  pendingSend = Promise.all([pendingSend, delivery]).then(() => undefined);
}

function fail(phase: Extract<LocalHostChildMessage, { type: "failure" }>["phase"], error: unknown): void {
  if (finished) return;
  send({ type: "failure", projectId: config?.projectId ?? "unknown", phase, error: capture_local_host_error(error) });
  process.exitCode = 1;
}

function request_stop(): void {
  if (finished) return;
  stopping = true;
  startup.abort();
  void shutdown();
}

function shutdown(): Promise<void> {
  return shutdownPromise ??= (async () => {
    await startupSettled;
    try {
      if (host !== undefined) {
        const ownedHost = host;
        host = undefined;
        await ownedHost.dispose();
      } else if (applications !== undefined) {
        const ownedApplications = applications;
        applications = undefined;
        await dispose_applications(ownedApplications);
      }
    } catch (error) {
      fail("shutdown", error);
    } finally {
      finished = true;
      if (config !== undefined) send({ type: "stopped", projectId: config.projectId });
      // A connected parent that stops reading must not hold this runner forever.
      // Match the controller's existing five-second graceful shutdown window.
      const deadline = setTimeout(() => process.exit(process.exitCode ?? 0), 5_000);
      await pendingSend;
      clearTimeout(deadline);
      if (process.connected) process.disconnect?.();
      setImmediate(() => process.exit(process.exitCode ?? 0));
    }
  })();
}

process.on("message", value => {
  if (parse_local_host_stop_request(value) !== undefined) request_stop();
});
process.once("SIGTERM", request_stop);
process.once("SIGINT", request_stop);
process.once("disconnect", request_stop);
process.once("uncaughtException", error => { fail("runtime", error); request_stop(); });
process.once("unhandledRejection", error => { fail("runtime", error); request_stop(); });

async function main(): Promise<void> {
  config = parse_config(process.argv[2]);
  send({ type: "starting", projectId: config.projectId, applicationEntry: config.applicationEntry, nodeVersion: process.versions.node });

  let liveHostNode: LiveHostNodeModule;
  try {
    const imported: unknown = await import(pathToFileURL(config.hsonLiveNodeEntry).href);
    if (!is_livehost_node_module(imported)) throw new Error("The workspace hson-live/livehost/node entry does not provide the required runtime API.");
    liveHostNode = imported;
    liveHostNode.assert_supported_livehost_node_runtime();
  } catch (error) {
    fail("runtime", error);
    request_stop();
    return;
  }
  if (stopping) return;

  try {
    const imported: unknown = await import(pathToFileURL(config.applicationEntry).href);
    if (!is_record(imported)) throw new Error("The configured application entry did not load as a module.");
    const applicationModule = imported;
    const applicationValue = applicationModule[config.applicationExport];
    const factory = is_application_factory(applicationValue);
    if (stopping && factory) return;
    // A direct export may have been created while the module was loading.
    const resolved = factory ? await applicationValue() : applicationValue;
    const supplied = Array.isArray(resolved) ? resolved : [resolved];
    applications = Object.freeze(supplied.filter(is_application));
    if (applications.length === 0 || applications.length !== supplied.length) {
      throw new Error(`Export '${config.applicationExport}' must be a LiveHostApplication, an array of applications, or a zero-argument factory returning either.`);
    }
    if (stopping) return;
  } catch (error) {
    fail("application", error);
    request_stop();
    return;
  }

  send({ type: "hello", projectId: config.projectId, applicationNames: applications.map(application => application.name), hsonLiveVersion: config.hsonLiveVersion, nodeVersion: process.versions.node });
  if (stopping) return;
  try {
    // These fixed, validated options complete host preflight. The host takes
    // responsibility for startup and rollback with its signal still live.
    const options = { host: "127.0.0.1", port: config.port, applications, signal: startup.signal };
    const linker = join(config.hsonLiveRoot, "scripts", "local-app-browser-actions.mjs");
    if (existsSync(linker)) {
      const { provision_local_app_browser_actions } = await import(pathToFileURL(linker).href);
      await provision_local_app_browser_actions(options, config.applicationEntry, config.workspaceFolder);
    }
    if (stopping) return;
    applications = undefined;
    host = await liveHostNode.start_node_application_host(options);
    if (stopping) return;
    send({ type: "ready", projectId: config.projectId, httpUrl: host.httpUrl, port: host.port });
  } catch (error) {
    if (stopping && error === startup.signal.reason) return;
    fail("hosting", is_record(error) && error.code === "EADDRINUSE"
      ? Object.assign(new Error(`Local App port ${config.port} is already in use. Change hson.localHost.port or stop the other process.`, { cause: error }), { code: "EADDRINUSE" })
      : error);
    request_stop();
  }
}

async function dispose_applications(owned: readonly Application[]): Promise<void> {
  const disposed = new Set<Application>();
  const failures: unknown[] = [];
  for (const application of owned) {
    if (disposed.has(application)) continue;
    disposed.add(application);
    try {
      await application.dispose();
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length !== 0) throw new AggregateError(failures, "One or more local-host applications failed to dispose.");
}

function parse_config(text: string | undefined): RunnerConfig {
  if (text === undefined) throw new Error("Missing local-host runner configuration.");
  const value: unknown = JSON.parse(text);
  if (!is_record(value)) throw new Error("Invalid local-host runner configuration.");
  if (!Number.isInteger(value.port) || Number(value.port) < 0 || Number(value.port) > 65_535) throw new Error("Invalid local-host runner port.");
  return Object.freeze({
    projectId: config_string(value, "projectId"),
    workspaceFolder: config_string(value, "workspaceFolder"),
    applicationEntry: config_string(value, "applicationEntry"),
    applicationExport: config_string(value, "applicationExport"),
    hsonLiveRoot: config_string(value, "hsonLiveRoot"),
    hsonLiveNodeEntry: config_string(value, "hsonLiveNodeEntry"),
    hsonLiveVersion: config_string(value, "hsonLiveVersion"),
    port: Number(value.port),
  });
}

function config_string(value: Record<string, unknown>, key: string): string {
  const field = value[key];
  if (typeof field !== "string" || field.length === 0) throw new Error(`Invalid local-host runner configuration field ${key}.`);
  return field;
}

function is_application(value: unknown): value is Application {
  return is_record(value) && typeof value.name === "string" && value.name.length > 0 && typeof value.dispose === "function";
}

function is_application_factory(value: unknown): value is ApplicationFactory {
  return typeof value === "function";
}

function is_livehost_node_module(value: unknown): value is LiveHostNodeModule {
  return is_record(value)
    && typeof value.assert_supported_livehost_node_runtime === "function"
    && typeof value.start_node_application_host === "function";
}

function is_record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

void main().catch(error => {
  fail("configuration", error);
  request_stop();
}).finally(() => {
  settleStartup();
  if (stopping) void shutdown();
});

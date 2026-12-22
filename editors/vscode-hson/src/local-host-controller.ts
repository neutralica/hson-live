import { spawn, type ChildProcess } from "node:child_process";

import { capture_local_host_error, local_host_stop_request, parse_local_host_child_message, type LocalHostChildMessage, type LocalHostErrorEvidence } from "./local-host-protocol.js";
import { local_process, own_local_process } from "./local-host-process.js";
import type { ResolvedLocalHostProject } from "./local-host-project.js";

export type LocalHostState = "stopped" | "starting" | "running" | "stopping" | "failed";

export type LocalHostSnapshot = Readonly<{
  state: LocalHostState;
  projectId: string;
  httpUrl?: string;
  port?: number;
  nodeVersion?: string;
  hsonLiveVersion?: string;
  applicationNames?: readonly string[];
  failure?: LocalHostFailure;
}>;

// An Error for promise rejection that carries the original IPC record. Never
// synthesize a controller stack from a child's stack text.
export class LocalHostFailure extends Error {
  readonly additional: LocalHostFailure[] = [];
  constructor(readonly evidence: LocalHostErrorEvidence, readonly phase: string) {
    super(evidence.message, { cause: evidence.cause });
    this.name = evidence.name ?? "Error";
    this.stack = evidence.stack;
  }
}

type Timer = ReturnType<typeof setTimeout>;
type LocalHostHandshakePhase = "launched" | "starting" | "hello" | "ready";

export type LocalHostControllerOptions = Readonly<{
  runnerPath: string;
  startupTimeoutMs?: number;
  shutdownTimeoutMs?: number;
  forceExitTimeoutMs?: number;
  launch?: (project: ResolvedLocalHostProject, runnerPath: string) => ChildProcess;
  setTimer?: (callback: () => void, delay: number) => Timer;
  clearTimer?: (timer: Timer) => void;
  output?: (channel: "lifecycle" | "stdout" | "stderr", text: string) => void;
  onState?: (snapshot: LocalHostSnapshot) => void;
  onFailure?: (failure: LocalHostFailure, startup: boolean, primary: boolean) => void;
}>;

export class LocalHostController {
  readonly projectId: string;
  #options: Required<Pick<LocalHostControllerOptions, "startupTimeoutMs" | "shutdownTimeoutMs" | "forceExitTimeoutMs" | "launch" | "setTimer" | "clearTimer" | "output" | "onState" | "onFailure">> & Pick<LocalHostControllerOptions, "runnerPath">;
  #snapshot: LocalHostSnapshot;
  #child: ChildProcess | undefined;
  #process: ReturnType<typeof local_process> | undefined;
  #cleanup: Promise<void> | undefined;
  #disposed = false;
  #generation = 0;
  #handshakePhase: LocalHostHandshakePhase = "launched";
  #runnerReportedFailure = false;
  #startPromise: Promise<LocalHostSnapshot> | undefined;
  #stopPromise: Promise<void> | undefined;

  constructor(projectId: string, options: LocalHostControllerOptions) {
    this.projectId = projectId;
    this.#options = {
      runnerPath: options.runnerPath,
      startupTimeoutMs: options.startupTimeoutMs ?? 20_000,
      shutdownTimeoutMs: options.shutdownTimeoutMs ?? 5_000,
      forceExitTimeoutMs: options.forceExitTimeoutMs ?? 1_000,
      launch: options.launch ?? launch_local_host_child,
      setTimer: options.setTimer ?? setTimeout,
      clearTimer: options.clearTimer ?? clearTimeout,
      output: options.output ?? (() => undefined),
      onState: options.onState ?? (() => undefined),
      onFailure: options.onFailure ?? (() => undefined),
    };
    this.#snapshot = Object.freeze({ state: "stopped", projectId });
  }

  get snapshot(): LocalHostSnapshot {
    return this.#snapshot;
  }

  get hasChild(): boolean {
    return this.#child !== undefined;
  }

  start(project: ResolvedLocalHostProject): Promise<LocalHostSnapshot> {
    if (this.#disposed) return Promise.reject(new Error("Local App controller has been disposed."));
    if (project.projectId !== this.projectId) return Promise.reject(new Error(`Local-host controller ${this.projectId} cannot start project ${project.projectId}.`));
    if (this.#snapshot.state === "running") return Promise.resolve(this.#snapshot);
    if (this.#snapshot.state === "starting" && this.#startPromise !== undefined) return this.#startPromise;
    if (this.#snapshot.state === "stopping") return (this.#stopPromise ?? Promise.resolve()).then(() => this.start(project));
    if (this.#child !== undefined) {
      return this.stop().then(() => this.start(project));
    }

    const generation = ++this.#generation;
    this.#handshakePhase = "launched";
    this.#runnerReportedFailure = false;
    this.#setSnapshot({ state: "starting", projectId: this.projectId });
    this.#options.output("lifecycle", `Starting ${this.projectId} with ${project.nodeExecutable}.\n`);
    let child: ChildProcess;
    try {
      child = this.#options.launch(project, this.#options.runnerPath);
    } catch (error) {
      return Promise.reject(this.#recordFailure(capture_local_host_error(error), "launch"));
    }
    const owned = this.#process = local_process(child);
    this.#child = child;
    this.#routeOutput(child);

    this.#startPromise = new Promise<LocalHostSnapshot>((resolveStart, rejectStart) => {
      let settled = false;
      const settleFailure = (failure: Error): void => {
        if (settled) return;
        settled = true;
        this.#options.clearTimer(startupTimer);
        if (owned.managed) {
          // Keep the original startup error and any secondary cleanup evidence.
          void this.#terminateCurrent(child, generation).then(() => rejectStart(failure), () => rejectStart(failure));
        } else rejectStart(failure);
      };
      const startupTimer = this.#options.setTimer(() => {
        if (!this.#isCurrent(child, generation) || this.#snapshot.state !== "starting") return;
        const message = `Local host startup exceeded ${this.#options.startupTimeoutMs}ms.`;
        settleFailure(this.#recordFailure(capture_local_host_error(new Error(message)), "startup"));
        void this.#terminateCurrent(child, generation).catch(() => undefined);
      }, this.#options.startupTimeoutMs);

      child.on("message", value => {
        if (!this.#isCurrent(child, generation)) return;
        const message = parse_local_host_child_message(value);
        if (message === undefined) {
          this.#options.output("lifecycle", "Rejected an invalid Hson local-host child message.\n");
          return;
        }
        if (message.projectId !== this.projectId) {
          this.#options.output("lifecycle", `Rejected a local-host message for unexpected project ${message.projectId}.\n`);
          return;
        }
        const accepted = this.#acceptMessage(message, child, generation);
        if (accepted === "ready") {
          if (!settled) {
            settled = true;
            this.#options.clearTimer(startupTimer);
            resolveStart(this.#snapshot);
          }
        } else if (accepted === "failure" && message.type === "failure") {
          settleFailure(this.#snapshot.failure ?? new Error("Local host startup was stopped before readiness."));
          void this.#terminateCurrent(child, generation).catch(() => undefined);
        }
      });
      child.once("error", error => {
        if (!this.#isCurrent(child, generation)) return;
        settleFailure(this.#recordFailure(capture_local_host_error(error), "process"));
        void this.#terminateCurrent(child, generation).catch(() => undefined);
      });
      child.once("disconnect", () => {
        if (!this.#isCurrent(child, generation)) return;
        if (this.#snapshot.state === "stopping" || this.#snapshot.state === "stopped" || this.#snapshot.state === "failed") return;
        const message = "Local host IPC disconnected unexpectedly.";
        settleFailure(this.#recordFailure(capture_local_host_error(new Error(message)), "process"));
        void this.#terminateCurrent(child, generation).catch(() => undefined);
      });
      void owned.exit.then(({ code, signal }) => {
        if (!this.#isCurrent(child, generation)) return;
        if (this.#snapshot.state === "stopping") {
          settleFailure(new Error("Local host startup was stopped before readiness."));
        } else if (this.#snapshot.state !== "failed") {
          const message = `Local host exited unexpectedly (${signal === null ? `code ${code ?? "unknown"}` : `signal ${signal}`}).`;
          settleFailure(this.#recordFailure(capture_local_host_error(new Error(message)), "process"));
        }
        void this.#terminateCurrent(child, generation).catch(() => undefined);
      });
    }).finally(() => {
      if (generation === this.#generation) this.#startPromise = undefined;
    });
    return this.#startPromise;
  }

  stop(): Promise<void> {
    if (this.#snapshot.state === "stopped") return Promise.resolve();
    if (this.#snapshot.state === "stopping" && this.#stopPromise !== undefined) return this.#stopPromise;
    const child = this.#child;
    const generation = this.#generation;
    if (child === undefined) {
      this.#child = undefined;
      this.#setSnapshot({ state: "stopped", projectId: this.projectId });
      return Promise.resolve();
    }
    this.#setSnapshot({ ...this.#snapshot, state: "stopping" });
    this.#options.output("lifecycle", `Stopping ${this.projectId}.\n`);
    this.#stopPromise = this.#terminateCurrent(child, generation).then(() => {
      this.#setSnapshot({ state: "stopped", projectId: this.projectId });
    }, error => {
      this.#setSnapshot({ ...this.#snapshot, state: "failed" });
      throw error;
    }).finally(() => { this.#stopPromise = undefined; });
    return this.#stopPromise;
  }

  async restart(project: ResolvedLocalHostProject): Promise<LocalHostSnapshot> {
    await this.stop();
    return this.start(project);
  }

  dispose(): Promise<void> {
    this.#disposed = true;
    return this.stop();
  }

  #acceptMessage(message: LocalHostChildMessage, child: ChildProcess, generation: number): "ready" | "failure" | "accepted" | "rejected" {
    if (!this.#isCurrent(child, generation)) return "rejected";
    if (message.type === "starting") {
      if (this.#snapshot.state !== "starting" || this.#handshakePhase !== "launched") return this.#rejectSequence(message.type);
      this.#handshakePhase = "starting";
      this.#options.output("lifecycle", `Child starting on Node ${message.nodeVersion}; entry ${message.applicationEntry}.\n`);
    } else if (message.type === "hello") {
      if (this.#snapshot.state !== "starting" || this.#handshakePhase !== "starting") return this.#rejectSequence(message.type);
      this.#handshakePhase = "hello";
      this.#setSnapshot({ ...this.#snapshot, nodeVersion: message.nodeVersion, hsonLiveVersion: message.hsonLiveVersion, applicationNames: message.applicationNames });
      this.#options.output("lifecycle", `Handshake: hson-live ${message.hsonLiveVersion}; applications ${message.applicationNames.join(", ")}.\n`);
    } else if (message.type === "ready") {
      if (this.#snapshot.state !== "starting" || this.#handshakePhase !== "hello") return this.#rejectSequence(message.type);
      this.#handshakePhase = "ready";
      this.#setSnapshot({ ...this.#snapshot, state: "running", httpUrl: message.httpUrl, port: message.port, failure: undefined });
      this.#options.output("lifecycle", `Ready at ${message.httpUrl}.\n`);
      return "ready";
    } else if (message.type === "failure") {
      // The managed runner initiates its own shutdown when it reports a failure.
      this.#runnerReportedFailure = this.#process?.managed === true;
      this.#recordFailure(message.error, message.phase);
      return "failure";
    } else {
      this.#options.output("lifecycle", `Child reported stopped for ${this.projectId}.\n`);
    }
    return "accepted";
  }

  #recordFailure(evidence: LocalHostErrorEvidence, phase: string): LocalHostFailure {
    const primary = this.#snapshot.failure;
    if (primary !== undefined) {
      const same = (failure: LocalHostFailure): boolean => JSON.stringify(failure.evidence) === JSON.stringify(evidence);
      if (same(primary) || primary.additional.some(same) || primary.additional.length >= 16) return primary;
    }
    const failure = new LocalHostFailure(evidence, phase);
    if (primary !== undefined) primary.additional.push(failure);
    const stopping = this.#snapshot.state === "stopping" || this.#snapshot.state === "stopped";
    this.#setSnapshot({ ...this.#snapshot, state: stopping ? this.#snapshot.state : "failed", failure: primary ?? failure });
    this.#options.onFailure(failure, this.#handshakePhase !== "ready", primary === undefined && !stopping);
    return primary ?? failure;
  }

  #rejectSequence(type: LocalHostChildMessage["type"]): "rejected" {
    this.#options.output("lifecycle", `Rejected out-of-order local-host '${type}' message while ${this.#snapshot.state}/${this.#handshakePhase}.\n`);
    return "rejected";
  }

  #routeOutput(child: ChildProcess): void {
    child.stdout?.on("data", chunk => this.#options.output("stdout", String(chunk)));
    child.stderr?.on("data", chunk => this.#options.output("stderr", String(chunk)));
  }

  #terminateCurrent(child: ChildProcess, generation: number): Promise<void> {
    const owned = this.#process;
    if (!this.#isCurrent(child, generation) || owned === undefined) return Promise.resolve();
    if (this.#cleanup !== undefined) return this.#cleanup;
    this.#cleanup = Promise.resolve().then(async () => {
      await owned.terminate(this.#options.shutdownTimeoutMs, this.#options.forceExitTimeoutMs, () => {
        this.#options.output("lifecycle", "Graceful shutdown exceeded its deadline; forcing termination.\n");
      });
      this.#child = undefined;
      this.#process = undefined;
    }).catch(error => {
      this.#recordFailure(capture_local_host_error(error), "shutdown");
      throw error;
    }).finally(() => { this.#cleanup = undefined; });
    try {
      if (!this.#runnerReportedFailure && child.connected !== false) child.send?.(local_host_stop_request(), error => {
        if (error !== null && this.#isCurrent(child, generation)) this.#recordFailure(capture_local_host_error(error), "shutdown");
      });
    } catch (error) {
      this.#recordFailure(capture_local_host_error(error), "shutdown");
    }
    return this.#cleanup;
  }

  #isCurrent(child: ChildProcess, generation: number): boolean {
    return this.#child === child && this.#generation === generation;
  }

  #setSnapshot(snapshot: LocalHostSnapshot): void {
    this.#snapshot = Object.freeze(snapshot);
    this.#options.onState(this.#snapshot);
  }
}

export function launch_local_host_child(project: ResolvedLocalHostProject, runnerPath: string): ChildProcess {
  const config = JSON.stringify({
    projectId: project.projectId,
    workspaceFolder: project.workspaceFolder,
    applicationEntry: project.entry,
    applicationExport: project.applicationExport,
    hsonLiveRoot: project.hsonLiveRoot,
    hsonLiveNodeEntry: project.hsonLiveNodeEntry,
    hsonLiveVersion: project.hsonLiveVersion,
    port: project.port,
  });
  return own_local_process(spawn(project.nodeExecutable, [runnerPath, config], {
    cwd: project.workspaceFolder,
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    windowsHide: true,
    detached: process.platform !== "win32",
  }));
}

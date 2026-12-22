import * as vscode from "vscode";
import { spawn } from "node:child_process";
import { isAbsolute, relative, resolve } from "node:path";

import { LocalHostController, LocalHostFailure, type LocalHostSnapshot, type LocalHostState } from "./local-host-controller.js";
import { local_app_quick_pick_actions, local_host_command_availability, type LocalAppAction, type LocalHostProjectPresentation } from "./local-host-presentation.js";
import { local_host_start_blocker, resolve_local_host_project, type LocalHostProjectSettings } from "./local-host-project.js";
import { capture_local_host_error, local_host_error_details, local_host_error_summary } from "./local-host-protocol.js";
import { local_process, own_local_process } from "./local-host-process.js";
import { ManualSaveTracker } from "./manual-save.js";

type ManagedProject = Readonly<{
  folder: vscode.WorkspaceFolder;
  controller: LocalHostController;
}>;

type BuildWork = { revision: number; processed: number; cancelledRevision: number; enabled: boolean; failed: boolean; timer?: ReturnType<typeof setTimeout>; process?: ReturnType<typeof local_process>; active?: Promise<void> };

export class LocalHostExtensionManager implements vscode.Disposable {
  readonly #context: vscode.ExtensionContext;
  readonly #output: vscode.OutputChannel;
  readonly #onState: (state: LocalHostState) => void;
  readonly #projects = new Map<string, ManagedProject>();
  readonly #builds = new Map<string, BuildWork>();
  readonly #saves = new ManualSaveTracker();
  #outputSource: { folder: vscode.WorkspaceFolder; channel: "stdout" | "stderr"; label: string; partial: boolean } | undefined;
  #disposed = false;
  #disposePromise: Promise<void> | undefined;

  constructor(context: vscode.ExtensionContext, onState: (state: LocalHostState) => void) {
    this.#context = context;
    this.#onState = onState;
    this.#output = vscode.window.createOutputChannel("Hson Local App");
    context.subscriptions.push(
      this.#output,
      vscode.commands.registerCommand("hson.startLocalHost", (uri?: vscode.Uri) => this.start(uri)),
      vscode.commands.registerCommand("hson.stopLocalHost", (uri?: vscode.Uri) => this.stop(uri)),
      vscode.commands.registerCommand("hson.restartLocalHost", (uri?: vscode.Uri) => this.restart(uri)),
      vscode.commands.registerCommand("hson.openLocalApp", (uri?: vscode.Uri) => this.open(uri)),
      vscode.commands.registerCommand("hson.runAndOpenLocalApp", (uri?: vscode.Uri) => this.runAndOpen(uri)),
      vscode.commands.registerCommand("hson.copyLocalAppUrl", (uri?: vscode.Uri) => this.copyUrl(uri)),
      vscode.commands.registerCommand("hson.showLocalHostOutput", () => this.#output.show(true)),
      vscode.commands.registerCommand("hson.showLocalAppLaunch", (uri?: vscode.Uri) => this.showLaunch(uri)),
      vscode.window.onDidChangeActiveTextEditor(() => this.#updatePresentation()),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration("hson.localHost")) this.#updatePresentation();
      }),
      vscode.workspace.onDidChangeWorkspaceFolders(event => {
        for (const folder of event.removed) void this.#removeFolder(folder).catch(error => this.#reportError(error, folder));
        this.#updatePresentation();
      }),
      vscode.workspace.onWillSaveTextDocument(event => this.#saves.willSave(event.document.uri.toString(), event.reason === vscode.TextDocumentSaveReason.Manual)),
      vscode.workspace.onDidSaveTextDocument(document => { if (this.#saves.didSave(document.uri.toString())) this.#onSave(document); }),
      vscode.workspace.onDidCloseTextDocument(document => this.#saves.forget(document.uri.toString())),
      { dispose: () => { void this.disposeAsync().catch(error => console.error(error)); } },
    );
    this.#updatePresentation();
  }

  async start(requested?: vscode.Uri): Promise<boolean> {
    if (this.#disposed) return false;
    const folder = await this.#prepareFolder(requested, "start");
    if (folder === undefined) return false;
    const completed = await this.#run(folder, false);
    if (completed) void vscode.window.showInformationMessage(`Hson local app is running at ${this.#projects.get(folder.uri.toString())?.controller.snapshot.httpUrl}.`);
    return completed;
  }

  async stop(requested?: vscode.Uri): Promise<void> {
    const folder = await this.#selectFolder(requested, "stop");
    if (folder !== undefined) await this.stopRunning(folder);
  }

  async restart(requested?: vscode.Uri): Promise<void> {
    if (this.#disposed) return;
    const folder = await this.#prepareFolder(requested, "restart");
    if (folder !== undefined) await this.#run(folder, true);
  }

  async #run(folder: vscode.WorkspaceFolder, replace: boolean, followSaves = false): Promise<boolean> {
    if (!this.#canExecute(folder)) return false;
    const controller = this.#managed(folder).controller;
    const work = this.#work(folder);
    const pending = work.enabled
      && (work.active !== undefined || work.timer !== undefined || work.revision !== work.processed);
    if (!pending) {
      work.enabled = true;
      if (!replace && !work.failed && controller.snapshot.state === "running") return true;
      work.failed = false;
      work.revision++;
    }
    const revision = work.revision;
    if (work.timer !== undefined) clearTimeout(work.timer);
    work.timer = undefined;
    this.#startFlush(folder, work);
    do { await work.active; }
    while (followSaves && work.active !== undefined && this.#current(work, work.revision) && work.cancelledRevision < revision);
    return work.cancelledRevision < revision && this.#current(work, followSaves ? work.revision : revision)
      && !work.failed && work.processed === work.revision && controller.snapshot.state === "running";
  }

  async showLaunch(requested?: vscode.Uri): Promise<void> {
    if (this.#disposed) return;
    const folder = await this.#selectFolder(requested, "start");
    if (!folder || this.#disposed) return;
    const settings = this.#settings(folder);
    const configuration = vscode.workspace.getConfiguration("hson.localHost", folder.uri);
    const blocker = local_host_start_blocker(vscode.workspace.isTrusted, vscode.env.remoteName);
    const snapshot = this.#snapshot(folder);
    const work = this.#builds.get(folder.uri.toString());
    this.#finishApplicationOutput();
    this.#output.appendLine(`Hson Local App · ${folder.name}`);
    this.#output.appendLine(`Working folder  ${folder.uri.fsPath}`);
    this.#output.appendLine(`Entry  ${settings.entry ? resolve(folder.uri.fsPath, settings.entry) : "unset"} · export ${settings.applicationExport}`);
    this.#output.appendLine(`Configured Node  ${settings.nodeExecutable.trim() || "node"}`);
    this.#output.appendLine(`Loopback port  ${settings.port === 0 ? "assigned at launch" : settings.port}`);
    this.#output.appendLine(`Build command  ${configuration.get<string>("buildCommand", "").trim() || "none"}`);
    this.#output.appendLine(`Restart on manual save  ${configuration.get<boolean>("restartOnSave", false) ? "on" : "off"}`);
    this.#output.appendLine(`Manual-save source folder  ${configuration.get<string>("sourceDirectory", "src").trim() || "unset"}`);
    if (blocker) this.#output.appendLine(blocker);
    this.#output.appendLine(snapshot.state === "running" ? `Serving ${snapshot.httpUrl}` : `Process state  ${snapshot.state}`);
    if (work?.failed) this.#output.appendLine(snapshot.state === "running"
      ? "The last launch attempt failed. The previously started app is still serving." : "The last launch attempt failed.");
    this.#output.show(true);
  }

  async open(requested?: vscode.Uri): Promise<void> {
    const folder = await this.#selectFolder(requested, "open");
    if (folder === undefined) return;
    const snapshot = this.#projects.get(folder.uri.toString())?.controller.snapshot;
    if (snapshot?.state !== "running" || snapshot.httpUrl === undefined) {
      void vscode.window.showWarningMessage(`The Hson local app for ${folder.name} is not running. Run Hson: Run Local App first.`);
      return;
    }
    await vscode.env.openExternal(vscode.Uri.parse(snapshot.httpUrl, true));
  }

  async runAndOpen(requested?: vscode.Uri): Promise<boolean> {
    if (this.#disposed) return false;
    const folder = await this.#prepareFolder(requested, "start");
    if (folder === undefined) return false;
    const work = this.#work(folder);
    const cancelledRevision = work.cancelledRevision;
    if (!await this.#run(folder, false, true) || work.cancelledRevision !== cancelledRevision || !this.#current(work, work.processed)) return false;
    const snapshot = this.#projects.get(folder.uri.toString())?.controller.snapshot;
    if (snapshot?.state !== "running" || snapshot.httpUrl === undefined) return false;
    void vscode.window.showInformationMessage(`Hson local app is running at ${snapshot.httpUrl}.`);
    await vscode.env.openExternal(vscode.Uri.parse(snapshot.httpUrl, true));
    return true;
  }

  async copyUrl(requested?: vscode.Uri): Promise<void> {
    const folder = await this.#selectFolder(requested, "open");
    if (folder === undefined) return;
    const url = this.#projects.get(folder.uri.toString())?.controller.snapshot.httpUrl;
    if (url !== undefined) await vscode.env.clipboard.writeText(new URL(url).href);
  }

  get currentUrl(): string | undefined {
    const snapshot = this.#currentSnapshot();
    return snapshot?.state === "running" && snapshot.httpUrl !== undefined ? new URL(snapshot.httpUrl).href : undefined;
  }

  hasConfiguredApp(folder: vscode.WorkspaceFolder): boolean { return this.#isConfigured(folder); }

  async stopRunning(folder: vscode.WorkspaceFolder): Promise<void> {
    const build = this.#cancelBuild(folder);
    await Promise.all([build, this.#projects.get(folder.uri.toString())?.controller.stop()]);
    this.#updatePresentation();
  }

  #onSave(document: vscode.TextDocument): void {
    if (this.#disposed) return;
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (folder === undefined || document.uri.scheme !== "file") return;
    const settings = vscode.workspace.getConfiguration("hson.localHost", folder.uri);
    if (!settings.get<boolean>("restartOnSave", false)) return;
    const sourceDirectory = settings.get<string>("sourceDirectory", "src").trim();
    const sourceRoot = resolve(folder.uri.fsPath, sourceDirectory);
    const path = relative(sourceRoot, document.uri.fsPath);
    if (sourceDirectory === "" || isAbsolute(sourceDirectory) || isAbsolute(path) || path === "" || path === ".." || path.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`)) return;
    if (this.#builds.get(folder.uri.toString())?.enabled !== true) return;
    if (settings.get<string>("buildCommand", "").trim() === "") {
      this.#reportError(new Error("hson.localHost.restartOnSave requires hson.localHost.buildCommand."), folder);
      return;
    }
    const work = this.#work(folder);
    work.failed = false;
    work.revision++;
    if (work.timer !== undefined) clearTimeout(work.timer);
    work.timer = setTimeout(() => {
      work.timer = undefined;
      this.#startFlush(folder, work);
    }, 250);
    this.#updatePresentation();
  }

  #startFlush(folder: vscode.WorkspaceFolder, work: BuildWork): void {
    if (work.active !== undefined || !work.enabled || work.revision === work.processed) return;
    work.active = this.#flushSaves(folder, work).finally(() => {
      work.active = undefined;
      this.#updatePresentation();
      if (work.enabled && work.revision !== work.processed) this.#startFlush(folder, work);
    });
    this.#updatePresentation();
  }

  #canExecute(folder: vscode.WorkspaceFolder): boolean {
    return !this.#disposed && (vscode.workspace.workspaceFolders ?? []).some(candidate => candidate.uri.toString() === folder.uri.toString())
      && local_host_start_blocker(vscode.workspace.isTrusted, vscode.env.remoteName) === undefined;
  }

  #current(work: BuildWork, revision: number): boolean {
    return !this.#disposed && work.enabled && work.revision === revision;
  }

  async #flushSaves(folder: vscode.WorkspaceFolder, work: BuildWork): Promise<void> {
    while (!this.#disposed && work.enabled) {
      const revision = work.revision;
      if (work.timer !== undefined) clearTimeout(work.timer);
      work.timer = undefined;
      try {
        if (!this.#canExecute(folder)) { work.processed = revision; return; }
        await this.#build(folder, work, revision);
        if (!this.#current(work, revision)) continue;
        if (!this.#canExecute(folder)) { work.processed = revision; return; }
        const project = await resolve_local_host_project(folder.uri.fsPath, folder.uri.toString(), this.#settings(folder));
        if (!this.#current(work, revision)) continue;
        if (!this.#canExecute(folder)) { work.processed = revision; return; }
        const controller = this.#managed(folder).controller;
        await controller.stop();
        if (!this.#current(work, revision)) continue;
        if (!this.#canExecute(folder)) { work.processed = revision; return; }
        this.#finishApplicationOutput();
        this.#output.appendLine(`[${folder.name}:launch] ${project.entry} · export ${project.applicationExport}`);
        this.#output.appendLine(`Node ${project.nodeExecutable} · hson-live ${project.hsonLiveVersion} · ${project.hsonLiveNodeEntry}`);
        await controller.start(project);
        if (!this.#current(work, revision)) continue;
        work.failed = false;
      } catch (error) {
        // Stop and newer revisions invalidate both results and failure presentation.
        if (!this.#current(work, revision)) continue;
        this.#reportError(error, folder);
      }
      work.processed = revision;
      return;
    }
  }

  async #build(folder: vscode.WorkspaceFolder, work: BuildWork, revision: number): Promise<void> {
    const command = vscode.workspace.getConfiguration("hson.localHost", folder.uri).get<string>("buildCommand", "").trim();
    await this.#drainBuild(work);
    if (command === "" || !this.#current(work, revision) || !this.#canExecute(folder)) return;
    this.#finishApplicationOutput();
    this.#output.appendLine(`[${folder.name}:build] ${command}`);
    const child = own_local_process(spawn(command, {
      cwd: folder.uri.fsPath, shell: true, detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
    }));
    const owned = work.process = local_process(child);
    const output = (chunk: Buffer) => {
      this.#finishApplicationOutput();
      this.#output.append(String(chunk));
    };
    child.stdout?.on("data", output);
    child.stderr?.on("data", output);
    const { code, error } = await owned.exit;
    const interrupted = await owned.terminate(0, 1_000, undefined, code === 0 ? 250 : 0);
    if (work.process === owned) work.process = undefined;
    if (error !== undefined) throw new Error(`Local App build failed to start: ${error.message}`, { cause: error });
    if (code !== 0) throw new Error(`Local App build failed (exit ${code ?? "unknown"}). See Hson Local App Output.`);
    if (interrupted) throw new Error("Local App build left active processes after the build command exited. Make the build command wait for its workers to finish.");
  }

  async #drainBuild(work: BuildWork): Promise<void> {
    const owned = work.process;
    if (owned === undefined) return;
    await owned.terminate(0, 1_000);
    if (work.process === owned) work.process = undefined;
  }

  #work(folder: vscode.WorkspaceFolder): BuildWork {
    const key = folder.uri.toString();
    let work = this.#builds.get(key);
    if (work === undefined) { work = { revision: 0, processed: 0, cancelledRevision: 0, enabled: false, failed: false }; this.#builds.set(key, work); }
    return work;
  }

  #cancelBuild(folder: vscode.WorkspaceFolder): Promise<void> | undefined {
    const work = this.#builds.get(folder.uri.toString());
    if (work === undefined) return;
    work.revision++;
    // Keep the cancellation boundary when a later command reenables development.
    work.cancelledRevision = work.revision;
    work.enabled = false;
    work.failed = false;
    if (work.timer !== undefined) clearTimeout(work.timer);
    work.timer = undefined;
    this.#updatePresentation();
    return this.#drainBuild(work).catch(error => {
      if (!work.enabled) work.failed = true;
      this.#updatePresentation();
      throw error;
    });
  }

  #snapshot(folder: vscode.WorkspaceFolder, presentation = false): LocalHostSnapshot {
    const projectId = folder.uri.toString();
    const snapshot = this.#projects.get(projectId)?.controller.snapshot ?? Object.freeze({ state: "stopped", projectId });
    const work = this.#builds.get(projectId);
    if (!presentation || work === undefined) return snapshot;
    if (!work.enabled) return work.process === undefined ? snapshot
      : Object.freeze({ ...snapshot, state: work.failed ? "failed" : "stopping" });
    if (work.failed) return Object.freeze({ ...snapshot, state: "failed" });
    if (work.active !== undefined || work.timer !== undefined || work.revision !== work.processed) return Object.freeze({ ...snapshot, state: "starting" });
    return snapshot;
  }

  quickPickActions(): readonly LocalAppAction[] {
    return local_app_quick_pick_actions(this.#presentations());
  }

  dispose(): void {
    void this.disposeAsync().catch(error => console.error(error));
  }

  async disposeAsync(): Promise<void> {
    if (this.#disposePromise === undefined) {
      this.#disposed = true;
      const builds = [...this.#projects.values()].map(project => this.#cancelBuild(project.folder));
      const pending = [...this.#builds.values()].flatMap(work => [work.active].filter((task): task is Promise<void> => task !== undefined));
      this.#disposePromise = Promise.allSettled([...this.#projects.values()].map(project => project.controller.dispose()).concat(builds.flatMap(build => build ?? []))).then(async results => {
        const failures = results.flatMap(result => result.status === "rejected" ? [result.reason] : []);
        if (failures.length) throw new AggregateError(failures, "Local App launcher disposal did not complete.");
        await Promise.all(pending);
        this.#projects.clear();
        this.#builds.clear();
      }).catch(error => { this.#disposePromise = undefined; throw error; });
    }
    await this.#disposePromise;
  }

  #finishApplicationOutput(): void {
    if (this.#outputSource?.partial) this.#output.append("\n");
    this.#outputSource = undefined;
  }

  #writeApplicationOutput(folder: vscode.WorkspaceFolder, channel: "stdout" | "stderr", text: string): void {
    if (text.length === 0) return;
    const other = [...this.#projects.values()].filter(project => project.folder !== folder
      && project.controller.hasChild);
    const name = other.some(project => project.folder.name === folder.name) ? folder.uri.fsPath : folder.name;
    const label = other.length > 0 ? `[${name}${channel === "stderr" ? ":stderr" : ""}] ` : channel === "stderr" ? "[stderr] " : "";
    if (this.#outputSource?.folder === folder && this.#outputSource.channel === channel && this.#outputSource.label === label) {
      this.#output.append(text);
    } else {
      this.#finishApplicationOutput();
      this.#output.append(label + text);
    }
    this.#outputSource = { folder, channel, label, partial: !text.endsWith("\n") };
  }

  #managed(folder: vscode.WorkspaceFolder): ManagedProject {
    const key = folder.uri.toString();
    const existing = this.#projects.get(key);
    if (existing !== undefined) return existing;
    const controller = new LocalHostController(key, {
      runnerPath: this.#context.asAbsolutePath("dist/local-host-runner.cjs"),
      output: (channel, text) => {
        if (channel === "lifecycle") {
          this.#finishApplicationOutput();
          this.#output.append(`[${folder.name}:host] ${text}`);
        } else this.#writeApplicationOutput(folder, channel, text);
      },
      onState: () => this.#updatePresentation(),
      onFailure: (failure, startup, primary) => {
        this.#finishApplicationOutput();
        this.#output.appendLine(`[${folder.name} — ${folder.uri.fsPath}:failure:${failure.phase}] ${local_host_error_details(failure.evidence)}`);
        // Startup is presented by the shared flush after its revision check.
        // Runtime events have no pending startup rejection to report them.
        const work = this.#builds.get(key);
        if (!startup && primary && work?.enabled && !this.#disposed) this.#reportError(failure, folder);
      },
    });
    const managed = Object.freeze({ folder, controller });
    this.#projects.set(key, managed);
    return managed;
  }

  async #prepareFolder(requested: vscode.Uri | undefined, operation: "start" | "restart"): Promise<vscode.WorkspaceFolder | undefined> {
    const blocker = local_host_start_blocker(vscode.workspace.isTrusted, vscode.env.remoteName);
    if (blocker !== undefined) {
      void vscode.window.showWarningMessage(operation === "restart" ? blocker.replace("cannot run", "cannot restart") : blocker);
      return undefined;
    }
    return this.#selectFolder(requested, operation);
  }

  async #selectFolder(requested: vscode.Uri | undefined, operation: "start" | "stop" | "restart" | "open"): Promise<vscode.WorkspaceFolder | undefined> {
    const direct = requested ?? vscode.window.activeTextEditor?.document.uri;
    const active = direct === undefined ? undefined : vscode.workspace.getWorkspaceFolder(direct);
    if (active?.uri.scheme === "file" && (requested !== undefined ? this.#isKnown(active) : this.#eligible(active, operation))) return active;
    const candidates = (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === "file" && this.#eligible(folder, operation));
    if (candidates.length === 1) return candidates[0];
    if (candidates.length === 0) {
      const message = operation === "open" ? "No Hson local app is currently running."
        : operation === "stop" ? "No extension-managed Hson local app is currently active."
        : "No local workspace folder has hson.localHost.entry configured.";
      void vscode.window.showWarningMessage(message);
      return undefined;
    }
    const choice = await vscode.window.showQuickPick(candidates.map(folder => ({
      label: folder.name,
      description: this.#settings(folder).entry || "managed local app",
      detail: folder.uri.fsPath,
      folder,
    })), { placeHolder: "Choose the workspace project for the Hson local app" });
    return choice?.folder;
  }

  #settings(folder: vscode.WorkspaceFolder): LocalHostProjectSettings {
    const configuration = vscode.workspace.getConfiguration("hson.localHost", folder.uri);
    return Object.freeze({
      entry: configuration.get<string>("entry", ""),
      applicationExport: configuration.get<string>("applicationExport", "application"),
      nodeExecutable: configuration.get<string>("nodeExecutable", "node"),
      port: configuration.get<number>("port", 8787),
    });
  }

  #isConfigured(folder: vscode.WorkspaceFolder): boolean {
    return this.#settings(folder).entry.trim() !== "";
  }

  #isKnown(folder: vscode.WorkspaceFolder): boolean {
    return this.#isConfigured(folder) || this.#projects.has(folder.uri.toString());
  }

  #eligible(folder: vscode.WorkspaceFolder, operation: "start" | "stop" | "restart" | "open"): boolean {
    const snapshot = this.#snapshot(folder, operation !== "open");
    if (operation === "start") return this.#isConfigured(folder);
    if (operation === "open") return snapshot?.state === "running" && snapshot.httpUrl !== undefined;
    if (operation === "stop") return snapshot !== undefined && snapshot.state !== "stopped" && snapshot.state !== "stopping";
    return this.#isConfigured(folder) && snapshot !== undefined
      && (snapshot.state === "starting" || snapshot.state === "running" || snapshot.state === "failed");
  }

  #presentations(): readonly LocalHostProjectPresentation[] {
    const presentations = new Map<string, LocalHostProjectPresentation>();
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      if (folder.uri.scheme !== "file") continue;
      const projectId = folder.uri.toString();
      const managed = this.#projects.get(projectId);
      const configured = this.#isConfigured(folder);
      if (!configured && managed === undefined) continue;
      presentations.set(projectId, Object.freeze({
        projectId,
        name: folder.name,
        detail: folder.uri.fsPath,
        configured,
        snapshot: this.#snapshot(folder, true),
        canOpen: managed?.controller.snapshot.state === "running",
      }));
    }
    for (const managed of this.#projects.values()) {
      const projectId = managed.folder.uri.toString();
      if (presentations.has(projectId)) continue;
      presentations.set(projectId, Object.freeze({
        projectId,
        name: managed.folder.name,
        detail: managed.folder.uri.fsPath,
        configured: false,
        snapshot: this.#snapshot(managed.folder, true),
        canOpen: managed.controller.snapshot.state === "running",
      }));
    }
    return Object.freeze([...presentations.values()]);
  }

  #currentSnapshot(presentation = false): LocalHostSnapshot | undefined {
    const activeUri = vscode.window.activeTextEditor?.document.uri;
    const activeFolder = activeUri === undefined ? undefined : vscode.workspace.getWorkspaceFolder(activeUri);
    if (activeFolder !== undefined) {
      const active = this.#isKnown(activeFolder) ? this.#snapshot(activeFolder, presentation) : undefined;
      if (active !== undefined && (active.state !== "stopped" || ![...this.#projects.values()].some(project => this.#snapshot(project.folder, presentation).state !== "stopped"))) return active;
    }
    const snapshots = [...this.#projects.values()].map(project => this.#snapshot(project.folder, presentation));
    return snapshots.find(snapshot => snapshot.state === "failed")
      ?? snapshots.find(snapshot => snapshot.state === "running")
      ?? snapshots.find(snapshot => snapshot.state === "starting" || snapshot.state === "stopping")
      ?? snapshots[0];
  }

  #updatePresentation(): void {
    const availability = local_host_command_availability(this.#presentations());
    void vscode.commands.executeCommand("setContext", "hson.localHost.canStart", availability.canStart);
    void vscode.commands.executeCommand("setContext", "hson.localHost.canStop", availability.canStop);
    void vscode.commands.executeCommand("setContext", "hson.localHost.canRestart", availability.canRestart);
    void vscode.commands.executeCommand("setContext", "hson.localHost.canOpen", availability.canOpen);
    this.#onState(this.#currentSnapshot(true)?.state ?? "stopped");
  }

  async #removeFolder(folder: vscode.WorkspaceFolder): Promise<void> {
    const build = this.#cancelBuild(folder);
    const key = folder.uri.toString();
    const managed = this.#projects.get(key);
    await Promise.all([build, managed?.controller.dispose()]);
    if (this.#projects.get(key) === managed) this.#projects.delete(key);
  }

  #reportError(error: unknown, folder: vscode.WorkspaceFolder): void {
    if (this.#disposed) return;
    const evidence = error instanceof LocalHostFailure ? error.evidence : capture_local_host_error(error);
    if (!(error instanceof LocalHostFailure)) {
      this.#finishApplicationOutput();
      this.#output.appendLine(`[${folder.name} — ${folder.uri.fsPath}:failure] ${local_host_error_details(evidence)}`);
    }
    this.#work(folder).failed = true;
    this.#updatePresentation();
    const summary = local_host_error_summary(evidence);
    const serving = this.#snapshot(folder).state === "running" ? " The previously started app is still serving." : "";
    void vscode.window.showErrorMessage(`Hson Local App (${folder.name}): ${summary}${serving} See Local App Output for details.`, "Show Hson Local App Output").then(action => {
      if (!this.#disposed && action === "Show Hson Local App Output") this.#output.show(true);
    });
  }
}

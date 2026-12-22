import { markdown_hson_fence_regions } from "./markdown-fence-marker.js";
import * as vscode from "vscode";
import type { IGrammar } from "vscode-textmate";
import { createHash, randomUUID } from "node:crypto";
import { embedded_binding_highlights, hson_literal_highlights } from "./highlighting.js";
import { regionalTokens } from "./appearance-spans.js";
import { HsonBindingCache, binding_highlights, overlay_binding_highlights } from "./binding-intelligence.js";
import { nativeTokenTypes, nativeTokenModifiers, read_native_tokens, NATIVE_SEMANTIC_COMMAND,
  isRecord, valid_part_event_starts, NATIVE_SEMANTIC_PROTOCOL, SEMANTIC_DOCUMENT_LIMIT } from "./native-semantic-tokens.js";

import { hsonTokenDefinitions, hsonTokenModifierDefinitions } from "./appearance-internals.js";

export { nativeTokenTypes, nativeTokenModifiers } from "./native-semantic-tokens.js";
export const hsonSemanticLegend = new vscode.SemanticTokensLegend([...nativeTokenTypes, ...Object.keys(hsonTokenDefinitions)], [...nativeTokenModifiers, ...Object.keys(hsonTokenModifierDefinitions)]);
const defaultBindingCache = new HsonBindingCache();

/** Public range-token and legend commands cannot identify a common provider.
 * The existing TS plugin instead returns an atomic, content-bound 2020 snapshot.
 * Unavailable/invalid snapshots yield to VS Code's native range highlighting. */
export async function document_semantic_tokens(
  document: vscode.TextDocument, cancellation: vscode.CancellationToken, grammar: Promise<IGrammar>,
  bindings: HsonBindingCache = defaultBindingCache, refresh?: NativeSemanticRefresh, appearanceChanged?: () => void, mixedScratchpad = false,
  authoringMode?: import("./authoring-mode.js").StandaloneAuthoringMode,
): Promise<vscode.SemanticTokens | undefined> {
  const version = document.version, text = document.getText();
  const stale = () => cancellation.isCancellationRequested || document.isClosed || document.version !== version;
  // At most twenty native requests; every atomic snapshot has the same bound.
  if (stale() || text.length > SEMANTIC_DOCUMENT_LIMIT) return undefined;
  try {
    const loaded = await grammar;
    if (stale()) return undefined;
    const snapshot = bindings.get({ uri: document.uri.toString(), fileName: document.fileName, languageId: document.languageId, version, text, authoringMode,
      ...(mixedScratchpad ? {mixedScratchpad: true as const} : {}) });
    // Standalone and Markdown need only this sparse overlay. TextMate continues
    // owning other tokens and all host Markdown content. Scanner-proven names
    // also correct keyword-shaped Data keys without replacing that grammar.
    if (document.languageId === "hson" || document.languageId === "markdown") {
      const builder = new vscode.SemanticTokensBuilder(hsonSemanticLegend);
      if (mixedScratchpad) {
        for (const token of overlay_binding_highlights(regionalTokens(loaded, text, "all", snapshot.revision, snapshot.eventConflicts), binding_highlights(snapshot))) {
          builder.push(new vscode.Range(document.positionAt(token.range.start), document.positionAt(token.range.end)),
            token.type, [...token.modifiers]);
        }
        return stale() ? undefined : builder.build();
      }
      const regions = document.languageId === 'hson' ? [{bodyRange:{start:0,end:text.length}}] : markdown_hson_fence_regions(text);
      for (const {bodyRange} of regions) for (const token of hson_literal_highlights(loaded,text.slice(bodyRange.start,bodyRange.end))) {
        if (token.scannerName) builder.push(new vscode.Range(document.positionAt(bodyRange.start+token.range.start),document.positionAt(bodyRange.start+token.range.end)),token.type,[]);
      }
      for (const token of binding_highlights(snapshot)) builder.push(new vscode.Range(document.positionAt(token.range.start), document.positionAt(token.range.end)), token.type, [...token.modifiers]);
      return stale() ? undefined : builder.build();
    }
    const embedded = embedded_binding_highlights(loaded, snapshot);
    if (!embedded.length) return undefined;
    await vscode.extensions.getExtension("vscode.typescript-language-features")?.activate();
    if (stale()) return undefined;
    const textHash = createHash("sha256").update(text).digest("hex"), requestId = randomUUID();
    const projectIsCurrent = refresh?.projectGuard();
    const observe = refresh?.begin(document, version);
    const native = await read_native_tokens(document, text.length, textHash, requestId, request =>
      vscode.commands.executeCommand<unknown>("typescript.tsserverRequest", NATIVE_SEMANTIC_COMMAND,
        { ...request, file: document.uri }, { lowPriority: true }, cancellation),
      () => stale() || projectIsCurrent?.() === false);
    if (stale()) return undefined;
    if (projectIsCurrent?.() === false) {
      refresh?.retryVisible(document);
      return undefined;
    }
    const current = bindings.get(snapshot.document);
    if (current.document !== snapshot.document) return undefined;
    if (observe?.(native?.revision) === false) return undefined;
    const updated = bindings.withPartEvents(current, native?.partEvents ?? []);
    if (updated !== current) appearanceChanged?.();
    if (native === undefined) return undefined;
    const builder = new vscode.SemanticTokensBuilder(hsonSemanticLegend);
    const hson = embedded_binding_highlights(loaded, updated);
    if (!hson.length) return undefined;
    let hsonIndex = 0;
    for (const token of native.tokens) {
      while (hsonIndex < hson.length && hson[hsonIndex]!.range.end <= token.start) hsonIndex++;
      if (hsonIndex < hson.length && hson[hsonIndex]!.range.start < token.end) continue;
      builder.push(new vscode.Range(token.line, token.character, token.line, token.character + token.length), token.type, token.modifiers);
    }
    for (const token of hson) builder.push(new vscode.Range(document.positionAt(token.range.start), document.positionAt(token.range.end)), token.type, [...token.modifiers]);
    return stale() ? undefined : builder.build();
  } catch {
    // Missing plugin/command, cancelled server work, or malformed responses must
    // not replace native highlighting with a partial document.
    return undefined;
  }
}

type NativeObservation = { version: number; order: number; revision?: string; attempted: boolean };

/** VS Code exposes the native range provider without a refresh event. Use its
 * diagnostic notifications as a wake-up, then check only visible documents
 * for which we have attempted to compose a native packet. */
export class NativeSemanticRefresh implements vscode.Disposable {
  private readonly states = new WeakMap<vscode.TextDocument, NativeObservation>();
  private readonly semanticChanges = new vscode.EventEmitter<void>();
  private readonly diagnostics = vscode.languages.onDidChangeDiagnostics(event => {
    if (event.uris.some(uri => uri.scheme === "file" && /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(uri.path))) this.scheduleProbe();
  });
  readonly onDidChangeSemanticTokens = this.semanticChanges.event;
  private order = 0;
  private projectInputs = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private firing?: ReturnType<typeof setTimeout>;
  private probing = false;
  private probeAgain = false;
  private disposed = false;

  private readonly visibility = vscode.window.onDidChangeVisibleTextEditors(() => this.scheduleProbe());
  private readonly edits = vscode.workspace.onDidChangeTextDocument(event => {
    if (event.contentChanges.length && ["typescript", "typescriptreact", "javascript", "javascriptreact"].includes(event.document.languageId)) this.invalidateProjects();
  });
  constructor(private readonly bindings: HsonBindingCache, private readonly appearanceChanged: (document: vscode.TextDocument) => void) {
    this.scheduleProbe();
  }

  invalidateProjects(): void {
    this.projectInputs++;
    this.scheduleProbe();
  }

  projectGuard(): () => boolean {
    const inputs = this.projectInputs;
    return () => !this.disposed && this.projectInputs === inputs;
  }

  retryVisible(document: vscode.TextDocument): void {
    if (this.disposed || !vscode.window.visibleTextEditors.some(editor => editor.document === document)) return;
    this.firing ??= setTimeout(() => {
      this.firing = undefined;
      this.semanticChanges.fire();
    }, 0);
  }

  begin(document: vscode.TextDocument, version: number): (revision: string | undefined) => boolean {
    let state = this.states.get(document);
    if (state?.version !== version) {
      state = { version, order: 0, attempted: false };
      this.states.set(document, state);
    }
    const order = ++this.order, projectIsCurrent = this.projectGuard();
    return revision => {
      if (!projectIsCurrent() || document.isClosed || document.version !== version) return false;
      if (order < state.order) return revision !== undefined && revision === state.revision;
      if (revision === undefined) {
        // The latest failed request can withdraw its decorations. An older
        // failure cannot clear proof already supplied by a later request.
        state.order = order;
        delete state.revision;
        state.attempted = true;
        return true;
      }
      const changed = state.attempted && state.revision !== revision;
      state.order = order;
      state.revision = revision;
      state.attempted = true;
      if (changed) this.retryVisible(document);
      return true;
    };
  }

  private scheduleProbe(): void {
    if (this.disposed || !vscode.workspace.isTrusted) return;
    if (this.probing) { this.probeAgain = true; return; }
    this.timer ??= setTimeout(() => { this.timer = undefined; void this.probeVisible(); }, 100);
  }

  private async probeVisible(): Promise<void> {
    this.probing = true;
    try {
      const visible = new Set(vscode.window.visibleTextEditors.map(editor => editor.document));
      const observations = await Promise.all([...visible].map(async document => {
        const version = document.version;
        if (!["typescript", "typescriptreact"].includes(document.languageId)) return;
        const text = document.getText();
        if (text.length > SEMANTIC_DOCUMENT_LIMIT) return;
        const snapshot = this.bindings.get({ uri: document.uri.toString(), fileName: document.fileName,
          languageId: document.languageId, version, text });
        if (snapshot.eventCandidates?.size) {
          const observe = this.begin(document, version);
          const textHash = createHash("sha256").update(text).digest("hex");
          let revision: string | undefined, starts: number[] = [];
          try {
            await vscode.extensions.getExtension("vscode.typescript-language-features")?.activate();
            const reply = await vscode.commands.executeCommand<unknown>("typescript.tsserverRequest", NATIVE_SEMANTIC_COMMAND,
              { file: document.uri, partEventsOnly: true, textHash }, { lowPriority: true });
            if (isRecord(reply) && reply.success === true && reply.type === "response" && isRecord(reply.body)
              && reply.body.protocol === NATIVE_SEMANTIC_PROTOCOL && reply.body.textHash === textHash
              && typeof reply.body.revision === "string" && reply.body.revision && valid_part_event_starts(reply.body.partEvents, text.length)) {
              revision = reply.body.revision;
              starts = reply.body.partEvents;
            }
          } catch { /* Project or plugin can be unavailable while the editor starts. */ }
          if (!observe(revision)) return;
          const current = this.bindings.get(snapshot.document);
          if (current.document === snapshot.document && this.bindings.withPartEvents(current, starts) !== current) {
            this.appearanceChanged(document);
            this.semanticChanges.fire();
          }
          return;
        }
        if (this.states.get(document)?.version !== version) return;
        const observe = this.begin(document, version);
        try {
          const reply = await vscode.commands.executeCommand<unknown>("typescript.tsserverRequest", NATIVE_SEMANTIC_COMMAND,
            { file: document.uri, probe: true }, { lowPriority: true });
          if (isRecord(reply) && reply.type === "response" && reply.success === true && isRecord(reply.body)
            && reply.body.protocol === NATIVE_SEMANTIC_PROTOCOL && typeof reply.body.revision === "string" && reply.body.revision.length > 0) {
            return { observe, revision: reply.body.revision };
          }
        } catch { /* A diagnostic notification can arrive while the service restarts. */ }
      }));
      // The VS Code event has no document argument. Publish one batch when
      // several visible buffers report the same project change.
      for (const observation of observations) observation?.observe(observation.revision);
    } finally {
      this.probing = false;
      if (this.probeAgain) { this.probeAgain = false; this.scheduleProbe(); }
    }
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    clearTimeout(this.firing);
    this.visibility.dispose();
    this.edits.dispose();
    this.diagnostics.dispose();
    this.semanticChanges.dispose();
  }
}

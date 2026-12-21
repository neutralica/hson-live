import * as vscode from 'vscode';
import type { IGrammar } from 'vscode-textmate';
import { AppearanceSpanCache } from './appearance-spans.js';
import { initialAppearance, legacyForeground, roleCatalog, type AppearanceState, type Family } from './appearance-model.js';
import { constructContext, constructs, type Construct, type ConstructDefinition, type Context } from './appearance-constructs.js';
import { initialPaletteState, paletteById, resolveConstruct, type Mode, type PaletteState } from './construct-palette.js';
import { mixedScratchpadScheme, type ScratchpadContext } from './scratchpads.js';

export type SavedAppearance = PaletteState | AppearanceState;
const native = initialPaletteState();
export function currentMode(): Mode {
  const theme = vscode.window.activeColorTheme.kind;
  return theme === vscode.ColorThemeKind.Light || theme === vscode.ColorThemeKind.HighContrastLight ? 'light' : 'dark';
}

function renderColor(color: string | undefined): vscode.DecorationRenderOptions {
  return {color, rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed};
}

type AppearancePaint = Readonly<{
  range: { start: number; end: number };
  label: string;
  context: Context;
  color?: string;
  foregroundFrom?: string;
  nativeBrackets?: boolean;
}>;
const contextLabels: Record<Context, string> = { base: 'Base', document: 'Document', data: 'Data' };

/** The controller owns saved settings. Working colors apply only to the mixed preview. */
export class AppearanceRenderer implements vscode.Disposable {
  private readonly decorations = new Map<string, vscode.TextEditorDecorationType>();
  private readonly applied = new WeakMap<vscode.TextEditor, ReadonlySet<string>>();
  private readonly subscriptions: vscode.Disposable[];
  private preview?: { state: SavedAppearance; palette: string; mode: Mode };
  private disposed = false;

  constructor(private readonly grammar: Promise<IGrammar>, private readonly cache: AppearanceSpanCache,
    private readonly saved: () => SavedAppearance = () => native,
    private readonly scratchpad: (document: vscode.TextDocument) => ScratchpadContext | undefined = () => undefined,
    private readonly family: (document: vscode.TextDocument) => Family = () => 'all') {
    this.subscriptions = [
      vscode.languages.registerHoverProvider([
        { language: 'hson', scheme: mixedScratchpadScheme },
        { language: 'hson', scheme: 'untitled' },
        { language: 'typescript', scheme: 'untitled' },
      ], { provideHover: (document, position, cancellation) => this.hover(document, position, cancellation) }),
      vscode.window.onDidChangeVisibleTextEditors(() => { void this.refresh(); }),
      vscode.workspace.onDidChangeTextDocument(event => { if (event.contentChanges.length) void this.refresh(event.document); }),
      vscode.workspace.onDidCloseTextDocument(document => this.cache.forget(document.uri.toString())),
      vscode.window.onDidChangeActiveColorTheme(() => { void this.refresh(); }),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('hson.authoring.mode') || event.affectsConfiguration('editor.bracketPairColorization')) void this.refresh();
      }),
    ];
  }

  setPreview(preview: typeof this.preview): void {
    const old = this.preview;
    this.preview = preview;
    if (old?.state === preview?.state && old?.palette === preview?.palette && old?.mode === preview?.mode) return;
    for (const editor of vscode.window.visibleTextEditors) {
      if (this.scratchpad(editor.document)?.example === 'Mixed') void this.refresh(editor.document);
    }
  }

  private *paints(document: vscode.TextDocument, grammar: IGrammar, offset?: number): Generator<AppearancePaint, void> {
    const scratchpad = this.scratchpad(document);
    const retained = scratchpad?.example !== 'Mixed' ? scratchpad : undefined;
    const preview = scratchpad?.example === 'Mixed' ? this.preview : undefined;
    const state = preview?.state ?? this.saved();
    const mode = preview?.mode ?? retained?.mode ?? currentMode();
    const pinned = retained?.target.startsWith('palette:') ? retained.target.slice(8) : undefined;
    const nativeBrackets = vscode.workspace.getConfiguration('editor', document).get('bracketPairColorization.enabled', true);
    const family = retained?.family ?? this.family(document);
    const description = { uri: document.uri.toString(), fileName: document.fileName, languageId: document.languageId,
      version: document.version, text: document.getText(),
      authoringMode: document.languageId === "hson" && (family === "document" || family === "data") ? family : undefined,
      ...(scratchpad?.example === "Mixed" ? {mixedScratchpad: true as const} : {}) };
    const contains = ({start, end}: AppearancePaint['range']) => offset === undefined || start <= offset && offset < end;

    if ('version' in state) {
      const palette = paletteById(state, preview?.palette ?? pinned ?? state.active);
      const resolved = new Map<string, string | undefined>();
      for (const span of this.cache.getConstructs(grammar, description, family)) {
        if (!contains(span.range)) continue;
        const definition: ConstructDefinition = constructs[span.construct];
        const owner: Construct = span.foregroundFrom ?? span.construct;
        const foregroundContext = span.foregroundContext ?? span.context;
        const bracket = nativeBrackets && definition.nativeBrackets === true;
        const key = owner + '/' + foregroundContext;
        if (!bracket && !resolved.has(key)) resolved.set(key, resolveConstruct(palette, owner, foregroundContext, mode).color);
        yield { range: span.range, label: definition.label, context: constructContext(span.construct, span.context), color: bracket ? undefined : resolved.get(key),
          nativeBrackets: bracket, foregroundFrom: span.foregroundFrom && constructs[span.foregroundFrom].label };
      }
    } else {
      const selected = preview?.palette || pinned;
      const predecessor = selected ? { ...initialAppearance(), palettes: state.palettes, assignments: {all: selected} } : state;
      for (const span of this.cache.get(grammar, description, family)) {
        if (!contains(span.range)) continue;
        const definition = roleCatalog[span.role];
        const bracket = nativeBrackets && definition?.nativeBrackets === true;
        yield { range: span.range, label: span.construct ? constructs[span.construct].label : definition?.label ?? span.role,
          context: span.context ?? (span.family === 'all' ? 'base' : span.family), nativeBrackets: bracket,
          foregroundFrom: span.foregroundFrom && constructs[span.foregroundFrom].label,
          color: bracket ? undefined : legacyForeground(predecessor, span.family, span.role, mode) };
      }
    }
  }

  private async hover(document: vscode.TextDocument, position: vscode.Position, cancellation: vscode.CancellationToken): Promise<vscode.Hover | undefined> {
    if (!this.scratchpad(document)) return;
    const version = document.version;
    const grammar = await this.grammar;
    if (this.disposed || cancellation.isCancellationRequested || document.isClosed || document.version !== version) return;
    const paint = this.paints(document, grammar, document.offsetAt(position)).next().value;
    if (!paint) return;
    const foreground = paint.color ?? (paint.nativeBrackets ? 'VS Code bracket colors' : 'VS Code theme');
    const details = new vscode.MarkdownString();
    details.appendMarkdown('**');
    details.appendText(paint.label);
    details.appendMarkdown('** · ');
    details.appendText(contextLabels[paint.context] + ' · ' + foreground);
    if (paint.foregroundFrom) {
      details.appendMarkdown('  \n');
      details.appendText('Binding color from ' + paint.foregroundFrom);
    }
    return new vscode.Hover(details, new vscode.Range(document.positionAt(paint.range.start), document.positionAt(paint.range.end)));
  }

  async refresh(changed?: vscode.TextDocument): Promise<void> {
    const grammar = await this.grammar;
    if (this.disposed) return;
    const used = new Set<string>();
    for (const editor of vscode.window.visibleTextEditors) {
      const document = editor.document;
      if (changed !== undefined && changed !== document || document.isClosed
        || !['hson', 'markdown', 'typescript', 'typescriptreact'].includes(document.languageId)) continue;
      const ranges = new Map<string, vscode.Range[]>();
      for (const { range, color } of this.paints(document, grammar)) {
        if (color === undefined) continue;
        const group = ranges.get(color) ?? [];
        group.push(new vscode.Range(document.positionAt(range.start), document.positionAt(range.end)));
        ranges.set(color, group);
        used.add(color);
      }
      for (const color of ranges.keys()) if (!this.decorations.has(color)) {
        this.decorations.set(color, vscode.window.createTextEditorDecorationType(renderColor(color)));
      }
      for (const [key, group] of ranges) editor.setDecorations(this.decorations.get(key)!, group);
      for (const key of this.applied.get(editor) ?? []) if (!ranges.has(key)) {
        const type = this.decorations.get(key);
        if (type) editor.setDecorations(type, []);
      }
      this.applied.set(editor, new Set(ranges.keys()));
    }
    if (changed === undefined) for (const [key, type] of this.decorations) if (!used.has(key)) {
      type.dispose();
      this.decorations.delete(key);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const subscription of this.subscriptions) subscription.dispose();
    for (const type of this.decorations.values()) type.dispose();
    this.decorations.clear();
    this.cache.clear();
  }
}

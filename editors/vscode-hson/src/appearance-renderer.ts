import * as vscode from 'vscode';
import type { IGrammar } from 'vscode-textmate';
import { AppearanceSpanCache, type ConstructSpan } from './appearance-spans.js';
import { initialAppearance, legacyForeground, roleCatalog, type AppearanceState, type Family } from './appearance-model.js';
import { constructs, type ColonRole, type Context } from './appearance-constructs.js';
import { initialPaletteState, paletteById, type ForegroundRecipe, type Mode, type PaletteState } from './construct-palette.js';
import { foregroundPaint, paletteForegrounds } from './appearance-foreground.js';
import type { DelimiterDepth } from './delimiter-depth.js';
import { mixedScratchpadScheme, type ScratchpadContext } from './scratchpads.js';

export type SavedAppearance = PaletteState | AppearanceState;
const native = initialPaletteState();
export function currentMode(): Mode {
  const theme = vscode.window.activeColorTheme.kind;
  return theme === vscode.ColorThemeKind.Light || theme === vscode.ColorThemeKind.HighContrastLight ? 'light' : 'dark';
}

function renderColor(color: string | vscode.ThemeColor): vscode.DecorationRenderOptions {
  return {color, rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed};
}

type AppearancePaint = Readonly<{
  range: { start: number; end: number };
  label: string;
  context: Context;
  color?: string;
  foregroundFrom?: string;
  themeColor?: string;
  paletteContext?: Context;
  recipes?: readonly ForegroundRecipe[];
  colonRole?: ColonRole;
  semanticRole?: ConstructSpan['semanticRole'];
  delimiter?: DelimiterDepth;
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
        'hson', 'markdown', 'typescript', 'typescriptreact',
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
    const nesting = vscode.workspace.getConfiguration('editor', document).get('bracketPairColorization.enabled', true);
    const family = retained?.family ?? this.family(document);
    const description = { uri: document.uri.toString(), fileName: document.fileName, languageId: document.languageId,
      version: document.version, text: document.getText(),
      authoringMode: document.languageId === "hson" && (family === "document" || family === "data") ? family : undefined,
      ...(scratchpad?.example === "Mixed" ? {mixedScratchpad: true as const} : {}) };
    const contains = ({start, end}: AppearancePaint['range']) => offset === undefined || start <= offset && offset < end;

    if ('version' in state) {
      const palette = paletteById(state, preview?.palette ?? pinned ?? state.active);
      const resolve = paletteForegrounds(palette, mode, nesting);
      for (const span of this.cache.getConstructs(grammar, description, family)) {
        if (!contains(span.range)) continue;
        const paint = resolve(span);
        yield { range: span.range, label: constructs[span.construct].label, context: span.context, paletteContext: paint.context,
          color: paint.color, themeColor: paint.themeColor, recipes: paint.resolution.recipes,
          delimiter: span.delimiter, colonRole: span.colonRole, semanticRole: span.semanticRole,
          foregroundFrom: span.foregroundFrom && constructs[span.foregroundFrom].label };
      }
    } else {
      const selected = preview?.palette || pinned;
      const predecessor = selected ? { ...initialAppearance(), palettes: state.palettes, assignments: {all: selected} } : state;
      for (const span of this.cache.get(grammar, description, family)) {
        if (!contains(span.range)) continue;
        const definition = roleCatalog[span.role];
        const inspection = span.inspection;
        const construct = inspection?.construct ?? span.construct;
        yield { range: span.range, label: construct ? constructs[construct].label : definition?.label ?? span.role,
          context: inspection?.context ?? span.context ?? (span.family === 'all' ? 'base' : span.family),
          paletteContext: span.family === 'all' ? 'base' : span.family,
          delimiter: inspection?.delimiter, colonRole: inspection?.colonRole, semanticRole: inspection?.semanticRole,
          foregroundFrom: span.foregroundFrom && constructs[span.foregroundFrom].label,
          ...foregroundPaint(legacyForeground(predecessor, span.family, span.role, mode), inspection?.delimiter, nesting) };
      }
    }
  }

  private async hover(document: vscode.TextDocument, position: vscode.Position, cancellation: vscode.CancellationToken): Promise<vscode.Hover | undefined> {
    const version = document.version;
    const grammar = await this.grammar;
    if (this.disposed || cancellation.isCancellationRequested || document.isClosed || document.version !== version) return;
    const paint = this.paints(document, grammar, document.offsetAt(position)).next().value;
    if (!paint) return;
    const foreground = paint.color ?? (paint.themeColor ? 'HSON nesting color (' + paint.themeColor + ')' : 'VS Code theme');
    const details = new vscode.MarkdownString();
    details.appendMarkdown('**');
    details.appendText(paint.label);
    details.appendMarkdown('** · ');
    details.appendText(contextLabels[paint.context] + ' · ' + foreground);
    if (paint.colonRole || paint.semanticRole) {
      details.appendMarkdown('  \n');
      details.appendText('Role · ' + (paint.colonRole?.replace(/[A-Z]/g, letter => ' ' + letter.toLowerCase()) ?? paint.semanticRole));
    }
    if (paint.foregroundFrom) {
      details.appendMarkdown('  \n');
      details.appendText('Binding color from ' + paint.foregroundFrom);
    }
    if (paint.paletteContext) {
      details.appendMarkdown('  \n');
      details.appendText('Palette context · ' + contextLabels[paint.paletteContext]);
      if (paint.recipes?.length) {
        details.appendText(' · ' + paint.recipes.map(({id, context}) => constructs[id].label + ' (' + contextLabels[context] + ')').join(' → '));
      }
    }
    if (paint.delimiter) {
      details.appendMarkdown('  \n');
      const {depth, evidence, unmatched} = paint.delimiter;
      details.appendText('Structural depth ' + depth + ' · ' + (unmatched ? 'unmatched, ' : '') + evidence);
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
      for (const { range, color, themeColor } of this.paints(document, grammar)) {
        const key = color ?? themeColor;
        if (key === undefined) continue;
        const group = ranges.get(key) ?? [];
        group.push(new vscode.Range(document.positionAt(range.start), document.positionAt(range.end)));
        ranges.set(key, group);
        used.add(key);
      }
      for (const color of ranges.keys()) if (!this.decorations.has(color)) {
        this.decorations.set(color, vscode.window.createTextEditorDecorationType(renderColor(color.startsWith('#') ? color : new vscode.ThemeColor(color))));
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

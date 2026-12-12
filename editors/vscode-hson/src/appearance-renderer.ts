import * as vscode from 'vscode';
import type { IGrammar } from 'vscode-textmate';
import { AppearanceSpanCache } from './appearance-spans.js';
import { initialAppearance, resolveStyle, roleCatalog, type AppearanceState, type Family, type Style } from './appearance-model.js';
import { constructs, type Construct, type ConstructDefinition, type Context } from './appearance-constructs.js';
import { initialPaletteState, paletteById, resolveConstruct, type Mode, type PaletteState } from './construct-palette.js';
import type { ScratchpadContext } from './scratchpads.js';

export type SavedAppearance = PaletteState | AppearanceState;
const native = initialPaletteState();
export function currentMode(): Mode {
  const theme = vscode.window.activeColorTheme.kind;
  return theme === vscode.ColorThemeKind.Light || theme === vscode.ColorThemeKind.HighContrastLight ? 'light' : 'dark';
}

type RenderStyle = { foreground?: string } & Partial<Record<'bold' | 'italic' | 'underline' | 'strikethrough', boolean | 'theme'>>;
function renderStyle(style: RenderStyle): vscode.DecorationRenderOptions {
  const options: vscode.DecorationRenderOptions = {rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed};
  if (style.foreground) options.color = style.foreground;
  if (typeof style.bold === 'boolean') options.fontWeight = style.bold ? 'bold' : 'normal';
  if (typeof style.italic === 'boolean') options.fontStyle = style.italic ? 'italic' : 'normal';
  if (typeof style.underline === 'boolean' || typeof style.strikethrough === 'boolean') {
    options.textDecoration = [style.underline === true ? 'underline' : '', style.strikethrough === true ? 'line-through' : '']
      .filter(Boolean).join(' ') || 'none';
  }
  return options;
}

function legacyStyle(style: Style): RenderStyle {
  const list = style.fontStyle?.split(/\s+/);
  const flag = (key: 'bold' | 'italic' | 'underline' | 'strikethrough') => style[key] === 'native' ? 'theme' as const
    : style[key] ?? list?.includes(key);
  return { foreground: style.foreground, bold: flag('bold'), italic: flag('italic'), underline: flag('underline'), strikethrough: flag('strikethrough') };
}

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

  async refresh(changed?: vscode.TextDocument): Promise<void> {
    const grammar = await this.grammar;
    if (this.disposed) return;
    const themeMode = currentMode();
    const saved = this.saved();
    const used = new Set<string>();
    for (const editor of vscode.window.visibleTextEditors) {
      const document = editor.document;
      if (changed !== undefined && changed !== document || document.isClosed
        || !['hson', 'markdown', 'typescript', 'typescriptreact'].includes(document.languageId)) continue;
      const scratchpad = this.scratchpad(document);
      const retained = scratchpad?.example !== 'Mixed' ? scratchpad : undefined;
      const preview = scratchpad?.example === 'Mixed' ? this.preview : undefined;
      const state = preview?.state ?? saved;
      const mode = preview?.mode ?? retained?.mode ?? themeMode;
      const pinned = retained?.target.startsWith('palette:') ? retained.target.slice(8) : undefined;
      const nativeBrackets = vscode.workspace.getConfiguration('editor', document).get('bracketPairColorization.enabled', true);
      const ranges = new Map<string, vscode.Range[]>();
      const styles = new Map<string, vscode.DecorationRenderOptions>();
      const description = { uri: document.uri.toString(), fileName: document.fileName, languageId: document.languageId,
        version: document.version, text: document.getText() };
      const family = retained?.family ?? this.family(document);
      const add = (range: {start: number; end: number}, style: vscode.DecorationRenderOptions) => {
        if (Object.keys(style).length === 1) return;
        const key = JSON.stringify(style);
        styles.set(key, style);
        const group = ranges.get(key) ?? [];
        group.push(new vscode.Range(document.positionAt(range.start), document.positionAt(range.end)));
        ranges.set(key, group);
        used.add(key);
      };
      if ('version' in state) {
        const palette = paletteById(state, preview?.palette ?? pinned ?? state.active);
        if (palette) {
          const resolved = new Map<string, vscode.DecorationRenderOptions>();
          const get = (id: Construct, context: Context) => {
            const key = id + '/' + context;
            const old = resolved.get(key);
            if (old) return old;
            const view = resolveConstruct(palette, id, context, mode);
            const options = renderStyle({ foreground: view.color, ...view.emphasis });
            resolved.set(key, options);
            return options;
          };
          for (const span of this.cache.getConstructs(grammar, description, family)) {
            const definition: ConstructDefinition = constructs[span.construct];
            if (!nativeBrackets || !definition.nativeBrackets) add(span.range, get(span.construct, span.context));
          }
        }
      } else {
        const selected = preview?.palette || pinned;
        const predecessor = selected ? { ...initialAppearance(), palettes: state.palettes, assignments: {all: selected} } : state;
        for (const span of this.cache.get(grammar, description, family)) {
          if (nativeBrackets && roleCatalog[span.role]?.nativeBrackets) continue;
          add(span.range, renderStyle(legacyStyle(resolveStyle(predecessor, span.family, span.role, mode).style)));
        }
      }
      for (const [key, style] of styles) if (!this.decorations.has(key)) this.decorations.set(key, vscode.window.createTextEditorDecorationType(style));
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

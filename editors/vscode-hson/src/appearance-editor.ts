import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import type { IGrammar } from 'vscode-textmate';
import house from '../palettes/house.json';
import type { HsonBindingCache } from './binding-intelligence.js';
import { appearanceHtml } from './appearance-webview.js';
import { appearanceExampleForegrounds, paletteForegrounds } from './appearance-foreground.js';
import { buildAppearanceExamples } from './appearance-examples.js';
import { AppearanceSpanCache } from './appearance-spans.js';
import { AppearanceRenderer, currentMode, type SavedAppearance } from './appearance-renderer.js';
import { readAppearance, type Family } from './appearance-model.js';
import { proposeConversion } from './appearance-conversion.js';
import { AppearanceBackups } from './appearance-backups.js';
import { allowsOverride, constructIds, constructs, isConstruct, type Construct, type ConstructDefinition, type Context } from './appearance-constructs.js';
import { duplicatePalette, editablePalette, initialPaletteState, isRecord, linkChoices, localRecipe, paletteById, palettes,
  readForeground, readPaletteState, readPreviousPaletteState, readPreviewBackground, replacePalette, resolveConstruct, usesFormerArgumentNames, type Foreground, type Mode, type PaletteState } from './construct-palette.js';
import { type AppearanceScratchpads } from './scratchpads.js';
import { HSON_BRANDING, hsonIdentityMarkers } from './appearance-branding.generated.js';
import { APPEARANCE_COLOR_KEYS, BRANDING_SETTINGS, appearance_color, marker_color, marker_options } from './settings.js';

type Scope = 'user' | 'workspace';
type History = { state: PaletteState; palette: string; newCollection: boolean; replacements: ReadonlyMap<string, string> };
type EditSelection = { palette: string; construct: Construct; context: Context; mode: Mode };
const setting = 'hson.appearance.state';
const scopeLabel = { user: 'User', workspace: 'Workspace' } as const;
const brandingColorKeys = [...APPEARANCE_COLOR_KEYS, HSON_BRANDING.librarySeparator.colorSetting] as const;

function atScope(configuration: vscode.WorkspaceConfiguration, key: string, scope: Scope): unknown {
  const levels = configuration.inspect(key);
  return scope === 'user' ? levels?.globalValue : levels?.workspaceValue;
}


function signature(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, nested: unknown) => isRecord(nested)
    ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => a.localeCompare(b))) : nested);
}

function configured(): Record<Scope, unknown> {
  const levels = vscode.workspace.getConfiguration().inspect(setting);
  return { user: levels?.globalValue, workspace: levels?.workspaceValue };
}

function readSaved(raw: unknown): SavedAppearance {
  if (isRecord(raw) && !Object.hasOwn(raw, 'version')) return readAppearance(raw);
  return isRecord(raw) && raw.version === 2 ? readPreviousPaletteState(raw) : readPaletteState(raw);
}

export class HsonAppearanceEditor implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private opening?: Promise<void>;
  private ready = false;
  private readonly renderer: AppearanceRenderer;
  private readonly subscriptions: vscode.Disposable[];
  private effective: SavedAppearance = initialPaletteState();
  private raw: unknown;
  private saved = initialPaletteState();
  private draft = this.saved;
  private scope: Scope = 'user';
  private scopeTouched = false;
  private palette = 'house';
  private mode = currentMode();
  private comparison = false;
  private followsTheme = true;
  private error = '';
  private configurationError = '';
  private retentionError = '';
  private draftError = '';
  private status = '';
  private conflict = false;
  private saving = false;
  private newCollection = false;
  private backupError = '';
  private readonly backups: Record<Scope, AppearanceBackups>;
  private examples?: ReturnType<typeof buildAppearanceExamples>;
  private replacements: ReadonlyMap<string, string> = new Map();
  private undo: History[] = [];
  private redo: History[] = [];

  constructor(storage: Pick<vscode.ExtensionContext, 'globalStorageUri' | 'storageUri'>, grammar: Promise<IGrammar>, bindings: HsonBindingCache,
    private readonly scratchpads: AppearanceScratchpads, family: (document: vscode.TextDocument) => Family = () => 'all') {
    this.backups = { user: new AppearanceBackups(storage.globalStorageUri), workspace: new AppearanceBackups(storage.storageUri) };
    this.renderer = new AppearanceRenderer(grammar, new AppearanceSpanCache(bindings), () => this.effective,
      document => scratchpads.context(document), document => scratchpads.isMixed(document) ? 'all' : family(document));
    void grammar.then(parsed => {
      this.examples = buildAppearanceExamples(parsed);
      this.present();
    }).catch(() => { /* The editor can still edit colors if grammar loading fails. */ });
    const values = configured();
    this.scope = values.workspace !== undefined ? 'workspace' : 'user';
    this.load(values[this.scope]);
    this.subscriptions = [
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration(setting)) this.configurationChanged();
        else if (event.affectsConfiguration('editor.bracketPairColorization')
          || BRANDING_SETTINGS.some(key => event.affectsConfiguration('hson.appearance.' + key))) this.present();
      }),
      vscode.window.onDidChangeActiveColorTheme(() => {
        if (this.followsTheme) this.mode = currentMode();
        this.present();
      }),
      scratchpads.onDidChange(() => this.present()),
    ];
    void this.renderer.refresh();
  }

  refreshDecorations(document?: vscode.TextDocument): Promise<void> { return this.renderer.refresh(document); }

  private load(raw: unknown): void {
    this.raw = raw;
    this.undo = [];
    this.redo = [];
    this.replacements = new Map();
    this.conflict = false;
    this.newCollection = false;
    this.error = '';
    this.draftError = '';
    this.status = '';
    this.backupError = '';
    this.saved = this.draft = initialPaletteState();
    try {
      const state = readSaved(raw);
      this.saved = this.draft = this.hasOriginal ? proposeConversion(raw).state : 'version' in state ? state : initialPaletteState();
      this.configurationError = '';
    } catch (error) {
      this.configurationError = String(error);
    }
    this.palette = this.draft.active === 'native' ? 'house' : this.draft.active;
    this.updateEffective();
    if (this.panel) void this.backUpOriginal();
  }

  private get hasOriginal(): boolean { return isRecord(this.raw) && (this.raw.version !== 3 || usesFormerArgumentNames(this.raw)); }

  private async backUpOriginal(): Promise<boolean> {
    if (!this.hasOriginal) return true;
    const { raw, scope } = this;
    let error = '';
    try { await this.backups[scope].keep(raw); }
    catch (cause) { error = 'Could not back up original ' + scopeLabel[scope] + ' Appearance settings. ' + String(cause); }
    if (scope === this.scope && raw === this.raw) {
      this.backupError = error;
      this.present();
    }
    return error === '';
  }

  private assertPaletteCustody(before: SavedAppearance, after: SavedAppearance): void {
    const beforeIds = new Set(before.palettes.map(palette => palette.id));
    const afterIds = new Set(after.palettes.map(palette => palette.id));
    for (const target of this.scratchpads.targets()) {
      if (!target.startsWith('palette:')) continue;
      const id = target.slice(8);
      if (id !== 'house' && beforeIds.has(id) && !afterIds.has(id)) {
        throw new Error('Move retained Scratchpads before removing their palette ' + id + '.');
      }
    }
  }

  private updateEffective(): void {
    const values = configured();
    let next: SavedAppearance;
    try { next = readSaved(values.workspace === undefined ? values.user : values.workspace); }
    catch { return; } // Keep the last valid window configuration.
    try {
      this.assertPaletteCustody(this.effective, next);
      this.effective = next;
      this.retentionError = '';
      void this.renderer.refresh();
    } catch (error) {
      this.retentionError = String(error);
    }
  }

  private configurationChanged(): void {
    this.updateEffective();
    if (this.saving) return;
    const values = configured();
    const incoming = values[this.scope];
    if (signature(incoming) !== signature(this.raw)) {
      if (this.dirty || this.draftError || this.retentionError) this.conflict = true;
      else this.load(incoming);
    } else if (!this.panel && !this.dirty) {
      const scope = values.workspace !== undefined ? 'workspace' : 'user';
      if (scope !== this.scope && !this.retentionError) {
        this.scope = scope;
        this.load(values[scope]);
      }
    }
    this.present();
  }

  private get dirty(): boolean { return this.newCollection || signature(this.saved) !== signature(this.draft); }

  open(): Promise<void> {
    return this.opening ??= this.openPanel().finally(() => { this.opening = undefined; });
  }

  private async openPanel(): Promise<void> {
    if (!this.panel) {
      if (!this.scopeTouched && !this.dirty && !this.draftError) {
        const values = configured();
        const winning = values.workspace === undefined ? 'user' : 'workspace';
        if (this.scope !== winning) { this.scope = winning; this.load(values[winning]); }
      }
      const orphaned = vscode.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof vscode.TabInputWebview
        && ['hson.appearance', 'mainThreadWebview-hson.appearance'].includes(tab.input.viewType));
      if (orphaned.length) await vscode.window.tabGroups.close(orphaned, true);
      const panel = this.panel = vscode.window.createWebviewPanel('hson.appearance', 'Hson Appearance', vscode.ViewColumn.One,
        { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
      const messages = panel.webview.onDidReceiveMessage((message: unknown) => {
        void this.receive(message).catch(error => { this.error = String(error); this.present(); });
      });
      panel.onDidDispose(() => {
        messages.dispose();
        this.ready = false;
        this.panel = undefined;
        this.renderer.setPreview(undefined);
      });
      panel.webview.html = appearanceHtml();
    }
    this.panel.reveal(vscode.ViewColumn.One);
    void this.backUpOriginal();
    this.present();
  }

  private edit(change: (next: PaletteState) => void, palette = this.palette, replacements = this.replacements): void {
    const candidate = structuredClone(this.draft);
    change(candidate);
    const next = readPaletteState(candidate);
    this.draftError = '';
    if (signature(next) === signature(this.draft)) return;
    this.undo.push({ state: this.draft, palette: this.palette, newCollection: this.newCollection, replacements: this.replacements });
    if (this.undo.length > 100) this.undo.shift();
    this.redo = [];
    this.draft = next;
    this.replacements = replacements;
    this.palette = palette;
    this.status = '';
  }

  private editSelection(message: Record<string, unknown>): EditSelection {
    const { construct, context, mode, palette, scope } = message;
    if (!isConstruct(construct) || (context !== 'base' && context !== 'document' && context !== 'data')
      || (context !== 'base' && !allowsOverride(construct, context))
      || (mode !== 'light' && mode !== 'dark') || palette !== this.palette || mode !== this.mode || scope !== undefined && scope !== this.scope) {
      throw new Error('Select an applicable construct cell before editing.');
    }
    return { construct, context, mode, palette: this.palette };
  }

  private writeColor(selection: EditSelection, color: Foreground | undefined, both = false): void {
    if (!both && color === undefined && localRecipe(paletteById(this.draft, selection.palette),
      selection.construct, selection.context, selection.mode).color === undefined) return;
    this.edit(next => {
      const palette = editablePalette(next, selection.palette);
      const row = palette.constructs[selection.construct] ??= {};
      const values = row[selection.context] ??= {};
      values[selection.mode] = color === undefined ? {} : {color};
      if (both) values[selection.mode === 'light' ? 'dark' : 'light'] = {color};
    });
  }

  private confirmationGuard(): () => void {
    const { raw, scope, draft, palette } = this;
    return () => {
      if (raw !== this.raw || scope !== this.scope || draft !== this.draft || palette !== this.palette
        || signature(configured()[scope]) !== signature(raw)) {
        throw new Error('Appearance changed while confirmation was open. Review the current settings and try again.');
      }
    };
  }

  private brandingPresentation() {
    const configuration = vscode.workspace.getConfiguration('hson.appearance');
    const options = marker_options(configuration);
    const colors = brandingColorKeys.map(key => {
      const stored = atScope(configuration, key, this.scope);
      return { key, color: typeof stored === 'string' ? stored : undefined,
        effective: marker_color(configuration, {colorSetting: key}, undefined) };
    });
    const sample = (marker: {colorSetting: string; colorId: string; letter: string; strength: 'strong' | 'soft'}) => ({
      letter: marker.letter, colorId: marker.colorId,
      color: marker_color(configuration, marker, undefined), opacity: options[marker.strength],
    });
    const separator = { ...HSON_BRANDING.librarySeparator, letter: '.', strength: 'strong' as const };
    return { colors, libraryEnabled: options.colorLibraryMarker,
      library: [...hsonIdentityMarkers.filter(marker => marker.publicName === 'hson'), separator].map(sample),
      authoring: hsonIdentityMarkers.filter(marker => marker.publicName === 'Hson').map(sample) };
  }

  private async updateBrandingColor(message: Record<string, unknown>): Promise<void> {
    if (message.scope !== this.scope || this.scope === 'workspace' && !this.workspaceAvailable()) return;
    const key = brandingColorKeys.find(key => key === message.key);
    if (!key) return;
    const configuration = vscode.workspace.getConfiguration();
    const target = this.scope === 'user' ? vscode.ConfigurationTarget.Global : vscode.ConfigurationTarget.Workspace;
    const value = message.value;
    const color = value === undefined ? undefined : typeof value === 'string' ? appearance_color(value.trim()) : undefined;
    if (value !== undefined && !color) throw new Error('Enter a hexadecimal Hson color.');
    this.saving = true;
    this.present();
    try {
      await configuration.update('hson.appearance.' + key, color, target);
    } finally {
      this.saving = false;
    }
  }

  private async discard(): Promise<boolean> {
    if (!this.dirty && !this.draftError) return true;
    const { scope, draft } = this;
    const confirmed = await vscode.window.showWarningMessage('Discard working Appearance changes?', {modal: true}, 'Discard') === 'Discard';
    return confirmed && scope === this.scope && draft === this.draft;
  }

  private async receive(message: unknown): Promise<void> {
    if (!isRecord(message)) return;
    const { type, value } = message;
    this.error = '';
    if (this.saving && type !== 'ready') {
      throw new Error('Wait for the current Appearance save to finish.');
    }
    if (type === 'ready') this.ready = true;
    else if (type === 'branding-color') await this.updateBrandingColor(message);
    else if (type === 'open-scratchpad') await this.scratchpads.openMixed();
    else if (type === 'retry-scratchpads') await this.scratchpads.recover();
    else if (type === 'add-example' && isConstruct(value)) {
      const context = message.context === 'document' || message.context === 'data' ? message.context : 'base';
      const example = this.examples?.(value, context);
      if (example && example.authoringMode === undefined) await this.appendExample(example.text);
    } else if (type === 'mode' && (value === 'light' || value === 'dark')) {
      if (this.draftError) throw new Error('Correct or discard the rejected input before changing modes.');
      this.mode = value;
      this.followsTheme = false;
    } else if (type === 'comparison') this.comparison = value === 'saved';
    else if (type === 'scope' && (value === 'user' || value === 'workspace')) {
      if (value === 'workspace' && !this.workspaceAvailable()) throw new Error('Open a workspace before editing its settings.');
      if (value !== this.scope && await this.discard()) {
        this.scopeTouched = true;
        this.scope = value;
        this.load(configured()[value]);
      }
    } else if (type === 'revert') {
      if (await this.discard()) {
        const incoming = configured()[this.scope];
        let next: SavedAppearance | undefined;
        try { next = readSaved(incoming); } catch { /* load presents the invalid input. */ }
        if (next) this.assertPaletteCustody(this.saved, next);
        this.load(incoming);
      }
    } else if (type === 'cancel-input') this.draftError = '';
    else if (type === 'preview-external') {
      if (this.conflict) await this.exportValue(configured()[this.scope], 'hson-appearance-external.json');
    } else if (type === 'export-original') {
      await this.exportValue(this.raw, 'hson-appearance-original.json');
    } else if (type === 'retry-backup') await this.backUpOriginal();
    else if (type === 'export-backup' || type === 'restore-backup') {
      const unchanged = this.confirmationGuard();
      const original = await this.backups[this.scope].choose();
      if (original !== undefined) {
        unchanged();
        if (type === 'export-backup') await this.exportValue(original, 'hson-appearance-original.json');
        else if (!this.conflict && await vscode.window.showWarningMessage('Restore the original ' + scopeLabel[this.scope] + ' Appearance settings?', {
          modal: true, detail: 'This replaces the current settings for this scope and discards working edits.',
        }, 'Restore Settings') === 'Restore Settings') {
          unchanged();
          await this.write(original);
        }
      }
    } else if (!this.configurationError) await this.receivePalette(type, value, message);
    this.present();
  }

  private async receivePalette(type: unknown, value: unknown, message: Record<string, unknown>): Promise<void> {
    if (type === 'select-palette' && typeof value === 'string' && paletteById(this.draft, value)) {
      if (this.draftError) throw new Error('Correct or discard the rejected input before changing palettes.');
      this.palette = value;
    } else if (type === 'preview-background') {
      if (message.palette !== this.palette || message.mode !== this.mode || message.scope !== this.scope || this.draftError) {
        throw new Error('Select the current palette and mode before editing the preview background.');
      }
      const color = value === null ? undefined : readPreviewBackground(value);
      const current = paletteById(this.draft, this.palette)?.previewBackgrounds?.[this.mode];
      if (color === current) return;
      this.edit(next => {
        const palette = editablePalette(next, this.palette);
        const backgrounds = palette.previewBackgrounds ??= {};
        if (color === undefined) delete backgrounds[this.mode];
        else backgrounds[this.mode] = color;
        if (!Object.keys(backgrounds).length) delete palette.previewBackgrounds;
      });
    } else if (type === 'link-options') {
      const selected = this.editSelection(message);
      void this.panel?.webview.postMessage({ type: 'links', selection: selected, scope: this.scope,
        choices: linkChoices(paletteById(this.draft, selected.palette), selected.construct, selected.context, selected.mode) });
    } else if (type === 'edit' || type === 'add-context' || type === 'clear-context' || type === 'restore-color' || type === 'copy-link') {
      const selected = this.editSelection(message);
      const {construct, context, mode, palette} = selected;
      const focused = paletteById(this.draft, palette);
      try {
        if (type === 'add-context' || type === 'clear-context') {
          if (context === 'base') throw new Error('Choose a Document or Data override.');
          if (type === 'clear-context') this.writeColor(selected, undefined);
          else if (localRecipe(focused, construct, context, mode).color === undefined) {
            this.writeColor(selected, resolveConstruct(focused, construct, context, mode).color ?? 'theme');
          }
        } else if (type === 'restore-color') {
          this.writeColor(selected, localRecipe(paletteById(this.saved, palette), construct, context, mode).color);
        } else if (type === 'copy-link') {
          const current = localRecipe(focused, construct, context, mode).color;
          if (typeof current !== 'object') throw new Error('Choose a color link first.');
          this.writeColor(selected, current, true);
        } else this.writeColor(selected, value === null ? undefined : readForeground(value));
        this.draftError = '';
      } catch (error) { this.draftError = String(error); }
    } else if (type === 'undo' || type === 'redo') {
      if (this.draftError) this.draftError = '';
      else {
        const from = type === 'undo' ? this.undo : this.redo;
        const entry = from.at(-1);
        if (entry) {
          this.assertPaletteCustody(this.draft, entry.state);
          from.pop();
          (type === 'undo' ? this.redo : this.undo).push({state: this.draft, palette: this.palette, newCollection: this.newCollection, replacements: this.replacements});
          this.draft = entry.state;
          this.palette = entry.palette;
          this.newCollection = entry.newCollection;
          this.replacements = entry.replacements;
        }
      }
    } else if (type === 'save') await this.save();
    else if (type === 'activate') this.edit(next => { next.active = this.palette; });
    else if (type === 'native') this.edit(next => { next.active = 'native'; });
    else if (type === 'new' || type === 'duplicate' || type === 'rename') await this.namePalette(type);
    else if (type === 'export') await this.exportValue(paletteById(this.draft, this.palette), 'hson-palette.json');
    else if (type === 'import') await this.importPalette();
    else if (type === 'replace-palette') await this.replaceSelectedPalette();
    else if (type === 'restore-house') {
      const unchanged = this.confirmationGuard();
      if (await vscode.window.showWarningMessage('Restore House defaults in this palette collection?',
        {modal: true, detail: 'Save applies the change to ' + scopeLabel[this.scope] + ' settings.'}, 'Restore House Defaults') === 'Restore House Defaults') {
        unchanged();
        this.edit(next => { next.palettes = next.palettes.filter(palette => palette.id !== 'house'); }, 'house');
        this.palette = 'house';
      }
    } else if (type === 'delete') {
      if (this.replacementInvolves(this.palette)) throw new Error('Save the palette replacement before removing either palette.');
      if (this.palette === 'house' || this.draft.active === this.palette)
        throw new Error('Select another active palette before removing this named palette.');
      if (this.scratchpads.targets().includes('palette:' + this.palette))
        throw new Error('Move retained Scratchpads before removing their palette.');
      const selected = paletteById(this.draft, this.palette);
      const unchanged = this.confirmationGuard();
      if (selected && await vscode.window.showWarningMessage('Remove ' + selected.name + ' from the working collection?',
        {modal: true}, 'Remove') === 'Remove') {
        unchanged();
        this.edit(next => { next.palettes = next.palettes.filter(palette => palette.id !== selected.id); }, 'house');
      }
    } else if (type === 'copy-user' && this.scope === 'workspace' && this.raw === undefined) {
      const unchanged = this.confirmationGuard();
      const rawUser = configured().user;
      const savedUser = readSaved(rawUser);
      const source = isRecord(rawUser) && rawUser.version !== 3 ? proposeConversion(rawUser).state : savedUser;
      if (!('version' in source)) return;
      if (await vscode.window.showWarningMessage('Copy User Appearance into this Workspace?',
        {modal: true, detail: 'After Save this workspace uses its own palette collection.'}, 'Copy') === 'Copy') {
        unchanged();
        if (signature(configured().user) !== signature(rawUser)) throw new Error('User Appearance settings changed. Copy the current settings.');
        this.edit(next => Object.assign(next, source), source.active === 'native' ? 'house' : source.active);
        this.newCollection = true;
      }
    } else if (type === 'remove-workspace' && this.scope === 'workspace' && this.raw !== undefined && !this.dirty) {
      const unchanged = this.confirmationGuard();
      if (await vscode.window.showWarningMessage('Use User Appearance settings in this workspace?', {
        modal: true, detail: 'This removes the Workspace Appearance collection. Export it first if you want to use it again.',
      }, 'Use User Settings') === 'Use User Settings') {
        unchanged();
        const user = readSaved(configured().user);
        this.assertPaletteCustody(this.saved, user);
        await this.write(undefined);
      }
    }
  }

  private replacementInvolves(palette: string): boolean {
    return this.replacements.has(palette) || [...this.replacements.values()].includes(palette);
  }

  private async replaceSelectedPalette(): Promise<void> {
    const source = paletteById(this.draft, this.palette);
    if (!source || this.conflict || this.draftError) return;
    const unchanged = this.confirmationGuard();
    const options = palettes(this.draft).filter(palette => palette.id !== source.id)
      .map(({id, name}) => ({ id, label: name }));
    const target = await vscode.window.showQuickPick(options, { title: 'Replace a palette with ' + source.name });
    if (!target) return;
    unchanged();
    if (await vscode.window.showWarningMessage('Replace ' + target.label + ' with ' + source.name + '?', {
      modal: true, detail: 'The replacement becomes active in this draft. Save it before removing ' + source.name + '.',
    }, 'Replace and Use') !== 'Replace and Use') return;
    unchanged();
    const replacements = new Map(this.replacements);
    replacements.set(source.id, target.id);
    this.edit(next => {
      replacePalette(next, source, target.id);
      next.active = target.id;
    }, target.id, replacements);
    this.palette = target.id;
  }

  private workspaceAvailable(): boolean { return Boolean(vscode.workspace.workspaceFile || vscode.workspace.workspaceFolders?.length); }

  private async exportValue(value: unknown, name: string): Promise<boolean> {
    if (value === undefined) return false;
    const file = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.joinPath(vscode.Uri.file(homedir()), name), filters: {JSON: ['json']} });
    if (!file) return false;
    await vscode.workspace.fs.writeFile(file, Buffer.from(JSON.stringify(value, null, 2) + '\n'));
    return true;
  }

  private async importPalette(): Promise<void> {
    const [file] = await vscode.window.showOpenDialog({ canSelectMany: false, filters: {JSON: ['json']} }) ?? [];
    if (!file) return;
    const data: unknown = JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(file)).toString('utf8'));
    const palette = readPreviousPaletteState({version: 2, active: 'native', palettes: [data]}).palettes[0]!;
    if (paletteById(this.draft, palette.id)) throw new Error('That palette ID already exists. Choose a distinct ID in the import.');
    this.edit(next => { next.palettes.push(palette); }, palette.id);
  }

  private async namePalette(action: 'new' | 'duplicate' | 'rename'): Promise<void> {
    const source = paletteById(this.draft, this.palette);
    if (!source) return;
    const unchanged = this.confirmationGuard();
    const name = await vscode.window.showInputBox({ title: action === 'new' ? 'New Palette' : action === 'rename' ? 'Rename Palette' : 'Duplicate Palette',
      value: action === 'new' ? '' : source.name + (action === 'duplicate' ? ' Copy' : ''),
      validateInput: value => value.trim() ? undefined : 'Enter a palette name.' });
    if (!name?.trim()) return;
    unchanged();
    const id = action === 'rename' ? source.id : 'palette-' + randomUUID();
    this.edit(next => {
      if (action === 'rename') editablePalette(next, source.id).name = name.trim();
      else if (action === 'duplicate') duplicatePalette(next, source, id, name.trim());
      else next.palettes.push({id, name: name.trim(), constructs: {}});
    }, id);
  }

  async moveScratchpads(): Promise<void> {
    const choices = this.scratchpads.targets().filter(target => target !== 'mixed');
    const source = await vscode.window.showQuickPick([...choices], {title: 'Move Scratchpads from'});
    if (!source) return;
    const available = () => {
      const current = configured();
      const palettes = readSaved(current.workspace === undefined ? current.user : current.workspace).palettes;
      return palettes.some(palette => palette.id === 'house') ? palettes : [...palettes, {id: 'house', name: 'House'}];
    };
    const destinations = available().filter(palette => 'palette:' + palette.id !== source);
    const destination = await vscode.window.showQuickPick(destinations.map(palette => ({label: palette.name, id: palette.id})), {title: 'Move Scratchpads to'});
    if (!destination) return;
    if (!available().some(palette => palette.id === destination.id)) throw new Error('That palette is no longer available here.');
    await this.scratchpads.reassign(source, 'palette:' + destination.id);
    this.updateEffective();
    this.present();
  }

  private appends = Promise.resolve();

  private appendExample(text: string): Promise<void> {
    const append = this.appends.then(async () => {
      const editor = await this.scratchpads.openMixed();
      const contents = editor.document.getText();
      const end = editor.document.positionAt(contents.length);
      const space = contents === '' ? '' : contents.endsWith('\n') ? '\n' : '\n\n';
      if (!await editor.edit(edit => edit.insert(end, space + text + '\n'))) {
        throw new Error('Could not add the example. Try again.');
      }
    });
    this.appends = append.catch(() => {});
    return append;
  }

  private async save(): Promise<void> {
    if ((!this.dirty && !this.hasOriginal) || this.conflict || this.configurationError || this.draftError) return;
    this.assertPaletteCustody(this.saved, this.draft);
    const unchanged = this.confirmationGuard();
    if (this.scope === 'workspace' && this.raw === undefined && await vscode.window.showWarningMessage('Save an independent Workspace Appearance collection?',
      {modal: true, detail: 'This workspace will use these settings instead of the User collection.'}, 'Save to Workspace') !== 'Save to Workspace') return;
    unchanged();
    await this.write(this.draft);
  }

  private async write(next: unknown): Promise<void> {
    const { scope, raw, draft, palette } = this;
    readSaved(next);
    const assertCurrent = () => {
      const observed = configured();
      if (signature(observed[scope]) !== signature(raw)) {
        this.conflict = true;
        throw new Error(scopeLabel[scope] + ' Appearance changed externally. Reload or export both versions before continuing.');
      }
      return observed;
    };
    this.saving = true;
    this.present();
    try {
      assertCurrent();
      if (!await this.backUpOriginal()) return;
      const observed = assertCurrent();
      if (scope === 'workspace' || observed.workspace === undefined) {
        const outgoing = scope === 'workspace' && next === undefined ? observed.user : next;
        this.assertPaletteCustody(this.effective, readSaved(outgoing));
      }
      await vscode.workspace.getConfiguration().update(setting, next,
        scope === 'user' ? vscode.ConfigurationTarget.Global : vscode.ConfigurationTarget.Workspace);
      const actual = configured()[scope];
      if (signature(actual) !== signature(next)) {
        this.conflict = true;
        throw new Error('The saved settings differ from the outgoing snapshot. Your working edits are retained.');
      }
      if (next === draft) {
        this.raw = actual;
        this.saved = draft;
        this.backupError = '';
        this.newCollection = false;
        this.replacements = new Map();
        const boundary = this.undo.findIndex(entry => entry.state === draft);
        this.undo = boundary === -1 ? [] : this.undo.slice(boundary);
        this.redo = [];
        this.status = 'Saved ' + (paletteById(draft, palette)?.name ?? 'Appearance') + ' · ' + scopeLabel[scope];
      } else {
        this.load(actual);
        if (actual !== undefined) this.status = 'Restored original ' + scopeLabel[scope] + ' settings';
      }
      this.updateEffective();
    } finally {
      this.saving = false;
      if (signature(configured()[scope]) !== signature(this.raw)) this.conflict = true;
    }
  }

  private present(): void {
    if (!this.panel || !this.ready) return;
    const draft = this.draft;
    const focused = paletteById(draft, this.palette);
    this.renderer.setPreview({ state: this.comparison ? this.saved : draft, palette: this.palette, mode: this.mode });
    const nesting = vscode.workspace.getConfiguration('editor', {languageId: 'hson'}).get('bracketPairColorization.enabled', true);
    const paint = paletteForegrounds(focused, this.mode, nesting);
    const previewBackground = focused?.previewBackgrounds?.[this.mode];
    const rows = constructIds.map(id => {
      const definition: ConstructDefinition = constructs[id];
      const cells = (['base', ...definition.overrides] as const).map(context => {
        const color = localRecipe(focused, id, context, this.mode).color;
        const resolved = resolveConstruct(focused, id, context, this.mode);
        const saved = localRecipe(paletteById(this.saved, this.palette), id, context, this.mode).color;
        const sample = this.examples?.(id, context);
        const example = sample && {text: sample.text, authoringMode: sample.authoringMode,
          ...appearanceExampleForegrounds(sample.spans, paint, id, context)};
        return { context, color, resolved, changed: signature(color) !== signature(saved), example };
      });
      return { id, label: definition.label, help: definition.help.split(/(?<=[.!?])\s+/, 1)[0], cells };
    });
    const settings = configured();
    void this.panel.webview.postMessage({
      type: 'state', rows, palette: this.palette, mode: this.mode, comparison: this.comparison,
      exampleSurface: {
        background: previewBackground ?? house.blendBackground[this.mode],
        foreground: house.fullTheme.ui.palette.foreground.house[this.mode].foreground,
        customized: previewBackground !== undefined,
      },
      palettes: palettes(draft).map(({ id, name }) => ({id, name})), active: draft.active, scope: this.scope,
      masked: this.scope === 'user' && settings.workspace !== undefined, workspaceAvailable: this.workspaceAvailable(),
      hasWorkspace: settings.workspace !== undefined, canCopyUser: this.scope === 'workspace' && settings.workspace === undefined,
      dirty: this.dirty, saving: this.saving, canUndo: this.undo.length > 0, canRedo: this.redo.length > 0, conflict: this.conflict,
      error: this.error, draftError: this.draftError, configurationError: this.configurationError, status: this.status,
      scratchpadError: this.scratchpads.error || this.retentionError,
      canSave: this.dirty || this.hasOriginal, backupError: this.backupError,
      argumentConversion: usesFormerArgumentNames(this.raw), branding: this.brandingPresentation(),
      replacementPending: this.replacementInvolves(this.palette),
    });
  }

  dispose(): void {
    this.panel?.dispose();
    this.renderer.dispose();
    for (const subscription of this.subscriptions) subscription.dispose();
  }
}

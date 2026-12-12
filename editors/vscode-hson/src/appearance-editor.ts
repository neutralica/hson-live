import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import type { IGrammar } from 'vscode-textmate';
import type { HsonBindingCache } from './binding-intelligence.js';
import { appearanceHtml } from './appearance-webview.js';
import { AppearanceSpanCache } from './appearance-spans.js';
import { AppearanceRenderer, currentMode, type SavedAppearance } from './appearance-renderer.js';
import { readAppearance, type Family } from './appearance-model.js';
import { acceptConversion, proposeConversion, type AppearanceConversion } from './appearance-conversion.js';
import { allowsOverride, constructIds, constructs, isConstruct, type Construct, type ConstructDefinition, type Context } from './appearance-constructs.js';
import { duplicatePalette, editablePalette, initialPaletteState, isRecord, linkChoices, localRecipe, paletteById, palettes,
  readForeground, readPaletteState, resolveConstruct, typography, type Mode, type PaletteState, type Recipe } from './construct-palette.js';
import { scratchpadExamples, type AppearanceScratchpads } from './scratchpads.js';

type Scope = 'user' | 'workspace';
type History = { state: PaletteState; palette: string };
type EditSelection = { palette: string; construct: Construct; context: Context; mode: Mode };
const setting = 'hson.appearance.state';
const scopeLabel = { user: 'User', workspace: 'Workspace' } as const;

function signature(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, nested: unknown) => isRecord(nested)
    ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => a.localeCompare(b))) : nested);
}

function configured(): Record<Scope, unknown> {
  const levels = vscode.workspace.getConfiguration().inspect(setting);
  return { user: levels?.globalValue, workspace: levels?.workspaceValue };
}

function readSaved(raw: unknown): SavedAppearance {
  return isRecord(raw) && !Object.hasOwn(raw, 'version') ? readAppearance(raw) : readPaletteState(raw);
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
  private offerLinks = false;
  private sample: Context = 'document';
  private selection: Pick<EditSelection, 'construct' | 'context'> = { construct: 'value.string', context: 'base' };
  private followsTheme = true;
  private error = '';
  private configurationError = '';
  private retentionError = '';
  private draftError = '';
  private status = '';
  private conflict = false;
  private saving = false;
  private writeReviewedFormat = false;
  private conversion?: AppearanceConversion;
  private choices = new Map<string, number>();
  private undo: History[] = [];
  private redo: History[] = [];

  constructor(_extensionRoot: string, grammar: Promise<IGrammar>, bindings: HsonBindingCache,
    private readonly scratchpads: AppearanceScratchpads, family: (document: vscode.TextDocument) => Family = () => 'all') {
    this.renderer = new AppearanceRenderer(grammar, new AppearanceSpanCache(bindings), () => this.effective,
      document => scratchpads.context(document), document => scratchpads.isMixed(document) ? 'all' : family(document));
    const values = configured();
    this.scope = values.workspace !== undefined ? 'workspace' : 'user';
    this.load(values[this.scope]);
    this.subscriptions = [
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration(setting)) this.configurationChanged();
        else if (event.affectsConfiguration('editor.bracketPairColorization')) this.present();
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
    this.conflict = false;
    this.writeReviewedFormat = false;
    this.error = '';
    this.draftError = '';
    this.status = '';
    this.conversion = undefined;
    this.choices = new Map();
    this.saved = this.draft = initialPaletteState();
    try {
      const state = readSaved(raw);
      if ('version' in state) this.saved = this.draft = state;
      else this.conversion = proposeConversion(raw);
      this.configurationError = '';
    } catch (error) {
      this.configurationError = String(error);
    }
    this.palette = this.draft.active === 'native' ? 'house' : this.draft.active;
    this.updateEffective();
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
      if (this.dirty || this.draftError || this.choices.size || this.retentionError) this.conflict = true;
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

  private get dirty(): boolean { return this.writeReviewedFormat || signature(this.saved) !== signature(this.draft); }

  open(): Promise<void> {
    return this.opening ??= this.openPanel().finally(() => { this.opening = undefined; });
  }

  private async openPanel(): Promise<void> {
    if (!this.panel) {
      if (!this.scopeTouched && !this.dirty && !this.draftError && !this.choices.size) {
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
    this.present();
  }

  private edit(change: (next: PaletteState) => void, palette = this.palette): void {
    const candidate = structuredClone(this.draft);
    change(candidate);
    const next = readPaletteState(candidate);
    this.draftError = '';
    if (signature(next) === signature(this.draft)) return;
    this.undo.push({ state: this.draft, palette: this.palette });
    if (this.undo.length > 100) this.undo.shift();
    this.redo = [];
    this.draft = next;
    this.palette = palette;
    this.status = '';
  }

  private editSelection(message: Record<string, unknown>): EditSelection {
    const { construct, context, mode, palette } = message;
    if (!isConstruct(construct) || (context !== 'base' && context !== 'document' && context !== 'data')
      || (context !== 'base' && !allowsOverride(construct, context))
      || (mode !== 'light' && mode !== 'dark') || palette !== this.palette || mode !== this.mode) {
      throw new Error('Select an applicable construct cell before editing.');
    }
    return { construct, context, mode, palette: this.palette };
  }

  private writeRecipe(selection: EditSelection, update: (recipe: Recipe) => void, both = false): void {
    this.edit(next => {
      const palette = editablePalette(next, selection.palette);
      const row = palette.constructs[selection.construct] ??= {};
      const recipes = row[selection.context] ??= {};
      update(recipes[selection.mode] ??= {});
      if (both) update(recipes[selection.mode === 'light' ? 'dark' : 'light'] ??= {});
    });
  }

  private confirmationGuard(): () => void {
    const { raw, scope, draft, palette, conversion } = this;
    return () => {
      if (raw !== this.raw || scope !== this.scope || draft !== this.draft || palette !== this.palette
        || conversion !== this.conversion || signature(configured()[scope]) !== signature(raw)) {
        throw new Error('Appearance changed while confirmation was open. Review the current settings and try again.');
      }
    };
  }

  private async discard(): Promise<boolean> {
    if (!this.dirty && !this.draftError && this.choices.size === 0) return true;
    const { scope, draft } = this;
    const confirmed = await vscode.window.showWarningMessage('Discard working Appearance changes?', {modal: true}, 'Discard') === 'Discard';
    return confirmed && scope === this.scope && draft === this.draft;
  }

  private async receive(message: unknown): Promise<void> {
    if (!isRecord(message)) return;
    const { type, value } = message;
    this.error = '';
    if (this.saving && ['scope', 'revert', 'save', 'undo', 'redo', 'remove-workspace', 'copy-user'].includes(String(type))) {
      throw new Error('Wait for the current Appearance save to finish.');
    }
    if (type === 'ready') this.ready = true;
    else if (type === 'open-scratchpad') await this.scratchpads.openMixed();
    else if (type === 'retained') await this.scratchpads.openRetained();
    else if (type === 'retry-scratchpads') await this.scratchpads.recover();
    else if (type === 'move-scratchpads') await this.moveScratchpads();
    else if (type === 'insert-example' && typeof value === 'string' && Object.hasOwn(scratchpadExamples, value)) {
      const definition = Object.entries(scratchpadExamples).find(([kind]) => kind === value)?.[1];
      if (definition?.language === 'hson') {
        const editor = await this.scratchpads.openMixed();
        const end = editor.document.positionAt(editor.document.getText().length);
        const separator = editor.document.getText() && !editor.document.getText().endsWith('\n') ? '\n' : '';
        if (!await editor.edit(edit => edit.insert(end, separator + definition.content))) throw new Error('Could not insert the Scratchpad example.');
      }
    } else if (type === 'mode' && (value === 'light' || value === 'dark')) {
      if (this.draftError) throw new Error('Correct or discard the rejected input before changing modes.');
      this.mode = value;
      this.followsTheme = false;
    } else if (type === 'comparison') this.comparison = value === 'saved';
    else if (type === 'link-options') this.offerLinks = true;
    else if (type === 'sample' && (value === 'base' || value === 'document' || value === 'data')) this.sample = value;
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
      if (this.raw !== undefined) await this.exportValue(this.raw, 'hson-appearance-original.json');
    } else if (type === 'choice' && this.conversion && typeof message.key === 'string' && typeof value === 'number') {
      const conflict = this.conversion.conflicts.find(item => item.key === message.key);
      if (conflict?.options[value]) this.choices.set(conflict.key, value);
    } else if (type === 'review-conversion' && this.conversion) {
      const unchanged = this.confirmationGuard();
      const proposal = acceptConversion(this.conversion, this.choices);
      if (await vscode.window.showWarningMessage('Use the reviewed conversion as the working draft? Save writes the new format to ' + scopeLabel[this.scope] + ' settings.',
        {modal: true, detail: 'Export the original settings for recovery or use with an earlier extension.'}, 'Use Working Draft') === 'Use Working Draft') {
        unchanged();
        this.edit(next => Object.assign(next, proposal), proposal.active === 'native' ? 'house' : proposal.active);
        this.writeReviewedFormat = true;
        this.conversion = undefined;
      }
    } else if (type === 'select-cell' && this.conversion) this.selection = this.editSelection(message);
    else if (type === 'select-palette' && this.conversion && typeof value === 'string' && paletteById(this.conversion.state, value)) {
      this.palette = value;
    } else if (!this.conversion && !this.configurationError) await this.receivePalette(type, value, message);
    this.present();
  }

  private async receivePalette(type: unknown, value: unknown, message: Record<string, unknown>): Promise<void> {
    if (type === 'select-palette' && typeof value === 'string' && paletteById(this.draft, value)) {
      if (this.draftError) throw new Error('Correct or discard the rejected input before changing palettes.');
      this.palette = value;
    } else if (type === 'select-cell') this.selection = this.editSelection(message);
    else if (type === 'edit' || type === 'clear-context' || type === 'restore-recipe' || type === 'copy-link') {
      const selected = this.editSelection(message);
      this.selection = selected;
      try {
        if (type === 'clear-context') {
          if (selected.context === 'base') throw new Error('Select a contextual override to remove.');
          this.writeRecipe(selected, recipe => { for (const key of ['color', ...typography] as const) delete recipe[key]; });
        } else if (type === 'restore-recipe') {
          const prior = localRecipe(paletteById(this.saved, selected.palette), selected.construct, selected.context, selected.mode);
          this.writeRecipe(selected, recipe => {
            for (const key of ['color', ...typography] as const) delete recipe[key];
            Object.assign(recipe, prior);
          });
        } else if (type === 'copy-link') {
          const current = localRecipe(paletteById(this.draft, selected.palette), selected.construct, selected.context, selected.mode).color;
          if (typeof current !== 'object') throw new Error('Choose a foreground link first.');
          this.writeRecipe(selected, recipe => { recipe.color = current; }, true);
        } else {
          const property = message.property;
          this.writeRecipe(selected, recipe => {
            if (property === 'color') {
              if (value === null) delete recipe.color;
              else recipe.color = readForeground(value);
            } else if (typeof property === 'string' && typography.some(flag => flag === property)) {
              const flag = typography.find(item => item === property)!;
              if (value === null) delete recipe[flag];
              else if (typeof value === 'boolean' || value === 'theme') recipe[flag] = value;
              else throw new Error('Invalid typography value.');
            }
          });
        }
      } catch (error) { this.draftError = String(error); }
    } else if (type === 'undo' || type === 'redo') {
      if (this.draftError) this.draftError = '';
      else {
        const from = type === 'undo' ? this.undo : this.redo;
        const entry = from.at(-1);
        if (entry) {
          this.assertPaletteCustody(this.draft, entry.state);
          from.pop();
          (type === 'undo' ? this.redo : this.undo).push({state: this.draft, palette: this.palette});
          this.draft = entry.state;
          this.palette = entry.palette;
        }
      }
    } else if (type === 'save') await this.save();
    else if (type === 'activate') this.edit(next => { next.active = this.palette; });
    else if (type === 'native') this.edit(next => { next.active = 'native'; });
    else if (type === 'new' || type === 'duplicate' || type === 'rename') await this.namePalette(type);
    else if (type === 'export') await this.exportValue(paletteById(this.draft, this.palette), 'hson-palette.json');
    else if (type === 'import') await this.importPalette();
    else if (type === 'restore-house') {
      const unchanged = this.confirmationGuard();
      if (await vscode.window.showWarningMessage('Restore the original House palette in this draft?',
        {modal: true, detail: 'Save applies the change to ' + scopeLabel[this.scope] + ' settings.'}, 'Restore House') === 'Restore House') {
        unchanged();
        this.edit(next => { next.palettes = next.palettes.filter(palette => palette.id !== 'house'); }, 'house');
      }
    } else if (type === 'delete') {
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
      const source = readSaved(configured().user);
      if (!('version' in source)) throw new Error('Convert the User settings before copying them.');
      if (await vscode.window.showWarningMessage('Copy User Appearance into this Workspace?',
        {modal: true, detail: 'After Save this workspace uses its own palette collection.'}, 'Copy') === 'Copy') {
        unchanged();
        this.edit(next => Object.assign(next, source), source.active === 'native' ? 'house' : source.active);
        this.writeReviewedFormat = true;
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

  private workspaceAvailable(): boolean { return Boolean(vscode.workspace.workspaceFile || vscode.workspace.workspaceFolders?.length); }

  private async exportValue(value: unknown, name: string): Promise<void> {
    if (value === undefined) return;
    const file = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(name), filters: {JSON: ['json']} });
    if (file) await vscode.workspace.fs.writeFile(file, Buffer.from(JSON.stringify(value, null, 2) + '\n'));
  }

  private async importPalette(): Promise<void> {
    const [file] = await vscode.window.showOpenDialog({ canSelectMany: false, filters: {JSON: ['json']} }) ?? [];
    if (!file) return;
    const data: unknown = JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(file)).toString('utf8'));
    const palette = readPaletteState({version: 2, active: 'native', palettes: [data]}).palettes[0]!;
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

  private async moveScratchpads(): Promise<void> {
    const choices = this.scratchpads.targets().filter(target => target !== 'mixed');
    const source = await vscode.window.showQuickPick([...choices], {title: 'Move Scratchpads from'});
    if (!source) return;
    const destinations = palettes(this.saved).filter(palette => 'palette:' + palette.id !== source);
    const destination = await vscode.window.showQuickPick(destinations.map(palette => ({label: palette.name, id: palette.id})), {title: 'Move Scratchpads to'});
    if (destination) await this.scratchpads.reassign(source, 'palette:' + destination.id);
  }

  private async save(): Promise<void> {
    if (!this.dirty || this.conflict || this.configurationError || this.draftError) return;
    this.assertPaletteCustody(this.saved, this.draft);
    const unchanged = this.confirmationGuard();
    if (this.scope === 'workspace' && this.raw === undefined && await vscode.window.showWarningMessage('Save an independent Workspace Appearance collection?',
      {modal: true, detail: 'This workspace will use these settings instead of the User collection.'}, 'Save to Workspace') !== 'Save to Workspace') return;
    unchanged();
    await this.write(this.draft);
  }

  private async write(next: PaletteState | undefined): Promise<void> {
    const observed = configured();
    if (signature(observed[this.scope]) !== signature(this.raw)) {
      this.conflict = true;
      throw new Error(scopeLabel[this.scope] + ' Appearance changed externally. Reload or export both versions before continuing.');
    }
    const scope = this.scope;
    if (scope === 'workspace' || observed.workspace === undefined) {
      const outgoing = scope === 'workspace' && next === undefined ? observed.user : next;
      this.assertPaletteCustody(this.effective, readSaved(outgoing));
    }
    const outgoingPalette = this.palette;
    this.saving = true;
    this.present();
    try {
      await vscode.workspace.getConfiguration().update(setting, next,
        scope === 'user' ? vscode.ConfigurationTarget.Global : vscode.ConfigurationTarget.Workspace);
      const actual = configured()[scope];
      if (signature(actual) !== signature(next)) {
        this.conflict = true;
        throw new Error('The saved settings differ from the outgoing snapshot. Your working edits are retained.');
      }
      if (next) {
        this.raw = actual;
        this.saved = next;
        this.writeReviewedFormat = false;
        const boundary = this.undo.findIndex(entry => entry.state === next);
        this.undo = boundary === -1 ? [] : this.undo.slice(boundary);
        this.redo = [];
        this.status = 'Saved ' + (paletteById(next, outgoingPalette)?.name ?? 'Appearance') + ' · ' + scopeLabel[scope];
      } else this.load(actual);
      this.updateEffective();
    } finally {
      this.saving = false;
      if (signature(configured()[scope]) !== signature(this.raw)) this.conflict = true;
    }
  }

  private present(): void {
    if (!this.panel || !this.ready) return;
    const proposal = this.conversion?.state;
    if (proposal && !paletteById(proposal, this.palette)) this.palette = proposal.active === 'native' ? 'house' : proposal.active;
    const draft = proposal ?? this.draft;
    const focused = paletteById(draft, this.palette);
    let previewState: SavedAppearance = this.comparison ? this.saved : draft;
    let previewPalette = this.palette;
    if (this.comparison && this.raw !== undefined && !this.configurationError) {
      const persisted = readSaved(this.raw);
      if (!('version' in persisted)) {
        previewState = persisted;
        if (this.palette.startsWith('converted-active')) previewPalette = '';
      }
    }
    this.renderer.setPreview({ state: previewState, palette: previewPalette, mode: this.mode });
    const rows = constructIds.map(id => {
      const definition: ConstructDefinition = constructs[id];
      const cells = (['base', ...definition.overrides] as const).map(context => {
        const recipe = localRecipe(focused, id, context, this.mode);
        const resolved = resolveConstruct(focused, id, context, this.mode);
        const saved = localRecipe(paletteById(this.saved, this.palette), id, context, this.mode);
        return { context, recipe, resolved, changed: signature(recipe) !== signature(saved) };
      });
      return { id, ...definition, cells, sample: resolveConstruct(focused, id, this.sample, this.mode) };
    });
    const settings = configured();
    const brackets = vscode.workspace.getConfiguration('editor', {languageId: 'hson'}).get('bracketPairColorization.enabled', true);
    void this.panel.webview.postMessage({
      type: 'state', rows, selection: this.selection,
      linkChoices: this.offerLinks ? linkChoices(focused, this.selection.construct, this.selection.context, this.mode) : undefined, palette: this.palette, mode: this.mode, comparison: this.comparison, sample: this.sample,
      palettes: palettes(draft).map(({ id, name }) => ({id, name})), active: draft.active, scope: this.scope,
      masked: this.scope === 'user' && settings.workspace !== undefined, workspaceAvailable: this.workspaceAvailable(),
      hasWorkspace: settings.workspace !== undefined, canCopyUser: this.scope === 'workspace' && settings.workspace === undefined,
      dirty: this.dirty, saving: this.saving, canUndo: this.undo.length > 0, canRedo: this.redo.length > 0, conflict: this.conflict,
      error: this.error, draftError: this.draftError, configurationError: this.configurationError, status: this.status, brackets,
      scratchpadError: this.scratchpads.error || this.retentionError,
      conversion: this.conversion && { conflicts: this.conversion.conflicts, disclosures: this.conversion.disclosures, choices: [...this.choices] },
    });
  }

  dispose(): void {
    this.panel?.dispose();
    this.renderer.dispose();
    for (const subscription of this.subscriptions) subscription.dispose();
  }
}

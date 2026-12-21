import { test } from "node:test";
import assert from 'node:assert/strict';
import Module from 'node:module';
import { resolveConstruct, paletteById } from '../src/construct-palette.js';
import type { PaletteState } from '../src/construct-palette.js';
import type { AppearanceScratchpads as Pads } from '../src/scratchpads.js';

function deferred() {
  let resolve!: () => void, reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
}
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
const source = '<p @:title "Retained 😀 é"/>\r\n';
const newer = '<p @:title "NEWER 😀"/>\r\n';
const seed = () => ['Document', 'Data', 'Interpolation'].flatMap(example => ['dark', 'light'].map(mode => ({
  example, family: example === 'Document' ? 'document' : example === 'Data' ? 'data' : 'all',
  mode, target: 'palette:source', uri: `untitled:${example}-${mode}.hson`, text: source + example + mode,
})));
async function run() {
  const listeners: Record<string, (event: any) => void> = {};
  const acknowledgements: ReturnType<typeof deferred>[] = [], errors: string[] = [];
  class Emitter {
    listeners = new Set<()=>void>();
    event = (listener:()=>void) => {this.listeners.add(listener);return {dispose:()=>this.listeners.delete(listener)};};
    fire() {for(const listener of this.listeners)listener();}
    dispose() {this.listeners.clear();}
  }
  let choose: (items: readonly any[], options: {title:string}) => Promise<any>;
  let configuration: { get?: (key: string, fallback?: unknown) => unknown; inspect: (key: string) => unknown; update: (key: string, value: PaletteState, target: number) => Promise<void> };
  const api = {EventEmitter:Emitter,ConfigurationTarget: {Global: 1, Workspace: 2}, workspace: {textDocuments: [], getConfiguration: () => configuration,
    onDidChangeTextDocument: (fn: any) => { listeners.change = fn; return {dispose() {}}; },
    onDidOpenTextDocument: (fn: any) => { listeners.open = fn; return {dispose() {}}; },
    onDidCloseTextDocument: (fn: any) => { listeners.close = fn; return {dispose() {}}; }},
    commands: {getCommands: () => { const ack = deferred(); acknowledgements.push(ack); return ack.promise; }},
    window: {showQuickPick: (...args: Parameters<typeof choose>) => choose(...args), showWarningMessage: async (_text: string, _options: unknown, action: string) => action, showErrorMessage: async (message: string) => { errors.push(message); return undefined; }}};
  const load = Reflect.get(Module, '_load');
  Reflect.set(Module, '_load', function(this: unknown, name: string, ...args: unknown[]) {
    return name === 'vscode' ? api : Reflect.apply(load, this, [name, ...args]);
  });
  const {AppearanceScratchpads} = await import('../src/scratchpads.js');
  const {HsonAppearanceEditor} = await import('../src/appearance-editor.js');
  const {initialPaletteState} = await import('../src/construct-palette.js');
  Reflect.set(Module, '_load', load);
  async function ack() {
    await tick();
    for (const acknowledgement of acknowledgements.splice(0)) acknowledgement.resolve();
    await tick();
  }
  function fixture(records = seed()) {
    let durable = structuredClone(records), text = records[0]?.text ?? '';
    const attempts: typeof records[] = [];
    const plans: ((value: typeof records) => Promise<void>)[] = [];
    const storage: any = {get: () => structuredClone(durable), update: async (_key: string, value: typeof records) => {
      attempts.push(structuredClone(value));
      await plans.shift()?.(value);
      durable = structuredClone(value);
    }};
    const pads = new AppearanceScratchpads(storage);
    const document: any = {uri: {toString: () => records[0]!.uri}, version: 1, isClosed: false, getText: () => text};
    const change = (next: string) => {
      const before = text; text = next; document.version++;
      listeners.change!({document, contentChanges: [{rangeOffset: 0, rangeLength: before.length, text: next}]});
    };
    return {pads, document, storage, attempts, plans, durable: () => durable,
      commitThenReject(value: typeof records) { durable = structuredClone(value); return Promise.reject(new Error('write acknowledgement failed')); },
      accepted: () => Reflect.get(pads.context(document)!, 'text'), change,
      close() { document.isClosed = true; listeners.close!(document); }};
  }
  let checks = 0;
  const check = async (name: string, action: () => Promise<void>) => { await action(); console.log(`ok ${++checks} - ${name}`); };
  await check('original corrective-write failure cannot erase a retained native buffer', async () => {
    const f=fixture(), retained=f.accepted();
    f.plans.push(async()=>{},async()=>{},async()=>{throw new Error('corrective write failed');});
    f.change(retained.replace(/\r\n/g,'\n')); f.change(''); f.close(); await ack(); await f.pads.flush();
    assert.deepEqual(f.attempts,[],'teardown requires no compensating durable write');
    assert.equal(f.durable()[0]!.text,retained); f.pads.dispose();
    const restarted=new AppearanceScratchpads(f.storage);
    assert.equal(Reflect.get(restarted.context(f.document)!,'text'),retained); restarted.dispose();
  });
  await check('native reset snapshots never reach storage, including rejected pending writes', async () => {
    const f = fixture(), write = deferred(); let notices=0; f.pads.onDidChange(()=>notices++); f.plans.push(() => write.promise);
    f.change(newer); await ack(); assert.equal(f.attempts.length, 1);
    f.change(newer.replace(/\r\n/g, '\n')); f.change(''); f.close(); await ack();
    write.reject(new Error('disk rejected authored write'));
    await assert.rejects(f.pads.flush(), /disk rejected/);
    assert.ok(notices>0,'an open controller is notified of the failed save');
    assert.equal(f.attempts.length, 1, 'no corrective write or durable teardown values');
    assert.equal(f.durable()[0]!.text, seed()[0]!.text);
    assert.equal(f.accepted(), newer);
    const restarted = new AppearanceScratchpads(f.storage);
    assert.equal(Reflect.get(restarted.context(f.document)!, 'text'), seed()[0]!.text, 'restart restores preceding authored snapshot');
    restarted.dispose(); await f.pads.recover(); assert.equal(f.durable()[0]!.text, newer); f.pads.dispose();
  });
  await check('unobserved startup emptiness cannot overwrite retained source', async () => {
    const f = fixture();
    listeners.open!({...f.document, getText:()=>''}); await ack(); await f.pads.flush();
    assert.equal(f.attempts.length,0); assert.equal(f.durable()[0]!.text,seed()[0]!.text);
    listeners.open!({...f.document,version:7,getText:()=>''}); await ack(); await f.pads.flush();
    assert.equal(f.durable()[0]!.text,'','an edited live model may author empty source across a host restart'); f.pads.dispose();
  });
  await check('immediate edits and intentional clears survive unacknowledged native close', async () => {
    for (const text of [newer, '']) {
      const f = fixture(); f.change(text);
      if (text) f.change(text.replace(/\r\n/g, '\n'));
      f.change(''); f.close(); await ack(); await f.pads.flush();
      assert.equal(f.durable()[0]!.text, text);
      assert.ok(f.attempts.every(value => value[0]!.text === text)); f.pads.dispose();
    }
  });
  await check('acknowledgement reversal, rejection and language close preserve ordering', async () => {
    const f = fixture(); f.change('first'); f.change(newer); await tick();
    const [first, second] = acknowledgements.splice(0); second!.resolve(); await tick(); first!.resolve(); await f.pads.flush();
    assert.equal(f.durable()[0]!.text, newer);
    f.change(''); await tick(); acknowledgements.shift()!.reject(new Error('RPC rejected'));
    await assert.rejects(f.pads.flush(), /acknowledgement failed/);
    assert.equal(f.durable()[0]!.text, newer);
    listeners.close!(f.document); // language change: document still live
    const recovery = f.pads.recover(); await ack(); await recovery;
    assert.equal(f.durable()[0]!.text, ''); assert.equal(f.pads.error, ''); f.pads.dispose();
  });
  await check('moving all six records preserves source, URI, family and mode; collisions are atomic', async () => {
    const f = fixture(); await f.pads.reassign('palette:source', 'palette:destination');
    assert.deepEqual(f.durable(), seed().map(record => ({...record, target: 'palette:destination'})));
    await assert.rejects(f.pads.reassign('palette:destination', 'palette:destination'), /matching/);
    const occupied = fixture([...seed(), {...seed()[0]!, target: 'palette:destination', uri: 'untitled:occupied', text: 'destination source'}]);
    await assert.rejects(occupied.pads.reassign('palette:source', 'palette:destination'), /matching/);
    assert.equal(occupied.attempts.length, 0); occupied.pads.dispose(); f.pads.dispose();
  });
  for (const failure of ['none', 'move', 'concurrent-edit', 'rollback', 'ambiguous-write'] as const) {
    await check(`move boundary ${failure}: newer source and both ownership guards`, async () => {
      const f = fixture(), gate = deferred();
      f.plans.push(async value => { await gate.promise; if (failure === 'ambiguous-write') await f.commitThenReject(value);
        if (failure === 'move' || failure === 'rollback') throw new Error('move failed'); });
      f.plans.push(async () => { if (failure === 'concurrent-edit' || failure === 'ambiguous-write') throw new Error('edit write failed'); });
      if (failure === 'rollback' || failure === 'ambiguous-write') f.plans.push(async () => { throw new Error('rollback failed'); });
      const moving = f.pads.reassign('palette:source', 'palette:destination').then(() => undefined, error => error);
      await tick(); f.change(newer); await ack();
      assert.ok(f.pads.references('palette:source').length); assert.ok(f.pads.references('palette:destination').length);
      assert.equal(f.pads.context(f.document)!.target, 'palette:source', 'owner changes only after write success');
      gate.resolve(); const error = await moving;
      assert.equal(f.accepted(), newer);
      if (failure === 'rollback' || failure === 'ambiguous-write') {
        assert.match(String(error), /recovery is pending/);
        assert.ok(f.pads.references('palette:destination').length); assert.ok(f.pads.references('palette:source').length);
        assert.match(f.pads.error, /ownership recovery/);
        await assert.rejects(f.pads.reassign('palette:source','palette:another'), /Retry Scratchpad Save/);
        const config = initialPaletteState();
        config.palettes = ['source','destination'].map(id => ({id, name: id, constructs: {}}));
        const protectedController = controller(f.pads, config).value;
        for (const id of ['source','destination']) {
          protectedController.palette = id;
          await assert.rejects(protectedController.receive({type:'delete'}), /retained Scratchpads/i);
        }
        const restarted = new AppearanceScratchpads(f.storage);
        assert.ok(restarted.targets().includes(f.durable()[0]!.target), 'restart retains the durable owner'); restarted.dispose();
        f.plans.push(async () => { throw new Error('explicit retry failed'); });
        await assert.rejects(f.pads.recover(), /explicit retry failed/);
        assert.ok(f.pads.references('palette:source').length); assert.ok(f.pads.references('palette:destination').length);
        assert.equal(f.accepted(),newer);
        await f.pads.recover();
      } else if (failure === 'move') assert.match(String(error), /move failed/);
      else assert.equal(error, undefined);
      const target = ['none', 'concurrent-edit'].includes(failure) ? 'palette:destination' : 'palette:source';
      assert.equal(f.durable()[0]!.text, newer); assert.equal(f.durable()[0]!.target, target);
      assert.deepEqual(f.pads.references(target === 'palette:source' ? 'palette:destination' : 'palette:source'), []);
      assert.equal(f.pads.error, '');
      const config = initialPaletteState();
      config.palettes = ['source','destination'].map(id => ({id, name:id, constructs:{}}));
      const deletion = controller(f.pads, config);
      deletion.value.palette = target === 'palette:source' ? 'destination' : 'source';
      await deletion.value.receive({type:'delete'}); await deletion.value.receive({type:'save'});
      assert.ok(deletion.persisted().palettes.some(palette => 'palette:' + palette.id === target));
      f.pads.dispose();
    });
  }
  await check('newer edits during delayed rollback are durable before guards release', async () => {
    const f = fixture(), rollback = deferred(), started = deferred();
    f.plans.push(async () => { throw new Error('move failed'); });
    f.plans.push(async () => { started.resolve(); await rollback.promise; });
    const moving = f.pads.reassign('palette:source', 'palette:destination').then(() => undefined, error => error);
    await started.promise;
    await assert.rejects(f.pads.open('Document', 'palette:destination', 'light', 'Destination'), /ownership recovery/);
    f.change(newer); await ack();
    assert.ok(f.pads.references('palette:destination').length);
    rollback.resolve(); assert.match(String(await moving), /move failed/);
    assert.equal(f.durable()[0]!.text, newer); assert.equal(f.durable()[0]!.target, 'palette:source');
    assert.deepEqual(f.pads.references('palette:destination'), []); f.pads.dispose();
  });
  function controller(pads: Pads, saved = initialPaletteState()) {
    let persisted = structuredClone(saved);
    configuration = {
      inspect: () => ({ globalValue: persisted }),
      update: async (_key, value) => { persisted = structuredClone(value); },
    };
    const value: any = Object.assign(Object.create(HsonAppearanceEditor.prototype), {
      scratchpads: pads, raw: persisted, saved: structuredClone(saved), draft: structuredClone(saved),
      effective: structuredClone(saved), palette: 'house', mode: 'dark', scope: 'user',
      undo: [], redo: [], replacements: new Map(), renderer: {refresh: async () => {}},
    });
    return {value, external(next: PaletteState) { persisted = structuredClone(next); value.configurationChanged(); }, persisted: () => persisted};
  }
  await check('retired Appearance background messages cannot write User or Workspace settings', async () => {
    const retained = fixture([]), {value} = controller(retained.pads);
    const ownerColors = {
      globalValue: {'[Hson House Light]': {'editor.background': '#F0EFEB'}, 'sideBar.foreground': '#998877'},
      workspaceValue: {'[Hson House Light]': {'editor.background': '#E4ECF4'}, '[Hson House Dark]': {'editor.background': '#111820'}},
    };
    configuration.inspect = key => key === 'workbench.colorCustomizations' ? ownerColors : undefined;
    const writes: {key: string; value: unknown; target: number}[] = [];
    configuration.update = async (key, value, target) => { writes.push({key, value, target}); };
    value.workspaceAvailable = () => true;
    const theme = 'Hson House Light';
    for (const scope of ['user', 'workspace']) {
      value.scope = scope;
      await value.receive({type: 'editor-theme', value: theme});
      await value.receive({type: 'editor-background', scope, theme, value: '#123456'});
      await value.receive({type: 'editor-background', scope, theme});
    }
    assert.deepEqual(writes, []);
    for (const [scope, target] of [['user', 1], ['workspace', 2]] as const) {
      value.scope = scope;
      await value.receive({type: 'branding-color', scope, key: 'blue', value: '#123456'});
      await value.receive({type: 'branding-color', scope, key: 'blue'});
      assert.deepEqual(writes.splice(0), [
        {key: 'hson.appearance.blue', value: '#123456', target},
        {key: 'hson.appearance.blue', value: undefined, target},
      ]);
    }
    retained.pads.dispose();
  });
  await check('draft preview backgrounds and recipes round-trip independently across modes, scopes and palettes', async () => {
    const retained = fixture([]);
    const initial: PaletteState = {version: 3, active: 'sample', palettes: [
      {id: 'sample', name: 'Sample Palette', previewBackgrounds: {light: '#FAF5e9', dark: '#122131'}, constructs: {
        'punctuation.qualifier': {base: {light: {color: '#116633'}, dark: {color: '#55CC99'}}, document: {dark: {color: '#441122'}}},
        'part.directive': {base: {light: {color: {follow: 'punctuation.qualifier'}}, dark: {color: '#556677'}}},
        'structure.angle': {base: {light: {color: '#660099'}, dark: {color: 'theme'}}},
      }},
      {id: 'neighbor', name: 'Neighbor', previewBackgrounds: {dark: '#213243'}, constructs: {}},
    ]};
    const {value: live} = controller(retained.pads, initial);
    const windows = {user: structuredClone(initial), workspace: structuredClone(initial)};
    const ownerTheme = {globalValue: {'editor.background': '#020304'}, workspaceValue: {'editor.background': '#030405'}};
    const writes: unknown[] = [], states: any[] = [];
    configuration.inspect = key => key === 'hson.appearance.state'
      ? {globalValue: windows.user, workspaceValue: windows.workspace}
      : key === 'workbench.colorCustomizations' ? ownerTheme : undefined;
    configuration.get = (_key, fallback) => fallback;
    configuration.update = async (key, value, target) => {
      assert.equal(key, 'hson.appearance.state');
      writes.push([key, target]);
      windows[target === 1 ? 'user' : 'workspace'] = structuredClone(value);
    };
    live.load(windows.user);
    live.panel = {webview: {postMessage: (message: unknown) => states.push(message)}};
    live.ready = true;
    live.renderer.setPreview = () => {};
    live.workspaceAvailable = () => true;
    const send = (type: string, value?: unknown, details = {}) => live.receive({type, value, ...details});
    const background = () => states.at(-1).exampleSurface.background;
    const selection = {scope: 'user', palette: 'sample', mode: 'light'};
    await send('ready');
    assert.equal(background(), '#122131');
    await send('mode', 'light');
    assert.equal(background(), '#FAF5e9');
    await assert.rejects(send('preview-background', '#AABBCC', {...selection, scope: 'workspace'}), /current palette and mode/);
    await assert.rejects(send('preview-background', 'var(--theme)', selection), /opaque hexadecimal/);
    await send('preview-background', '#EFEFEF', selection);
    assert.equal(background(), '#EFEFEF');
    assert.deepEqual(writes, []);
    await send('mode', 'dark');
    assert.equal(background(), '#122131');
    await send('select-palette', 'neighbor');
    assert.equal(background(), '#213243');
    await send('select-palette', 'sample');
    await send('mode', 'light');
    await send('undo');
    assert.equal(background(), '#FAF5e9');
    await send('redo');
    assert.equal(background(), '#EFEFEF');
    await send('preview-background', null, selection);
    assert.equal(background(), '#FAF9F6');
    await send('undo');
    assert.equal(background(), '#EFEFEF');
    await send('edit', '#005544', {...selection, construct: 'punctuation.qualifier', context: 'base'});
    await send('save');
    assert.deepEqual(writes, [['hson.appearance.state', 1]]);
    assert.deepEqual(windows.workspace, initial);
    assert.deepEqual(windows.user.palettes[1], initial.palettes[1]);
    assert.equal(windows.user.palettes[0]!.name, initial.palettes[0]!.name);
    live.load(windows.user);
    await send('ready');
    assert.equal(background(), '#EFEFEF');
    const saved = paletteById(windows.user, 'sample');
    assert.equal(resolveConstruct(saved, 'part.directivePrefix', 'base', 'light').color, '#005544');
    assert.equal(resolveConstruct(saved, 'part.directivePrefix', 'base', 'dark').color, '#556677');
    assert.equal(resolveConstruct(saved, 'punctuation.qualifier', 'document', 'dark').color, '#441122');
    assert.equal(resolveConstruct(saved, 'structure.angle', 'base', 'light').color, '#660099');
    assert.equal(resolveConstruct(saved, 'structure.angle', 'base', 'dark').color, undefined);
    await send('scope', 'workspace');
    assert.equal(background(), '#FAF5e9');
    await send('preview-background', '#CBDCEF', {...selection, scope: 'workspace'});
    await send('save');
    assert.deepEqual(writes, [['hson.appearance.state', 1], ['hson.appearance.state', 2]]);
    assert.equal(windows.workspace.palettes[0]!.previewBackgrounds?.light, '#CBDCEF');
    assert.equal(windows.user.palettes[0]!.previewBackgrounds?.light, '#EFEFEF');
    assert.deepEqual(ownerTheme, {globalValue: {'editor.background': '#020304'}, workspaceValue: {'editor.background': '#030405'}});
    retained.pads.dispose();
  });
  await check('branding samples follow effective letter, period and strength settings without palette writes', async () => {
    const retained = fixture([]), {value: live} = controller(retained.pads);
    const settings = new Map<string, {globalValue?: unknown; workspaceValue?: unknown}>([
      ['blue', {globalValue: '#2211AA', workspaceValue: '#9933EC80'}],
      ['yellow', {globalValue: '#AB9533'}],
      ['green', {globalValue: '#2BC133'}],
      ['libraryMarkerStrength', {globalValue: 0.35}],
      ['authoringMarkerStrength', {workspaceValue: 0}],
      ['colorLibraryMarker', {workspaceValue: false}],
    ]);
    configuration.inspect = key => settings.get(key);
    configuration.get = (key, fallback) => settings.get(key)?.workspaceValue ?? settings.get(key)?.globalValue ?? fallback;
    let writes: unknown[] = [];
    configuration.update = async (key, value, target) => { writes.push([key, value, target]); };
    const display = live.brandingPresentation();
    assert.equal(display.libraryEnabled, false);
    assert.equal(display.colors.find(({key}: {key: string}) => key === 'blue').color, '#2211AA');
    assert.deepEqual(display.library.map(({letter, color, opacity}: any) => [letter, color, opacity]), [
      ['h', '#9933EC80', 0.35], ['s', '#AB9533', 0.35], ['o', undefined, 0.35], ['n', '#2BC133', 0.35], ['.', undefined, 0.35],
    ]);
    assert.deepEqual(display.authoring.map(({letter, color, opacity}: any) => [letter, color, opacity]), [
      ['H', '#9933EC80', 0], ['s', '#AB9533', 0], ['o', undefined, 0], ['n', '#2BC133', 0],
    ]);
    assert.equal(display.authoring[2].colorId, 'hson.authoringMarker.o');
    assert.equal(display.library[4].colorId, 'hson.libraryMarker.separator');
    settings.set('librarySeparatorColor', {globalValue: '#123ABC'});
    assert.equal(live.brandingPresentation().library[4].color, '#123ABC');
    settings.delete('colorLibraryMarker');
    assert.equal(live.brandingPresentation().libraryEnabled, true);
    await live.receive({type: 'branding-color', scope: 'user', key: 'librarySeparatorColor', value: '#9988AC'});
    await live.receive({type: 'branding-color', scope: 'user', key: 'librarySeparatorColor'});
    assert.deepEqual(writes, [['hson.appearance.librarySeparatorColor', '#9988AC', 1],
      ['hson.appearance.librarySeparatorColor', undefined, 1]]);
    retained.pads.dispose();
  });
  await check('legacy colors edit and undo normally; Save first verifies the original backup', async () => {
    const retained = fixture([]), host = controller(retained.pads), live = host.value;
    const original = {version: 2, active: 'native', palettes: []};
    let persisted: unknown = original;
    configuration.inspect = () => ({globalValue: persisted});
    configuration.update = async (_key, next) => { persisted = structuredClone(next); };
    live.load(original);
    let attempts = 0;
    live.backups = {user: {keep: async (raw: unknown) => {
      assert.deepEqual(raw, original);
      assert.deepEqual(persisted, original);
      if (++attempts === 1) throw new Error('backup storage is read-only');
    }}};
    await live.receive({type:'activate'});
    assert.equal(live.draft.active,'house');
    await live.receive({type:'undo'});
    assert.equal(live.draft.active,'native');
    await live.receive({type:'redo'});
    assert.equal(live.draft.active,'house');
    await live.receive({type:'save'});
    assert.deepEqual(persisted, original);
    assert.match(live.backupError, /read-only/);
    assert.equal(live.draft.active,'house');
    await live.receive({type:'save'});
    assert.deepEqual(persisted, {version: 3, active: 'house', palettes: []});
    assert.equal(live.backupError, '');
    assert.equal(attempts, 2);
    retained.pads.dispose();
  });
  await check('secondary move offers effective destinations and rejects a destination lost during the picker', async () => {
    const retained = fixture(), host = controller(retained.pads), live = host.value;
    const effective = initialPaletteState();
    effective.palettes = [{id:'source',name:'Source',constructs:{}},{id:'workspace',name:'Workspace',constructs:{}}];
    live.effective = {...effective,palettes:[effective.palettes[0],{id:'held',name:'Held previous',constructs:{}}]};
    live.saved = {...effective,palettes:[{id:'user-only',name:'User only',constructs:{}}]};
    let configuredWorkspace = effective;
    configuration.inspect = () => ({globalValue: live.saved, workspaceValue: configuredWorkspace});
    choose = async (items, {title}) => {
      if (title === 'Move Scratchpads from') return 'palette:source';
      assert.deepEqual(items.map(item=>item.id),['workspace','house']);
      configuredWorkspace = {...effective,palettes:[effective.palettes[0]]};
      return items[0];
    };
    await assert.rejects(live.moveScratchpads(), /no longer available/);
    assert.deepEqual(retained.durable(),seed());
    retained.pads.dispose();
  });
  await check('Undo, Redo, Delete and external replacement protect predecessor palette pins', async () => {
    const initial = initialPaletteState();
    initial.palettes.push({id: 'source', name: 'Source', constructs: {}});
    const retained = fixture(), host = controller(retained.pads, initial), live = host.value;
    live.palette = 'source';
    await assert.rejects(live.receive({type: 'delete'}), /retained Scratchpads/i);
    for (const type of ['undo', 'redo']) {
      live[type].push({state: initialPaletteState(), palette: 'house'});
      await assert.rejects(live.receive({type}), /retained Scratchpads/i);
      assert.equal(live[type].length, 1);
      live[type].pop();
    }
    host.external(initialPaletteState());
    assert.equal(live.draft.palettes[0].id, 'source');
    assert.equal(live.effective.palettes[0].id, 'source');
    assert.equal(live.conflict, true);
    await assert.rejects(live.receive({type: 'revert'}), /retained Scratchpads/i);
    await retained.pads.reassign('palette:source', 'palette:house');
    await live.receive({type: 'revert'});
    assert.deepEqual(live.effective.palettes, []);
    assert.deepEqual(live.draft.palettes, []);
    retained.pads.dispose();
  });
  await check('Missing predecessor palette remains recoverable without masking available palettes', async () => {
    const retained = fixture(), host = controller(retained.pads);
    const available = initialPaletteState();
    available.palettes.push({id:'other',name:'Other',constructs:{}});
    host.external(available);
    assert.deepEqual(host.value.draft, available);
    assert.equal(retained.pads.context(retained.document)?.target, 'palette:source');
    await retained.pads.reassign('palette:source', 'palette:house');
    assert.equal(retained.pads.context(retained.document)?.target, 'palette:house');
    retained.pads.dispose();
  });
  await check('The first Workspace save cannot shadow an existing User palette pin', async () => {
    const user = initialPaletteState();
    user.palettes.push({id:'source',name:'Source',constructs:{}});
    const retained = fixture(), host = controller(retained.pads, user);
    Object.assign(host.value, {scope:'workspace',raw:undefined,saved:initialPaletteState(),
      draft:{...initialPaletteState(),active:'house'}});
    await assert.rejects(host.value.receive({type:'save'}), /retained Scratchpads/i);
    assert.deepEqual(host.persisted(), user);
    assert.deepEqual(host.value.effective, user);
    retained.pads.dispose();
  });
  assert.ok(errors.length, 'failures are reported visibly');
  console.log(`ok - ${checks} deterministic scratchpad durability and palette ownership checks passed`);
}
void test("Scratchpad persistence and palette ownership", run);

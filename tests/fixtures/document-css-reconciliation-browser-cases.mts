"use strict";
import { hsonLiveMap } from '../../src/api/livemap/index.ts';
import { hsonLiveTree } from '../../src/api/livetree/index.ts';
import { add_interaction, enable_interactions } from '../../src/api/interactions/interactions.ts';
import { lookup_document_quad_internal } from '../../src/api/livemap/livemap.document.quad.ts';
import { document_css_state_internal, reconcile_client_projection_snapshot_internal } from '../../src/api/livemap/livemap.libraries.ts';
import { internal_livemap_aggregate_authority } from '../../src/api/livemap/livemap.internal.ts';
import { authority_projection_as_client_composition_internal } from '../../src/api/locus/locus.authority-projection-snapshot.ts';
import { compose_client_projection_internal } from '../helpers/client-projection.mts';
import { render_portable_document_stylesheet_carriers } from '../../src/internal/css/portable-document-stylesheet.ts';
import { ruleFixture, structured_css_fixture } from '../helpers/structured-css-fixture.mts';
import type { LiveMap } from '../../src/types/livemap.types.ts';
import type { DocumentCssRecord } from '../../src/types/document-css.types.ts';

const markup = '<html <head/> <body <button class="target"/>/>/>';
const record = (color: string): DocumentCssRecord => structured_css_fixture(
  { kind: "text", text: "/* " + color + " */ .target{color:red} /* unclosed" },
  ruleFixture(".target", { color }, [], "managed"),
  { kind: "text", text: ".target{padding-left:11px} /* " + color + " */" },
  ruleFixture(".target", { opacity: ".7" }, [], "tail"),
);
function assert(value: unknown, message: string): asserts value {
  if (!value) throw Error(message);
}
function rejects(run: () => unknown): boolean {
  try { run(); return false; } catch { return true; }
}
/** Faults attach to one exact native node, never a realm-wide DOM prototype. */
function fault_text(node: Node, after: boolean, persistent = false, onWrite?: () => void) {
  let prototype: object | null = node, descriptor: PropertyDescriptor | undefined;
  while (prototype && !descriptor) {
    descriptor = Object.getOwnPropertyDescriptor(prototype, 'nodeValue');
    prototype = Object.getPrototypeOf(prototype);
  }
  assert(descriptor?.get && descriptor.set, 'Native text descriptor is missing.');
  const native = descriptor, own = Object.getOwnPropertyDescriptor(node, 'nodeValue');
  let calls = 0;
  Object.defineProperty(node, 'nodeValue', { configurable: true,
    get() { return native.get!.call(this); },
    set(value) {
      calls++;
      const fail = persistent || calls === 1;
      if (fail && !after) throw Error('CSS text fault before mutation');
      native.set!.call(this, value);
      onWrite?.();
      if (fail && after) throw Error('CSS text fault after mutation');
    },
  });
  return { calls: () => calls, restore() {
    if (own) Object.defineProperty(node, 'nodeValue', own);
    else Reflect.deleteProperty(node, 'nodeValue');
  } };
}
function fault_remove(style: HTMLStyleElement, after: boolean, persistent = false) {
  const native = style.remove;
  let calls = 0;
  style.remove = () => {
    calls++;
    const fail = persistent || calls === 1;
    if (fail && !after) throw Error('CSS removal fault before mutation');
    native.call(style);
    if (fail && after) throw Error('CSS removal fault after mutation');
  };
  return { calls: () => calls, restore() { Reflect.deleteProperty(style, 'remove'); } };
}

function open(map: LiveMap) {
  const page = map.doc.must('page');
  const frame = document.createElement('iframe'); document.body.append(frame);
  const doc = frame.contentDocument!, win = frame.contentWindow!;
  doc.open(); doc.write(page.render()); doc.close();
  const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement });
  const carriers = () => Array.from(doc.querySelectorAll<HTMLStyleElement>('style[data-hson-managed-document-css]'));
  const target = doc.querySelector('.target')!;
  const color = () => win.getComputedStyle(target).color;
  return { doc, tree, page, frame, carriers, color };
}

function replace(map: LiveMap, stylesheet: DocumentCssRecord): void {
  map.batch(writer => { writer.doc.must('page').css({ domain: 'css', kind: 'replace', stylesheet }); });
}

export async function document_css_reconciliation_browser_cases(): Promise<{ name: string; pass: boolean }[]> {
  const checks: { name: string; pass: boolean }[] = [];
  const check = (name: string, run: () => void) => { run(); checks.push({ name, pass: true }); };
    for (const reentrant of [false, true]) {
      check(`Attachment realizes ${reentrant ? 'reentrant' : 'sequential'} moves of styled Event subjects`, () => {
        const map = hsonLiveMap.create({
          state: { json: { count: 0 } },
          page: { document: '<html <head/> <body @:body <button @:first id="first"/> <button @:second id="second"/>/>/>' },
        });
        const page = map.doc.must('page');
        page.css.sel('#first').setProp('color', 'red');
        enable_interactions(map);
        add_interaction(map, { id: 'move-click', kind: 'browser', key: 'click',
          subject: { library: 'page', path: lookup_document_quad_internal(page, 'first')!.path },
          listener: { event: 'click', target: 'element', capture: false, once: false, passive: false,
            missingTarget: 'throw', preventDefault: false, stopPropagation: false, stopImmediatePropagation: false } });
        const ownerPath = page.q('body')!.path();
        const frame = document.createElement('iframe');
        document.body.append(frame);
        const doc = frame.contentDocument!, win = frame.contentWindow!;
        doc.open(); doc.write(page.render()); doc.close();
        const first = doc.querySelector<HTMLButtonElement>('#first')!, second = doc.querySelector<HTMLButtonElement>('#second')!;
        let calls = 0;
        map.actions.define('click', () => { calls++; });
        const binding = hsonLiveTree.attach(page, { adopt: doc.documentElement, interactions: {} });
        const moveBack = () => map.batch(stage => stage.doc.must('page').at(ownerPath).asElement().move(1, 0));
        const offWatch = map.data.must('state').at(['count']).watch(count => { if (reentrant && count === 1) moveBack(); });
        const order: Element[][] = [];
        const offCommit = page.commits.observe(() => { order.push(Array.from(doc.body.children)); });
        try {
          const rev = page.rev;
          map.batch(stage => {
            stage.data.must('state').at(['count']).set(1);
            stage.doc.must('page').at(ownerPath).asElement().move(0, 1);
          });
          if (!reentrant) moveBack();
          assert(binding.realization?.status === 'active' && binding.realization?.realizedRevision === rev + 2, 'Attachment did not realize both accepted revisions.');
          assert(order.length === 2 && order[0]?.[0] === second && order[0]?.[1] === first
            && order[1]?.[0] === first && order[1]?.[1] === second, 'Accepted moves failed to preserve native nodes in commit order.');
          assert(win.getComputedStyle(first).color === 'rgb(255, 0, 0)', 'Style detached from its subject.');
          second.click();
          first.click();
          assert(calls === 1, 'The moved Event binding dispatched against the wrong subject.');
        } finally {
          offWatch(); offCommit(); binding.disposeAttachment(); frame.remove();
        }
        first.click();
        assert(calls === 1, 'Disposal left the moved listener installed.');
      });
    }

  for (const after of [false, true]) for (const index of [0, 1, 2]) {
    const map = hsonLiveMap.create({ page: { document: markup } });
    replace(map, record('green'));
    const f = open(map), old = f.carriers(), rev = map.rev;
    const fault = fault_text(old[index]!.firstChild!, after);
    try {
      check(`carrier ${index + 1} ${after ? 'post' : 'pre'}-write fault fences a failed native realization`, () => {
        const oldSubject = f.tree.currentRoot();
        replace(map, record('blue'));
        assert(map.rev === rev + 1 && f.tree.realization?.realizedRevision === rev, 'Native failure changed semantic acceptance.');
        assert(f.tree.realization?.status === 'failed' && f.tree.currentRoot() === undefined, 'Failed presentation retained subject access.');
        assert(oldSubject !== undefined && rejects(() => oldSubject.css.global.clearAll()), 'Retired subject regained authoring authority.');
        const expected = render_portable_document_stylesheet_carriers(document_css_state_internal(f.page));
        assert(expected.some(css => css.includes('blue')), 'Accepted stylesheet was undone.');
        fault.restore();
        try { f.tree.disposeAttachment(); } catch { f.tree.disposeAttachment(); }
        assert(old.every(style => style.parentNode === null), 'Failed attachment left active CSS.');
        const recovered = open(map);
        try {
          assert(recovered.tree.realization?.status === 'active' && recovered.color() === 'rgb(0, 0, 255)', 'Fresh authorized adoption did not realize accepted CSS.');
        } finally { recovered.tree.disposeAttachment(); recovered.frame.remove(); }
      });
    } finally { fault.restore(); f.tree.disposeAttachment(); f.frame.remove(); }
  }
  check('normal adopted disposal leaves static CSS and retires authoring', () => {
    const map = hsonLiveMap.create({ page: { document: markup } });
    replace(map, record('green'));
    const f = open(map), old = f.carriers();
    try {
      assert(old.length === 4 && f.color() === 'rgb(0, 128, 0)', 'Adoption did not retain native cascade.');
      const rev = map.rev, author = f.tree.css.global;
      f.tree.disposeAttachment(); f.tree.disposeAttachment();
      assert(f.tree.realization?.status === 'disposed' && f.tree.currentRoot() === undefined, 'Disposal left live subjects.');
      assert(old.every(style => style.parentNode === f.doc.head && style.sheet?.ownerNode === style)
        && f.carriers().length === 0 && f.color() === 'rgb(0, 128, 0)', 'Static presentation lost its stylesheet or cascade.');
      assert(rejects(() => author.clearAll()) && map.rev === rev, 'Disposal left authoring or changed accepted state.');
    } finally { f.tree.disposeAttachment(); f.frame.remove(); }
  });
  check('native Event teardown cannot publish changed material as static', () => {
    const map = hsonLiveMap.create({ page: { document: markup } });
    replace(map, record('green'));
    const f = open(map), root = f.doc.documentElement;
    const button = f.tree.find.must.byTag('button'), native = button.dom.must.el();
    button.listen.onClick(() => {});
    const remove = native.removeEventListener;
    let called = false;
    native.removeEventListener = function (...args: Parameters<Element['removeEventListener']>) {
      called = true;
      native.setAttribute('title', 'injected during release');
      return remove.apply(this, args);
    };
    try {
      f.tree.disposeAttachment();
      assert(called && f.tree.realization?.status === 'disposed', 'Event release did not finish.');
      assert(root.style.display === 'none' && f.carriers().length === 0, 'Disposal left an unverified static presentation visible.');
    } finally { Reflect.deleteProperty(native, 'removeEventListener'); f.tree.disposeAttachment(); f.frame.remove(); }
  });
  check('native identity release cannot leave a changed adopted presentation visible', () => {
    const map = hsonLiveMap.create({ page: { document: markup } });
    replace(map, record('green'));
    const f = open(map), root = f.doc.documentElement;
    const native = f.tree.find.must.byTag('button').dom.must.el();
    const quid = f.tree.find.must.byTag('button').quid;
    assert(native.getAttribute('hson:quid') === quid, 'Expected a receiver-owned identity to release.');
    const remove = native.removeAttribute;
    let called = false;
    native.removeAttribute = function (name) {
      if (name === 'hson:quid') {
        called = true;
        native.setAttribute('title', 'injected during identity release');
      }
      return remove.call(this, name);
    };
    try {
      f.tree.disposeAttachment();
      assert(called && f.tree.realization?.status === 'disposed', 'Identity release did not finish.');
      assert(root.style.display === 'none', 'Disposal left a changed static presentation visible.');
    } finally { Reflect.deleteProperty(native, 'removeAttribute'); f.tree.disposeAttachment(); f.frame.remove(); }
  });
  return checks;
}

export async function document_css_reentrancy_browser_cases(): Promise<{ name: string; pass: boolean }[]> {
  const checks: { name: string; pass: boolean }[] = [];
  for (const after of [false, true]) {
    const map = hsonLiveMap.create({ page: { document: markup } });
    replace(map, record('green'));
    const f = open(map), old = f.carriers(), rev = map.rev;
    const fault = fault_text(old[1]!.firstChild!, false, true);
    try {
      replace(map, record('blue'));
      assert(f.tree.realization?.status === 'failed', 'Expected a failed realization before cleanup.');
      fault.restore();
      const removal = fault_remove(old[0]!, after);
      try {
        assert(rejects(() => f.tree.disposeAttachment()), 'Partial removal failure was hidden.');
        assert(old.slice(1).every(style => style.parentNode === null), 'Cleanup skipped independently owned carriers.');
        try { f.tree.disposeAttachment(); } catch { /* The prior CSS failure remains observable. */ }
        f.tree.disposeAttachment();
        assert(old.every(style => style.parentNode === null) && map.rev === rev + 1, 'Release retry lost custody or altered acceptance.');
      } finally { removal.restore(); }
      checks.push({ name: `attachment retries ${after ? 'post' : 'pre'}-removal disposal fault without acceptance`, pass: true });
    } finally { fault.restore(); f.tree.disposeAttachment(); f.frame.remove(); }
  }
  for (const kind of ['startup', 'refusal', 'placement'] as const) {
    const locus = hsonLiveMap.locus.create({
      page: { document: '<button @:target class="target"/>', access: 'shared' },
      keep: { json: 'kept', access: 'shared' },
    }, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
    const session = await locus.session.create({ libraries: ['page', 'keep'] });
    const client = compose_client_projection_internal(session.now().libs, []);
    await session.update({ libraries: ['keep'] });
    const reduced = authority_projection_as_client_composition_internal(session.now().libs);
    const authority = internal_livemap_aggregate_authority(client), manager = {};
    authority.claimManagement(manager);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const doc = frame.contentDocument!, page = client.doc.must('page');
    doc.open(); doc.write(page.render()); doc.close();
    const root = doc.documentElement, button = doc.querySelector('button')!;
    const retire = () => reconcile_client_projection_snapshot_internal(client, manager, reduced);
    try {
      if (kind === 'startup') {
        const set = button.setAttribute;
        let fired = false;
        button.setAttribute = function(name, value) {
          set.call(this, name, value);
          if (name === 'hson:quid' && !fired) { fired = true; retire(); }
        };
        assert(rejects(() => hsonLiveTree.attach(page, { adopt: root })) && fired, 'Startup did not observe synchronous withdrawal.');
        assert(!button.isConnected && root.querySelector('button') === null, 'Rollback restored withdrawn material.');
      } else {
        const body: Node = doc.body;
        const tree = hsonLiveTree.attach(page, { adopt: root }), remove = root.removeChild;
        let fired = false;
        root.removeChild = function<T extends Node>(node: T): T {
          if (kind === 'refusal' && node === body && !fired) {
            fired = true;
            throw Error('Injected withdrawal refusal.');
          }
          const removed = remove.call(this, node) as T;
          if (kind === 'placement' && !fired) {
            fired = true;
            doc.removeChild(root);
          }
          return removed;
        };
        try {
          retire();
          if (kind === 'placement') {
            assert(fired && root.parentNode === null && root.contains(button), 'A stale withdrawal removed a later child after root custody changed.');
            doc.appendChild(root);
          } else {
            assert(fired && button.isConnected && root.style.display === 'none', 'Partial withdrawal left granted material visible.');
          }
          tree.disposeAttachment();
          assert(!button.isConnected && tree.realization?.status === 'disposed', 'Known withdrawal could not complete on retry.');
        } finally { Reflect.deleteProperty(root, 'removeChild'); tree.disposeAttachment(); }
      }
      assert(client.data.must('keep').at([]).snap() === 'kept', 'Withdrawal changed an independent Library.');
      const names = {
        startup: 'withdrawal during local adoption prevents startup restoration',
        refusal: 'local partial withdrawal is concealed until native release retries',
        placement: 'withdrawal rechecks root custody between native removals',
      };
      checks.push({ name: names[kind], pass: true });
    } finally { authority.releaseManagement(manager); frame.remove(); locus.dispose(); }
  }
  return checks;
}

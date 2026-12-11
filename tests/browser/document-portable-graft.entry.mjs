import { cssSubject, ruleFixture, structured_css_fixture } from "../helpers/structured-css-fixture.mts";
import { capture_semantic_state } from "../helpers/semantic-state.mts";
import { hsonTransform } from "../../src/api/transform/transform.facade.ts";
import { add_livemap_part_collection_internal as addParts, document_css_state_internal, restore_portable_document_receiver_internal as restore } from "../../src/api/livemap/livemap.libraries.ts";
import { internal_livemap_aggregate_authority as owner } from "../../src/api/livemap/livemap.internal.ts";
import { lookup_document_quad_internal as lookup } from "../../src/api/livemap/livemap.document.quad.ts";
import { attach_portable_document } from "../../src/api/livetree/attach-document.ts";
import { hsonLiveTree } from "../../src/api/livetree/livetree.facade.ts";
import { get_node_for_el } from "../../src/api/livetree/utils/node-map-helpers.ts";
import { set_livemap_quid_candidate_source_for_tests as allocator } from "../../src/api/livemap/livemap.quid-allocation.ts";
import { runtime_for_tree } from "../../src/api/livetree/runtime/livetree-runtime.ts";
import { DOCUMENT_CSS_ANCHOR } from "../../src/internal/browser-realization/document-css-anchors.ts";
import { render_portable_document_stylesheet_carriers } from "../../src/internal/css/portable-document-stylesheet.ts";
import { hsonLiveMap } from "../../src/api/livemap/livemap.facade.ts";

const assert = (condition, message) => { if (!condition) throw Error(message); };
const equal = (a, b, message) => assert(JSON.stringify(a) === JSON.stringify(b), `${message}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
function rejects(run, message) { let threw = false; try { run(); } catch { threw = true; } assert(threw, message); }
const marker = '[data-hson-managed-document-css]';
function visual(doc) {
  const computed = element => { if (element === null) return null; const style = doc.defaultView.getComputedStyle(element); return [style.color, style.borderTopWidth, style.paddingLeft, style.backgroundColor]; };
  return [computed(doc.documentElement), ...["first", "second", "first-child", "second-child", "anonymous-one", "anonymous-two", "unrelated", "ordinary"].map(id => computed(doc.getElementById(id)))];
}
async function page(html, libs) {
  const frame = document.createElement("iframe");
  frame.srcdoc = html;
  const loaded = new Promise(resolve => frame.onload = resolve);
  document.body.append(frame); await loaded;
  const doc = frame.contentDocument, root = doc.documentElement;
  const receiver = restore(structuredClone(libs)), aggregate = owner(receiver.map), library = aggregate.libraries()[0];
  const selected = receiver.map.doc.must(libs.libraries[0].name), handoff = aggregate.preparePortableDocumentHandoff(library, receiver.correspondence);
  return { frame, doc, root, ...receiver, aggregate, library, selected, handoff,
    run: () => attach_portable_document(selected, root, handoff) };
}
function observePortableHandoff(f, readVisual) {
  const before = readVisual(f.doc);
  const styles = [...f.doc.querySelectorAll(marker)];
  equal(styles.map(style => style.textContent), f.handoff.portableCss, 'portable carrier payload and order');
  const changing = styles.flatMap((style, index) =>
    f.handoff.portableCss[index] === f.handoff.receivingCss[index] ? [] : [{ index, node: style.firstChild }]);
  const text = Object.getOwnPropertyDescriptor(Node.prototype, 'nodeValue');
  const prototype = f.doc.defaultView.Element.prototype, remove = prototype.removeAttribute;
  const expectedSubjects = f.correspondence.associations.length;
  const switches = [];
  let removals = 0;
  for (const { index, node } of changing) {
    Object.defineProperty(node, 'nodeValue', { configurable: true, get() { return text.get.call(this); }, set(value) {
      const switching = value === f.handoff.receivingCss[index];
      if (switching) {
        switches.push(index);
        assert(f.doc.querySelectorAll('[hson\\:quad]').length === expectedSubjects, 'every portable marker survives until all carriers switch');
        const named = [...f.doc.querySelectorAll('*')].map(element => element.getAttribute('hson:quid'));
        assert(f.correspondence.associations.every(entry => named.includes(entry.quid)), 'receiving identities appear before any carrier switches');
        equal(readVisual(f.doc), before, 'computed styles before carrier switch');
      }
      text.set.call(this, value);
      if (switching) equal(readVisual(f.doc), before, 'computed styles after carrier switch');
    } });
  }
  prototype.removeAttribute = function(name) {
    remove.call(this, name);
    if (this.ownerDocument === f.doc && name === 'hson:quad') {
      removals++;
      equal(readVisual(f.doc), before, 'computed styles during portable marker cleanup');
    }
  };
  let continuation;
  try { continuation = f.run(); }
  finally {
    prototype.removeAttribute = remove;
    for (const { node } of changing) delete node.nodeValue;
  }
  equal(switches, changing.map(({ index }) => index), 'every subject carrier switches once in order');
  equal(removals, expectedSubjects, 'every portable identity marker is consumed');
  assert([...f.doc.querySelectorAll(marker)].every((style, index) => style === styles[index])
    && f.doc.querySelectorAll(marker).length === styles.length, 'handoff retains the exact ordered native carriers');
  return continuation;
}
function snapshot(node) {
  return node.nodeType === 1 ? { name: node.localName, namespace: node.namespaceURI,
    attrs: [...node.attributes].map(attr => [attr.name, attr.value]).sort((a,b) => a[0].localeCompare(b[0])),
    children: [...node.childNodes].map(snapshot) } : { type:node.nodeType, value:node.nodeValue };
}
function unchanged(f, before, elements) {
  equal(snapshot(f.root), before, "DOM/CSS rollback is exact");
  equal([...f.root.querySelectorAll('*')].length, elements.length, "same Element inventory");
  elements.forEach((element, index) => assert(f.root.querySelectorAll('*')[index] === element, "original Element retained"));
  assert(get_node_for_el(f.root) === undefined, "no partial native root mapping");
}
globalThis.runPortableGraftAcceptance = async ({ html, libs, sourceQuids, composed }) => {
  let passed = 0;
  async function check(name, run) { await run(); passed++; console.log(`PASS ${name}`); }
  await check("fresh receiving QUIDs, authored/disposable names, original Elements, CSS authority and lifecycle", async () => {
    const f = await page(html, libs), before = visual(f.doc), elements = [f.root, ...f.root.querySelectorAll('*')];
    const styles = [...f.doc.querySelectorAll(marker)], authoredStyle = f.doc.querySelector('head style');
    const authoredText = authoredStyle.textContent;
    const unrelated = f.doc.getElementById('unrelated'), unrelatedHtml = unrelated.outerHTML;
    const continued = observePortableHandoff(f, visual);
    assert(continued.dom.el() === f.root, 'borrowed root retained');
    elements.forEach((element, index) => assert([f.root, ...f.root.querySelectorAll('*')][index] === element, 'original Element identity'));
    assert(f.doc.querySelectorAll('[hson\\:quad]').length === 0, 'all carriers consumed');
    for (const entry of f.correspondence.associations) {
      assert(!sourceQuids.includes(entry.quid), 'foreign payload never grants runtime identity');
      assert(f.aggregate.documentOverlay(f.library).quidAtPath(entry.path) === entry.quid, 'owner path correspondence');
      assert(runtime_for_tree(continued.currentRoot()).quidToNode.has(entry.quid), 'existing runtime registry linked');
      if (entry.disposition === 'disposable') assert(lookup(f.selected, entry.name) === undefined, 'disposable never authored');
      else assert(lookup(f.selected, entry.name)?.quid === entry.quid, 'authored name remains authored');
    }
    assert(lookup(f.selected, '_987654321'), 'underscore authored name remains authored');
    equal(visual(f.doc), before, 'computed styles preserved');
    equal(unrelated.outerHTML, unrelatedHtml, 'unrelated node unchanged');
    assert(styles[0].previousElementSibling === authoredStyle && styles.every(style => style.parentElement === f.doc.head), 'managed placement and order');
    equal(f.selected.css.snapshot(), f.handoff.receivingCss.join('\n\n'), 'canonical receiving CSS stays exact');
    f.selected.css.sel('.ordinary').setProp('color', 'rgb(21, 22, 23)');
    assert(f.doc.defaultView.getComputedStyle(f.doc.getElementById('ordinary')).color === 'rgb(21, 22, 23)', 'bound CSS updates');
    const anonymous = f.doc.getElementById('anonymous-one'), anonId = anonymous.getAttribute('hson:quid');
    f.selected.at([1, 0]).move(1, 0);
    assert(f.doc.getElementById('anonymous-one') === anonymous && anonymous.getAttribute('hson:quid') === anonId, 'movement preserves Element and identity');
    assert(f.doc.defaultView.getComputedStyle(anonymous).color === 'rgb(70, 80, 90)', 'movement retains CSS');
    f.selected.at([1, 0, 0]).attrs.set('title', 'updated');
    assert(anonymous.getAttribute('title') === 'updated', 'document update retains correspondence');
    const firstId = lookup(f.selected, 'first').quid;
    f.selected.document.attrs.set({ kind: 'path', path: [0,0,1,0,0] }, 'title', 'continued');
    assert(lookup(f.selected, 'first')?.quid === firstId, 'precise mutation retains authored identity');
    rejects(() => f.selected.at([1, 1]).delete(), 'remaining identity CSS rejects retirement');
    f.map.batch(draft => {
      const selected = draft.doc.must(libs.libraries[0].name);
      selected.content.remove({ kind:'path', path:[0,0,1,0] }, 1);
      selected.css.stylesheet('.ordinary{color:rgb(21,22,23)}');
    });
    assert(!f.doc.getElementById('second') && !lookup(f.selected, 'second'), 'removal retires correspondence');
    assert(continued.realization.status === 'active', 'Attachment remains active through lifecycle');
    const other = await page(html, libs), otherContinuation = other.run();
    const otherStyles = [...other.doc.querySelectorAll(marker)], otherTexts = otherStyles.map(style => style.textContent), otherVisual = visual(other.doc);
    const staticVisual = visual(f.doc);
    continued.disposeAttachment(); assert(continued.realization.status === 'disposed', 'Attachment disposed');
    assert(f.doc.querySelectorAll(marker).length === 0, 'disposal ends stylesheet ownership');
    equal(visual(f.doc), staticVisual, 'qualified adopted styling remains static');
    assert(authoredStyle.isConnected && authoredStyle.parentElement === f.doc.head && f.doc.querySelector('head style') === authoredStyle, 'original authored style remains mounted');
    equal(authoredStyle.textContent, authoredText, 'authored style text unchanged');
    assert(otherContinuation.realization.status === 'active' && otherStyles.length > 0 && otherStyles.every((style, index) => other.doc.querySelectorAll(marker)[index] === style), 'unrelated stylesheet owner and carriers remain active');
    equal([...other.doc.querySelectorAll(marker)].map(style => style.textContent), otherTexts, 'unrelated owned stylesheet texts unchanged');
    equal(visual(other.doc), otherVisual, 'unrelated owner styling unchanged');
    otherContinuation.disposeAttachment(); other.frame.remove();
    f.frame.remove();
  });
  for (const kind of ['missing', 'extra', 'duplicate', 'wrong-path', 'malformed', 'unexpected-quid', 'mixed', 'unexpected-text']) {
    await check(`${kind} carrier rejects before authority publication`, async () => {
      const f = await page(html, libs), first = f.doc.getElementById('first'), second = f.doc.getElementById('second');
      if (kind === 'missing') first.removeAttribute('hson:quad');
      if (kind === 'extra') f.doc.getElementById('unrelated').setAttribute('hson:quad', 'extra');
      if (kind === 'duplicate') second.setAttribute('hson:quad', 'first');
      if (kind === 'wrong-path') { first.setAttribute('hson:quad', 'second'); second.setAttribute('hson:quad', 'first'); }
      if (kind === 'malformed') first.setAttribute('hson:quad', '@:first');
      if (kind === 'unexpected-quid' || kind === 'mixed') first.setAttribute('hson:quid', '012345678');
      if (kind === 'unexpected-text') first.appendChild(f.doc.createTextNode('unexpected native text'));
      const before = snapshot(f.root), elements = [...f.root.querySelectorAll('*')], capture = JSON.stringify(f.map.capture());
      rejects(f.run, 'unqualified native material must reject'); unchanged(f, before, elements);
      equal(JSON.stringify(f.map.capture()), capture, 'no authoritative publication'); f.frame.remove();
    });
  }
  await check('wrong Library and CSS failure reject without native or authoritative partial changes', async () => {
    const f = await page(html, libs), other = await page(html, libs), before = snapshot(f.root), elements = [...f.root.querySelectorAll('*')];
    rejects(() => attach_portable_document(f.selected, f.root, other.handoff), 'wrong Library token');
    rejects(() => attach_portable_document(other.selected, f.root, f.handoff), 'wrong selected Library');
    unchanged(f, before, elements);
    const broken = structuredClone(libs); broken.libraries[0].css.entries.find(entry => entry.kind === 'rule').selector = cssSubject('absent', 'portable');
    rejects(() => restore(broken), 'unresolved CSS rejects before receiving publication');
    unchanged(f, before, elements);
    f.frame.remove(); other.frame.remove();
  });
  for (const kind of ['metadata', 'wrong-metadata', 'style', 'silent-style', 'carrier-removal', 'silent-removal']) await check(`${kind} native failure rolls back and permits safe retry`, async () => {
    const f = await page(html, libs), before = snapshot(f.root), elements = [...f.root.querySelectorAll('*')], computed = visual(f.doc);
    const style = f.doc.querySelector(marker), element = f.doc.getElementById('second-child');
    let once = false;
    const set = element.setAttribute, remove = element.removeAttribute, text = Object.getOwnPropertyDescriptor(Node.prototype, 'nodeValue');
    if (kind === 'metadata') element.setAttribute = function(name, value) { set.call(this, name, value); if (!once && name === 'hson:quid') { once = true; throw Error('metadata write fault'); } };
    if (kind === 'wrong-metadata') element.setAttribute = function(name, value) { set.call(this, name, name === 'hson:quid' ? '000000000' : value); };
    if (kind === 'silent-removal') element.removeAttribute = function(name) { if (name !== 'hson:quad') remove.call(this, name); };
    if (kind === 'silent-style') Object.defineProperty(style.firstChild, 'nodeValue', { configurable:true, get() {return text.get.call(this);}, set(_value) {} });
    if (kind === 'carrier-removal') element.removeAttribute = function(name) { remove.call(this, name); if (!once && name === 'hson:quad') { once = true; throw Error('carrier removal fault'); } };
    if (kind === 'style') Object.defineProperty(style.firstChild, 'nodeValue', { configurable:true, get() {return text.get.call(this);}, set(value) { text.set.call(this,value); if (!once) { once=true; throw Error('style realization fault'); } } });
    try { rejects(f.run, 'injected fault must reject'); }
    finally { delete element.setAttribute; delete element.removeAttribute; delete style.firstChild.nodeValue; }
    unchanged(f, before, elements); equal(visual(f.doc), computed, 'rollback preserves usable styling');
    equal(f.selected.css.snapshot(), f.handoff.receivingCss.join("\n\n"), 'accepted CSS authority retained');
    f.correspondence.assertCurrent();
    f.handoff.assertCurrent(); const retry = f.run(); equal(visual(f.doc), computed, 'retry styles preserved'); retry.disposeAttachment(); f.frame.remove();
  });
  await check('two independent browser receivers keep separate anonymous identities and styles', async () => {
    const one = await page(html, libs), two = await page(html, libs);
    const first = one.run(), second = two.run();
    const ids = new Set(one.correspondence.associations.map(entry => entry.quid));
    for (const entry of two.correspondence.associations) assert(!ids.has(entry.quid), 'independent QUIDs');
    equal(visual(one.doc), visual(two.doc), 'independent equal styles');
    const oneAnonymous = one.doc.getElementById('anonymous-one'), twoAnonymous = two.doc.getElementById('anonymous-one');
    assert(oneAnonymous !== twoAnonymous && oneAnonymous.getAttribute('hson:quid') !== twoAnonymous.getAttribute('hson:quid'), 'separate anonymous subjects');
    first.disposeAttachment(); second.disposeAttachment(); one.frame.remove(); two.frame.remove();
  });
  await check('final-only styled Parts graft synchronously and recur after live edits', async () => {
    const f = await page(composed.html, composed.libs), sections = [...f.doc.querySelectorAll('section')];
    const visual = doc => [...doc.querySelectorAll('section'),doc.getElementById('unrelated')].map(element => {
      const css=doc.defaultView.getComputedStyle(element),label=doc.defaultView.getComputedStyle(element.querySelector('span'));
      return [css.borderTopWidth,label.color,label.paddingLeft];
    });
    const before = visual(f.doc), elements = [f.root, ...f.root.querySelectorAll('*')];
    equal(before, [...Array(3).fill(['3px','rgb(10, 20, 30)','7px']),['0px','rgb(0, 0, 0)','0px']], 'Part-owned CSS before graft');
    const buttons=doc=>[...doc.querySelectorAll('button')].map(button=>{const css=doc.defaultView.getComputedStyle(button);return [css.color,css.paddingLeft];});
    const buttonStyles=buttons(f.doc);equal(buttonStyles,[...Array(3).fill(['rgb(60, 70, 80)','11px']),['rgb(0, 0, 0)','6px']],'bare and nested selectors style nested Part descendants without leaking');
    rejects(() => f.map.parts.must('parts'), 'no source Part collection'); rejects(() => f.map.doc.must('layout'), 'no source layout Library');
    const continued = observePortableHandoff(f, visual);
    elements.forEach((element,index)=>assert([f.root,...f.root.querySelectorAll('*')][index]===element,'all original Elements retained'));
    const ids=new Set(f.correspondence.associations.map(entry=>entry.quid));assert(ids.size===3,'three distinct sparse receiving roots');
    f.correspondence.associations.forEach(entry=>{
      assert(!composed.sourceQuids.includes(entry.quid),'source QUID has no authority');
      assert(f.aggregate.documentOverlay(f.library).quidAtPath(entry.path)===entry.quid,'exact destination ownership');
      if(entry.disposition==='disposable') assert(!lookup(f.selected,entry.name),'disposable remains anonymous');
      else assert(lookup(f.selected,entry.name)?.quid===entry.quid,'receiving authored QUAD retained');
    });
    assert(!lookup(f.selected,'root')&&!lookup(f.selected,'label'),'Part-local names never promoted');
    assert(lookup(f.selected,'slot0')&&lookup(f.selected,'slot1')&&!lookup(f.selected,'caption'),'connector QUADs retained without local promotions');
    const rootPath=lookup(f.selected,'slot0').path,parentPath=rootPath.slice(0,-1),rootCss=f.selected.css.snapshot();
    f.selected.document.content.move({kind:'path',path:parentPath},rootPath.at(-1),2);
    assert(f.doc.querySelector('main').lastElementChild===sections[0],'root move retains the exact occurrence Element');
    assert(f.selected.css.snapshot()===rootCss,'root move retains ordinary scoped and implicit nested CSS');
    equal(visual(f.doc),before,'ordinary root/descendant CSS survives live root move');
    equal(buttons(f.doc),buttonStyles,'implicit nesting still reaches moved nested Part descendants');
    f.selected.document.content.move({kind:'path',path:parentPath},2,rootPath.at(-1));
    const rootEntry=f.correspondence.associations.find(entry=>entry.name==='slot0'),label=sections[0].querySelector('span'),labelId=label.getAttribute('hson:quid');
    f.selected.document.attrs.set({kind:'path',path:rootEntry.path},'title','Edited');
    assert(sections[0].getAttribute('title')==='Edited','live local attribute edit');
    f.selected.document.content.move({kind:'path',path:[...rootEntry.path,0]},0,1);
    assert(sections[0].children[1]===label,'live move retains original label Element');
    equal(visual(f.doc),before,'subject styling survives move');
    assert(label.getAttribute('hson:quid')===labelId,'move retains subject identity');
    f.selected.css.sel("section").setMany({ "@:slot0": { "--tone": "rgb(42, 43, 44) !important" } });
    assert(f.doc.defaultView.getComputedStyle(label).color==='rgb(42, 43, 44)','live CSS binding updates synchronously');
    assert(sections.slice(1).every(section=>f.doc.defaultView.getComputedStyle(section.querySelector('span')).color==='rgb(10, 20, 30)'),'editing one occurrence does not style sibling instances');
    rejects(()=>f.selected.document.content.remove({kind:'path',path:rootEntry.path.slice(0,-1)},rootEntry.path.at(-1)),'independent subject CSS retains strict retirement');
    const recut=f.map.cut({data:[],documents:['page'],html:'page'}),after=visual(f.doc),again=await page(recut.html,recut.libs);
    equal(visual(again.doc),after,'final-only portable restore first paint after edits');
    assert(again.correspondence.associations.every(entry=>!ids.has(entry.quid)),'recurring restoration issues fresh identities');
    const retained=[again.root,...again.root.querySelectorAll('*')],regraft=again.run();
    retained.forEach((element,index)=>assert([again.root,...again.root.querySelectorAll('*')][index]===element,'restored original Elements retained'));
    equal(visual(again.doc),after,'restored graft after edits preserves styling');
    equal(buttons(again.doc),buttonStyles,'nested Part descendant CSS survives restoration and graft');
    assert(!again.doc.querySelector('hson-part'),'exactly realized markup');
    assert(again.doc.querySelectorAll(marker).length === again.handoff.receivingCss.length, 'restored graft retains its ordered carriers');
    const userRule = again.selected.css.list().find(key => key.startsWith('nested:'));
    assert(userRule, 'independent authored rule survived restore');
    again.selected.css.drop(userRule);
    rejects(() => again.selected.q('slot0').delete(), 'flattened stylesheet contributions require explicit target cleanup');
    assert(again.doc.getElementById('instance0') && again.doc.getElementById('instance1'), 'flat retirement rejection preserves original elements');

    regraft.disposeAttachment();again.frame.remove();continued.disposeAttachment();f.frame.remove();
  });
  await check('native continuation admits and retires current scoped Parts without historical flat metadata', async () => {
    const map=hsonLiveMap.create({page:{document:'<html <head/> <body <section id="kept-one"/> <section id="kept-two"/>/>/>'}});
    const selected=map.doc.must('page'),frame=document.createElement('iframe');
    frame.srcdoc=selected.render();const loaded=new Promise(resolve=>frame.onload=resolve);document.body.append(frame);await loaded;
    const doc=frame.contentDocument,root=doc.documentElement,continued=hsonLiveTree.attach(selected, { adopt: root });
    const priorElements=[root,...root.querySelectorAll('*')],parent=[0,0,1,0];
    addParts(map,'runtimeParts',{x:{document:'<section hson:part id="runtime-part" <button id="runtime-button" "Runtime"/>/>',css:{'& button':{color:'rgb(90,91,92)'}}}});
    const runtimeConnector=hsonTransform.fromHson('<hson-part lib="runtimeParts" at="x"/>').toNode().$_content[0];
    const namespace=runtime_for_tree(continued.currentRoot()),foreignRuntimeId='23456789a';
    namespace.issuedQuids.add(foreignRuntimeId);
    const beforeInsertion=capture_semantic_state(owner(map)),beforeDom=root.outerHTML;
    allocator(owner(map).identityEpoch().owner,()=>foreignRuntimeId);
    try { rejects(()=>selected.document.content.insert({kind:'path',path:parent},2,runtimeConnector),'runtime namespace exhaustion rejects before canonical publication'); }
    finally { allocator(owner(map).identityEpoch().owner,undefined); }
    equal(capture_semantic_state(owner(map)),beforeInsertion,'runtime collision leaves canonical graph CSS and identity unchanged');
    assert(root.outerHTML===beforeDom&&continued.realization.status==='active','runtime collision leaves retained DOM and Mirror active');
    selected.document.content.insert({kind:'path',path:parent},2,runtimeConnector);
    const runtimeRoot=doc.getElementById('runtime-part');
    assert(runtimeRoot,`runtime reflection: ${continued.realization.status}: ${continued.realization.failure?.message}; cause ${continued.realization.failure?.cause?.message}; canonical ${JSON.stringify(selected.root())}`);
    const runtimeId=runtimeRoot.getAttribute('hson:quid');
    assert(runtimeId&&doc.defaultView.getComputedStyle(doc.getElementById('runtime-button')).color==='rgb(90, 91, 92)','runtime connector admission and CSS realization are synchronous');
    assert(!doc.querySelector('hson-part')&&!JSON.stringify(selected.root()).includes('hson-part'),'runtime connector never publishes unresolved markup');
    priorElements.forEach(element=>assert(element.isConnected&&root.contains(element),'runtime admission retains existing Elements'));
    selected.document.content.remove({kind:'path',path:parent},2);
    assert(!doc.getElementById('runtime-part')&&!selected.css.snapshot().includes(runtimeId),'runtime occurrence and owned CSS retire together');
    assert(continued.realization.status==='active'&&doc.querySelectorAll('section').length===2,'runtime removal preserves native continuation');
    continued.disposeAttachment();frame.remove();
  });
  await check('ordinary carrier-free SSR uses the unchanged exact continuation path', async () => {
    const receiver = restore(structuredClone(libs)), selected = receiver.map.doc.must('page'); selected.css.clearAll();
    const frame = document.createElement('iframe'); frame.srcdoc = selected.render(); const loaded = new Promise(resolve => frame.onload = resolve); document.body.append(frame); await loaded;
    const root = frame.contentDocument.documentElement;
    const continued = hsonLiveTree.attach(selected, { adopt: root }); assert(continued.dom.el() === root, 'ordinary root retained'); continued.disposeAttachment(); frame.remove();
  });
  await check('continued CSS carriers install and retire through supported direct and staged operations', async () => {
    const read = (doc, element) => { const css = doc.defaultView.getComputedStyle(element); return [css.color, css.paddingLeft]; };
    for (const staged of [false, true]) {
      const map = hsonLiveMap.create({ parts: { parts: {
        x: { document:'<button hson:part id="live"/>', css:{color:'rgb(10,20,30)',paddingLeft:'13px'} },
      } }, page: { document:'<html <head/> <body <button id="live"/> <button id="outside"/>/>/>' } });
      const selected = map.doc.must('page'), frame = document.createElement('iframe');
      frame.srcdoc = selected.render(); const loaded = new Promise(resolve => frame.onload = resolve);
      document.body.append(frame); await loaded;
      const doc = frame.contentDocument, root = doc.documentElement, outside = doc.getElementById('outside');
      const continued = hsonLiveTree.attach(selected, { adopt: root });
      const parent = {kind:'path',path:[0,0,1,0]};
      const replace = () => {
        const replacement = hsonTransform.fromHson('<hson-part lib="parts" at="x"/>').toNode().$_content[0];
        return staged ? map.batch(draft => draft.doc.must('page').graph({domain:'graph',op:'replace-content',target:parent,index:0,replacement}))
          : selected.document.content.replace(parent,0,replacement);
      };
      let publications = 0; const off = map.commits.observe(() => publications++);
      assert(!doc.querySelector(marker) && !doc.querySelector('[hson\\:quid]'), 'continued document starts without CSS carriers');
      if (staged) {
        const before = map.capture(), native = doc.getElementById('live'), markup = root.outerHTML;
        const ledger = owner(map).identityEpoch().issued();
        rejects(() => map.batch(draft => {
          const page = draft.doc.must('page');
          page.graph({domain:'graph',op:'replace-content',target:parent,index:0,
            replacement:hsonTransform.fromHson('<hson-part lib="parts" at="x"/>').toNode().$_content[0]});
          page.graph({domain:'graph',op:'remove-content',target:parent,index:999});
        }), 'later invalid batch operation rejects prepared Part CSS');
        equal(map.capture(),before,'rejected batch preserves canonical graph and CSS');
        assert(map.rev === 0 && publications === 0 && owner(map).identityEpoch().issued() === ledger,
          'rejected batch publishes no revision or issued identities');
        assert(root.outerHTML === markup && doc.getElementById('live') === native && !doc.querySelector(marker),
          'rejected batch installs no native carrier or stylesheet');
      }
      const head = doc.head, insert = head.insertBefore; let synchronous;
      head.insertBefore = function(element,before) {
        const result = insert.call(this,element,before), button = doc.getElementById('live');
        if (element.matches?.(marker)) synchronous = { carrier:button?.getAttribute('hson:quid'), style:button && read(doc,button) };
        return result;
      };
      let accepted;
      try { accepted = replace(); } finally { delete head.insertBefore; }
      const button = doc.getElementById('live'), quid = button.getAttribute('hson:quid');
      assert(accepted.changed && map.rev === 1 && publications === 1 && continued.realization.status === 'active', 'one accepted graph/CSS revision');
      assert(quid && synchronous?.carrier === quid, 'carrier exists synchronously when managed style is placed');
      equal(synchronous.style,['rgb(10, 20, 30)','13px'],'synchronous first managed CSS paint');
      const anchor = button.getAttribute(DOCUMENT_CSS_ANCHOR);
      assert(anchor, 'stylesheet subject receives an active native anchor');
      const nativeSelector = `[${DOCUMENT_CSS_ANCHOR.replace(':', '\\:')}="${anchor}"]`;
      const expectedStyles = render_portable_document_stylesheet_carriers(document_css_state_internal(selected), subject => {
        assert(subject.space === 'runtime' && subject.name === quid, 'canonical stylesheet retains the exact subject');
        return nativeSelector;
      });
      equal([...doc.querySelectorAll(marker)].map(style => style.textContent), expectedStyles,
        'managed stylesheet uses the active native anchor for its canonical subject');
      assert(doc.getElementById('outside') === outside && outside.getAttribute('hson:quid') === null, 'unrelated native sibling stays carrier-free');
      equal(read(doc,outside),['rgb(0, 0, 0)','6px'],'unrelated sibling CSS remains unchanged');
      const moved = staged ? map.batch(draft => draft.doc.must('page').graph({domain:'graph',op:'move-content',target:parent,from:0,to:1}))
        : selected.document.content.move(parent,0,1);
      assert(moved.changed && doc.body.lastElementChild === button && button.getAttribute('hson:quid') === quid, 'move retains exact Element and carrier');
      equal(read(doc,button),['rgb(10, 20, 30)','13px'],'CSS follows moved root');
      // Scoped CSS changes use the coordinated transaction path; the direct
      // flat stylesheet publisher requires the legacy snapshot contract.
      map.batch(draft => draft.doc.must('page').css({
        domain: 'css', kind: 'replace',
        stylesheet: structured_css_fixture(ruleFixture(cssSubject(quid), { color: 'rgb(40,50,60)' })),
      }));
      assert(button.getAttribute('hson:quid') === quid, 'independent subject CSS retains carrier');
      map.batch(draft => draft.doc.must('page').css.stylesheet('body{margin:0}'));
      assert(button.getAttribute('hson:quid') === quid && button.getAttribute(DOCUMENT_CSS_ANCHOR) === null, 'last CSS demand removes the anchor without retiring the surviving occurrence identity');
      equal(read(doc,button),['rgb(0, 0, 0)','6px'],'teardown restores native default styles');
      map.batch(draft => draft.doc.must('page').css.clearAll()); assert(!doc.querySelector(marker),'empty managed CSS removes style');
      // Reintroduce demand at index zero, then remove the new Part through the
      // same supported operation family. No public replacement lineage exists.
      selected.document.content.move(parent,1,0);
      replace();
      const fresh = doc.getElementById('live'), freshQuid = fresh.getAttribute('hson:quid');
      assert(freshQuid && doc.querySelector(marker), 'later Part installs a fresh carrier');
      if (staged) map.batch(draft => draft.doc.must('page').graph({domain:'graph',op:'remove-content',target:parent,index:0}));
      else selected.document.content.remove(parent,0);
      assert(!fresh.isConnected && !doc.querySelector(marker) && !selected.css.snapshot().includes(freshQuid), 'removal retires owned CSS and its native carrier');
      assert(continued.realization.status === 'active', 'supported mutations preserve active continuation');
      off(); continued.disposeAttachment(); frame.remove();
    }
  });
  return { passed };
};

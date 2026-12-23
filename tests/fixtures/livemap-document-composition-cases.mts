
import { capture_semantic_state } from "../helpers/semantic-state.mts";
import { normalize_document_root } from "../../src/api/livemap/livemap.document.ts";
import { body_root, complete_html } from "../helpers/document-library.mts";
import { complete_document_cases } from "./complete-document-cases.mts";
import { assert_unchanged_library_root } from "../helpers/unchanged-library-root.mts";
import assert from "node:assert/strict";
import { realize_document } from "../../src/internal/document-cut.ts";
import { Hson, hsonLiveMap, hsonTransform } from "../../src/index.ts";
import { install_libraries_snapshot } from "../../src/api/livemap/index.ts";
import { read_livemap_part_internal as readPart, compose_livemap_document_internal as compose } from "../../src/api/livemap/livemap.libraries.ts";
import { prepare_hosted_livemap_library_add_internal as hostedAdd } from "../../src/api/livemap/livemap.authored-libraries.ts";
const collection = <const T extends Record<string, unknown>>(parts: T) => ({ parts });
import { internal_livemap_aggregate_authority as owner } from "../../src/api/livemap/livemap.internal.ts";
import { lookup_document_quad_internal as lookup } from "../../src/api/livemap/livemap.document.quad.ts";
import { parse_authored_document_library } from "../../src/api/livemap/livemap.document.quad-authoring.ts";
import { expand_document_composition, document_composition_options, type DocumentCompositionOptions } from "../../src/api/livemap/livemap.document.composition.ts";
import { set_livemap_quid_candidate_source_for_tests as allocator } from "../../src/api/livemap/livemap.quid-allocation.ts";
import { validate_document_path } from "../../src/api/livemap/livemap.document.path.ts";
import { ROOT_TAG, ELEM_TAG, STR_TAG, VAL_TAG } from "../../src/core/constants.ts";
import { is_Node } from "../../src/core/node-guards.ts";
import { mint_hson_node_quid } from "../../src/core/hson-node-quid.ts";
import { overwrite_hson_node } from "../../src/api/livemap/livemap.editor.ts";
import { parse_hson_exact_runtime } from "../../src/internal/exact-runtime-hson-codec.ts";
import { livemap_document_identity_effects_for, type LiveMapDocumentIdentityEffect } from "../../src/api/livemap/livemap.document.identity.ts";
import type { HsonNode } from "../../src/core/types.ts";
import type { LiveMap, LiveMapDocumentLibrary, LiveMapGraphOp } from "../../src/types/livemap.types.ts";
import { styled_composition_cases } from "./livemap-styled-composition-cases.mts";
import { part_iteration_cases } from "./part-iteration-cases.mts";
import { document_css_subject_identities } from "../../src/internal/css/css-identity-translation.ts";
import { encode_portable_document_stylesheet } from "../../src/internal/css/portable-document-stylesheet.ts";
import { enumerate_livemap_issued_quids } from "../../src/api/livemap/livemap.identity-epoch.ts";

export const part = (document: string, css?: string) => ({ document, ...(css === undefined ? {} : { stylesheet: css }) });
export const doc = (map: LiveMap, name = "page"): LiveMapDocumentLibrary => {
  const selected = map.doc.must(name); if (selected.mode !== "document") throw Error("document"); return selected;
};
export const element = (source: string): HsonNode => {
  const first = hsonTransform.fromHson(source).toNode().$_content[0]; if (!is_Node(first)) throw Error("element"); return first;
};
export function atomic(map: LiveMap, run: () => unknown, reason?: RegExp | Readonly<{ code: string }>) {
  const aggregate = owner(map), capture = () => aggregate.libraries().some(id => aggregate.documentScopes(id) !== undefined)
    ? capture_semantic_state(aggregate) : map.capture();
  const before = capture(), ledger = aggregate.identityEpoch().issued();
  const registry = aggregate.hostedRegistry(), epoch = aggregate.identityEpoch(), position = aggregate.hostedPosition();
  const ids = aggregate.libraries(), roots = ids.map(id => aggregate.root(id));
  const overlays = ids.map((id,index) => registry.libraries[index]?.mode === "document" ? aggregate.documentOverlay(id) : aggregate.projectedOverlay(id));
  let events = 0, positions = 0;
  const off = map.commits.observe(() => events++), stop = aggregate.observeAuthorityPosition(() => positions++);
  try { if (reason) assert.throws(run, reason); else assert.throws(run); } finally { off(); stop(); }
  assert.deepEqual(capture(), before); assert.equal(aggregate.identityEpoch().issued(), ledger);
  assert.equal(aggregate.hostedRegistry(), registry); assert.equal(aggregate.identityEpoch(), epoch); assert.deepEqual(aggregate.hostedPosition(), position);
  ids.forEach((id,index) => {
    assert_unchanged_library_root(aggregate, id, roots[index]);
    assert.equal(registry.libraries[index]?.mode === "document" ? aggregate.documentOverlay(id) : aggregate.projectedOverlay(id), overlays[index]);
  });
  assert.equal(events, 0); assert.equal(positions, 0);
}
function leaves(root: HsonNode): readonly unknown[] {
  return root.$_tag === STR_TAG || root.$_tag === VAL_TAG ? root.$_content : root.$_content.flatMap(child => is_Node(child) ? leaves(child) : [child]);
}
export function document_composition_cases(check: (name: string, run: () => void) => void) {
  complete_document_cases(check);
  part_iteration_cases(check);
  check("qualified selectors normalize through nested Parts, for/per scopes and atomic admission", () => {
    const payload = Hson.data.from({ groups: { first: [{ kind: "title", text: "One" }, { kind: "title", text: "Two" }] }, "a/b": "ordinary key" });
    const definitions = { parts: {
      title: { ...part('<hson:part:h2 @:title data:block="%{block}" "^{block.text}"/>'), css: { color: "red" } },
      list: part('<hson:part:section @:list data:model="%{model}" <div per:key:blocks="^{model.groups}" <hson-part for:block="^{blocks}" lib:at=components/^{block.kind} :block:data=^{block}/>/>/>'),
      outer: part('<hson:part:main data:model="%{model}" <hson-part lib:at=components/list :model:data=^{model}/> <hson-part lib:at=list :model:data=^{model}/>/>'),
    } };
    const map = hsonLiveMap.create({ components: definitions,
      page: { document: Hson.document`<hson-part lib:at=components/outer :model:data={${(payload).toHson()}}/>` },
      legacy: { document: Hson.document`<hson-part lib=components lib:at=outer :model:data={${(payload).toHson()}}/>` },
    });
    assert.equal(doc(map).hson(), doc(map, "legacy").hson());
    assert.deepEqual(leaves(doc(map).root()), ["One", "Two", "One", "Two"]);
    const css = (name: string) => doc(map, name).css.snapshot().replace(/quid="[^"]+"/g, 'quid="local"');
    assert.equal(css("page"), css("legacy"));
    const aggregate = owner(map), ids = aggregate.libraries();
    const qualifiedState = aggregate.scopedDocumentState(ids[1]!);
    const legacyState = aggregate.scopedDocumentState(ids[2]!);
    assert.deepEqual(qualifiedState.scopes.occurrences, legacyState.scopes.occurrences);
    assert.deepEqual(qualifiedState.scopes.subjects.map(({ path, disposition }) => ({ path, disposition })),
      legacyState.scopes.subjects.map(({ path, disposition }) => ({ path, disposition })));
    assert.equal(aggregate.documentOverlay(ids[1]!).size, aggregate.documentOverlay(ids[2]!).size);
    for (const selector of ["/title", "components/", "components//title", "components/title/extra", "/", "//", "absent/title", "components/absent"]) {
      atomic(map, () => map.admit({ bad: { document: `<hson-part lib:at=${selector}/>` } }));
    }
    for (const body of ['<hson-part lib:at=title/>', '<hson-part/>', '<hson-part lib=components/>',
      '<hson-part lib=components lib:at=components/title/>', '<hson-part lib=other lib:at=components/title/>',
      '<hson-part lib=components/invalid lib:at=title/>',
      '<hson-part lib:at=components/title :extra:str="x"/>', '<hson-part lib:at=components/title :block:str="x"/>']) {
      atomic(map, () => map.admit({ bad: { document: body } }));
    }
    for (const kind of ["title/extra", "", "missing"]) {
      const invalid = Hson.data.from({ groups: { first: [{ kind: "title", text: "valid" }, { kind, text: "invalid" }] } });
      atomic(map, () => map.admit({ bad: { document: Hson.document`<hson-part lib:at=components/list :model:data={${(invalid).toHson()}}/>` } }));
    }
    map.admit({ cross: { parts: { host: part('<hson:part:aside data:d="%{block}" <hson-part lib:at=components/title :block:data=^{d}/>/>') } },
      crossed: { document: Hson.document`<hson-part lib:at=cross/host :block:data={${(Hson.data.from({ text: "Cross" })).toHson()}}/>` } });
    assert.deepEqual(leaves(doc(map, "crossed").root()), ["Cross"]);
    for (const [name, at] of [["embedded", "components/^{d.kind}"], ["whole", "^{d.selector}"]]) {
      const dynamicMap = hsonLiveMap.create({ components: definitions, dynamic: { parts: { host: part(`<hson:part:aside data:d="%{block}" <hson-part lib:at=${at} :block:data=^{d}/>/>`) } },
        dynamicPage: { document: Hson.document`<hson-part lib:at=dynamic/host :block:data={${(Hson.data.from({ kind: "title", selector: "components/title", text: "Dynamic" })).toHson()}}/>` } });
      assert.deepEqual(leaves(doc(dynamicMap, "dynamicPage").root()), ["Dynamic"], name);
    }
    const optional = { parts: { x: part('<hson:part:p part:optional data:d="%{payload}" "^{d.title}"/>') } };
    atomic(map, () => map.admit({ optional, absent: { document: '<hson-part lib:at=optional/x :payload:data={<>}/>' } }), /exactly one/);

    assert.equal((Hson.data.from({ "a/b": "valid" })).toHson(), (Hson.data.parse`<'a/b' "valid">`).toHson());
  });

  check("caret local references replace hash execution while ordinary Documents keep literal spellings", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      x: part(Hson.document`<hson:part:main @:root data:block="%{payload}" doc:control="%{control}" title="^{block.content}" "^{block.items.0}:%{label}" <hson-part ^{control}/>/>`),
    } }, page: { document: '<main/>' } });
    map.admit({ result: { document: '<hson-part lib=parts lib:at=x :payload:data={<content false items «0»>} :control:doc="<b \\"Control\\"/>" :label:str="incoming"/>' } });
    assert.equal(doc(map, 'result').render(), complete_html('<main title="false">0:incoming<b>Control</b></main>'));
    for (const body of [
      '<hson:part:p data:d="%{payload}" <hson-part lib:at=#{d.kind}/>/>',
      '<hson:part:p data:d="%{payload}" <hson-part lib:at=x :payload:data="#{d}"/>/>',
      '<hson:part:p doc:d="%{payload}" <hson-part lib:at=x :payload:doc="#{d}"/>/>',
      '<hson:part:ul data:d="%{payload}" <li for:item="#{d}" "^{item}"/>/>',
      '<hson:part:dl data:d="%{payload}" <dd per:key:value="#{d}" "^{key}"/>/>',
      '<hson:part:main doc:d="%{payload}" <hson-part #{d}/>/>',
    ]) atomic(map, () => map.admit({ invalid: { parts: { x: part(body) } },
      invocation: { document: '<hson-part lib=invalid lib:at=x/>' } }), /Local Part references use \^\{/);
    const oldTagged = Hson.document`<hson:part:p data:d="%{payload}" title="#{d.title}" data-live="^{d.title}" "#{d.title}"/>`;
    map.admit({ quoted: { parts: { x: part(oldTagged) } },
      quotedResult: { document: '<hson-part lib:at=quoted/x :payload:data={<title "not substituted">}/>' } });
    assert.equal(doc(map, 'quotedResult').render(), complete_html('<p data-live="not substituted" title="#{d.title}">#{d.title}</p>'));
    assert.match(Hson.part`<hson:part:p part:optional data:d="%{payload}" "#{d.missing}"/>`.document, /#\{d.missing\}/);
    const raw: HsonNode = { $_tag: 'hson-part', $_attrs: { '#{control}': '#{control}' }, $_content: [] };
    assert.throws(() => Hson.document.fromNode(raw), /Local Part references use \^\{/);
    const literal = '<p title="#{literal} ^{literal} %{literal}" "#{literal} ^{literal} %{literal}"/>';
    map.admit({ literal: { document: literal } });
    assert.equal(doc(map, 'literal').render(), complete_html('<p title="#{literal} ^{literal} %{literal}">#{literal} ^{literal} %{literal}</p>'));
    assert.equal(Hson.document`<p "#{literal} ^{literal}"/>`, '<p "#{literal} ^{literal}"/>');
    // A hash opener inside a quoted selector is a property name, not old syntax.
    map.admit({ keys: { parts: { x: part('<hson:part:p data:d="%{payload}" ' + JSON.stringify('^{d."#{key}"}') + '/>') } },
      keyed: { document: '<hson-part lib=keys lib:at=x :payload:data={<\'#{key}\' 7>}/>' } });
    assert.equal(doc(map, 'keyed').render(), complete_html('<p>7</p>'));
  });
  check("Part declaration: mandatory head, retained source, deferred write and canonical removal", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:button @:root "%{label}"/>', ':scope{color:red}') } },
      page: { document: '<main/>' } });
    const definition = map.parts.parts.x.snap()!;
    assert.match(definition.document, /hson:part/);
    const before = capture_semantic_state(owner(map)), issued = owner(map).identityEpoch().issued();
    const connector = map.parts.parts.x.write({ label: 'Save' });
    assert.equal(connector, Hson.document`<hson-part lib:at=parts/x :label:str="Save"/>`);
    assert.deepEqual(capture_semantic_state(owner(map)), before);
    assert.equal(owner(map).identityEpoch().issued(), issued);
    assert.deepEqual(map.parts.parts.x.snap(), definition);
    map.admit({ final: { document: Hson.document`<html <head/> <body ${connector}/>/>` } });
    const final = doc(map, 'final'), canonical = Hson.document.fromNode(final.root());
    assert.doesNotMatch(JSON.stringify(final.root()), /hson:part/);
    assert.doesNotMatch(final.render(), /hson:part/);
    const transform = hsonTransform.fromHson(canonical);
    for (const output of [canonical, transform.toJson().serialize(),
      hsonTransform.fromBinary(transform.toBinary().serialize()).toHson().serialize()]) assert.doesNotMatch(output, /hson:part/);
    assert.match(map.parts.parts.x.snap()!.document, /hson:part/);
    for (const document of ['<p/>', '<p part:optional/>', '<p part:optional <hson:part:b/>/>',
      '<p hson:part=""/>', '<p hson:part="true"/>', '<p hson:part="hson:part"/>', '<p hson:part=hson:part/>',
      '<p hson:part=/>', '<p HSON:PART/>', '<hson:part:p <b HSON:PART/>/>', '<hson:part:p hson:part/>', '<hson:part:p <hson:part:b/>/>',
      '<hson:part:p <hson:part:hson-part lib:at=x/>/>']) {
      atomic(map, () => map.admit({ invalid: { parts: { unused: { document } } } }));
      atomic(map, () => map.parts.parts.x.replace({ document }));
    }
    // Omission cannot hide invalid definitions, including an uninvoked sibling.
    atomic(map, () => map.admit({ invalid: { parts: {
      omitted: part('<hson:part:p part:optional/>'), unused: { document: '<p/>' },
    } }, omitted: { document: '<hson-part lib=invalid lib:at=omitted/>' } }), /hson:part/);
    for (const document of ['<hson:part:p/>', '<p HSON:PART/>', '<p Hson:part="x"/>', '<main <hson:part:p/>/>', '<hson:part:hson-part lib=parts lib:at=x :label:str="x"/>']) {
      atomic(map, () => map.admit({ invalid: { document } }), /hson:part|Part definition root/);
    }
    atomic(map, () => doc(map).document.flags.set({ kind: 'path', path: [0,0,1,0,0] }, 'hson:part'), /construction|reserved|metadata/);
    atomic(map, () => map.admit({ invalid: { document: hsonTransform.fromHson('<hson:part:p/>').toNode() } }), /construction|hson:part/);
    const uppercase: HsonNode = { $_tag: ROOT_TAG, $_content: [{ $_tag: 'p', $_attrs: { 'HSON:PART': 'HSON:PART' }, $_content: [] }] };
    atomic(map, () => map.admit({ invalid: { document: uppercase } }), /reserved/);
    assert.throws(() => Hson.document`<p hson:part="hson:part"/>`, /hson:part/);
  });
  check("Part interfaces: prefix-free authoring, explicit transports, namespaces and canonical closure", () => {
    const map = hsonLiveMap.create({ components: { parts: {
      button: part('<hson:part:button @:root "%{label}"/>', ':scope{color:red}'),
      page: part('<hson:part:main data:model="%{model}" doc:control="%{control}" data:other="%{other}" title="%{title}" <h1 "^{model.title}:^{other.0}"/><hson-part @:slot ^{control}/>/>' ),
    } } });
    const control = map.parts.components.button.write({ label: 'Save %{title} ^{model.title}' });
    atomic(map, () => map.parts.components.button.replace(part('<hson:part:button @:root "%{label}"/>', ':scope{color:blue}')), /Immutable Part/);
    const model = Hson.data.from({ title: 'Dashboard' }), other = Hson.data.from([false]);
    const source = map.parts.components.page.write({ model, other, control, title: 'Page' });
    assert.equal(source, `<hson-part lib:at=components/page :model:data={${model.toHson()}} :other:data={${other.toHson()}} :control:doc=${JSON.stringify(control)} :title:str="Page"/>`);
    map.admit({ page: { document: source } });
    assert.ok(leaves(doc(map).root()).includes('Dashboard:false'));
    assert.ok(leaves(doc(map).root()).includes('Save %{title} ^{model.title}'));
    assert.match(doc(map).css.snapshot(), /color:red/);
    const state = owner(map).scopedDocumentState(owner(map).libraries()[1]!);
    assert.equal(state.scopes.occurrences.length, 2);
    const canonical = Hson.document.fromNode(doc(map).root());
    const transform = hsonTransform.fromHson(canonical);
    assert.equal(Hson.document.fromNode(hsonTransform.fromJson(transform.toJson().value()).toNode()), canonical);
    assert.equal(Hson.document.fromNode(hsonTransform.fromBinary(transform.toBinary().serialize()).toNode()), canonical);
    assert.doesNotMatch(canonical, /hson-part|:data|:doc/);
    for (const args of [{ 'model:data': model }, { control: false }, { unknown: 'x' }]) assert.throws(() => Reflect.apply(map.parts.components.page.write, undefined, [args]));
    const captured = source;
    atomic(map, () => map.parts.components.page.replace(part('<hson:part:main "%{control}"/>')), /Immutable Part/);
    map.admit({ repeated: { document: captured } });
    assert.deepEqual(leaves(doc(map, "repeated").root()), leaves(doc(map).root()));
  });

  check("Part Document structure: ordinary source isolation, independent QUAD scopes and repeated invocation", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      pair: part('<hson:part:main doc:control="%{control}" <hson-part ^{control}/><hson-part ^{control}/>/>' ),
      leaf: part('<hson:part:b @:root "%{text}"/>', ':scope{color:blue}'),
      forward: part('<hson:part:section doc:control="%{control}" <hson-part lib:at=pair :control:doc=^{control}/>/>' ),
    } } });
    const ordinary = Hson.document`<article @:root <b @:label "%{literal}:#{literal}"/>/>`;
    map.admit({ page: { document: map.parts.parts.pair.write({ control: ordinary }) } });
    assert.deepEqual(leaves(doc(map).root()), ['%{literal}:#{literal}', '%{literal}:#{literal}']);
    assert.equal(owner(map).scopedDocumentState(owner(map).libraries()[1]!).scopes.occurrences.length, 3);
    const child = map.parts.parts.leaf.write({ text: 'Child' });
    map.admit({ nested: { document: map.parts.parts.forward.write({ control: child }) } });
    const scopes = owner(map).scopedDocumentState(owner(map).libraries()[2]!).scopes.occurrences;
    assert.equal(scopes.length, 4); assert.equal(new Set(scopes.map(occurrence => JSON.stringify(occurrence.root))).size, 4);
    assert.equal((doc(map, 'nested').css.snapshot().match(/color:blue/g) ?? []).length, 2);
    const aliased = Hson.document`<hson-part @:alias lib=parts lib:at=leaf :text:str="Alias"/>`;
    map.admit({ aliases: { document: map.parts.parts.pair.write({ control: aliased }) } });
    assert.equal(owner(map).scopedDocumentState(owner(map).libraries()[3]!).scopes.occurrences.filter(occurrence => occurrence.bindings.some(binding => binding.name === 'alias')).length, 2);
  });

  check("Part Document structure: strict admission, required bindings and atomic recovery", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:main doc:control="%{control}" <hson-part part:optional ^{control}/>/>' ) } } });
    const before = capture_semantic_state(owner(map)), issued = owner(map).identityEpoch().issued();
    for (const control of ['', '"text"', '<b/><i/>', '<broken', '<b @000000001/>', '<b @:same <i @:same/>/>', '<hson-part ^{outside}/>', '<hson-part lib=parts lib:at=missing/>', '<hson-part lib:at=x/>', '<b part:optional/>']) {
      const source = map.parts.parts.x.write({ control });
      atomic(map, () => map.admit({ bad: { document: source } }));
    }
    atomic(map, () => map.admit({ bad: { document: map.parts.parts.x.write() } }), /missing Document input/);
    assert.deepEqual(capture_semantic_state(owner(map)), before); assert.equal(owner(map).identityEpoch().issued(), issued);
    map.admit({ page: { document: map.parts.parts.x.write({ control: '<b "Recovered"/>' }) } });
    assert.equal(doc(map).render(), complete_html('<main><b>Recovered</b></main>'));
    for (const template of ['<hson:part:main <hson-part ^{control}/>/>' , '<hson:part:main data:c="%{payload}" <hson-part ^{c}/>/>' , '<hson:part:main doc:c="%{payload}" "^{c.title}"/>', '<hson:part:main data:d="%{payload}" "%{d.title}"/>', '<hson:part:main doc:c="%{payload}" data:c="%{other}" <hson-part ^{c}/>/>' ]) {
      atomic(map, () => map.admit({ invalid: { parts: { x: part(template) } }, bad: { document: '<hson-part lib=invalid lib:at=x :payload:doc="<b/>" :other:data="null"/>' } }));
    }
    for (const source of ['<b ^{x}/>', '<hson-part ^{x} lib=p lib:at=x/>', '<hson-part ^{x} :title:str="x"/>', '<hson-part ^{x} ^{y}/>', '<hson-part ^{x} "text"/>', '<hson-part ^{x.path}/>']) assert.throws(() => Reflect.apply(Hson.document.fromHson, undefined, [source]));
    atomic(map, () => map.admit({ bad: { document: '<hson-part part:structure="^{control}"/>' } }));
    const raw: HsonNode = { $_tag: 'hson-part', $_attrs: { '^{control}': '^{control}' }, $_content: [] };
    assert.equal(Hson.document.fromNode(raw), '<hson-part ^{control}/>');
    for (const invalid of [
      { ...raw, $_tag: 'b' }, { ...raw, $_attrs: { '^{control}': true } },
      { ...raw, $_attrs: { '^{control}': '^{control}', lib: 'parts', at: 'x' } },
      { ...raw, $_attrs: { '^{control.path}': '^{control.path}' } },
      { ...raw, $_content: [element('<b/>')] },
      { ...raw, $_attrs: { '^{control}': '^{control}', '^{other}': '^{other}' } },
    ]) assert.throws(() => Hson.document.fromNode(invalid));

  });

  check("Part Document structure: optional zero output retires anchors and CSS without dummy occurrences", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      outer: part('<hson:part:main doc:c="%{control}" <hson-part @:slot ^{c}/>/>' , '[hson\\:quad="slot"]{color:red}'),
      empty: part('<hson:part:b part:optional data:d="%{payload}" "^{d.missing}"/>', ':scope{color:blue}'),
    } } });
    const control = map.parts.parts.empty.write({ payload: Hson.data.from({}) });
    map.admit({ page: { document: map.parts.parts.outer.write({ control }) } });
    assert.deepEqual(leaves(doc(map).root()), []);
    assert.equal(owner(map).scopedDocumentState(owner(map).libraries()[1]!).scopes.occurrences.length, 1);
    assert.doesNotMatch(doc(map).css.snapshot(), /color:blue/);
  });

  check("Part Document structure: scoped replacements preserve lifecycle and late failure is atomic", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:section doc:c="%{control}" <hson-part ^{c}/>/>' ), leaf: part('<hson:part:b @:root "Live"/>', ':scope{color:red}') } }, page: { document: '<main <i/>/>' } });
    const source = map.parts.parts.x.write({ control: map.parts.parts.leaf.write() });
    doc(map).document.content.replace({ kind: 'path', path: [0,0,1,0,0, 0] }, 0, element(source));
    assert.ok(leaves(doc(map).root()).includes('Live')); assert.match(doc(map).css.snapshot(), /color:red/);
    atomic(map, () => map.batch(draft => {
      draft.doc.must('page').content.insert({kind:'path',path:[0,0,1,0,0,0]}, 1, element(source));
      draft.doc.must('page').content.insert({kind:'path',path:[0,0,1,0,0,0]}, 2, element(map.parts.parts.x.write({control:'<broken'})));
    }));
    doc(map).document.content.replace({ kind: 'path', path: [0,0,1,0,0, 0] }, 0, element('<i/>'));
    assert.equal(doc(map).css.snapshot(), '');
  });

  check("Part Document structure: shared budgets, active selections and alias collisions remain strict", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      pair: part('<hson:part:main doc:c="%{control}" <hson-part ^{c}/><hson-part ^{c}/>/>' ),
      loop: part('<hson:part:main doc:c="%{control}" <hson-part ^{c}/>/>' ),
      collision: part('<hson:part:b @:root <i @:alias/>/>' ),
    } } });
    const control = '<article "' + 'x'.repeat(300) + '"/>';
    const authored = parse_authored_document_library(map.parts.parts.pair.write({ control }));
    const expand = (options: DocumentCompositionOptions) => expand_document_composition('shell', () => ({root: authored.root}),
      document_composition_options(options), (lib, at) => readPart(map, lib, at));
    assert.equal(leaves(expand({}).root).length, 2);
    assert.throws(() => expand({maxCharacters: control.length * 2}), /character limit/);
    assert.throws(() => expand({maxDepth: 2}), /depth limit/);
    assert.throws(() => expand({maxNodes: 5}), /node limit/);
    const recursive = Hson.document`<hson-part lib=parts lib:at=loop :control:doc="<b/>"/>`;
    atomic(map, () => map.admit({bad:{document:map.parts.parts.loop.write({control:recursive})}}), /Recursive/);
    const collision = Hson.document`<hson-part @:alias lib=parts lib:at=collision/>`;
    atomic(map, () => map.admit({bad:{document:map.parts.parts.pair.write({control:collision})}}), /Conflicting structural root QUAD/);
  });

  check("optional connector argument checks follow the existing configured Part selection", () => {
    for (const flag of ['', 'part:optional']) {
      const map = hsonLiveMap.create({ parts: { parts: {
        outer: part(`<hson:part:section data:d="%{payload}" <hson-part @:slot ${flag} lib:at=unselected :label:str="^{d.label}"/>/>`),
        chosen: part('<hson:part:b "%{label}"/>'),
      } } });
      const source = parse_authored_document_library('<hson-part @:entry lib=parts lib:at=outer :payload:data={<label 0>}/>');
      const result = expand_document_composition('test', () => ({ root: source.root, quads: source.declarations }),
        document_composition_options({ configuration: { at: { entry: { at: { slot: { use: { at: 'chosen' } } } } } } }), (lib, at) => readPart(map, lib, at));
      assert.deepEqual(leaves(result.root), ['0']);
    }
  });

  check("optional omission preserves cardinality, resource budgets and canonical metadata fences", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      empty: part('<hson:part:section part:optional ' + '<b/>'.repeat(20) + '/>'),
      deep: part('<hson:part:section part:optional <a <b <i/>/>/>/>'),
    } }, page: { document: '<main/>' } });
    const source = parse_authored_document_library('<hson-part lib=parts lib:at=empty/>');
    for (const limits of [{ maxNodes: 5 }, { maxCharacters: 20 }]) assert.throws(() => expand_document_composition('test', () => ({ root: source.root }), document_composition_options(limits), (lib, at) => readPart(map, lib, at)), /limit/);
    const deep = parse_authored_document_library('<hson-part lib=parts lib:at=deep/>');
    assert.throws(() => expand_document_composition('test', () => ({ root: deep.root }), document_composition_options({ maxDepth: 2 }), (lib, at) => readPart(map, lib, at)), /depth/);
    atomic(map, () => doc(map).document.flags.set({ kind: 'path', path: [0,0,1,0,0] }, 'part:optional'), /construction/);
    atomic(map, () => map.admit({ emptyPage: { document: '<hson-part lib=parts lib:at=empty/>' } }), /exactly one/);
    atomic(map, () => map.admit({ constrained: { document: '<hson-part lib=parts lib:at=empty/>', schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "section">` as Parameters<typeof Hson.schema.fromHson>[0]) } }));
  });

  check("optional Parts: strict presence, OR semantics, static content and direct whole-value omission", () => {
    const template = '<hson:part:section data:d="%{payload}" <p part:optional title="^{d.a}" "^{d.b}"/> <aside part:optional <h2 "Static"/> <i part:optional "^{d.a}"/> <b part:optional "^{d.b}"/>/> <footer part:optional "Never"/>/>';
    for (const data of [{}, { a: 'a' }, { b: 'b' }, { a: 'a', b: 'b' }]) {
      const map = hsonLiveMap.create({ parts: { parts: { x: part(template) } }, page: { document: Hson.document`<hson-part lib=parts lib:at=x :payload:data={${(Reflect.apply(Hson.data.from, Hson.data, [data])).toHson()}}/>` } });
      const rendered = doc(map).render();
      assert.doesNotMatch(rendered, /part:optional|Never|undefined/);
      assert.equal(rendered.includes('<p'), Object.keys(data).length > 0);
      assert.equal(rendered.includes('<aside'), Object.keys(data).length > 0);
      assert.equal(rendered.includes('<i'), 'a' in data);
      assert.equal(rendered.includes('<b>'), 'b' in data);
      if (!('a' in data)) assert.doesNotMatch(rendered, /title=/);
    }
    for (const value of [null, false, 0, -0, '', {}, []]) {
      const map = hsonLiveMap.create({ parts: { parts: {
        x: part('<hson:part:section data:d="%{payload}" <aside part:optional "Static" <hson-part part:optional lib:at=drop :payload:data=^{d.value}/>/>/>'),
        drop: part('<hson:part:b part:optional data:d="%{payload}" "Never"/>'),
      } }, page: { document: Hson.document`<hson-part lib=parts lib:at=x :payload:data={${(Hson.data.from({ value })).toHson()}}/>` } });
      assert.match(doc(map).render(), /<aside>Static<\/aside>/);
      assert.doesNotMatch(doc(map).render(), /Never|part:optional/);
      if (value === null || typeof value !== 'object') {
        map.admit({ direct: { parts: { x: part('<hson:part:p part:optional data:d="%{payload}" "^{d.value}"/>') } },
          scalar: { document: Hson.document`<hson-part lib=direct lib:at=x :payload:data={${(Hson.data.from({ value })).toHson()}}/>` } });
        assert.deepEqual(leaves(doc(map, 'scalar').root()), [Object.is(value, -0) ? '-0' : String(value)]);
      }
    }
  });

  check("optional Parts: omitted children and no-placeholder roots allocate nothing", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      x: part('<hson:part:pre @:root part:optional data:code="%{payload}" <code @:code "^{code.source}"/>/>', ':scope{color:red}[hson\\:quad="code"]{color:blue}'),
      empty: part('<hson:part:aside @:root part:optional "Static"/>', ':scope{color:pink}'),
      declaration: part('<hson:part:aside part:optional data:d="%{payload}" "Static"/>'),
    } } });
    const a = owner(map), issued = a.identityEpoch().issued();
    let allocations = 0;
    allocator(a.identityEpoch().owner, () => { allocations++; throw Error('omission allocated identity'); });
    try {
      map.admit({ page: { document: '<main <hson-part lib=parts lib:at=x :payload:data={<>}/><hson-part lib=parts lib:at=empty/><hson-part lib=parts lib:at=declaration :payload:data={<>}/><hson-part lib=parts lib:at=declaration/>/>' } });
    } finally { allocator(a.identityEpoch().owner, undefined); }
    assert.equal(allocations, 0); assert.deepEqual(enumerate_livemap_issued_quids(a.identityEpoch().issued()), enumerate_livemap_issued_quids(issued));
    assert.deepEqual(body_root(doc(map).root()).$_content, []);
    const id = a.libraries()[1]!;
    assert.equal(a.documentScopes(id)?.occurrences.length, 0);
    assert.equal(doc(map).css.snapshot(), '');
    map.admit({ live: { document: '<hson-part lib=parts lib:at=x :payload:data={<source 0>}/>' } });
    assert.deepEqual(leaves(doc(map, 'live').root()), ['0']);
    assert.equal(a.documentScopes(a.libraries()[2]!)?.occurrences.length, 1);
    atomic(map, () => map.admit({ omitted: { document: '<hson-part lib=parts lib:at=empty/>' } }), /exactly one/);
  });

  check("optional Parts: connectors, receiving roots and multilevel forwarding remain occurrence-local", () => {
    for (const optionalSender of [false, true]) for (const optionalReceiver of [false, true]) {
      if (!optionalSender && !optionalReceiver) continue;
      const map = hsonLiveMap.create({ parts: { parts: {
        outer: part(`<hson:part:section data:d="%{payload}" <hson-part lib:at=middle :payload:data=^{d}/> <hson-part lib:at=leaf ${optionalSender ? 'part:optional' : ''} :payload:data=^{d.absent}/>/>`),
        middle: part('<hson:part:article data:d="%{payload}" <hson-part lib:at=leaf :payload:data=^{d.first}/> <hson-part lib:at=leaf :payload:data=^{d.second}/>/>'),
        leaf: part(`<hson:part:p ${optionalReceiver ? 'part:optional' : ''} data:d="%{payload}" "^{d.label}"/>`),
      } }, page: { document: Hson.document`<hson-part lib=parts lib:at=outer :payload:data={${(Hson.data.from({ first: { label: 'one' }, second: { label: 'two' } })).toHson()}}/>` } });
      assert.deepEqual(leaves(doc(map).root()), ['one', 'two']);
      assert.equal(owner(map).documentScopes(owner(map).libraries()[1]!)?.occurrences.length, 4);
    }
    const map = hsonLiveMap.create({ parts: { parts: {
      outer: part('<hson:part:main data:d="%{payload}" <hson-part lib:at=middle :payload:data=^{d.missing}/>/>'),
      middle: part('<hson:part:article part:optional data:d="%{payload}" <hson-part lib:at=leaf :payload:data=^{d.next}/>/>'),
      leaf: part('<hson:part:b data:d="%{payload}" "^{d.value}"/>'),
    } }, page: { document: '<hson-part lib=parts lib:at=outer :payload:data={<>}/>' } });
    assert.deepEqual(leaves(doc(map).root()), []);
    assert.equal(owner(map).documentScopes(owner(map).libraries()[1]!)?.occurrences.length, 1);
  });

  check("optional Parts: forwarded Data absence reaches the selected receiving boundary", () => {
    const definitions = (optionalSender: boolean, optionalReceiver: boolean, optionalInput = false, path = 'd.member') => ({
      outer: part(`<hson:part:section obj:d=%{payload} <strong "sibling"/> <hson-part lib:at=leaf ${optionalSender ? 'part:optional' : ''} :payload:obj=^{${path}}/>/>`),
      leaf: part(`<hson:part:p ${optionalReceiver ? 'part:optional' : ''} obj:d=%{payload${optionalInput ? '?' : ''}} title=^{d.label}/>`),
    });
    const invocation = (payload: string) => ({ document: `<hson-part lib:at=parts/outer :payload:obj={${payload}}/>` });
    for (const [sender, receiver, input] of [[true, false, false], [false, true, false], [true, true, false], [false, false, true]] as const) {
      const map = hsonLiveMap.create({ parts: { parts: definitions(sender, receiver, input) },
        page: invocation('<>'), present: invocation('<member <label "kept">>') });
      assert.match(doc(map).render(), input ? /<strong>sibling<\/strong><p><\/p>/ : /<strong>sibling<\/strong><\/section>/);
      assert.match(doc(map, 'present').render(), /<strong>sibling<\/strong><p title="kept"><\/p>/);
      assert.equal(owner(map).documentScopes(owner(map).libraries()[1]!)?.occurrences.length, input ? 2 : 1);
    }
    const map = hsonLiveMap.create({ stable: { document: '<main @:stable/>' } });
    atomic(map, () => map.admit({ parts: { parts: definitions(false, false) }, page: invocation('<>') }), /missing.*input/i);
    atomic(map, () => map.admit({ parts: { parts: definitions(false, true) }, page: invocation('<member null>') }), /does not satisfy obj/);
    atomic(map, () => map.admit({ parts: { parts: definitions(false, true, false, 'd.member.label') }, page: invocation('<member «»>') }), /Invalid Part path/);
    atomic(map, () => map.admit({ parts: { parts: definitions(false, true, false, 'unknown.member') }, page: invocation('<>') }), /unknown|missing/i);
  });

  check("optional Parts: maintained receiver-only forwarding publishes and retires atomically", () => {
    const map = hsonLiveMap.create({ source: { json: { current: {}, sibling: 'stable' } }, parts: { parts: {
      outer: part('<hson:part:section obj:d=?{source «current»} <hson-part lib:at=leaf :payload:obj=^{d.member}/>/>'),
      leaf: part('<hson:part:p part:optional @:leaf obj:d=%{payload} "^{d.label}"/>'),
      peer: part('<hson:part:i "?{source «sibling»}"/>'),
    } }, page: { document: '<main <hson-part lib:at=parts/outer/> <hson-part @:peer lib:at=parts/peer/>/>' } });
    const aggregate = owner(map), page = doc(map), id = aggregate.libraries()[2]!;
    const scene = () => aggregate.documentScopes(id)!.occurrences;
    const peer = page.q('peer')!;
    const peerPath = peer.path();
    const turn = (current: { member?: { label: string } | null }, sibling: string) => map.batch(draft => {
      draft.data.must('source').at(['sibling']).set(sibling);
      draft.data.must('source').at(['current']).replace(current);
    });
    assert.deepEqual(leaves(page.root()), ['stable']);
    assert.equal(scene().length, 2);
    assert.equal(turn({ member: { label: 'present' } }, 'advanced').rev, 1);
    const first = scene()[1]!.lifetime;
    assert.deepEqual(leaves(page.root()), ['present', 'advanced']);
    atomic(map, () => turn({ member: null }, 'unpublished'), /does not satisfy obj/);
    assert.equal(scene()[1]!.lifetime, first);
    assert.equal(turn({}, 'retired').rev, 2);
    assert.equal(scene().length, 2);
    assert.deepEqual(leaves(page.root()), ['retired']);
    assert.equal(turn({ member: { label: 'present' } }, 'readmitted').rev, 3);
    assert.notEqual(scene()[1]!.lifetime, first);
    assert.deepEqual(leaves(page.root()), ['present', 'readmitted']);
    assert.equal(peer.active, true);
    assert.deepEqual(peer.path(), peerPath);
  });

  check("optional Parts: an initially present maintained input can become absent at an optional declaration", () => {
    for (const sourceOptional of ['', '?']) for (const initiallyPresent of [false, true]) {
      const current = { member: { label: 'present' } };
      const map = hsonLiveMap.create({ source: { json: { current: initiallyPresent ? current : {} } }, parts: { parts: {
        outer: part(`<hson:part:section obj:d=?{source «current»} <hson-part lib:at=leaf :payload:obj=^{d.member${sourceOptional}}/>/>`),
        leaf: part('<hson:part:p obj:d=%{payload?} title=^{d.label} "^{d.label}"/>'),
      } }, page: { document: '<main <hson-part lib:at=parts/outer/> <i @:peer "stable"/>/>' } });
      const page = doc(map), peer = page.q('peer')!;
      const turn = (value: { member?: { label: string } | null }) => map.data.must('source').at(['current']).replace(value);
      assert.deepEqual(leaves(page.root()), initiallyPresent ? ['present', 'stable'] : ['stable']);
      turn(current);
      assert.match(page.render(), /<p title="present">present<\/p>/);
      atomic(map, () => turn({ member: null }), /does not satisfy obj/);
      turn({});
      assert.match(page.render(), /<p><\/p><\/section><i>stable<\/i>/);
      turn(current);
      assert.match(page.render(), /<p title="present">present<\/p>/);
      assert.equal(peer.active, true);
    }
  });

  check("optional Parts: malformed, unknown and incompatible references cannot disappear", () => {
    const map = hsonLiveMap.create({ page: { document: '<main/>' } });
    const invalid = [
      '<p part:optional data:d="%{payload}" "^{d.-1}"/>',
      '<p part:optional data:d="%{payload}" "^{d.01}"/>',
      '<p part:optional data:d="%{payload}" "%{unknown.x}"/>',
      '<p part:optional data:d="%{payload}" "%{payload}"/>',
      '<p part:optional data:d="%{payload}" "^{d.null.x}"/>',
      '<p part:optional data:d="%{payload}" "^{d.array.name}"/>',
      '<p part:optional data:d="%{payload}" "^{d.obj.0}"/>',
      '<p part:optional data:d="%{payload}" "^{d.missing}" <script "^{d.missing}"/>/>',
      '<p part:optional data:d="%{payload}" onclick="^{d.missing}"/>',
      '<p part:optional data:d="%{payload}" <b data:d="%{payload}"/>/>',
      '<p part:optional data:d="%{payload}" <hson-part part:optional lib:at=leaf :payload:data="bad"/>/>',
      '<p part:optional data:d="%{payload}" <hson-part part:optional lib:at=leaf :payload:data=^{d.missing} :extra:data=^{d.missing}/>/>',
      '<p part:optional data:d="%{payload}" <hson-part part:optional lib:at=leaf :payload:data=^{d.missing} :payload:str="x"/>/>',
      '<p data:d="%{payload}" <hson-part part:optional lib:at=leaf :payload:data=^{d.null} :extra:str="^{d.missing}"/>/>',
    ];
    for (const template of invalid) atomic(map, () => map.admit({ parts: { parts: { x: part(template), leaf: part('<hson:part:i data:d="%{payload}" "^{d}"/>') } },
      bad: { document: Hson.document`<hson-part lib=parts lib:at=x :payload:data={${(Hson.data.from({ null: null, array: [], obj: {} })).toHson()}}/>` } }));
    for (const template of ['<hson:part:p part:optional="false"/>', '<hson:part:p <b part:optional=""/>/>']) {
      atomic(map, () => map.admit({ parts: { parts: { x: part(template) } } }), /part:optional/);
    }
    for (const document of ['<p part:optional/>', '<hson-part lib=parts lib:at=x part:optional/>']) {
      atomic(map, () => map.admit({ bad: { document } }), /part:optional/);
    }
    atomic(map, () => map.admit({ parts: { parts: { x: part('<hson:part:p part:optional data:d="%{payload}" "^{d.title}"/>') } },
      bad: { document: '<hson-part lib=parts lib:at=x/>' } }), /missing Data input/);
  });

  check("optional Parts: included structures keep strict descendants, partial strings and required inputs", () => {
    const map = hsonLiveMap.create({ page: { document: '<main/>' } });
    for (const template of [
      '<hson:part:p part:optional data:d="%{payload}" title="^{d.yes}" "prefix^{d.missing}"/>',
      '<hson:part:p part:optional data:d="%{payload}" title="^{d.yes}" <b "^{d.missing}"/>/>',
      '<hson:part:p part:optional data:d="%{payload}" "^{d.obj}"/>',
      '<hson:part:p data:d="%{payload}" <hson-part part:optional lib:at=leaf :a:data=^{d.yes} :b:data=^{d.missing}/>/>',
      '<hson:part:p data:d="%{payload}" <hson-part part:optional lib:at=leaf :a:data=^{d.yes}/>/>',
    ]) atomic(map, () => map.admit({ parts: { parts: { x: part(template), leaf: part('<hson:part:b part:optional data:a="%{a}" data:b="%{b}" title="^{a}" "^{b}"/>') } },
      bad: { document: Hson.document`<hson-part lib=parts lib:at=x :payload:data={${(Hson.data.from({ yes: true, obj: {} })).toHson()}}/>` } }));
  });

  check("optional Parts: exact selectors, opaque data and replacement output are not reinterpreted", () => {
    const reference = '^{d."odd}key".0."a.b"}';
    const map = hsonLiveMap.create({ parts: { parts: {
      x: part('<hson:part:section data:d="%{payload}" <p part:optional ' + JSON.stringify(reference) + '/> <aside part:optional <hson-part lib:at=leaf :payload:data="\\\"%{unknown}\\\""/>/>/>'),
      leaf: part('<hson:part:b data:d="%{payload}" "^{d}"/>'),
    } }, page: { document: Hson.document`<hson-part lib=parts lib:at=x :payload:data={${(Hson.data.from({ 'odd}key': [{ 'a.b': '%{unknown}' }] })).toHson()}}/>` } });
    assert.deepEqual(leaves(doc(map).root()), ['%{unknown}']);
    assert.doesNotMatch(doc(map).render(), /aside/);
    const canonical = Hson.document.fromNode(doc(map).root());
    const transform = hsonTransform.fromHson(canonical);
    assert.equal(Hson.document.fromNode(hsonTransform.fromJson(transform.toJson().value()).toNode()), canonical);
    assert.equal(Hson.document.fromNode(hsonTransform.fromBinary(transform.toBinary().serialize()).toNode()), canonical);
    assert.doesNotMatch(canonical, /part:optional|:data|hson-part/);
  });

  check("optional Parts: omitted QUAD subjects never acquire identity or CSS correspondence", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      x: { ...part('<hson:part:section @:root data:d="%{payload}" <b @:gone part:optional "^{d.missing}"/> <hson-part @:child lib:at=empty/> <i @:kept "Keep"/>/>'),
        css: { '@:gone': { color: 'red' },
          '@:child': { color: 'pink' }, '@:kept': { color: 'green' } } },
      empty: { ...part('<hson:part:span part:optional/>'), css: { color: 'orange' } },
    } }, page: { document: '<hson-part lib=parts lib:at=x :payload:data={<>}/>' } });
    const a = owner(map), id = a.libraries()[1]!, state = a.scopedDocumentState(id);
    assert.equal(state.scopes.occurrences.length, 1);
    assert.deepEqual(state.scopes.occurrences[0]!.bindings.map(binding => binding.name), ['kept', 'root']);
    assert.equal(state.scopes.subjects.length, 2);
    assert.equal(a.documentOverlay(id).size, 2);
    assert.equal(a.identityEpoch().issued().size, 2);
    assert.doesNotMatch(JSON.stringify([state.root, state.scopes]), /part:optional|gone|child/);
    assert.doesNotMatch(JSON.stringify(state.css), /gone|orange/);
    assert.match(doc(map).css.snapshot(), /color:green/);
    assert.doesNotMatch(doc(map).css.snapshot(), /color:(?:red|pink|orange)/);
  });

  check("optional Parts: dynamic same-batch insertion, omission, retirement and late failure are atomic", () => {
    for (const consumerFirst of [true, false]) {
      const map = hsonLiveMap.create({ parts: { parts: {} }, page: { document: '<main <i/>/>' }, other: { document: '<footer @:stable/>' } });
      const input = (data: object) => element(Hson.document`<hson-part lib=parts lib:at=x :payload:data={${(Reflect.apply(Hson.data.from, Hson.data, [data])).toHson()}}/>`);
      const target = { kind: 'path' as const, path: validate_document_path([0,0,1,0,0, 0]) };
      map.batch(draft => {
        const edit = () => draft.parts.must('parts').at([]).object.setKey('x', part('<hson:part:p @:root part:optional data:d="%{payload}" "^{d.title}"/>'));
        const insert = () => draft.doc.must('page').content.insert(target, 1, input({}));
        if (consumerFirst) { insert(); edit(); } else { edit(); insert(); }
      });
      const page = doc(map), a = owner(map), id = a.libraries()[1]!;
      let commits = 0; const off = map.commits.observe(() => commits++);
      const root = a.root(id), issued = a.identityEpoch().issued();
      page.document.content.insert(target, 1, input({}));
      assert.equal(a.root(id), root); assert.equal(a.identityEpoch().issued(), issued); assert.equal(commits, 0);
      page.document.content.insert(target, 1, input({ title: 'left' }));
      page.document.content.insert(target, 2, input({ title: 'right' }));
      const right = a.documentOverlay(id).quidAtPath(validate_document_path([0,0,1,0,0, 0, 2]));
      page.document.content.replace(target, 1, input({}));
      assert.deepEqual(leaves(page.root()), ['right']);
      assert.equal(a.documentOverlay(id).quidAtPath(validate_document_path([0,0,1,0,0, 0, 1])), right);
      const stable = a.root(a.libraries()[2]!);
      atomic(map, () => map.batch(draft => {
        draft.doc.must('page').content.insert(target, 1, input({ title: 'early' }));
        draft.doc.must('page').content.insert(target, 2, input({ title: {} }));
      }), /primitive/);
      assert.equal(a.root(a.libraries()[2]!), stable);
      page.document.content.replace(target, 1, input({ title: 'recovered' }));
      assert.deepEqual(leaves(page.root()), ['recovered']);
      page.document.content.remove(target, 1);
      assert.equal(a.documentOverlay(id).quidAtPath(validate_document_path([0,0,1,0,0, 0, 1])), undefined);
      off();
    }
  });

  check("directional structured arguments reject legacy spellings without changing ordinary attributes", () => {
    for (const kind of ['data', 'doc']) {
      const value = kind === 'data' ? 'null' : '<nav/>';
      const content = kind === 'data' ? '"^{local}"' : '<hson-part ^{local}/>';
      assert.throws(() => parse_authored_document_library(`<hson:part:section local:${kind}=%{input} ${content}/>`), /receiving declarations use type:local/);
      const map = hsonLiveMap.create({ parts: { parts: {
        item: part(`<hson:part:section ${kind}:local=%{input} ${content}/>`),
      } } });
      atomic(map, () => map.admit({ bad: { document: `<hson-part lib:at=parts/item ${kind}:input=${JSON.stringify(value)}/>` } }), /sending arguments use :name:type/);
      // Node admission must enforce the same direction as authored source.
      atomic(map, () => map.admit({ bad: { document: { $_tag: ROOT_TAG, $_content: [
        { $_tag: 'hson-part', $_attrs: { at: 'parts/item', [`${kind}:input`]: value }, $_content: [] },
      ] } } }), /sending arguments use :name:type/);
      const invocation = map.parts.must('parts').at(['item']).write({ input: value });
      assert.ok(invocation.includes(`:input:${kind}=`));
      assert.ok(!invocation.includes(`${kind}:input=`));
      map.admit({ good: { document: invocation } });
      assert.doesNotMatch(doc(map, 'good').render(), /hson-part|%\{|\^\{/);
    }
    const overlapping = hsonLiveMap.create({ parts: { parts: {
      item: part('<hson:part:section data:doc=%{doc} doc:data=%{data} title=^{doc.title} <hson-part ^{data}/>/>'),
    } } });
    const written = overlapping.parts.must('parts').at(['item']).write({
      doc: Hson.data.from({ title: 'Data local' }), data: '<nav "Document local"/>',
    });
    assert.ok(written.includes('doc:data=') && written.includes('data:doc='));
    overlapping.admit({ page: { document: written } });
    assert.equal(doc(overlapping).render(), complete_html('<section title="Data local"><nav>Document local</nav></section>'));
    const attrs = { 'data:blocks': 'ordinary', 'doc:nav': 'ordinary', 'blocks:data': 'ordinary', 'nav:doc': 'ordinary' };
    const ordinary = '<main ' + Object.entries(attrs).map(([key, value]) => `${key}="${value}"`).join(' ') + '/>';
    const map = hsonLiveMap.create({ page: { document: ordinary } });
    const root = body_root(doc(map).root()); assert.ok(is_Node(root));
    assert.deepEqual({ ...root.$_attrs }, attrs);
    assert.deepEqual({ ...element(ordinary).$_attrs }, attrs);
  });

  check("structured outgoing on-names forward Data and Documents before HTML handler checks", () => {
    for (const kind of ['data', 'doc']) for (const name of ['one', 'only', 'onload', 'Onward']) for (const optional of ['', '?']) {
      const content = kind === 'data' ? '"^{received}"' : '<hson-part ^{received}/>';
      const value = kind === 'data' ? Hson.data.from('Forwarded') : '<b "Forwarded"/>';
      const map = hsonLiveMap.create({ parts: { parts: {
        outer: part(`<hson:part:main ${kind}:local=%{payload${optional}} <hson-part lib:at=leaf :${name}:${kind}=^{local${optional}}/>/>`),
        leaf: part(`<hson:part:section ${kind}:received=%{${name}${optional}} ${content}/>`),
      } } });
      const written = map.parts.must('parts').at(['outer']).write({ payload: value });
      const authored = `<hson-part lib:at=parts/outer :payload:${kind}=${typeof value === "string" ? JSON.stringify(value) : "{" + value.toHson() + "}"}/>`;
      map.admit({ written: { document: written }, authored: { document: authored } });
      assert.equal(doc(map, 'written').render(), doc(map, 'authored').render());
      assert.equal(doc(map, 'written').render(), complete_html(kind === 'data'
        ? '<main><section>Forwarded</section></main>' : '<main><section><b>Forwarded</b></section></main>'));
      if (optional) {
        map.admit({ absent: { document: map.parts.must('parts').at(['outer']).write() } });
        assert.equal(doc(map, 'absent').render(), complete_html('<main><section></section></main>'));
      }
    }
    for (const child of ['<button onclick=^{local}/>', '<button onload=^{local}/>']) {
      const map = hsonLiveMap.create({ parts: { parts: {
        outer: part(`<hson:part:main data:local=%{payload} ${child}/>`),
      } } });
      atomic(map, () => map.admit({bad: {document: map.parts.must('parts').at(['outer']).write({payload: Hson.data.from(1)})}}),
        /event-handler attributes/);
    }
    const wrongScalar = hsonLiveMap.create({parts: {parts: {
      outer: part('<hson:part:main data:local=%{payload} <hson-part lib:at=leaf :one:str=^{local}/>/>'),
      leaf: part('<hson:part:b "%{one}"/>'),
    }}});
    atomic(wrongScalar, () => wrongScalar.admit({bad: {
      document: wrongScalar.parts.must('parts').at(['outer']).write({payload: Hson.data.from({n: 1})}),
    }}), /Part argument ":one:str" requires a str value/);
    const scalar = hsonLiveMap.create({ parts: { parts: {
      outer: part('<hson:part:main <hson-part lib:at=leaf :one:data=%{value}/>/>' ),
      leaf: part('<hson:part:b data:local=%{one} "^{local}"/>'),
    } } });
    atomic(scalar, () => scalar.admit({bad: {document: scalar.parts.must('parts').at(['outer']).write({value: '1'})}}),
      /Typed Part forwarding requires a declared local binding/);
  });

  check("structured receiving contracts admit bare iterator words and reject colon-bearing parameter names", () => {
    const map = hsonLiveMap.create({ parts: { parts: {} }, page: { document: '<main/>' } });
    for (const name of ['for', 'per']) for (const kind of ['data', 'doc']) for (const optional of ['', '?']) {
      const operand = kind === 'data' ? '"^{local}"' : '<hson-part ^{local}/>';
      const definition = (parameter: string) => part(`<hson:part:main ${kind}:local=%{${parameter}${optional}} ${operand}/>`);
      const accepted = hsonLiveMap.create({ parts: { parts: { x: definition(name) } } });
      const source = accepted.parts.must('parts').at(['x']).write({
        [name]: kind === 'data' ? Hson.data.from('Data') : '<b "Document"/>',
      });
      accepted.admit({page: {document: source}});
      assert.deepEqual(leaves(doc(accepted).root()), [kind === 'data' ? 'Data' : 'Document']);
      const invalid = definition(name + ':item');
      assert.throws(() => hsonLiveMap.create({ parts: { parts: { unused: invalid } } }), {code: "HSON_PART_REFERENCE_INVALID"});
      atomic(map, () => map.parts.must('parts').at([]).object.setKey('unused', invalid), {code: "HSON_PART_REFERENCE_INVALID"});
      assert.equal(map.parts.must('parts').at(['unused']).snap(), undefined);
    }
  });

  check("bare for/per and local selector names stay identifiers while colon prefixes stay iterators", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      scalar: part('<hson:part:p "%{for}:%{per}"/>'),
      outer: part('<hson:part:main data:for=%{payload} data:per=%{payload} <hson-part lib:at=scalar :for:str=^{for} :per:str=^{per}/>/>' ),
      locals: part('<hson:part:main data:lib=%{payload} doc:at=%{content} lib=^{lib} at="ordinary" <hson-part ^{at}/>/>' ),
      rows: part('<hson:part:main data:rows=%{rows} <hson-part for:data=^{rows} lib:at=scalar :for:str=^{data} :per:str=^{data}/> <hson-part for:doc=^{rows} lib:at=scalar :for:str=^{doc} :per:str=^{doc}/>/>' ),
      entries: part('<hson:part:main data:settings=%{settings} <hson-part per:data=^{settings} lib:at=scalar :for:str=^{data} :per:str=^{data}/> <hson-part per:doc=^{settings} lib:at=scalar :for:str=^{doc} :per:str=^{doc}/>/>' ),
    } } });
    const members = map.parts.must('parts');
    const scalar = members.at(['scalar']).write({ for: 'bare', per: 'scalar' });
    assert.match(scalar, /:for:str="bare"/); assert.match(scalar, /:per:str="scalar"/);
    map.admit({ scalar: { document: scalar }, forwarded: { document: members.at(['outer']).write({ payload: Hson.data.from('7') }) },
      locals: { document: members.at(['locals']).write({ payload: Hson.data.fromSource('7'), content: '<b/>' }) },
      rows: { document: members.at(['rows']).write({ rows: Hson.data.fromSource('«"1","2"»') }) },
      entries: { document: members.at(['entries']).write({ settings: Hson.data.fromSource('<a 1 b 2>') }) },
      ordinary: { document: '<p for="bare" per="bare" data:for="ordinary" doc:per="ordinary" lib="ordinary" at="ordinary"/>' },
    });
    assert.deepEqual(leaves(doc(map, 'scalar').root()), ['bare:scalar']);
    assert.deepEqual(leaves(doc(map, 'forwarded').root()), ['7:7']);
    assert.equal(doc(map, 'locals').render(), complete_html('<main at="ordinary" lib="7"><b></b></main>'));
    assert.deepEqual(leaves(doc(map, 'rows').root()), ['1:1', '2:2', '1:1', '2:2']);
    assert.deepEqual(leaves(doc(map, 'entries').root()), ['a:a', 'b:b', 'a:a', 'b:b']);
    const ordinary = body_root(doc(map, 'ordinary').root()); assert.ok(is_Node(ordinary));
    assert.deepEqual({ ...ordinary.$_attrs }, { for: 'bare', per: 'bare', 'data:for': 'ordinary', 'doc:per': 'ordinary', lib: 'ordinary', at: 'ordinary' });
  });

  check("structured Part receiving interface: aliases, root-only declarations and atomic rejection", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      parent: part('<hson:part:nav title="^{slide.title}" data:slide="%{payload}" data:tally="%{count}" <strong "^{slide.title}:^{tally}"/> <hson-part lib:at=child :data:data=^{slide.details} :label:str="%{label}"/>/>'),
      child: part('<hson:part:span data:slide="%{data}" "^{slide.title}:%{label}"/>'),
    } }, page: { document: '<main/>' } });
    const data = Hson.data.parse`<title "parent" details <title "child">>`;
    const invocation = Hson.document`<hson-part lib=parts lib:at=parent :payload:data={${(data).toHson()}} :count:data={0} :label:str="scalar"/>`;
    map.admit({ good: { document: invocation } });
    assert.deepEqual(leaves(doc(map, 'good').root()), ['parent:0', 'child:scalar']);
    const realized = Hson.document.fromNode(doc(map, 'good').root());
    assert.doesNotMatch(realized, /:data|data:|%\{|hson-part/);
    assert.deepEqual(leaves(hsonTransform.fromHson(realized).toNode()), ['parent:0', 'child:scalar']);
    const failures = [
      ['<p "%{payload.title}"/>', ':payload:data={<title "x">}'], // No implicit route.
      ['<p data:slide="%{payload}" "%{payload.title}"/>', ':payload:data="null"'],
      ['<p data:slide="%{payload}" "^{slide}"/>', ''],
      ['<p data:slide="%{payload}" "^{slide}"/>', 'payload="scalar"'],
      ['<p data:slide="%{payload}" "^{slide}"/>', ':payload:data="null" :extra:data="false"'],
      ['<p data:slide="%{payload}" "^{slide}"/>', ':payload:data="null" slide="scalar"'],
      ['<p data:slide="%{payload}"/>', ':payload:data="null"'], // Declaration alone is not use.
      ['<p <b data:slide="%{payload}" "^{slide}"/>/>', ':payload:data="null"'],
      ['<p <hson-part lib:at=child data:slide="%{payload}"/>/>', ':payload:data="null"'],
      ['<p data:slide="%{payload.title}" "%{slide}"/>', ':payload:data="null"'],
      ['<p data:slide="prefix%{payload}" "%{slide}"/>', ':payload:data="null"'],
      ['<p data:slide="%{payload}%{payload}" "^{slide}"/>', ':payload:data="null"'],
      ['<p data:slide="null" "%{slide}"/>', ':payload:data="null"'],
      ['<p data:slide="%{payload}" data:slide="%{other}" "^{slide}"/>', ':payload:data="null" :other:data="0"'],
      ['<p 1bad:data="%{payload}"/>', ':payload:data="null"'],
      ['<p data:lib="%{payload}"/>', ':payload:data="null"'],
    ];
    for (const [definition, attrs] of failures) atomic(map, () => map.admit({
      earlier: { document: invocation },
      rejectedParts: { parts: { x: part(definition!) } },
      rejected: { document: `<hson-part lib=rejectedParts lib:at=x ${attrs}/>` },
    }));
    // An ordinary scalar reference still binds directly without a declaration.
    map.admit({ legacyParts: { parts: { x: part('<hson:part:p title="%{x}" "%{x}"/>') } },
      legacy: { document: '<hson-part lib=legacyParts lib:at=x :x:str="scalar"/>' } });
    assert.deepEqual(leaves(doc(map, 'legacy').root()), ['scalar']);
  });
  check("structured Part arguments: multiple roots, exact selectors, primitive attributes and canonical closure", () => {
    const odd = ['odd.key', '', '0', '雪', 'brace}key', 'key%{inside}', 'line\nkey', 'quote"key', 'slash\\key', '__proto__', 'constructor'];
    const data = Hson.data.parse`<title "Hello" no -0 items «<label "first">,<label "second">» yes true absent null zero 0 empty "">`;
    const keyed = Hson.data.from(Object.fromEntries(odd.map((key, index) => [key, `v${index}`])));
    const paths = ['slide.title', 'slide.no', 'slide.items.0.label', 'slide.items.1.label', 'slide.yes', 'slide.absent', 'slide.zero', 'slide.empty',
      ...odd.map(key => `keys.${JSON.stringify(key)}`)];
    const template = '<hson:part:section data:slide="%{slide}" data:keys="%{keys}" ' + paths.map((path, index) => `<b title=${JSON.stringify(`^{${path}}`)} ${JSON.stringify(`^{${path}}`)}/>`).join(' ') + ' <i "%{legacy}"/>/>';
    const map = hsonLiveMap.create({ parts: { parts: { x: part(template) } }, page: { document: Hson.document`<hson-part lib=parts lib:at=x :slide:data={${(data).toHson()}} :keys:data={${(keyed).toHson()}} :legacy:str="scalar"/>` } });
    const root = doc(map).root();
    assert.deepEqual(leaves(root), ['Hello', '-0', 'first', 'second', 'true', 'null', '0', '', ...odd.map((_, i) => `v${i}`), 'scalar']);
    const visit = (node: HsonNode) => { for (const value of Object.values(node.$_attrs ?? {})) assert.equal(typeof value, 'string'); for (const child of node.$_content) if (is_Node(child)) visit(child); };
    visit(root);
    const portable = Hson.document.fromNode(root), transform = hsonTransform.fromHson(portable);
    assert.equal(Hson.document.fromNode(hsonTransform.fromHson(transform.toHson().serialize()).toNode()), portable);
    assert.equal(Hson.document.fromNode(hsonTransform.fromJson(transform.toJson().value()).toNode()), portable);
    assert.equal(Hson.document.fromNode(hsonTransform.fromBinary(transform.toBinary().serialize()).toNode()), portable);
    assert.doesNotMatch(portable, /hson-part|slide:data/);
    for (const value of ['string', '<broken', '', 0, -0, 3.5, true, false, null]) {
      const rootData = Hson.data.from(value);
      const one = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:p data:x="%{x}" title="^{x}" "^{x}"/>') } },
        page: { document: Hson.document`<hson-part lib=parts lib:at=x :x:data={${(rootData).toHson()}}/>` } });
      const output = body_root(doc(one).root()); assert.ok(is_Node(output));
      const expected = Object.is(value, -0) ? '-0' : String(value);
      assert.equal(output.$_attrs?.title, expected); assert.deepEqual(leaves(output), [expected]);
    }
  });
  check("structured Part arguments: immutable forwarding, opacity, isolation and shadowing", () => {
    const source = Hson.data.parse`<details <'10' "ten" '2' "two" '1' "one" n -0 text "%{other}" items «false,null,0»> ignored "private">`;
    const definitions = {
      outer: part('<hson:part:section data:slide="%{slide}" <hson-part lib:at=middle :payload:data=^{slide.details}/> <hson-part lib:at=middle :payload:data=^{slide.details}/>/>'),
      middle: part('<hson:part:article data:payload="%{payload}" <hson-part lib:at=leaf :slide:data=^{payload}/> <hson-part lib:at=primitive :x:data=^{payload.items.0}/>/>'),
      leaf: part(String.raw`<hson:part:b data:slide="%{slide}" title="^{slide.text}" "^{slide.\"10\"}:^{slide.\"2\"}:^{slide.\"1\"}:^{slide.n}:^{slide.text}"/>`),
      primitive: part('<hson:part:i data:x="%{x}" "^{x}"/>'),
      scalarLeaf: part('<hson:part:i "%{x}"/>'),
      literal: part(Hson.document`<hson:part:p <hson-part lib:at=primitive :x:data={${(Hson.data.from('%{unknown}')).toHson()}}/>/>`),
      scalar: part('<hson:part:p <hson-part lib:at=primitive :x:data=%{x}/>/>'),
      ordinary: part('<hson:part:p data:x="%{x}" <hson-part lib:at=scalarLeaf :x:str="^{x}"/>/>'),
      array: part('<hson:part:p data:items="%{items}" <hson-part lib:at=arrayLeaf :items:data=^{items}/>/>'),
      arrayLeaf: part('<hson:part:i data:items="%{items}" "^{items.0}:^{items.1}:^{items.2}:^{items.3}"/>'),
      mixed: part('<hson:part:p <hson-part lib:at=primitive :x:data={<a %{x}>}/>/>'),
    };
    const map = hsonLiveMap.create({ parts: { parts: definitions }, page: { document: Hson.document`<hson-part lib=parts lib:at=outer :slide:data={${(source).toHson()}}/>` } });
    assert.deepEqual(leaves(doc(map).root()), ['ten:two:one:-0:%{other}', 'false', 'ten:two:one:-0:%{other}', 'false']);
    const add = (name: string, document: string) => { map.admit({ [name]: { document } }); return leaves(doc(map, name).root()); };
    assert.deepEqual(add('literal', '<hson-part lib=parts lib:at=literal/>'), ['%{unknown}']);
    atomic(map, () => add('scalar', Hson.document`<hson-part lib=parts lib:at=scalar :x:str="${'<a 1>'}"/>`), /Typed Part forwarding/);
    assert.deepEqual(add('ordinary', '<hson-part lib=parts lib:at=ordinary :x:data={false}/>'), ['false']);
    atomic(map, () => add('container', '<hson-part lib=parts lib:at=ordinary :x:data={<>}/>'), /primitive/);
    assert.deepEqual(add('array', Hson.document`<hson-part lib=parts lib:at=array :items:data={${(Hson.data.parse`«false,false,null,-0»`).toHson()}}/>`), ['false:false:null:-0']);
    atomic(map, () => add('mixed', '<hson-part lib=parts lib:at=mixed :x:str="1"/>'), /interpolation requires a primitive/);
    atomic(map, () => map.parts.must('parts').at(['leaf', 'document']).set('<hson:part:b "later"/>'), /Immutable Part/);
    assert.deepEqual(leaves(doc(map).root()), ['ten:two:one:-0:%{other}', 'false', 'ten:two:one:-0:%{other}', 'false']);
  });
  check("structured Part arguments: all invalid inputs reject atomically and recover", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:p data:x="%{x}" "^{x}"/>'), path: part('<hson:part:p data:x="%{x}" "^{x.a}"/>'),
      nested: part('<hson:part:section data:x="%{x}" <hson-part lib:at=x :x:data=^{x.missing}/>/>'),
      unused: part('<hson:part:p/>'), inherited: part('<hson:part:p <hson-part lib:at=x/>/>') } }, page: { document: '<main/>' } });
    const invoke = (source: string, member = 'x') => Hson.document`<hson-part lib=parts lib:at=${member} :x:data={${source}}/>`;
    for (const source of ['', ' ', 'bare', '<broken', '<a 1 a 2>', '<a 1> <b 2>', '<p/>', '<a title="bad" 1>', 'NaN', 'Infinity', '%{x} trailing', '%{missing}', '<a #123456789 1>']) {
      atomic(map, () => map.admit({ bad: { document: invoke(source) } }), /Part|Hson|hson/);
    }
    for (const source of ['<>', '«»', '<a 1>', '«1,2»']) atomic(map, () => map.admit({ bad: { document: invoke(source) } }), /primitive/);
    for (const [source, member] of [['null', 'path'], ['<a null>', 'nested'], ['false', 'unused'], ['0', 'inherited']]) {
      atomic(map, () => map.admit({ bad: { document: invoke(source!, member) } }));
    }
    for (const name of [':data', 'lib:data', 'at:data', '1bad:data', 'x.y:data', 'x:Data', 'x:json']) {
      atomic(map, () => map.admit({ bad: { document: `<hson-part lib=parts lib:at=x ${name}="null"/>` } }));
    }
    for (const attrs of [':x:str="a" :x:data="null"', ':x:data="null" :x:str="a"']) atomic(map, () => map.admit({ bad: { document: `<hson-part lib=parts lib:at=x ${attrs}/>` } }), /Conflicting/);
    for (const value of [false, null, 1]) {
      const raw: HsonNode = { $_tag: ROOT_TAG, $_content: [{ $_tag: 'hson-part', $_attrs: { lib: 'parts', at: 'x', ':x:data': value }, $_content: [] }] };
      atomic(map, () => map.admit({ bad: { document: raw } }), /serialized HsonData/);
    }
    // A valid earlier occurrence must not publish when a later nested argument fails.
    atomic(map, () => map.admit({ first: { document: invoke('0') }, bad: { document: invoke('<a 1>', 'nested') } }));
    map.admit({ bad: { document: invoke('null') } }); assert.deepEqual(leaves(doc(map, 'bad').root()), ['null']);
  });
  check("structured Part arguments: selector grammar, missing values and placement remain strict", () => {
    const invalid = ['x[-1]', 'x[1.5]', 'x[1e2]', 'x[01]', 'x[9007199254740992]', 'x[*]', 'x()', 'x..a', 'x.', 'x["unterminated]', 'x[ 0]', 'x.a + 1'];
    const wrong = ['x.nope', 'x.a.b', 'x.items["0"]', 'x[0]', 'x.items[2]'];
    for (const ref of [...invalid, ...wrong]) {
      const map = hsonLiveMap.create({ parts: { parts: { x: part(`<hson:part:p data:x="%{x}" ${JSON.stringify(`^{${ref}}`)}/>` ) } } });
      atomic(map, () => map.admit({ bad: { document: Hson.document`<hson-part lib=parts lib:at=x :x:data={${(Hson.data.parse`<a null items «0>>`).toHson()}}/>` } }));
    }
    for (const template of ['<p title="%{x}"/>', '<p title="prefix:%{x}"/>', '<p "prefix:%{x}"/>', '<script "%{x.a}"/>', '<style "%{x.a}"/>', '<p onclick="%{x.a}"/>']) {
      const map = hsonLiveMap.create({ parts: { parts: { x: part(template.replace(/^<([^ ]+)/, '<hson:part:$1 data:x="%{x}"')) } } });
      atomic(map, () => map.admit({ bad: { document: Hson.document`<hson-part lib=parts lib:at=x :x:data={${(Hson.data.parse`<a 1>`).toHson()}}/>` } }));
    }
    const dangerous = '"</p><script>alert(1)</script> & \\ %{unbound}';
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:p data:x="%{x}" title="^{x}" "^{x}"/>') } },
      page: { document: Hson.document`<hson-part lib=parts lib:at=x :x:data={${(Hson.data.from(dangerous)).toHson()}}/>` } });
    assert.deepEqual(leaves(doc(map).root()), [dangerous]); assert.match(doc(map).render(), /&lt;script>/);
  });
  check("structured Part arguments: many named inputs and ordinary data attributes", () => {
    const entries = Array.from({length:64}, (_, index) => [`arg${index}`, Hson.data.from(index)] as const);
    const template = '<hson:part:p ' + entries.map((_, index) => `data:arg${index}="%{arg${index}}"`).join(' ') + ' data-ordinary="^{arg0}" ' + JSON.stringify(entries.map((_, index) => `^{arg${index}}`).join(':')) + '/>';
    const map = hsonLiveMap.create({parts:{parts:{x:part(template)}}});
    const invocation = map.parts.must('parts').at(['x']).write(Object.fromEntries(entries.map(([name, value]) => [name, value])));
    map.admit({page:{document:invocation}});
    assert.deepEqual(leaves(doc(map).root()), [Array.from({length:64}, (_,index) => String(index)).join(':')]);
    const output = body_root(doc(map).root()); assert.ok(is_Node(output)); assert.equal(output.$_attrs?.['data-ordinary'], '0');
  });
  check("structured Part arguments: input budget, direct forwarding and original-template checks", () => {
    const map = hsonLiveMap.create({ parts: { parts: {
      x: part('<hson:part:section data:x="%{x}" <hson-part lib:at=y :x:data=^{x}/>/>'), y: part('<hson:part:article data:x="%{x}" <hson-part lib:at=z :x:data=^{x}/>/>'), z: part('<hson:part:p data:x="%{x}" "^{x.title}"/>'),
    } } });
    const data = Hson.data.from({ title: 'ok', ignored: 'z'.repeat(2000) });
    const source = parse_authored_document_library(Hson.document`<hson-part lib=parts lib:at=x :x:data={${(data).toHson()}}/>`);
    const expand = (options: DocumentCompositionOptions) => expand_document_composition('shell', () => ({ root: source.root }), document_composition_options(options), (lib, at) => readPart(map, lib, at));
    assert.deepEqual(leaves(expand({ maxCharacters: (data).toHson().length + 150 }).root), ['ok'], 'forwarded values do not reparse or recharge literal source');
    assert.throws(() => expand({ maxCharacters: (data).toHson().length - 1 }), /character limit/);
    assert.throws(() => expand({ maxDepth: 2 }), /depth limit/);
    const repeated = parse_authored_document_library('<hson-part lib=parts lib:at=z :x:data="&lt;not-data"/>');
    assert.throws(() => expand_document_composition('shell', () => ({root:repeated.root}),
      document_composition_options(undefined), (lib, at) => readPart(map, lib, at)), /Invalid Part path/);
    for (const source of ['«'.repeat(260) + '0' + '»'.repeat(260), '<x 1>']) {
      const member = source.startsWith('«') ? 'z' : 'huge';
      assert.throws(() => {
        const authored = parse_authored_document_library(Hson.document`<hson-part lib=parts lib:at=${member} :x:data={${source}}/>`);
        return expand_document_composition('shell', () => ({root:authored.root}), document_composition_options({maxCharacters:3000}),
          (lib, at) => at === 'huge' ? {root:parse_authored_document_library('<p data:x="%{x}" ' + JSON.stringify('^{x.' + 'a'.repeat(5000) + '}') + '/>').root} : readPart(map, lib, at));
      });
    }
    const amplified = parse_authored_document_library(Hson.document`<hson-part lib=parts lib:at=amplify :x:data={${(Hson.data.from('a'.repeat(300))).toHson()}}/>`);
    assert.throws(() => expand_document_composition('shell', () => ({root:amplified.root}), document_composition_options({maxCharacters:2000}),
      () => ({root:parse_authored_document_library('<p data:x="%{x}" ' + JSON.stringify('^{x}'.repeat(10)) + '/>').root})), /character limit/);
    const invalid = parse_authored_document_library('<hson-part @:slot lib=parts lib:at=z :x:data="null"/>');
    assert.throws(() => expand_document_composition('shell', () => ({ root: invalid.root, quads: invalid.declarations }),
      document_composition_options({ configuration: { at: { slot: { text: 'override' } } } }), (lib, at) => readPart(map, lib, at)), /path/);
  });
  check("structured Part arguments: dynamic and same-batch edits preserve occurrence lifetimes", () => {
    for (const consumerFirst of [true, false]) {
      const map = hsonLiveMap.create({ parts: { parts: {} }, page: { document: '<main <i/>/>' } });
      const input = (title: string) => element(Hson.document`<hson-part lib=parts lib:at=x :x:data={${(Hson.data.from({ title })).toHson()}}/>`);
      map.batch(draft => {
        const consumer = () => draft.doc.must('page').content.insert({ kind: 'path', path: validate_document_path([0,0,1,0,0, 0]) }, 1, input('first'));
        const definition = () => draft.parts.must('parts').at([]).object.setKey('x', part('<hson:part:p data:x="%{x}" @:root title="^{x.title}" "^{x.title}"/>'));
        if (consumerFirst) { consumer(); definition(); } else { definition(); consumer(); }
      });
      const page = doc(map); assert.deepEqual(leaves(page.root()), ['first']);
      page.document.content.insert({ kind: 'path', path: [0,0,1,0,0, 0] }, 2, input('second'));
      const a = owner(map), id = a.libraries()[a.hostedRegistry().libraries.findIndex(entry => entry.name === 'page')]!;
      const second = a.documentOverlay(id).quidAtPath(validate_document_path([0,0,1,0,0, 0, 2]));
      page.document.content.replace({ kind: 'path', path: [0,0,1,0,0, 0] }, 1, input('replacement'));
      assert.deepEqual(leaves(page.root()), ['replacement', 'second']);
      assert.equal(a.documentOverlay(id).quidAtPath(validate_document_path([0,0,1,0,0, 0, 2])), second);
      page.document.content.remove({ kind: 'path', path: [0,0,1,0,0, 0] }, 1);
      assert.deepEqual(leaves(page.root()), ['second']);
      atomic(map, () => page.document.content.insert({ kind: 'path', path: [0,0,1,0,0, 0] }, 0,
        element('<hson-part lib=parts lib:at=x :x:data="null"/>')), /path/);
    }
  });

  for (const batch of [false, true]) check(`${batch ? "batch" : "direct"} equal Part replacement retires addressed identity and renews occurrence ownership`, () => {
    const map = hsonLiveMap.create({ parts: { parts: { plain: part('<hson:part:button/>'), styled: part('<hson:part:button/>', 'button{color:red}') } },
      page: { document: '<button @:keep/>' } });
    const page = doc(map), aggregate = owner(map), id = aggregate.libraries()[1]!, old = page.q("keep")!;
    const oldQuid = lookup(page, "keep")!.quid, graph = page.root();
    const replace = (member: string) => {
      const replacement = element(`<hson-part lib=parts lib:at=${member}/>`), target = { kind: "path" as const, path: validate_document_path([0,0,1,0]) };
      return batch ? map.batch(draft => draft.doc.must("page").graph({ domain: "graph", op: "replace-content", target, index: 0, replacement }))
        : page.document.content.replace(target, 0, replacement);
    };
    assert.equal(replace("plain").changed, true); assert.equal(old.active, false); assert.equal(page.q("keep"), undefined);
    assert.equal(aggregate.documentOverlay(id).pathForQuid(oldQuid), undefined); assert.deepEqual(page.root(), graph);
    const first = aggregate.documentScopes(id)!.occurrences[0]!;
    assert.equal(replace("plain").changed, true); assert.equal(map.rev, 2);
    assert.notEqual(aggregate.documentScopes(id)!.occurrences[0]!.lifetime, first.lifetime);
    assert.equal(replace("styled").changed, true); assert.equal(map.rev, 3); assert.match(page.css.snapshot(), /color:red/);
    const styledQuid = aggregate.documentOverlay(id).quidAtPath(validate_document_path([0,0,1,0,0]))!;
    assert.ok(styledQuid); assert.notEqual(styledQuid, oldQuid); assert.deepEqual(page.root(), graph);
    assert.equal(replace("plain").changed, true); assert.equal(map.rev, 4); assert.equal(page.css.snapshot(), "");
    assert.equal(aggregate.documentOverlay(id).pathForQuid(styledQuid), undefined); assert.deepEqual(page.root(), graph);
    assert.ok(aggregate.identityEpoch().issued().has(oldQuid)); assert.ok(aggregate.identityEpoch().issued().has(styledQuid));
  });
  check("Part replacement retires its old QUAD while retaining independent ancestor CSS", () => {
    const map = hsonLiveMap.create({ parts: { parts: { styled: part('<hson:part:button/>', 'button{color:red}') } },
      page: { document: '<main @:ancestor <button @:keep/>/>' } });
    const page = doc(map), ancestor = page.q("ancestor")!, old = page.q("keep")!;
    page.css.sel("main").setMany({ "@:ancestor": { "border-top": "5px solid red" } });
    page.document.content.replace({ kind: "path", path: [0,0,1,0,0, 0] }, 0, element('<hson-part lib=parts lib:at=styled/>'));
    assert.equal(old.active, false); assert.equal(ancestor.active, true); assert.match(page.css.snapshot(), /color:red/);
    assert.match(page.css.snapshot(), /border-top:5px solid red/);
    ancestor.at([0]).delete();
    assert.doesNotMatch(page.css.snapshot(), /color:red/); assert.match(page.css.snapshot(), /border-top:5px solid red/);
    atomic(map, () => ancestor.delete());
  });



  for (const batch of [false,true]) check(`${batch ? "batch graph" : "direct"} graph-equivalent Part effects fail atomically and retain reentrant inner work`, () => {
    const fixture=(extraCss='')=>hsonLiveMap.create({parts:{ parts: {x:part('<hson:part:button/>',`button{color:red}${extraCss}`)} },state:{json:{n:0}},page:{document:'<button/>'}});
    const replace=(map:LiveMap)=>{
      const replacement=element('<hson-part lib=parts lib:at=x/>');
      return batch?map.batch(draft=>{const selected=draft.doc.must("page");if(selected.mode!=="document")throw Error("document");return selected.graph({domain:"graph",op:"replace-content",target:{kind:"path",path:validate_document_path([0,0,1,0])},index:0,replacement});})
        :doc(map).document.content.replace({kind:"path",path:[0,0,1,0]},0,replacement);
    };
    const exhausted=fixture();allocator(owner(exhausted).identityEpoch().owner,()=>"invalid");
    try{atomic(exhausted,()=>replace(exhausted),/No available destination QUID for scoped composition/);}finally{allocator(owner(exhausted).identityEpoch().owner,undefined);}
    const coexist=fixture('@keyframes clash{from{opacity:0}}');doc(coexist).css.stylesheet('@keyframes clash{from{opacity:1}}');
    assert.equal(replace(coexist).changed,true);assert.equal(doc(coexist).css.keyframes.has('clash'),false);
    const managed=fixture(),manager={};owner(managed).claimManagement(manager);
    try{atomic(managed,()=>replace(managed),batch?/batch is unavailable while this map is managed/:/exclusive Locus authority/);}finally{owner(managed).releaseManagement(manager);}
    const reentrant=fixture(),beforeGraph=doc(reentrant).root();let entered=false,after:ReturnType<LiveMap["capture"]>|undefined,commits=0;
    const off=reentrant.commits.observe(()=>commits++);
    allocator(owner(reentrant).identityEpoch().owner,()=>{if(!entered){entered=true;reentrant.data.must("state").at(["n"]).set(1);after=reentrant.capture();}return "123456789";});
    try{assert.throws(()=>replace(reentrant),/changed during capture/);}finally{allocator(owner(reentrant).identityEpoch().owner,undefined);off();}
    assert.equal(entered,true);assert.deepEqual(reentrant.capture(),after);assert.deepEqual(doc(reentrant).root(),beforeGraph);assert.equal(doc(reentrant).css.snapshot(),"");
    assert.equal(reentrant.rev,1);assert.equal(commits,1);assert.equal(owner(reentrant).identityEpoch().issued().size,0);
  });

  check("Part collections are inert; authored documents eagerly realize nested exact coordinates", () => {
    const key = 'name_quoted', lib = 'part-Snow';
    const map = hsonLiveMap.create({
      [lib]: { parts: { [key]: part('<hson:part:nav @:local str:value=%{value} <hson-part lib:at=leaf :value:str=^{value}/>/>'), leaf: part('<hson:part:button @:local "%{value}"/>'),
        missing: part('<hson:part:p <hson-part lib=absent lib:at=x/>/>') } },
      page: { document: `<main @:page <hson-part @:first lib=${lib} lib:at=${key} :value:str="one"/> <hson-part lib=${lib} lib:at=${key} :value:str="two"/>/>` },
    });
    const page = doc(map), first = page.q("first")!;
    assert.deepEqual(leaves(page.root()), ["one", "two"]); assert.equal(first.path().at(-1), 0);
    assert.doesNotMatch(JSON.stringify(page.root()), /hson-part/);
    assert.match(page.q("local")!.snap()!, /two/); assert.ok(page.q("page")); assert.equal("source" in page, false);
    assert.equal("template" in map, false); assert.equal("compose" in map, false);
    const before = page.root(), ledger = owner(map).identityEpoch().issued();
    const parts = map.parts.must(lib);
    atomic(map, () => parts.at(["leaf", "document"]).set('<hson:part:i "edited definition"/>'), /Immutable Part/);
    assert.deepEqual(page.root(), before); assert.equal(owner(map).identityEpoch().issued().size, ledger.size);
    const scoped = owner(map).scopedDocumentState(owner(map).libraries()[1]!);
    assert.deepEqual(leaves(scoped.root), ["one", "two"]);
    assert.equal(scoped.scopes.occurrences.length, 4);
    // Complete initial scopes cannot silently fall back to the flat public cut.
    assert.throws(() => map.cut({ documents: ["page"], data: [] }), /Echo or a Locus cut/);
  });
  check("native template remains an ordinary native template, separate from construction connectors", () => {
    const map = hsonLiveMap.create({ page: { document: '<main <template <p "Kept"/>/>/>' } });
    assert.match(doc(map).render(), /<template><p>Kept<\/p><\/template>/);
    assert.doesNotMatch(JSON.stringify(doc(map).root()), /hson-part/);
  });
  check("missing and unavailable Parts fail immediately and do not publish a delayed consumer", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:p/>') } } });
    for (const connector of ['<hson-part lib=missing lib:at=x/>', '<hson-part lib=parts lib:at=missing/>', '<hson-part lib:at=x/>', '<hson-part lib=parts/>']) {
      atomic(map, () => map.admit({ bad: { document: connector } }).commit); assert.throws(() => map.doc.must("bad"));
    }
    map.admit({ missing: { parts: { x: part('<hson:part:i/>') } } }); assert.throws(() => map.doc.must("bad"));
    // One topology candidate resolves definitions regardless of entry order.
    map.admit({ page: { document: '<hson-part lib=later lib:at=x/>' }, later: { parts: { x: part('<hson:part:aside/>') } } });
    const realized = body_root(doc(map).root()); assert.ok(is_Node(realized)); assert.equal(realized.$_tag, "aside");
  });
  check("parameters preserve scalar values through nested Data forwarding and exact attribute text", () => {
    for (const value of ['"<& 雪💚', "", 7, -0, true, false, null]) {
      const connector = Hson.document`<hson-part lib:at=parts/outer :value:data={${Hson.data.from(value).toHson()}}/>`;
      const map = hsonLiveMap.create({ parts: { parts: {
        outer: part('<hson:part:section data:local=%{value} title=^{local} data-note="prefix:^{local}:end" <hson-part lib:at=leaf :value:data=^{local}/>/>'),
        leaf: part('<hson:part:button data:local=%{value} title=^{local} "^{local}"/>'),
      } }, page: { document: connector } });
      const root = doc(map).root(), outer = body_root(root); if (!is_Node(outer)) throw Error("outer");
      const expected = Object.is(value, -0) ? "-0" : String(value);
      const title = value === true ? "title" : value === false || value === null ? undefined : expected;
      assert.equal(outer.$_attrs?.title, title);
      assert.equal(outer.$_attrs?.["data-note"], `prefix:${expected}:end`);
      assert.deepEqual(leaves(root), [expected]);
      const html = realize_document(root, []); assert.doesNotMatch(html, /<雪|<script|hson-part/);
      assert.equal(doc(map).render(), html);
      if (typeof value === "string" && value) { assert.match(html, /&lt;/); assert.match(html, /&amp;/); assert.match(html, /&quot;/); }
    }
  });
  check("parameters reject missing, unknown, malformed, structural and invalid placement inputs atomically", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:p title="%{required}" "%{required}"/>'),
      malformed: part('<hson:part:p "%{bad..name}"/>'), script: part('<hson:part:script "%{code}"/>'), handler: part('<hson:part:p onclick="%{code}"/>') } } });
    for (const source of ['<hson-part lib=parts lib:at=x/>', '<hson-part lib=parts lib:at=x :required:str="ok" :extra:str="x"/>',
      '<hson-part lib=parts lib:at=malformed/>',
      '<hson-part lib=parts lib:at=x :required:str="ok" "content"/>', '<hson-part lib=parts lib:at=script :code:str="bad"/>', '<hson-part lib=parts lib:at=handler :code:str="bad"/>']) atomic(map, () => map.admit({ bad: { document: source } }).commit);
    const style = hsonLiveMap.create({ parts: collection({ style: part('<hson:part:p style="color:%{color}"/>') }) });
    atomic(style, () => style.admit({ bad: { document: '<hson-part lib=parts lib:at=style :color:str="red"/>' } }),
      /placeholders in style attributes/);
    const opaque: HsonNode = { $_tag: "hson-part", $_attrs: { lib: "parts", at: "x", style: { color: "red" } }, $_content: [] };
    atomic(map, () => map.admit({ bad: { document: { $_tag: ROOT_TAG, $_content: [opaque] } } }).commit, /parameter/);
  });
  check("ordinary runtime insertion and replacement realize before the first publication", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:section <button "%{value}"/>/>') } }, page: { document: '<main <i/>/>' } });
    let seen = 0; const off = map.commits.observe(() => { seen++; assert.doesNotMatch(JSON.stringify(doc(map).root()), /hson-part/); });
    try {
      doc(map).document.content.insert({ kind: "path", path: [0,0,1,0,0, 0] }, 1, element('<hson-part lib=parts lib:at=x :value:str="inserted"/>'));
      assert.deepEqual(leaves(doc(map).root()), ["inserted"]);
      doc(map).document.content.replace({ kind: "path", path: [0,0,1,0,0, 0] }, 1, element('<hson-part lib=parts lib:at=x :value:str="replaced"/>'));
      assert.deepEqual(leaves(doc(map).root()), ["replaced"]);
    } finally { off(); }
    assert.equal(seen, 2);
    atomic(map, () => doc(map).document.content.insert({ kind: "path", path: [0,0,1,0,0, 0] }, 0, element('<hson-part lib=parts lib:at=absent/>')));
  });


  check("reentrant connector input capture rejects the outer edit and preserves accepted inner data work", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:p/>') } }, state: { json: { n: 0 } }, page: { document: '<main <i/>/>' } });
    const before = doc(map).root(); let entered = false;
    const connector = new Proxy(element('<hson-part lib=parts lib:at=x/>'), { ownKeys(target) {
      if (!entered) { entered = true; map.data.must("state").at(["n"]).set(1); }
      return Reflect.ownKeys(target);
    } });
    assert.throws(() => doc(map).document.content.insert({ kind: "path", path: [0,0,1,0,0, 0] }, 1, connector), /changed/);
    assert.equal(entered, true); assert.equal(map.data.must("state").at(["n"]).snap(), 1);
    assert.deepEqual(doc(map).root(), before); assert.equal(map.rev, 1);
  });
  check("batch construction reads coherent final Part definitions in either operation order", () => {
    for (const consumerFirst of [true, false]) {
      const map = hsonLiveMap.create({ parts: { parts: {} }, page: { document: '<main <i/>/>' } });
      map.batch(draft => {
        const consumer = () => draft.doc.must("page").content.insert({ kind: "path", path: validate_document_path([0,0,1,0,0, 0]) }, 1, element('<hson-part lib=parts lib:at=x/>'));
        const definition = () => draft.parts.must("parts").at([]).object.setKey("x", part('<hson:part:p "new"/>'));
        if (consumerFirst) { consumer(); definition(); } else { definition(); consumer(); }
      });
      assert.deepEqual(leaves(doc(map).root()), ["new"]);
    }
  });
  check("cycles, malformed Part roots, schemas and bounded traversal fail atomically", () => {
    const map = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:p <hson-part lib:at=y/>/>'), y: part('<hson:part:i <hson-part lib:at=x/>/>') } } });
    atomic(map, () => map.admit({ bad: { document: '<hson-part lib=parts lib:at=x/>' } }).commit, /cycle/);
    assert.throws(() => hsonLiveMap.create({ parts: collection({ bad: part('<hson:part:p/> <q/>') }) }), /one ordinary/);
    const shell = parse_authored_document_library('<main <hson-part lib=parts lib:at=x/>/>');
    assert.throws(() => expand_document_composition("shell", () => ({ root: shell.root }), document_composition_options({ maxDepth: 2 }),
      () => ({ root: parse_authored_document_library('<section <b/>/>').root })), /depth/);
    for (const limits of [{ maxNodes: 1 }, { maxCharacters: 1 }]) assert.throws(() => expand_document_composition("shell", () => ({ root: shell.root }), document_composition_options(limits),
      () => ({ root: parse_authored_document_library('<p/>').root })), /limit/);
    assert.throws(() => document_composition_options({ configuration: { as: "old" } }), /Unknown/);
    assert.equal(document_composition_options({ configuration: { q: "new" } }).configuration?.q, "new");
  });
  check("private structural q promotion remains explicit and the former control fails at every depth", () => {
    const parts = hsonLiveMap.create({ parts: { parts: { x: part('<hson:part:section @:body as="authored" <b @:label "Text"/>/>') } } });
    const shell = parse_authored_document_library('<main @:shell <hson-part @:slot lib=parts lib:at=x/>/>');
    const result = expand_document_composition("shell", () => ({ root: shell.root, quads: shell.declarations }),
      document_composition_options({ configuration: { at: { slot: { at: { label: { q: "caption" } } } } } }), (lib, at) => readPart(parts, lib, at));
    assert.deepEqual(result.quads?.map(entry => entry.name), ["caption", "shell", "slot"]);
    assert.match(JSON.stringify(result.root), /"as":"authored"/);
    for (const configuration of [{ as: "old" }, { at: { slot: { as: "old" } } }, { at: { slot: { at: { label: { as: "old" } } } } }])
      assert.throws(() => document_composition_options({ configuration }), /Unknown/);
  });
  check("canonical restore is source-free and rejects residual construction instructions", () => {
    const map = hsonLiveMap.create({ page: { document: '<main/>' } });
    const snapshot = structuredClone(map.capture());
    const forged = { ...snapshot, libraries: snapshot.libraries.map(entry => ({ ...entry, root: { ...entry.root, payload: entry.root.payload.replace('main', 'hson-part') } })) };
    assert.throws(() => install_libraries_snapshot(forged));
    assert.equal("source" in snapshot.libraries[0]!, false);
    assert.equal(ELEM_TAG, "_hson_elem");
  });
  styled_composition_cases(check);
  retained_composition_cases(check);
}

// The automatic-admission cut superseded inert-shell fixtures. Keep their
// distinct structural/configuration proofs at the existing private traversal,
// and their authority/Schema proofs at ordinary admission, without a source store.
function retained_composition_cases(check: (name: string, run: () => void) => void) {
  const source = (text: string) => {
    const parsed = text === "" ? { root: { $_tag: ROOT_TAG, $_content: [] }, declarations: [] } : parse_authored_document_library(text);
    return { root: parsed.root, quads: parsed.declarations };
  };
  const definitions = {
    panel: '<section @:panel title="Panel" <h2 @:heading "Default"/> <div @:body <hson-part @:action lib:at=primary/>/>/>',
    primary: '<button @:button title="Primary" "Go"/>', secondary: '<a @:button title="Secondary" "Alternate"/>',
  };
  const shell = '<main @:page <hson-part @:first lib=parts lib:at=panel/> <hson-part @:second lib=parts lib:at=panel/> <footer @:tail/>/>';
  const traverse = (text = shell, configuration?: DocumentCompositionOptions["configuration"]) => expand_document_composition("shell", () => source(text),
    document_composition_options(configuration === undefined ? undefined : { configuration }), (lib, at) => {
      const selected = lib === "other" && at === "secondary" ? '<aside @:button title="Other" "Other"/>' : lib === "parts" ? Reflect.get(definitions, at) : undefined;
      if (typeof selected !== "string") throw Error("Unknown Part"); return source(selected);
    });
  check("retained structural coverage: forest coordinates exact cross-collection context and one read per pair", () => {
    const selected = source('<button/>'); let reads = 0;
    const result = expand_document_composition("shell", () => source('"before" <i @:before/> <main @:page <hson-part @:one lib=ab lib:at=entry/> <hson-part @:two lib=ab lib:at=entry/> <footer @:tail/>/> <b @:after/> "after"'), document_composition_options(undefined),
      (lib, at) => { assert.equal(lib, "ab"); assert.equal(at, "entry"); reads++; return selected; });
    assert.equal(reads, 1);
    assert.throws(() => traverse('<hson-part lib=ab lib:at=""/>'), /written bare/);
    assert.deepEqual(result.quads, [{name:"after",path:[3]}, {name:"before",path:[1]}, {name:"one",path:[2,0,0]}, {name:"page",path:[2]}, {name:"tail",path:[2,0,2]}, {name:"two",path:[2,0,1]}]);
    assert.deepEqual(leaves(result.root), ["before", "after"]);
    for (const text of ['', '"" <i/> "text" <b/>', '"left" "right"', '<template <p/>/>']) assert.deepEqual(traverse(text).root, structuredClone(source(text).root));
  });
  check("retained structural coverage: reusable JS HsonData Transform and governed configurations are equivalent", () => {
    const first = { attrs: {title:"First"}, at: { heading: {q:"caption",text:"One"}, body:{at:{action:{use:{at:"secondary"},text:""}}} } };
    const configuration = {at:{first,second:{at:{action:{use:{lib:"other",at:"secondary"},text:"Cross"}}}}};
    const map = hsonLiveMap.create({config:{json:configuration}});
    const expected = traverse(shell, configuration), before = JSON.stringify(configuration);
    for (const input of [Hson.data.from(configuration).toHson(), Hson.data.from(hsonTransform.fromJson(configuration).toJson().value()).toHson(),
      map.data.must("config").must.hson(), JSON.parse(before)]) assert.deepEqual(traverse(shell, input), expected);
    assert.equal(JSON.stringify(configuration), before); assert.deepEqual(leaves(expected.root), ["One", "", "Default", "Cross"]);
    assert.deepEqual(expected.quads?.find(entry => entry.name === "caption")?.path, [0,0,0,0,0]);
    const shared = {at:{heading:{text:"Shared"}}};
    assert.deepEqual(leaves(traverse(shell,{at:{first:shared,second:shared}}).root), ["Shared","Go","Shared","Go"]);
    const hostile = traverse('<main <p @:constructor "First"/> <p @:__proto__ "Second"/>/>', JSON.parse('{"at":{"constructor":{"text":"One"},"__proto__":{"text":"Two"}}}'));
    assert.deepEqual(leaves(hostile.root), ["One","Two"]);
    assert.equal(is_Node(expected.root.$_content[0]) && is_Node(expected.root.$_content[0].$_content[0]) && is_Node(expected.root.$_content[0].$_content[0].$_content[0])
      ? expected.root.$_content[0].$_content[0].$_content[0].$_attrs?.title : undefined,"First");
    assert.equal(traverse(shell,{q:"page",at:{first:{q:"first"}}}).quads?.length,4);
  });
  check("retained structural coverage: exact configuration descriptors recursive scope cardinality and resource limits", () => {
    const cyclic: Record<string,unknown> = {}; cyclic.at = {first:cyclic};
    const accessor = {}; Object.defineProperty(accessor,"q",{enumerable:true,get(){throw Error("getter ran");}});
    const hidden = {}; Object.defineProperty(hidden,"text",{value:""});
    for (const configuration of [null, [], cyclic, accessor, hidden, {text:undefined}, {as:"legacy"},
      {at:{first:{use:{quad:"panel"}}}}, {at:{first:{use:{at:"panel",quad:"panel"}}}}, {at:{first:{use:{lib:"parts"}}}},
      {at:{first:{use:{at:"panel",lib:undefined}}}}, {at:{first:{attrs:{title:false}}}}, {at:{first:{q:false}}},
      {at:{first:{at:{"invalid name":{}}}}}, {at:{first:{at:{heading:{use:{at:"primary"}}}}}},
      {at:{heading:{}}}, {at:{first:{at:{tail:{}}}}}, {at:{first:{at:{body:{at:{heading:{}}}}}}},
      {at:{first:{at:{panel:{at:{panel:{}}}}}}}, {at:{first:{q:"renamed"}}}, {at:{first:{q:"page"}}},
      {q:"bad name"}, {q:""},
      {at:{first:{at:{heading:{q:"duplicate"}}},second:{at:{heading:{q:"duplicate"}}}}}]) {
      assert.throws(() => Reflect.apply(traverse,undefined,[shell,configuration]));
    }
    assert.equal(leaves(traverse(shell,Object.assign(Object.create(null),{at:{first:{at:{heading:{text:"Allowed"}}}}})).root)[0],"Allowed");
    for (const value of ['<p/>', 'garbage', Hson.data.from(null), Hson.data.from([]), Hson.data.from("text")]) assert.throws(() => Reflect.apply(traverse,undefined,[shell,value]));
    for (const key of ["maxDepth","maxNodes","maxCharacters"]) for (const value of [0,-1,1.5,NaN,Infinity,4_000_001]) assert.throws(() => document_composition_options({[key]:value}));
    const excessive: Record<string,unknown> = {}; let current = excessive;
    for (let i=0;i<130;i++) {const child={};current.at={target:child};current=child;}
    assert.throws(() => document_composition_options({configuration:excessive}), /depth/);
    assert.throws(() => document_composition_options({configuration:{text:"x".repeat(4_000_001)}}), /limit/);
    for (const text of ['', '"text"', '<i/> <b/>', '"before" <i/>']) assert.throws(() => traverse(text,{q:"received"}), /exactly one/);
    for(const q of ["constructor","__proto__","Pascal_Name"])assert.deepEqual(traverse('<p/>',{q}).quads,[{name:q,path:[0]}]);
  });
  check("retained structural coverage: root string customization empty text exact HTML SVG and identity stripping", () => {
    for (const configuration of [{}, {attrs:{title:"Changed"}}, {text:""}, {attrs:{title:""},text:"Read"}]) {
      const result = traverse('<p title="Default" "Text"/>',configuration);
      assert.equal(result.root.$_content[0] && is_Node(result.root.$_content[0]) ? result.root.$_content[0].$_attrs?.title : undefined, configuration.attrs?.title ?? "Default");
      assert.deepEqual(leaves(result.root), [configuration.text ?? "Text"]);
    }
    for (const text of ['<p/>','<p <b/>/>','<p "one" "two"/>']) assert.throws(() => traverse(text,{text:""}), /sole immediate/);
    for (const configuration of [{attrs:{missing:"x"}}, {attrs:{style:"color:red"}}]) assert.throws(() => traverse('<p title="Default" "Text"/>',configuration));
    const html = {root:normalize_document_root(hsonTransform.fromTrustedHtml('<p title="Default">Text</p>').toNode())};
    const result = expand_document_composition("html",()=>html,document_composition_options({configuration:{attrs:{title:""},text:""}}),()=>{throw Error("unused");});
    assert.deepEqual(result.root,traverse('<p title="Default" "Text"/>',{attrs:{title:""},text:""}).root);
    const svg = traverse('<svg viewBox="0 0 1 1"/>',{attrs:{viewBox:"0 0 2 2"}});
    assert.match(JSON.stringify(svg.root),/0 0 2 2/);
    const exact = parse_hson_exact_runtime('<main @000009001 <p @000009002 "Text"/>/>',{allowTopLevelDocumentText:true});
    const stripped = expand_document_composition("exact",()=>({root:exact}),document_composition_options(undefined),()=>{throw Error("unused");});
    assert.doesNotMatch(JSON.stringify(stripped.root),/quid|00000900/);
  });
  check("retained admission coverage: direct indirect and cross-collection cycles exact controls and ungoverned sources", () => {
    for (const [a,b] of [['<hson:part:section <hson-part lib:at=a/>/>','<hson:part:aside/>'], ['<hson:part:section <hson-part lib:at=b/>/>','<hson:part:aside <hson-part lib:at=a/>/>'],
      ['<hson:part:section <hson-part lib=other lib:at=b/>/>','<hson:part:aside <hson-part lib=parts lib:at=a/>/>']]) {
      const map=hsonLiveMap.create({parts:{ parts: {a:part(a),b:part(b)} },other:{ parts: {b:part(b)} }});
      atomic(map,()=>map.admit({bad:{document:'<hson-part lib=parts lib:at=a/>'}}).commit,/cycle/);
    }
    const map=hsonLiveMap.create({parts:{ parts: {one:part('<hson:part:p/>')} },ordinary:{json:{one:part('<hson:part:p/>')}},other:{document:'<p/>'}});
    for (const [controls, issue] of [
      ['lib=ordinary lib:at=one', /not a governed Part collection/],
      ['lib=other lib:at=one', /not a governed Part collection/],
      ['LIB="parts" lib:AT="one"', /requires lib:at/],
      ['lib=parts lib:at=One', /Unknown Part member/],
      ['lib=parts quad="one"', /requires lib:at/],
      ['lib="" lib:at=one', /written bare/],
    ] as const) atomic(map, () => map.admit({bad:{document:`<hson-part ${controls}/>`}}).commit, issue);
    assert.throws(()=>map.admit({bad:{document:'<hson-part lib=parts lib=other lib:at=one/>'}}));
    const privateCycle=source('<section <hson-part @:loop lib:at=safe/>/>');
    assert.throws(()=>expand_document_composition("shell",()=>source('<hson-part @:slot lib=parts lib:at=outer/>'),
      document_composition_options({configuration:{at:{slot:{at:{loop:{use:{at:"outer"}}}}}}}),(_lib,at)=>at==="outer"?privateCycle:source('<p/>')),/cycle/);
  });
  check("retained admission coverage: raw collection observations are detached and valid Schema remains governing", () => {
    const map=hsonLiveMap.create({parts:{ parts: {x:part('<hson:part:p/>')} },page:{document:'<main/>'}}),aggregate=owner(map);
    const raw=aggregate.root(aggregate.libraries()[0]!);
    const before=map.capture(),ledger=aggregate.identityEpoch().issued(),position=aggregate.hostedPosition();
    overwrite_hson_node(raw,hsonTransform.fromJson({x:part('<hson:part:p/>'),late:part('<p')}).toNode());
    assert.deepEqual(map.capture(),before);assert.equal(aggregate.identityEpoch().issued(),ledger);assert.deepEqual(aggregate.hostedPosition(),position);
    const schema=Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "p" content "empty">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
    map.admit({valid:{document:'<hson-part lib=parts lib:at=x/>',schema}});
    assert.equal(doc(map,"valid").schema.get(),schema);
    atomic(map,()=>doc(map,"valid").document.content.replace({kind:"path",path:[0,0,1,0]},0,element('<i/>')), { code: "SCHEMA_VALIDATION" });
    atomic(map,()=>map.parts.must("parts").at(["x","document"]).set('<hson:part:i/>'), /Immutable Part/);
    map.parts.must("parts").at([]).object.setKey("different", part('<hson:part:i/>'));
    atomic(map,()=>map.admit({bad:{document:'<hson-part lib=parts lib:at=different/>',schema}}).commit);
  });
  check("retained authority coverage: prepared discard stale reuse exclusive management and both incomplete identity phases", () => {
    const map=hsonLiveMap.create({parts:{ parts: {x:part('<hson:part:p/>')} },page:{document:'<main/>'}}),aggregate=owner(map),manager={};
    aggregate.claimManagement(manager);
    try {
      atomic(map,()=>map.admit({bad:{document:'<hson-part lib=parts lib:at=x/>'}}).commit,/exclusive/);
      const discarded=hostedAdd(map,manager,{discarded:{document:'<aside/>'}});aggregate.discard(discarded.transition);
      atomic(map,()=>aggregate.accept(discarded.transition,discarded.afterInstall),/discarded/);
      const stale=hostedAdd(map,manager,{stale:{document:'<i/>'}}),accepted=hostedAdd(map,manager,{accepted:{document:'<footer/>'}});
      aggregate.accept(accepted.transition,accepted.afterInstall);
      atomic(map,()=>aggregate.accept(accepted.transition,accepted.afterInstall),/already accepted/);
      atomic(map,()=>aggregate.accept(stale.transition,stale.afterInstall),/stale/);
    } finally {aggregate.releaseManagement(manager);}
    for(const phase of ["preflight","realize"]) {
      let entered=false;const attempt=()=>{entered=true;map.admit({bad:{document:'<hson-part lib=parts lib:at=x/>'}});};
      atomic(map,()=>aggregate.acquireLocalDocumentIdentity(aggregate.libraries()[1]!,validate_document_path([0,0,1,0,0]),mint_hson_node_quid(),{
        preflight(){if(phase==="preflight")attempt();return{apply(){},rollback(){},release(){}};},realize(){if(phase==="realize")attempt();},rollbackRealization(){},
      }),/incomplete identity/);assert.equal(entered,true);
    }
    atomic(map,()=>map.batch(()=>{map.admit({bad:{document:'<hson-part lib=parts lib:at=x/>'}});}),/batch|staged/i);
  });
  check("retained private traversal coverage: current shell landmarks survive moves and retired addresses reject", () => {
    const map=hsonLiveMap.create({layout:{document:'<main <p @:heading "Before"/> <aside/>/>'}}),layout=doc(map,"layout");
    layout.document.content.move({kind:"path",path:[0,0,1,0,0,0]},0,1);
    const result=compose(map,"layout","page",{configuration:{at:{heading:{text:"Moved"}}}});
    assert.deepEqual(lookup(result,"heading")?.path,[0,0,1,0,0,0,1]);assert.deepEqual(leaves(result.root()),["Moved"]);
    assert.notEqual(lookup(result,"heading")!.quid,lookup(layout,"heading")!.quid);
    const derived=compose(map,"page","derived");assert.deepEqual(derived.root(),result.root());assert.notEqual(lookup(derived,"heading")!.quid,lookup(result,"heading")!.quid);
    layout.document.content.replace({kind:"path",path:[0,0,1,0,0,0]},1,element('<p/>'));
    atomic(map,()=>compose(map,"layout","bad",{configuration:{at:{heading:{}}}}),/Unknown composition QUAD/);
    layout.css.sel('main').setProp('color','red');atomic(map,()=>compose(map,"layout","bad"),/managed stylesheet/);
  });
  check("retained admission coverage: one complete addition independent inline storage and selected empty/ordering/global CSS", () => {
    for(const css of [undefined,'','@layer first{}@layer second{}','@property --tone{syntax:"*";inherits:false}','@keyframes once{from{opacity:0}}']) {
      const map=hsonLiveMap.create({parts:{ parts: {x:part('<hson:part:a style=<color "blue"> "Text"/>',css),unused:part('<hson:part:p/>','p{--unvisited:yes}')} }}),aggregate=owner(map);
      const root=aggregate.root(aggregate.libraries()[0]!);let commits=0;
      const off=map.commits.observe(()=>{commits++;assert.doesNotMatch(JSON.stringify(doc(map).root()),/hson-part/);});
      try{map.admit({page:{document:'<main <hson-part lib=parts lib:at=x/> <hson-part lib=parts lib:at=x/>/>'}});}
      finally{off();}
      assert.equal(commits,1);assert.equal(map.rev,1);assert.deepEqual(aggregate.root(aggregate.libraries()[0]!),root);
      assert.equal(JSON.stringify(capture_semantic_state(aggregate).libraries[0]!.root),JSON.stringify(root));assert.doesNotMatch(doc(map).css.snapshot(),/unvisited/);
      const graph=aggregate.root(aggregate.libraries()[1]!);
      const main=body_root(graph);if(!is_Node(main)||!is_Node(main.$_content[0]))throw Error("main");
      const [a,b]=main.$_content[0].$_content;if(!is_Node(a)||!is_Node(b))throw Error("links");
      assert.notEqual(a,b);assert.notEqual(a.$_attrs,b.$_attrs);assert.notEqual(a.$_attrs?.style,b.$_attrs?.style);assert.notEqual(a.$_content,b.$_content);
      doc(map).document.attrs.set({kind:"path",path:[0,0,1,0,0,0,0]},'title','Edited');
      assert.equal(doc(map).document.attrs.get({kind:"path",path:[0,0,1,0,0,0,0]},'title'),'Edited');
      assert.equal(doc(map).document.attrs.get({kind:"path",path:[0,0,1,0,0,0,1]},'title'),undefined);
      if(css === undefined){assert.equal(doc(map).render(),realize_document(doc(map).root(),[]));assert.match(doc(map).render(),/color.*blue/);}
      else {assert.equal(doc(map).css.snapshot(),[css,css].join("\n\n"));assert.doesNotThrow(()=>doc(map).render());}
      assert.equal(aggregate.documentOverlay(aggregate.libraries()[1]!).size,2);
    }
    const structural=hsonLiveMap.create({parts:{ parts: {x:part('<hson:part:section <style "p{color:red}"/>/>')} },page:{document:'<hson-part lib=parts lib:at=x/>'}});
    assert.deepEqual(leaves(doc(structural).root()),['p{color:red}']);assert.equal(doc(structural).css.snapshot(),'');
  });
  check("retained authority coverage: configuration reflection and source reads fence every independently accepted inner change", () => {
    for(const phase of ["configuration","source"]) for(const change of ["data","identity","authority","topology"]) {
      const map=hsonLiveMap.create({parts:{ parts: {x:part('<hson:part:p/>')} },page:{document:'<main/>'}}),aggregate=owner(map);
      let entered=false,after:ReturnType<LiveMap["capture"]>|undefined;
      const inner=()=>{entered=true;
        if(change==="data")map.parts.must("parts").at([]).object.setKey("later", part('<hson:part:i/>'));
        else if(change==="identity")aggregate.acquireLocalDocumentIdentity(aggregate.libraries()[1]!,validate_document_path([0,0,1,0,0]),mint_hson_node_quid());
        else if(change==="authority")aggregate.setInitialHostedAuthority({...aggregate.hostedPosition().authority});
        else map.admit({inner:{document:'<aside/>'}});
        after=map.capture();
      };
      if(phase==="configuration") {
        const configuration=new Proxy({}, {ownKeys(target){if(!entered)inner();return Reflect.ownKeys(target);}});
        assert.throws(()=>compose(map,"page","bad",{configuration}),/changed during capture/);
      } else {
        const raw=aggregate.root(aggregate.libraries()[0]!),descriptor=Object.getOwnPropertyDescriptor(Reflect,"getOwnPropertyDescriptor")!,original=Reflect.getOwnPropertyDescriptor;
        Object.defineProperty(Reflect,"getOwnPropertyDescriptor",{...descriptor,value(input:object,key:PropertyKey){
          if(!entered&&key==="$_tag"&&Reflect.get(input,"$_tag")===ROOT_TAG)inner();return original(input,key);
        }});
        try{assert.throws(()=>map.admit({bad:{document:'<hson-part lib=parts lib:at=x/>'}}),/changed during capture/);}
        finally{Object.defineProperty(Reflect,"getOwnPropertyDescriptor",descriptor);}
      }
      assert.equal(entered,true);assert.deepEqual(map.capture(),after);assert.throws(()=>map.doc.must("bad"));
    }
  });
  check("retained authority coverage: published composition preserves independently accepted inner work", () => {
    const map=hsonLiveMap.create({parts:{ parts: {x:part('<hson:part:p/>')} },page:{document:'<main "Before"/>'}});
    const descriptor=Object.getOwnPropertyDescriptor(Object,"freeze")!,freeze=Object.freeze;let entered=false;
    Object.defineProperty(Object,"freeze",{...descriptor,value<T>(value:T):Readonly<T>{
      if(!entered&&typeof value==="object"&&value!==null&&Reflect.get(value,"name")==="derived"&&Object.hasOwn(value,"hsonSchema")){
        entered=true;map.parts.must("parts").at([]).object.setKey("later", part('<hson:part:i/>'));
      }return freeze(value);
    }});
    try{assert.deepEqual(leaves(compose(map,"page","derived").root()),["Before"]);}
    finally{Object.defineProperty(Object,"freeze",descriptor);}
    assert.equal(entered,true);assert.equal(map.rev,2);
  });
  check("retained authority coverage: a completed inner styled admission survives outer allocation rejection", () => {
    const map=hsonLiveMap.create({parts:{ parts: {x:part('<hson:part:p/>','p{color:red}')} }}),aggregate=owner(map);
    let entered=false,after:ReturnType<typeof capture_semantic_state>|undefined;
    allocator(aggregate.identityEpoch().owner,()=>{
      if(!entered){entered=true;map.admit({inner:{document:'<hson-part lib=parts lib:at=x/>'}});after=capture_semantic_state(aggregate);}
      return mint_hson_node_quid();
    });
    try{assert.throws(()=>map.admit({bad:{document:'<hson-part lib=parts lib:at=x/>'}}),/changed|stale/);}
    finally{allocator(aggregate.identityEpoch().owner,undefined);}
    assert.equal(entered,true);assert.deepEqual(capture_semantic_state(aggregate),after);assert.equal(map.rev,1);assert.equal(aggregate.identityEpoch().issued().size,1);
    assert.match(doc(map,"inner").css.snapshot(),/color:red/);assert.throws(()=>map.doc.must("bad"));
  });
}

import { capture_semantic_state } from "../helpers/semantic-state.mts";
import assert from "node:assert/strict";
import { Hson, hsonLiveHost, hsonLiveMap, type HsonAuthored, type LocusActionContext } from "../../src/index.js";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.js";
import { enumerate_livemap_issued_quids } from "../../src/api/livemap/livemap.identity-epoch.js";
import { parse_authored_document_library } from "../../src/api/livemap/livemap.document.quad-authoring.js";
import { direct_data_part_cases } from "./direct-data-admission-cases.mts";

const heading = { document: '<h1 hson:part "%{content}"/>' } as const;
const blank = { document: "<hr hson:part/>" } as const;
const definitions = { components: { parts: { heading, blank } }, ordinary: { json: { heading } } };

export async function parts_write_cases() {
  direct_data_part_cases();
  const renamed = hsonLiveMap.create({ parts: { parts: { x: { document: '<p hson:part data:model="%{style}" data:other="%{__proto__}" "^{model.title}:^{other}"/>' } } } });
  const protectedNames = Object.fromEntries([['style', Hson.data.from({ title: 'Own' })], ['__proto__', Hson.data.from(false)]]);
  const encoded = renamed.parts.parts.x.write(protectedNames);
  assert.match(encoded, /:style:data=/); assert.match(encoded, /:__proto__:data=/);
  renamed.admit({ page: { document: encoded } });
  assert.equal(renamed.doc.must('page').render(), '<!doctype html><html><head></head><body><p>Own:false</p></body></html>');

  const changed = hsonLiveMap.create({ parts: { parts: { x: { document: '<p hson:part "%{value}"/>' } } } });
  const scalarCapture = changed.parts.parts.x.write({ value: '<b/>' });
  assert.throws(() => changed.parts.parts.x.replace({ document: '<main hson:part doc:c="%{value}" <hson-part ^{c}/>/>' }), /Immutable Part/);
  const other = hsonLiveMap.create({ parts: { parts: { x: { document: '<main hson:part doc:c="%{value}" <hson-part ^{c}/>/>' } } } });
  assert.throws(() => other.admit({ bad: { document: scalarCapture } }), /receiving interface/);
  const documentCapture = other.parts.parts.x.write({ value: '<b/>' });
  assert.throws(() => changed.admit({ bad: { document: documentCapture } }), /receiving interface/);
  assert.equal(changed.doc('bad'), undefined);

  const optional = hsonLiveMap.create({ parts: { parts: {
    x: { document: '<p hson:part part:optional data:d="%{payload}" "^{d.title}"/>' },
  } } });
  for (const [name, value] of [['empty', {}], ['present', { title: 'Visible' }]] as const) {
    const written = optional.parts.parts.x.write({ payload: Hson.data.from(value) });
    assert.equal(written, `<hson-part lib:at=x lib=parts :payload:data={${Hson.data.from(value).toHson()}}/>`);
    optional.admit({ [name]: { document: Hson.document`<main ${written}/>` } });
    const result = optional.doc.must(name).render();
    assert.equal(result.includes('<p'), name === 'present');
    assert.doesNotMatch(result, /part:optional|hson-part|payload:data/);
  }

  const structured = hsonLiveMap.create({ components: { parts: { nav: { document: '<nav hson:part data:slide="%{payload}" title="^{slide.title}" "^{slide.no}"/>' } } } });
  const structuredAuthority = internal_livemap_aggregate_authority(structured);
  const structuredBefore = capture_semantic_state(structuredAuthority), structuredIssued = structuredAuthority.identityEpoch().issued();
  const slide = Hson.data.parse`<title "Navigation" no -0>`;
  const written: HsonAuthored = structured.parts.components.nav.write({ payload: slide });
  assert.equal(written, `<hson-part lib:at=nav lib=components :payload:data={${slide.toHson()}}/>`);
  const malformed = structured.parts.components.nav.write({ payload: "<broken" });
  assert.deepEqual(capture_semantic_state(structuredAuthority), structuredBefore);
  assert.equal(structuredAuthority.identityEpoch().issued(), structuredIssued);
  for (const args of [{ "payload:data": false }, { "payload:data": 1 }, { "payload:data": null },
    { payload: "ordinary", "payload:data": slide }, { "payload:data": slide, payload: "ordinary" }, { "lib:data": "null" }, { "Data:x": "null" }]) {
    assert.throws(() => Reflect.apply(structured.parts.components.nav.write, undefined, [args]));
  }
  assert.throws(() => structured.admit({ bad: { document: malformed } }));
  assert.deepEqual(capture_semantic_state(structuredAuthority), structuredBefore);
  structured.admit({ page: { document: Hson.document`<main ${written}/>` } });
  assert.match(structured.doc.must("page").render(), /title="Navigation">-0<\/nav>/);
  const map = hsonLiveMap.create(definitions), parts = map.parts.components;
  const authority = internal_livemap_aggregate_authority(map);
  const before = capture_semantic_state(authority);
  const issued = enumerate_livemap_issued_quids(authority.identityEpoch().issued());
  let commits = 0, watches = 0;
  const off = map.commits.observe(() => commits++), unwatch = parts.heading.watch(() => watches++);
  const args = { content: '"/><script>evil</script>\\\n\t&%{untouched}😀' };
  const originalContent = args.content;
  const invocation = parts.heading.write(args);
  const parsed = parse_authored_document_library(invocation).root.$_content[0];
  assert.equal(typeof parsed, "object");
  if (typeof parsed !== "object" || parsed === null) throw Error("Expected connector");
  assert.deepEqual(parsed.$_attrs, { at: "heading", ":content:str": args.content, lib: "components" });
  assert.equal(invocation, parts.at(["heading"]).write(args));
  for (const member of [parts.heading.present()!, parts.heading.asObject()!, parts.heading.at([]),
    parts.at([]).at(["heading"]), parts.at([]).asObject()!.present()!.at(["heading"]).asObject()!.at([])]) {
    assert.equal(member.write(args), invocation);
  }
  assert.equal(Object.isFrozen(parts.heading), true);
  assert.equal(parts.at, Object.getOwnPropertyDescriptor(parts, "at")!.value);
  assert.equal(parts.at, parts.at);
  const frozenWrite = Object.getOwnPropertyDescriptor(parts.heading, "write")!;
  assert.equal(frozenWrite.writable, false); assert.equal(frozenWrite.configurable, false);
  args.content = "later";
  assert.equal(parts.blank.write(), Hson.document`<hson-part lib=components lib:at=blank/>`);
  const nullRecord = Object.create(null);
  Object.defineProperty(nullRecord, "content", { value: "detached", enumerable: true });
  assert.equal(parts.heading.write(nullRecord), parts.heading.write({ content: "detached" }));
  for (const scalar of ["", " ", 0, -0, 0.25, Number.MAX_VALUE, true, false, null]) {
    const node = parse_authored_document_library(parts.heading.write({ content: scalar })).root.$_content[0];
    assert.ok(typeof node === "object" && node !== null);
    const kind = scalar === null ? "data" : typeof scalar === "string" ? "str" : typeof scalar === "number" ? "num" : "bool";
    assert.equal(node.$_attrs?.[`:content:${kind}`], scalar === null ? "{null}" : Object.is(scalar, -0) ? "-0" : String(scalar));
  }

  for (const value of [undefined, NaN, Infinity, -Infinity, {}, [], Symbol("bad"), 1n, () => "bad"]) {
    assert.throws(() => Reflect.apply(parts.heading.write, undefined, [{ content: value }]));
  }
  for (const value of [undefined, null, "text", 1, [], new Date(), Object.create({ inherited: "bad" })]) {
    assert.throws(() => Reflect.apply(parts.heading.write, undefined, [value]));
  }
  assert.throws(() => Reflect.apply(parts.heading.write, undefined, [{}, {}]));
  for (const name of ["", "bad name", "1bad", "x.y", "lib", "at", "style", "__proto__", "hson:quid", "hson:part", "_hson_attr_transit_x", "_hson_meta_attr_x"]) {
    assert.throws(() => parts.heading.write(Object.fromEntries([[name, "value"]])), name);
  }
  assert.throws(() => parts.heading.write({ [Symbol("bad")]: "value" }));
  assert.throws(() => parts.heading.write(Object.defineProperty({}, "content", { value: "hidden" })));
  let getterCalls = 0, coercions = 0;
  assert.throws(() => parts.heading.write({ get content() { getterCalls++; return "bad"; } }));
  assert.throws(() => Reflect.apply(parts.heading.write, undefined, [{ content: {
    toString() { coercions++; return "bad"; }, [Symbol.toPrimitive]() { coercions++; return "bad"; },
  } }]));
  assert.equal(getterCalls, 0); assert.equal(coercions, 0);
  // A nested invocation during descriptor capture is harmless and establishes no subscription.
  const recursive = new Proxy({ content: "outer" }, { getOwnPropertyDescriptor(target, key) {
    assert.equal(parts.blank.write(), parts.at(["blank"]).write());
    return Reflect.getOwnPropertyDescriptor(target, key);
  } });
  assert.equal(parts.heading.write(recursive), parts.heading.write({ content: "outer" }));
  assert.deepEqual(capture_semantic_state(authority), before);
  assert.deepEqual(enumerate_livemap_issued_quids(authority.identityEpoch().issued()), issued);
  assert.equal(commits, 0); assert.equal(watches, 1); off(); unwatch();

  for (const location of [parts, parts.at([]), parts.heading.at(["document"]),
    map.data.ordinary, map.data.ordinary.at(["heading"])]) {
    assert.equal("write" in location, false);
  }
  assert.throws(() => parts.at(["heading", "css"] as never), /field access/);
  map.batch(writer => {
    assert.equal("write" in writer.parts.components, false);
    assert.equal("write" in writer.parts.components.heading, false);
    assert.equal("write" in writer.parts.components.at(["blank"]), false);
  });
  assert.throws(() => Reflect.get(parts, "unknown"), /Unknown Part member/);
  const unknown = parts.at(["unknown"]);
  assert.throws(() => unknown.write(), /Unknown Part member/);
  parts.at([]).object.setKey("unknown", blank);
  assert.equal(unknown.write(), parts.at(["unknown"]).write());
  const retained = parts.heading;
  assert.throws(() => retained.delete(), /Immutable Part/);
  assert.throws(() => parts.at([]).object.setKey("heading", heading), /Immutable Part/);
  assert.equal(retained.write({ content: "again" }), parts.heading.write({ content: "again" }));

  for (const trap of ["getPrototypeOf", "ownKeys", "getOwnPropertyDescriptor"] as const) {
    const hostile = new Proxy({ content: "outer" }, { [trap](target: object, key: PropertyKey) {
      parts.at([]).object.setKey(trap, { document: `<hr hson:part title="${trap}"/>` });
      return trap === "getPrototypeOf" ? Reflect.getPrototypeOf(target)
        : trap === "ownKeys" ? Reflect.ownKeys(target) : Reflect.getOwnPropertyDescriptor(target, key);
    } });
    assert.throws(() => retained.write(hostile), /changed during capture/);
    assert.equal(parts.at([trap]).snap()!.document, `<hr hson:part title="${trap}"/>`, "accepted inner work survives");
  }

  // Source is detached from both caller arguments and the originating definitions.
  assert.throws(() => retained.replace({ document: '<h3 hson:part "%{content}"/>' }), /Immutable Part/);
  const receiving = hsonLiveMap.create({ components: { parts: {
    heading: { document: '<h2 hson:part title="%{content}" "%{content}"/>' }, blank,
    scalars: { document: '<p hson:part n="%{count}" enabled="%{enabled}" empty="%{empty}" "%{ExactCase}:%{count}:%{enabled}:%{empty}"/>' },
  } } });
  receiving.admit({ page: { document: Hson.document`<section ${invocation} ${parts.blank.write()}/>` } });
  const pageText = JSON.stringify(receiving.doc.must("page").root());
  assert.equal(receiving.doc.must("page").at([1, 0, 0]).asElement()!.attrs.get("title"), originalContent);
  assert.ok(pageText.includes("h2")); assert.ok(pageText.includes("evil"));
  assert.ok(!pageText.includes('"$_tag":"script"')); assert.ok(!pageText.includes("later"));
  for (const parameters of [undefined, { content: "ok", extra: "bad" }]) {
    assert.throws(() => receiving.admit({ invalid: { document: parameters === undefined ? retained.write() : retained.write(parameters) } }), /is missing|received unexpected/);
    assert.equal(receiving.doc("invalid"), undefined);
  }
  const scalarSource = receiving.parts.components.scalars.write({ ExactCase: "Mixed", count: 3, enabled: true, empty: null });
  receiving.admit({ scalarPage: { document: scalarSource } });
  assert.match(JSON.stringify(receiving.doc.must("scalarPage").root()), /Mixed:3:true:null/);
  assert.throws(() => receiving.admit({ wrongCase: { document: receiving.parts.components.scalars.write({
    exactcase: "wrong", count: 3, enabled: true, empty: null,
  }) } }), /received unexpected scalar input/);
  const incompatible = hsonLiveMap.create();
  assert.throws(() => incompatible.admit({ page: { document: invocation } }));
  assert.equal(incompatible.doc("page"), undefined);
  const oddLibrary = 'lib"\\<&\n', oddMember = 'part"\\<&\n';
  assert.throws(() => hsonLiveMap.create({ [oddLibrary]: { parts: { blank } } }), /Library name .*governed Hson identifier/);
  for (const member of [oddMember, ""]) {
    assert.throws(() => hsonLiveMap.create({ parts: { parts: { [member]: blank } } }), /Part name .*governed Hson identifier/);
  }
  const library = "Lib_1", member = "Part-2";
  const qualified = hsonLiveMap.create({ [library]: { parts: { [member]: blank } } });
  const source = qualified.parts.must(library).at([member]).write();
  const result = hsonLiveMap.create({ [library]: { parts: { [member]: blank } }, page: { document: source } });
  assert.match(JSON.stringify(result.doc.page.root()), /hr/);

  let readWrite: (() => HsonAuthored) | undefined;
  const locus = hsonLiveMap.locus.create(definitions);
  const application = hsonLiveHost.create({ name: "parts-write", actions: {
    inspect: { target: "host", authority: "locus", handler(context: LocusActionContext) {
      const components = context.parts.must("components");
      const read = components.at(["blank"]);
      const named: unknown = Reflect.get(components, "blank");
      assert.ok(typeof named === "object" && named !== null && "write" in named && typeof named.write === "function");
      assert.equal("set" in named, false); assert.equal("delete" in named, false);
      readWrite = read.write;
      assert.equal(readWrite(), parts.blank.write());
      assert.equal(named.write(), readWrite());
    } },
  } });
  application.bind(locus);
  const locusWrite = locus.parts.components.blank.write;
  try {
    assert.equal(locusWrite(), parts.blank.write());
    assert.equal((await application.actions.invokeOn(locus, "inspect")).state, "succeeded");
    await assert.rejects(locus.parts.components.blank.delete(), /Immutable Part/);
    await assert.rejects(locus.parts.components.at([]).object.setKey("blank", blank), /Immutable Part/);
    assert.equal(locusWrite(), readWrite!());
    await locus.stage(writer => assert.equal("write" in writer.parts.components.blank, false));
    const disposalArgs = new Proxy({}, { ownKeys() { locus.dispose(); return []; } });
    assert.throws(() => locus.parts.components.blank.write(disposalArgs), /disposed/i);
    assert.throws(locusWrite, /disposed/i); assert.throws(readWrite!, /disposed/i);
  } finally { await application.dispose(); locus.dispose(); }

  // Existing admission owns nested occurrence lifetimes, local QUADs, and CSS.
  const styled = hsonLiveMap.create({ components: { parts: {
    leaf: { document: '<b hson:part @:root "leaf"/>', css: { color: "blue" } },
    panel: { document: '<article hson:part @:root <hson-part @:child lib:at=leaf/>/>', css: { color: "red" } },
  } } });
  const styledAuthority = internal_livemap_aggregate_authority(styled);
  const styledBefore = capture_semantic_state(styledAuthority);
  const styledIssued = enumerate_livemap_issued_quids(styledAuthority.identityEpoch().issued());
  const panel = styled.parts.components.panel.write();
  assert.deepEqual(capture_semantic_state(styledAuthority), styledBefore);
  assert.deepEqual(enumerate_livemap_issued_quids(styledAuthority.identityEpoch().issued()), styledIssued);
  styled.admit({ page: { document: Hson.document`<main ${panel} ${panel}/>` } });
  const occurrences = styledAuthority.documentScopes(styledAuthority.libraries()[1]!)!.occurrences;
  assert.equal(occurrences.length, 4);
  assert.equal(new Set(occurrences.map(item => item.lifetime)).size, 4);
  assert.equal(new Set(occurrences.map(item => item.rootQuid)).size, 4);
  assert.equal(new Set(occurrences.flatMap(item => item.bindings.filter(binding => binding.name === "root").map(binding => binding.quid))).size, 4);
  assert.equal(occurrences.filter(item => item.parent !== null).length, 2);
  const stylesheet = styled.doc.must("page").css.snapshot();
  for (const occurrence of occurrences) assert.ok(stylesheet.includes(occurrence.rootQuid + '"]'));
  assert.doesNotMatch(stylesheet, /@scope/);
}

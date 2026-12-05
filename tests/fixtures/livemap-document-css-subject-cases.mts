import { enumerate_livemap_issued_quids } from "../../src/api/livemap/livemap.identity-epoch.ts";

import { restore_test_semantic_state } from "../helpers/semantic-restore.mts";
import { replace_structured_fixture, structured_css_fixture as fixture_sheet } from "../helpers/structured-css-fixture.mts";
import assert from "node:assert/strict";
import { bind_locus_http, hsonLiveMap } from "../../src/index.ts";
import { install_libraries_snapshot } from "../../src/api/livemap/index.ts";
import { internal_livemap_aggregate_authority as owner } from "../../src/api/livemap/livemap.internal.ts";
import { make_livemap_from_authored_libraries_internal as authored } from "../../src/api/livemap/livemap.libraries.ts";
import { lookup_document_quad_internal as lookup } from "../../src/api/livemap/livemap.document.quad.ts";
import { validate_document_path as path } from "../../src/api/livemap/livemap.document.path.ts";
import { set_livemap_quid_candidate_source_for_tests as allocations } from "../../src/api/livemap/livemap.quid-allocation.ts";
import { structured_css_fixture } from "../helpers/structured-css-fixture.mts";
import { decode_portable_document_stylesheet, encode_portable_document_stylesheet } from "../../src/internal/css/portable-document-stylesheet.ts";
import { document_css_subject_identities } from "../../src/internal/css/css-identity-translation.ts";
import { assert_subject_free_portable_css_operation } from "../../src/internal/css/portable-document-operations.ts";
import { create_registry_locus_internal } from "../../src/api/locus/locus.registry.ts";
import { echo_map_internal } from "../../src/internal/governor-maps.ts";
import { decode_portable_aggregate_commit } from "../../src/api/livemap/livemap.hosted.ts";
import type { LiveMap } from "../../src/types/livemap.types.ts";

const selector = (quid: string) => `[hson\\:quid="${quid}"]`;
const target = (...segments: number[]) => ({ kind: "path" as const, path: path([0, 0, 1, 0, ...segments]) });
function page(map: LiveMap, name = "page") {
  const result = map.doc.must(name); if (result.mode !== "document") throw Error("document"); return result;
}
function fixture(full = false) {
  const map = hsonLiveMap.fromLibraries({ page: { document: full ? '<html <head/> <body <button/> <aside/> <span/>/>/>' : '<main <button/> <aside/> <span/>/>' } });
  const aggregate = owner(map), library = aggregate.libraries()[0]!;
  aggregate.acquireLocalDocumentIdentity(library, path(full ? [0, 0, 1, 0, 0] : [0, 0, 1, 0, 0, 0, 0]), "123456789");
  replace_structured_fixture(page(map), `${selector("123456789")}{color:red}.ordinary{color:blue}`);
  return map;
}
function assertCurrentCss(map: LiveMap, expectedPaths: readonly (readonly number[])[] = [[0, 0, 1, 0, 0, 0, 0]]) {
  const aggregate = owner(map), index = aggregate.hostedRegistry().libraries.filter(entry => entry.scope === undefined).findIndex(entry => entry.name === "page");
  const library = aggregate.libraries()[index]!, overlay = aggregate.documentOverlay(library);
  const demands = document_css_subject_identities(encode_portable_document_stylesheet(aggregate.stylesheet(library)), "outbound");
  assert.equal(demands.length, expectedPaths.length);
  for (const coordinate of expectedPaths) {
    const quid = overlay.quidAtPath(path(coordinate)); assert.ok(quid); assert.ok(demands.includes(quid));
    assert.deepEqual(overlay.pathForQuid(quid), coordinate); assert.ok(aggregate.identityEpoch().issued().has(quid));
  }
  return demands;
}
function atomic(map: LiveMap, run: () => unknown, reason?: RegExp) {
  const aggregate = owner(map), before = map.capture(), ledger = aggregate.identityEpoch().issued();
  const roots = aggregate.libraries().map(id => aggregate.root(id));
  const overlays = aggregate.libraries().map(id => aggregate.documentOverlay(id));
  let events = 0, positions = 0;
  const stop = map.commits.observe(() => events++), stopPosition = aggregate.observeAuthorityPosition(() => positions++);
  try { if (reason === undefined) assert.throws(run); else assert.throws(run, reason); } finally { stop(); stopPosition(); }
  assert.deepEqual(map.capture(), before); assert.equal(aggregate.identityEpoch().issued(), ledger);
  assert.deepEqual(aggregate.libraries().map(id => aggregate.root(id)), roots);
  aggregate.libraries().forEach((id, index) => assert.equal(aggregate.documentOverlay(id), overlays[index]));
  assert.equal(events, 0); assert.equal(positions, 0);
}

export async function document_css_subject_cases(check: (name: string, run: () => void | Promise<void>) => Promise<void>) {
  await check("ordinary CSS lookalikes survive admission capture and fresh restoration beside genuine subjects", () => {
    const ordinary = '::part(hson\\:quid){color:red}.hson\\:quid{color:red}:future(foo){color:blue}';
    for (const styled of [false, true]) {
      let map: LiveMap = styled ? fixture() : hsonLiveMap.fromLibraries({ page: { document: '<main <button/>/>' } });
      replace_structured_fixture(page(map), `${ordinary}${styled ? `${selector("123456789")}::part(hson\\:quad){color:green}` : ""}`);
      const initial = page(map).css.snapshot();
      for (let cycle = 0; cycle < 3; cycle++) {
        const snapshot = map.capture();
        assert.match(page(map).css.snapshot(), /::part\(hson/);
        if (styled) assertCurrentCss(map);
        else {
          assert.equal(page(map).css.snapshot(), initial); assert.equal(snapshot.libraries[0]!.quads, undefined);
          assert.equal(owner(map).identityEpoch().issued().size, 0);
        }
        map = install_libraries_snapshot(snapshot).map;
      }
      atomic(map, () => replace_structured_fixture(page(map), ':future([hson\\:quid="123456789"]){color:red}'));
    }
  });
  await check("ordinary CSS subjects survive recurring fresh restore without retained disposable bindings or issuance on observation", () => {
    let map: LiveMap = fixture(true); const all = new Set<string>(), coordinate = [0, 0, 1, 0, 0];
    for (let cycle = 0; cycle < 4; cycle++) {
      const aggregate = owner(map), library = aggregate.libraries()[0]!, ledger = aggregate.identityEpoch().issued();
      const [quid] = assertCurrentCss(map, [coordinate]); assert.ok(quid); assert.equal(all.has(quid), false); all.add(quid);
      const snapshot = map.capture(), record = snapshot.libraries[0]!;
      assert.deepEqual(record.quads, [{ name: `_${quid}`, path: coordinate, disposition: "disposable" }]);
      assert.equal(lookup(page(map), `_${quid}`), undefined);
      assert.deepEqual(document_css_subject_identities(record.css!, "inbound"), [`_${quid}`]);
      assert.equal(aggregate.documentOverlay(library).size, 1);
      allocations(aggregate.identityEpoch().owner, () => { throw Error("observational issuance"); });
      try {
        for (let repeat = 0; repeat < 3; repeat++) {
          assert.deepEqual(map.capture(), snapshot);
          const cut = map.cut({ html: "page" }); assert.deepEqual(cut.libs, snapshot);
          assert.match(cut.html, /hson:quad=/); assert.equal(page(map).render(), cut.html);
        }
      } finally { allocations(aggregate.identityEpoch().owner, undefined); }
      assert.equal(aggregate.identityEpoch().issued(), ledger);
      map = install_libraries_snapshot(structuredClone(snapshot)).map;
      for (const foreign of all) assert.equal(owner(map).identityEpoch().issued().has(foreign), false);
    }
  });
  await check("authored underscore names and anonymous CSS demand preserve explicit disposition and authored precedence", () => {
    let map = authored({ page: { document: '<main <button @:named/> <aside @:_123456789/> <span/>/>' } });
    const aggregate = owner(map), library = aggregate.libraries()[0]!;
    aggregate.acquireLocalDocumentIdentity(library, path([0, 0, 1, 0, 0, 0, 2]), "987654321");
    replace_structured_fixture(page(map), [lookup(page(map), "named")!.quid, lookup(page(map), "_123456789")!.quid, "987654321"]
      .map(quid => `${selector(quid)}{color:red}`).join(""));
    const receiving = hsonLiveMap.fromLibraries({ page: { document: '<main <button/> <aside/> <span/>/>' } });
    const receiver = owner(receiving), candidates = ["123456789", "aaaaaaaaa", "bbbbbbbbb"];
    let calls = 0; allocations(receiver.identityEpoch().owner, () => candidates[calls++] ?? "ccccccccc");
    try { receiver.restorePortableLibraries(map.capture()); } finally { allocations(receiver.identityEpoch().owner, undefined); }
    assert.equal(calls, 3); assert.equal(lookup(page(receiving), "_123456789")!.quid, "123456789");
    map = receiving;
    for (let cycle = 0; cycle < 3; cycle++) {
      assertCurrentCss(map, [[0, 0, 1, 0, 0, 0, 0], [0, 0, 1, 0, 0, 0, 1], [0, 0, 1, 0, 0, 0, 2]]);
      const snapshot = map.capture(), entries = snapshot.libraries[0]!.quads!;
      assert.equal(entries.filter(entry => entry.disposition === "disposable").length, 1);
      for (const name of ["named", "_123456789"]) {
        assert.equal(entries.find(entry => entry.name === name)?.disposition, undefined); assert.ok(lookup(page(map), name));
      }
      map = install_libraries_snapshot(snapshot).map;
    }
  });
  await check("strict retirement judges complete graph and CSS batches in either order while movement retains identity", () => {
    const map = fixture(), document = page(map);
    map.batch(draft => { const selected = draft.doc.must("page");
      selected.attrs.set(target(0), "title", "atomic");
      selected.css({domain:"css",kind:"replace",stylesheet:fixture_sheet(`${selector("123456789")}{color:green}.ordinary{color:blue}`)});
    });
    document.document.content.move(target(0, 0), 0, 1);
    assertCurrentCss(map, [[0, 0, 1, 0, 0, 0, 1]]);
    atomic(map, () => document.document.content.remove(target(0, 0), 1));
    atomic(map, () => document.document.content.replace(target(0, 0), 1, { $_tag: "section", $_content: [] }));
    atomic(map, () => map.batch(draft => {
      draft.doc.must("page").at([1, 0, 1]).delete();
      draft.doc.must("page").css({domain:"css",kind:"replace",stylesheet:fixture_sheet(`${selector("999999999")}{color:red}`)});
    }));
    for (const cssFirst of [false, true]) {
      const candidate = install_libraries_snapshot(map.capture()).map, aggregate = owner(candidate);
      const quid = assertCurrentCss(candidate, [[0, 0, 1, 0, 0, 0, 1]])[0]!;
      let events = 0; const stop = candidate.commits.observe(() => events++);
      try { candidate.batch(draft => {
        const selected = draft.doc.must("page");
        if (selected.mode !== "document") throw Error("document");
        if (cssFirst) selected.css({domain:"css",kind:"replace",stylesheet:fixture_sheet(".ordinary{color:blue}")});
        selected.at([1, 0, 1]).delete();
        if (!cssFirst) selected.css({domain:"css",kind:"replace",stylesheet:fixture_sheet(".ordinary{color:blue}")});
      }); } finally { stop(); }
      assert.equal(events, 1); assert.equal(aggregate.documentOverlay(aggregate.libraries()[0]!).pathForQuid(quid), undefined);
      assert.equal(aggregate.identityEpoch().issued().has(quid), true);
      assert.equal(candidate.capture().libraries[0]!.quads, undefined);
    }
  });
  await check("unissued foreign retired mixed ambiguous and opaque CSS candidates reject before publication", () => {
    const map = fixture(), foreign = fixture(), foreignMap = install_libraries_snapshot(foreign.capture()).map;
    const foreignQuid = assertCurrentCss(foreignMap)[0]!;
    for (const reference of [selector("999999999"), selector(foreignQuid), '[hson\\:quad="_123456789"]',
      '[hson\\:quid]', '[hson\\:quid^="123456789"]', '[hson\\:quid="123456789" i]',
      '[HSON\\:QUID="123456789"]', '[ns|hson\\:quid="123456789"]', ':future([hson\\:quid="123456789"])']) {
      atomic(map, () => replace_structured_fixture(page(map), `${reference}{color:red}`));
    }
    const scopes = structured_css_fixture(`@scope (${selector("123456789")}){.a{color:red}}@scope ([hson\\3a quid="123456789"]){.b{color:blue}}`, []);
    const collision = { ...scopes, rules: scopes.rules.map(rule => ({ ...rule, ruleKey: "same" })),
      order: scopes.order.map(entry => entry.kind === "group" ? { ...entry,
        entries: entry.entries.map(child => child.kind === "rule" ? { ...child, ruleKey: "same" } : child) } : entry) };
    atomic(map, () => map.batch(draft => draft.doc.must("page").css({ domain: "css", kind: "replace", stylesheet: collision })));
    map.batch(draft => { draft.doc.must("page").css({domain:"css",kind:"replace",stylesheet:fixture_sheet("")}); draft.doc.must("page").at([1, 0, 0]).delete(); });
    atomic(map, () => replace_structured_fixture(page(map), `${selector("123456789")}{color:red}`));
    const names = authored({ page: { document: '<main <button @:_123456789/> <aside/>/>' } });
    const aggregate = owner(names); aggregate.acquireLocalDocumentIdentity(aggregate.libraries()[0]!, path([0, 0, 1, 0, 0, 0, 1]), "123456789");
    atomic(names, () => replace_structured_fixture(page(names), `${selector("123456789")}{color:red}`));
  });
  await check("negative selector lists and scope boundaries retain strict demands while syntax feature tests and declared lookalikes do not", () => {
    const map = fixture();
    for (const source of [`:not(${selector("123456789")}),.ordinary{color:red}`,
      `@scope (${selector("123456789")}) to (:not(${selector("123456789")})){.ordinary{color:red}}`]) {
      replace_structured_fixture(page(map), source); assertCurrentCss(map);
      atomic(map, () => page(map).document.content.remove(target(0, 0), 0));
      assertCurrentCss(install_libraries_snapshot(map.capture()).map);
    }
    const ordinary = hsonLiveMap.fromLibraries({ page: { document: '<main <button/> <aside/>/>' } });
    replace_structured_fixture(page(ordinary), `@supports selector(${selector("999999999")}){.ordinary{color:red}}.x{content:'[hson\\:quid="123456789"]'}`);
    const snapshot = ordinary.capture();
    assert.equal(snapshot.libraries[0]!.quads, undefined);
    assert.deepEqual(install_libraries_snapshot(snapshot).map.capture(), snapshot);
    const featureRule = snapshot.libraries[0]!.css!.rules[0]!;
    assert.doesNotThrow(() => assert_subject_free_portable_css_operation({ domain: "css", kind: "rule",
      ruleKey: featureRule.ruleKey, scopes: featureRule.scopes, rule: featureRule }));
    page(ordinary).document.content.remove(target(0, 0), 0);
    assert.equal(owner(ordinary).identityEpoch().issued().size, 0);
    atomic(ordinary, () => replace_structured_fixture(page(ordinary), `@supports selector(:future(${selector("999999999")})){.x{color:red}}`));
  });
  await check("ordinary same-topology topology-changing exact and whole-cut restoration rebind before publication", () => {
    const source = fixture(), snapshot = source.capture();
    for (const map of [fixture(), hsonLiveMap.create()]) {
      const aggregate = owner(map); let publications = 0;
      const stop = aggregate.observeRestore(() => { assertCurrentCss(map); publications++; });
      try { aggregate.restorePortableLibraries(snapshot); } finally { stop(); }
      assert.equal(publications, 1); assertCurrentCss(map);
      assertCurrentCss(restore_test_semantic_state(map));
      const quid = assertCurrentCss(map)[0];
      map.restore(map.capture());
      assert.notEqual(assertCurrentCss(map)[0], quid);
      assert.equal(aggregate.identityEpoch().issued().has("123456789"), false);
      atomic(map, () => aggregate.restorePortableLibraries({ ...snapshot, libraries: snapshot.libraries.map(entry => ({ ...entry,
        quads: [{ name: "_123456789", path: path([0, 0, 1, 0, 0, 0, 1]), disposition: "disposable" },
          { name: "_123456789", path: path([0, 0, 1, 0, 0, 0, 0]), disposition: "disposable" }] })) }));
    }
  });
  await check("Library-add commit serialization and local topology replay retain a current re-exportable stylesheet", () => {
    const source = fixture().capture().libraries[0]!, map = hsonLiveMap.create(), initial = map.capture();
    const commit = map.replay({ kind: "map", changed: true, prevRev: 0, rev: 1, operations: [{ library: "page", operation: {
      kind: "library-add", libraries: [{ name: "page", mode: "document", schema: source.schema, root: source.root,
        quads: source.quads, css: source.css }],
    } }] });
    assertCurrentCss(map);
    const replica = install_libraries_snapshot(initial).map; replica.replay(commit); assertCurrentCss(replica);
    assert.notEqual(assertCurrentCss(replica)[0], assertCurrentCss(map)[0]);
    assertCurrentCss(install_libraries_snapshot(replica.capture()).map);
  });
  await check("multiple Libraries exclude every foreign disposable payload from receiving allocation", () => {
    const source = fixture(), aggregate = owner(source);
    source.addLibraries({ other: { document: '<main <button/> <aside/>/>' } });
    const other = aggregate.libraries()[1]!; aggregate.acquireLocalDocumentIdentity(other, path([0, 0, 1, 0, 0, 0, 0]), "987654321");
    replace_structured_fixture(page(source, "other"), `${selector("987654321")}{color:blue}`);
    atomic(source, () => replace_structured_fixture(page(source), `${selector("987654321")}{color:red}`));
    const receiver = hsonLiveMap.create(), receiving = owner(receiver), candidates = ["987654321", "123456789", "aaaaaaaaa", "bbbbbbbbb"];
    let calls = 0; allocations(receiving.identityEpoch().owner, () => candidates[calls++] ?? "ccccccccc");
    try { receiving.restorePortableLibraries(source.capture()); } finally { allocations(receiving.identityEpoch().owner, undefined); }
    assert.equal(calls, 4);
    assert.equal(receiving.identityEpoch().issued().has("123456789"), false);
    assert.equal(receiving.identityEpoch().issued().has("987654321"), false);
    const selected = source.cut({ documents: ["page"], data: [] });
    assert.deepEqual(selected.libs.libraries.map(entry => entry.name), ["page", "@hson/canonical-interactions"]);
    assert.equal(JSON.stringify(selected).includes("987654321"), false);
    assertCurrentCss(install_libraries_snapshot(selected.libs).map);
  });
  await check("failed allocation and reentrant restoration retain accepted independent inner work without publishing the failed candidate", () => {
    const map = fixture(), aggregate = owner(map), before = map.capture(), ledger = aggregate.identityEpoch().issued();
    let once = false;
    allocations(aggregate.identityEpoch().owner, () => {
      if (!once) { once = true; page(map).css.clearAll(); }
      return "aaaaaaaaa";
    });
    try { assert.throws(() => aggregate.restorePortableLibraries(before), /changed during capture/); }
    finally { allocations(aggregate.identityEpoch().owner, undefined); }
    assert.equal(page(map).css.snapshot(), ""); assert.equal(map.rev, before.revision + 1);
    assert.deepEqual(enumerate_livemap_issued_quids(aggregate.identityEpoch().issued()), enumerate_livemap_issued_quids(ledger));
    assert.equal(aggregate.documentOverlay(aggregate.libraries()[0]!).quidAtPath(path([0, 0, 1, 0, 0, 0, 0])), "123456789");
    assert.equal(aggregate.identityEpoch().issued().has("aaaaaaaaa"), false);
  });
  await check("coherent subject CSS capture closes its source fence before detached bounds allow independent retirement", () => {
    const map = fixture(), stringify = JSON.stringify;
    let mutated = false, captured;
    JSON.stringify = function(value, replacer, space) {
      if (value?.format === "hson-livemap-libraries-snapshot" && !mutated) {
        mutated = true;
        map.batch(draft => { draft.doc.must("page").at([1, 0, 0]).delete(); draft.doc.must("page").css({domain:"css",kind:"replace",stylesheet:fixture_sheet("")}); });
      }
      return Reflect.apply(stringify, JSON, [value, replacer, space]);
    };
    try { captured = map.capture(); } finally { JSON.stringify = stringify; }
    assert.equal(mutated, true); assertCurrentCss(install_libraries_snapshot(captured).map);
    assert.equal(page(map).css.snapshot(), ""); assert.equal(map.capture().libraries[0]!.quads, undefined);
  });
  await check("actual Echo full recovery and contraction rebind selected CSS without disclosing private Libraries", async () => {
    const map = fixture(); map.addLibraries({ extra: { document: '<aside/>' }, hidden: { json: { PRIVATE_PART_SENTINEL: true } } });
    owner(map).restorePortableLibraries({ ...map.capture(), revision: 0 });
    const sourceQuid = assertCurrentCss(map)[0]!;
    const { locus } = create_registry_locus_internal({ map,
      libraries: [{ name: "page", ownership: "shared" }, { name: "extra", ownership: "shared" }, { name: "hidden", ownership: "private" }],
      defaultProjection: { libraries: ["page", "extra"] }, authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
    const session = await locus.session.create({ libraries: ["page", "extra"] });
    const binding = bind_locus_http(locus, { endpoint: "/document" }), sent: string[] = [];
    const transport = hsonLiveMap.echo.transport.http({ endpoint: "http://fixture.test/document", fetch: async (input, init) => {
      const response = await binding.handle(new Request(input, init), {});
      if (response.body === null) return response;
      const decoder = new TextDecoder();
      const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) { sent.push(decoder.decode(chunk, { stream: true })); controller.enqueue(chunk); },
      }));
      return new Response(body, response);
    } });
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport });
    try {
      const client = echo_map_internal(echo); assert.equal(echo.sync.status, "caught_up");
      const local = assertCurrentCss(client)[0]!; assert.notEqual(local, sourceQuid);
      assert.equal(owner(client).identityEpoch().issued().has(sourceQuid), false);
      assert.equal(sent.join("").includes("PRIVATE_PART_SENTINEL"), false); assert.throws(() => client.data.must("hidden"));
      assertCurrentCss(install_libraries_snapshot(client.capture()).map);
      await locus.stage(draft => { const selected = draft.doc.must("extra"); if (selected.mode !== "document") throw Error("document");
        selected.attrs.set(target(0), "title", "unrelated-live-update"); });
      const settled = async () => {
        for (let turn = 0; turn < 100 && (echo.sync.status !== "caught_up" || echo.sync.appliedRev !== locus.rev); turn++) {
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert.equal(echo.sync.status, "caught_up");
        assert.equal(echo.sync.appliedRev, locus.rev);
      };
      await settled();
      assert.equal(assertCurrentCss(client)[0], local);
      await session.update({ libraries: ["page"] });
      for (let turn = 0; turn < 100 && echo.doc("extra") !== undefined; turn++) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      await settled();
      assert.throws(() => client.doc.must("extra")); assertCurrentCss(client);
      assert.equal(sent.join("").includes("PRIVATE_PART_SENTINEL"), false);
      const aggregate = owner(client), registry = aggregate.hostedRegistry();
      const css = { domain: "css" as const, kind: "replace" as const,
        stylesheet: structured_css_fixture(`${selector(sourceQuid)}{color:red}`, []) };
      assert.throws(() => decode_portable_aggregate_commit({ format: "hson-portable-aggregate-commit",
        authority: aggregate.hostedPosition().authority, registryDigest: registry.digest,
        prevRev: 0, rev: 1, operations: [{ library: "page", domain: "css", kind: "replace", format: "hson-document-css-op", payload: JSON.stringify(css) }] },
      registry, new Map([["page", { name: "page", identity: aggregate.libraries()[0]!, mode: "document", schema: aggregate.librarySchema(aggregate.libraries()[0]!) }]])), /incremental subject-owned CSS/);
    } finally { echo.dispose(); transport.dispose(); binding.dispose(); locus.dispose(); }
  });
}

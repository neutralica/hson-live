import { capture_semantic_state } from "../helpers/semantic-state.mts";
import { create_locus_hosted_aggregate_internal } from "../../src/api/locus/locus.aggregate.ts";
import { make_test_receiving_replica } from "../helpers/semantic-restore.mts";
import assert from "node:assert/strict";
import { bind_locus_http, hsonLiveMap } from "../../src/index.ts";
import { make_livemap_libraries } from "../../src/api/livemap/livemap.authored-libraries.ts";
import { internal_livemap_aggregate_authority as owner } from "../../src/api/livemap/livemap.internal.ts";
import { enumerate_livemap_issued_quids as issued } from "../../src/api/livemap/livemap.identity-epoch.ts";
import { lookup_document_quad_internal as lookup } from "../../src/api/livemap/livemap.document.quad.ts";
import { encode_authoritative_scoped_commit } from "../../src/api/livemap/livemap.hosted.ts";
import { cssSubject, ruleFixture, structured_css_fixture } from "../helpers/structured-css-fixture.mts";
import { echo_map_internal } from "../../src/internal/governor-maps.ts";
import type { LiveMap, LiveMapStagedWriter } from "../../src/types/livemap.types.ts";

type Writer = LiveMapStagedWriter<LiveMap, void>;
const document = '<main <b @:a title="same" disabled "Same"/> <i/>/>';
const css = ruleFixture(cssSubject("a", "portable"), { color: "red" });
function page(w: Writer, name = "page") {
  const lib = w.doc.must(name); assert.equal(lib.mode, "document");
  if (lib.mode !== "document") throw Error("document"); return lib;
}
function data(w: Writer, n: number) {
  const lib = w.data.must("data"); if (String(lib.mode) === "document") throw Error("data"); lib.at(["n"]).set(n);
}
function snapshot(map: LiveMap) {
  const a = owner(map);
  return { semantic: capture_semantic_state(a), ledger: a.identityEpoch().issued(), position: a.hostedPosition(),
    refs: a.libraries().map((id, index) => ({ part: map.parts(a.hostedRegistry().libraries[index]!.name) !== undefined, root: a.root(id), scopes: a.documentScopes(id),
      ...(a.inspect().libraries.find(l => l.identity === id)!.mode === "document"
        ? { overlay: a.documentOverlay(id), css: a.stylesheet(id) } : {}) })) };
}
function unchanged(map: LiveMap, before: ReturnType<typeof snapshot>) {
  const after = snapshot(map);
  assert.deepEqual(after.semantic, before.semantic); assert.deepEqual(after.position, before.position);
  assert.equal(after.ledger, before.ledger);
  after.refs.forEach((r, i) => { const old = before.refs[i]!;
    if (r.part) { assert.deepEqual(r.root, old.root); assert.notEqual(r.root, old.root); }
    else assert.equal(r.root, old.root);
    assert.equal(r.scopes, old.scopes);
    assert.equal(r.overlay, old.overlay); assert.equal(r.css, old.css);
  });
}
async function fixture() {
  const map = make_livemap_libraries({ page: { document }, other: { document }, data: { json: { n: 0 } },
    parts: { parts: { p: { kind: "document", document: '<i hson:part "Scoped"/>', stylesheet: 'i{color:green}' } } },
    scoped: { document: '<aside <hson-part lib="parts" at="p"/>/>' } }, [], undefined,
  { page: structured_css_fixture(css), other: structured_css_fixture(css) });
  const locus = create_locus_hosted_aggregate_internal({ map, scopedDocuments: true });
  const lib = map.doc.must("page"); assert.ok(lib.mode === "document");
  const quid = lookup(lib, "a")!.quid;
  return { map, locus, stylesheet: `[hson\\:quid="${quid}"]{color:blue}` };
}
const noops: readonly ((w: Writer) => void)[] = [
  w => page(w).at([1,0,0]).asElement().attrs.set("title", "same"),
  w => page(w).at([1,0,0]).asElement().attrs.drop("missing"),
  w => page(w).at([1,0,0]).asElement().flags.set("disabled"),
  w => page(w).at([1,0,0,0]).replace("Same"),
  w => page(w).at([1,0]).asElement().move(0, 0),
];

export async function flat_transaction_cases(check: (name: string, run: () => Promise<void>) => Promise<void>) {
  for (const kind of ["scoped", "data", "other"] as const) for (const position of [0, 1, 2]) for (const graph of [false, true]) {
    await check(`flat CSS position ${position}, graph ${graph}, among ${kind} operations arrives as one connected commit`, async () => {
      const f = await fixture(), client = make_test_receiving_replica(f.map), receiver = client.map, r = owner(receiver);
      try {
        const ordered: { library: string; run: (w: Writer) => void }[] = kind === "scoped" ? [
          { library: kind, run: w => page(w, kind).at([1,0]).asElement().attrs.set("title", "scoped") },
          { library: kind, run: w => page(w, kind).css.sel("i").setProp("padding", "5px") },
        ] : kind === "data" ? [
          { library: kind, run: w => data(w, 1) }, { library: kind, run: w => data(w, 2) },
        ] : [
          { library: kind, run: w => page(w, kind).css.sel("b").setProp("padding", "5px") },
          { library: kind, run: w => page(w, kind).at([1,0,0]).asElement().attrs.set("title", "other") },
        ];
        ordered.splice(position, 0, { library: "page", run: w => page(w).css.stylesheet(f.stylesheet) });
        // More operations in the same flat Library coalesce at its first accepted position.
        if (graph) ordered.push({ library: "page", run: w => page(w).at([1,0,0]).asElement().attrs.set("title", "updated") });
        const commit = await f.locus.stage(w => ordered.forEach(step => step.run(w))); assert.ok(commit);
        const effect = encode_authoritative_scoped_commit(commit), seen = new Set<string>();
        const expectedOrder = ordered.flatMap(step => {
          if (step.library === "page" || step.library === "other") {
            if (seen.has(step.library)) return []; seen.add(step.library);
          }
          return [step.library];
        });
        assert.deepEqual(effect.operations.map(op => op.library), expectedOrder);
        assert.equal(f.locus.rev, 1);
        let observations = 0;
        const stops = [r.observe(() => observations++), r.observeAuthorityPosition(() => observations++, "installed")];
        // A bad flat effect after an earlier valid participant must install nothing.
        const flat = effect.operations.find(op => op.domain === "document" && "kind" in op.effect && op.effect.kind === "flat"); assert.ok(flat);
        for (const patch of [{ after: "0".repeat(64) }, { before: "0".repeat(64) }, { subjects: [] }, { graphs: ["malformed"] }]) {
          const forged = { ...effect, operations: effect.operations.map(op => op === flat && op.domain === "document"
            ? { ...op, effect: { ...op.effect, ...patch } } : op) };
          const before = snapshot(receiver);
          assert.throws(() => Reflect.apply(client.replay, undefined, [forged])); unchanged(receiver, before);
          assert.equal(observations, 0);
        }
        stops.forEach(stop => stop());
        client.replay(effect);
        assert.equal(receiver.rev, 1);
        await f.locus.stage(w => { page(w).css.stylesheet(f.stylesheet.replace("blue", "purple")); data(w, 3); });
      } finally { client.dispose(); f.locus.dispose(); }
    });
  }
  await check("styled flat semantic no-ops preserve state and observations", async () => {
    const f = await fixture(), a = owner(f.map); let observations = 0;
    const stops = [a.observe(() => observations++), a.observeAuthorityPosition(() => observations++, "installed")];
    try {
      const before = snapshot(f.map);
      for (const noop of noops) for (let repeat = 0; repeat < 2; repeat++) {
        const result = await f.locus.stage(noop); assert.ok(result && !result.changed);
        assert.deepEqual(result.replay.operations, []); unchanged(f.map, before);
        assert.equal(observations, 0);
      }
      for (const kind of ["scoped", "data"] as const) for (const flatFirst of [false, true]) {
        const rev = f.locus.rev;
        const commit = await f.locus.stage(w => {
          if (flatFirst) noops.forEach(noop => noop(w));
          if (kind === "scoped") page(w, kind).at([1,0]).asElement().attrs.set("title", String(rev)); else data(w, rev + 1);
          if (!flatFirst) noops.forEach(noop => noop(w));
        }); assert.ok(commit);
        assert.deepEqual(encode_authoritative_scoped_commit(commit).operations.map(op => op.library), [kind]);
        assert.equal(f.locus.rev, rev + 1);
      }
      const commit = await f.locus.stage(w => page(w).css.stylesheet(f.stylesheet)); assert.ok(commit);
      assert.equal(encode_authoritative_scoped_commit(commit).operations[0]!.domain, "document");
      const after = snapshot(f.map), events = observations;
      const result = await f.locus.stage(w => page(w).css.stylesheet(f.stylesheet)); assert.ok(result && !result.changed);
      unchanged(f.map, after); assert.equal(observations, events);
      for (const flatFirst of [false, true]) {
        const commit = await f.locus.stage(w => {
          noops.forEach(noop => noop(w));
          const change = () => page(w).css.stylesheet(f.stylesheet.replace("blue", flatFirst ? "orange" : "purple"));
          if (flatFirst) change();
          data(w, f.locus.rev + 1);
          if (!flatFirst) change();
        }); assert.ok(commit);
        // An earlier no-op touch cannot claim the later real effect's position.
        assert.deepEqual(encode_authoritative_scoped_commit(commit).operations.map(op => op.library),
          flatFirst ? ["page", "data"] : ["data", "page"]);
      }
    } finally { stops.forEach(stop => stop()); f.locus.dispose(); }
  });
  await check("styled flat Echo accepts no-op participants alongside scoped and data progress", async () => {
    const locus = hsonLiveMap.locus.create({ "parts": { parts: { p: { kind: "document", document: '<i hson:part "Scoped"/>' } }, access: "private" }, "page": { document, access: "shared" }, "data": { json: { n: 0 }, access: "shared" }, "scoped": { document: '<aside <hson-part lib="parts" at="p"/>/>', access: "shared" } }, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
    await locus.stage(writer => page(writer).css.sel("main").setMany({ "@:a": { color: "red" } }));
    const initialRev = locus.rev;
    const session = await locus.session.create({ libraries: ["page", "data", "scoped"] });
    const binding = bind_locus_http(locus, { endpoint: "/flat-noop" });
    const transport = hsonLiveMap.echo.transport.http({ endpoint: "http://flat.test/flat-noop", fetch: (input, init) => binding.handle(new Request(input, init), {}) });
    const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport });
    try {
      const map = echo_map_internal(echo), a = owner(map);
      const id = a.libraries()[a.hostedRegistry().libraries.findIndex(lib => lib.name === "page")]!;
      const overlay = a.documentOverlay(id), ledger = a.identityEpoch().issued();
      const before = snapshot(map), now = session.now(); let events = 0;
      const stop = echo.commits.observe(() => events++);
      try {
        await locus.stage(w => noops.forEach(noop => noop(w)));
        assert.deepEqual(session.now(), now); unchanged(map, before); assert.equal(echo.sync.appliedRev, initialRev);
        assert.equal(a.documentOverlay(id), overlay); assert.equal(a.identityEpoch().issued(), ledger); assert.equal(events, 0);
      } finally { stop(); }
      for (const kind of ["scoped", "data"] as const) {
        const rev = locus.rev + 1;
        const applied = new Promise<void>(resolve => { const stop = echo.commits.observe(() => queueMicrotask(() => {
          if (echo.sync.appliedRev === rev) { stop(); resolve(); }
        })); });
        await locus.stage(w => {
          noops.forEach(noop => noop(w));
          if (kind === "scoped") w.doc.must(kind).at([1,0]).asElement().attrs.set("title", "propagated"); else w.data.must(kind).at(["n"]).set(1);
        });
        await applied; assert.equal(echo.sync.appliedRev, rev);
        assert.equal(a.documentOverlay(id), overlay); assert.deepEqual(issued(a.identityEpoch().issued()), issued(ledger));
      }
    } finally { echo.dispose(); transport.dispose(); binding.dispose(); locus.dispose(); }
  });
}

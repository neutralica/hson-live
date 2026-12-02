import { capture_semantic_state } from "../helpers/semantic-state.mts";
import { assert_unchanged_library_root } from "../helpers/unchanged-library-root.mts";
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, hsonTransform } from "../../src/index.ts";
import type { LiveMap, LiveMapDefinitions, LiveMapLibraryAddOperation } from "../../src/types/livemap.types.ts";
import { internal_livemap_aggregate_authority as authority } from "../../src/api/livemap/livemap.internal.ts";
import { enumerate_livemap_issued_quids as issued } from "../../src/api/livemap/livemap.identity-epoch.ts";
import { prepare_hosted_livemap_library_add_internal as prepare } from "../../src/api/livemap/livemap.libraries.ts";
import { opaque_document_stylesheet } from "../../src/internal/css/opaque-stylesheet.ts";
import { review_admission_management } from "./h0b-review-admission-management.mts";

const parts = { parts: {
  leaf: { kind: "document", document: '<button hson:part @:root/>' },
  panel: { kind: "document", document: '<section hson:part @:root <hson-part at="leaf"/>/>' },
} } as const;
const page = { document: '<main @:root <hson-part @:slot lib="parts" at="panel"/> <hson-part lib="parts" at="panel"/>/>' };
function initial() { return hsonLiveMap.fromLibraries({ parts, initial: { json: 0 } }); }
function scopes(map: LiveMap, name: string) {
  const a = authority(map), index = a.hostedRegistry().libraries.findIndex(entry => entry.name === name);
  return a.documentScopes(a.libraries()[index]!);
}
function unchanged(map: LiveMap) {
  const a = authority(map), checkpoint = capture_semantic_state(a), registry = a.hostedRegistry();
  const ledger = a.identityEpoch().issued(), epoch = a.identityEpoch().current();
  const refs = a.libraries().map(id => ({ id, root: a.root(id), scopes: a.documentScopes(id) }));
  let observations = 0;
  const stop = map.commits.observe(() => observations++), off = a.observeAuthorityPosition(() => observations++);
  return () => {
    stop(); off(); assert.equal(observations, 0); assert.equal(a.hostedRegistry(), registry);
    assert.deepEqual(capture_semantic_state(a), checkpoint); assert.equal(a.identityEpoch().issued(), ledger); assert.equal(a.identityEpoch().current(), epoch);
    for (const ref of refs) { assert_unchanged_library_root(a, ref.id, ref.root); assert.equal(a.documentScopes(ref.id), ref.scopes); }
  };
}

export async function topology_repair_cases(check: (name: string, run: () => Promise<void>) => Promise<void>) {
  await check("H0b exact reviewer reproducer: entry grant revoked during definition inspection", async () => { review_admission_management(); });
  await check("H0b definition, batch and CSS inspection retain the entry grant and preserve replacement work", async () => {
    for (const surface of ["definition", "batch", "css", "core-batch"] as const)
      for (const activity of ["release", "same-owner", "replacement", "replacement-work"] as const) {
        const map = initial(), a = authority(map), owner = {}, other = {};
        a.claimManagement(owner); let verify = unchanged(map), entered = false;
        const revoke = () => {
          if (entered) return; entered = true;
          verify(); a.releaseManagement(owner);
          if (activity === "same-owner") a.claimManagement(owner);
          if (activity === "replacement" || activity === "replacement-work") a.claimManagement(other);
          if (activity === "replacement-work") {
            const inner = prepare(map, other, { inner: { json: 7 } }); a.accept(inner.transition, "isolate", inner.afterInstall);
          }
          verify = unchanged(map);
        };
        const inputs: LiveMapDefinitions = surface === "definition" ? { earlier: { json: 1 }, get page() { revoke(); return page; } }
          : surface === "batch" ? new Proxy({ earlier: { json: 1 }, page }, { ownKeys(target) { revoke(); return Reflect.ownKeys(target); } })
          : { earlier: { json: 1 }, page };
        try {
          if (surface === "core-batch") {
            const definitions = new Proxy([{ name: "earlier", family: "data" as const, root: hsonTransform.fromJson(1).toNode(), hsonSchema: Hson.schema`<hson:schema:data <any>>` }],
              { get(target, key, receiver) { if (key === "length") revoke(); return Reflect.get(target, key, receiver); } });
            assert.throws(() => a.prepareAddLibrariesManaged(owner, definitions), /management|authority|changed/i);
          } else {
            const css: NonNullable<Parameters<typeof prepare>[3]> = surface === "css"
              ? { get page() { revoke(); return opaque_document_stylesheet('main{color:red}'); } } : {};
            assert.throws(() => prepare(map, owner, inputs, css), /management|authority|changed/i);
          }
          assert.ok(entered); verify(); assert.throws(() => map.data.must("earlier")); assert.throws(() => map.doc.must("page"));
          assert.equal(map.rev, activity === "replacement-work" ? 1 : 0);
          if (activity === "replacement-work") { const inner = map.data.must("inner"); assert.ok("snap" in inner); assert.equal(inner.snap(), 7); }
          a.releaseManagement(owner); a.releaseManagement(other); a.claimManagement(owner);
          const healthy = prepare(map, owner, { later: page }); a.accept(healthy.transition, "isolate", healthy.afterInstall);
          assert.equal(map.rev, activity === "replacement-work" ? 2 : 1); assert.equal(scopes(map, "later")?.occurrences.length, 4);
        } finally { a.releaseManagement(owner); a.releaseManagement(other); }
      }
  });
  await check("H0b reserved topology candidates retain the original grant through installation", async () => {
    for (const reserved of [false, true]) for (const reacquire of [false, true]) {
      const map = initial(), a = authority(map), owner = {}; a.claimManagement(owner);
      const p = prepare(map, owner, { earlier: { json: 1 }, page }), release = reserved ? a.reserve(p.transition) : () => {};
      a.releaseManagement(owner); if (reacquire) a.claimManagement(owner); const verify = unchanged(map);
      try { assert.throws(() => a.accept(p.transition, "isolate", p.afterInstall), /management authority changed/); verify(); }
      finally { release(); a.discard(p.transition); a.releaseManagement(owner); }
    }
  });
}

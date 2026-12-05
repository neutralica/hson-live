import assert from "node:assert/strict";
import { isMainThread, parentPort } from "node:worker_threads";
import { ANY_DATA, Hson, hsonLiveMap, enable_interactions, type Locus, type LocusSession } from "../src/index.ts";
import type { LiveMapCut } from "../src/types/livemap.types.ts";
import { HsonSchema } from "../src/api/schema/hson-schema.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { registry_from_entries, type HostedAggregateCommit, type HostedRegistry } from "../src/api/livemap/livemap.hosted.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection, type LocusEffectiveProjection } from "../src/api/locus/locus.projection.ts";
import { projected_registry_digest, project_locus_live_transition_internal } from "../src/api/locus/locus.live-projection.ts";
import { attach_locus_semantic_transport_internal, type LocusOrderedSynchronizationOutput } from "../src/api/locus/locus.transport.internal.ts";
import { locus_map_internal } from "../src/internal/governor-maps.ts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { test } from "node:test";

async function connect_feed(locus: Locus, session: LocusSession) {
  const attachment = attach_locus_semantic_transport_internal(locus, { notice: () => {} });
  const outputs: LocusOrderedSynchronizationOutput[] = [];
  const ready = Promise.withResolvers<void>();
  try {
    const attached = await attachment.operations.submit({ type: "session-attach", id: "attach", credential: session.credential });
    assert.equal(attached.type, "session-attached");
    attachment.synchronization.open({ type: "recover", id: "feed", logicalMapId: locus.logicalMapId }, output => {
      outputs.push(output);
      if (output.type === "recovery-caught-up") ready.resolve();
      if (output.type === "synchronization-failure") ready.reject(new Error(output.error.message));
    }, ready.reject);
    await ready.promise;
    return { outputs, close: attachment.close };
  } catch (error) {
    attachment.close();
    throw error;
  }
}

async function checkAcceptance() {
  const Count = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
  const map = hsonLiveMap.fromLibraries({ a: { json: { count: 0 }, schema: Count }, b: { json: { count: 0 }, schema: Count },
    page: { document: "<main/>" } });
  enable_interactions(map);
  const engine = internal_livemap_aggregate_authority(map);
  function policy(registry = engine.hostedRegistry(), writableDocuments: readonly string[] = []) {
    return make_locus_hosted_projection_policy(registry, engine.hostedPosition().authority,
      registry.libraries.filter(entry => entry.scope !== "hson-internal").map(entry => ({ name: entry.name, ownership: "shared" })),
      undefined, () => ({ libraries: ["a", "b", "page", "extra"], writableDocuments, systemFeatures: ["interactions"] }));
  }
  const sourceAdmission = HsonSchema.fromHson;
  let calls = 0;
  HsonSchema.fromHson = function (source) { calls++; return sourceAdmission.call(this, source); };
  let checks = 0;
  function uncached(effective: LocusEffectiveProjection): string {
    // A structurally identical frozen clone has no internal ownership. It must
    // execute the original complete computation, including on its second use.
    return projected_registry_digest(Object.freeze({ ...effective }));
  }
  try {
    const both = await normalize_locus_effective_projection(policy(), { libraries: ["a", "b"] });
    calls = 0;
    const digest = projected_registry_digest(both);
    assert.equal(calls, 2, "first use compiles each portable binding once");
    calls = 0;
    for (let n = 0; n < 5; n++) assert.equal(projected_registry_digest(both), digest);
    assert.equal(calls, 0);
    const clone = Object.freeze({ ...both });
    assert.equal(projected_registry_digest(clone), digest);
    assert.equal(projected_registry_digest(clone), digest);
    assert.equal(calls, 4, "frozen callers never acquire cache authority");
    checks++;

    const retry = await normalize_locus_effective_projection(policy(), { libraries: ["b"] });
    const failure = new TypeError("first-use Schema admission failure");
    HsonSchema.fromHson = () => { throw failure; };
    assert.throws(() => projected_registry_digest(retry), error => error === failure);
    HsonSchema.fromHson = function (source) { calls++; return sourceAdmission.call(this, source); };
    calls = 0;
    assert.equal(projected_registry_digest(retry), uncached(retry));
    assert.equal(calls, 2, "failed first use does not cache a result");
    checks++;

    for (const libraries of [["a"], ["a", "b"], ["b"], []]) {
      const next = await normalize_locus_effective_projection(policy(), { libraries });
      calls = 0;
      const current = projected_registry_digest(next);
      assert.equal(calls, libraries.length, "each new selection owns its first computation");
      assert.equal(current, uncached(next));
      assert.equal(current === digest, libraries.length === 2);
    }
    const readOnly = await normalize_locus_effective_projection(policy(), { libraries: ["page"] });
    const writable = await normalize_locus_effective_projection(policy(undefined, ["page"]), { libraries: ["page"] });
    assert.notEqual(readOnly.digest, writable.digest);
    projected_registry_digest(readOnly);
    calls = 0;
    assert.equal(projected_registry_digest(writable), uncached(writable));
    assert.equal(calls, 2, "equal registry content with different rights is independently prepared");
    const plain = await normalize_locus_effective_projection(policy(), { libraries: ["a"] });
    const system = await normalize_locus_effective_projection(policy(), { libraries: ["a"], systemFeatures: ["interactions"] });
    assert.notEqual(projected_registry_digest(plain), projected_registry_digest(system));
    assert.equal(projected_registry_digest(system), uncached(system));
    const other = hsonLiveMap.fromLibraries({ a: { json: "different root mode and Schema" } });
    const otherEngine = internal_livemap_aggregate_authority(other);
    const otherPolicy = make_locus_hosted_projection_policy(otherEngine.hostedRegistry(), otherEngine.hostedPosition().authority,
      [{ name: "a", ownership: "shared" }], undefined, () => ({ libraries: ["a"] }));
    const otherSelection = await normalize_locus_effective_projection(otherPolicy, { libraries: ["a"] });
    assert.notEqual(projected_registry_digest(otherSelection), projected_registry_digest(plain));
    assert.equal(projected_registry_digest(otherSelection), uncached(otherSelection));
    const partsMap = hsonLiveMap.fromLibraries({ components: { parts: {
      button: { kind: "document", document: "<button hson:part/>" },
    } } });
    const partsEngine = internal_livemap_aggregate_authority(partsMap);
    const partsPolicy = make_locus_hosted_projection_policy(partsEngine.hostedRegistry(), partsEngine.hostedPosition().authority,
      [{ name: "components", ownership: "shared" }], undefined, () => ({ libraries: ["components"] }));
    const parts = await normalize_locus_effective_projection(partsPolicy, { libraries: ["components"] });
    assert.equal(parts.libraries[0]?.validation, "hson-part-collection-v1");
    assert.equal(projected_registry_digest(parts), uncached(parts));
    const withoutValidation = Object.freeze({ ...parts, libraries: Object.freeze(parts.libraries.map(({ validation, ...entry }) => Object.freeze(entry))) });
    assert.notEqual(projected_registry_digest(parts), projected_registry_digest(withoutValidation), "validation metadata remains in registry identity");
    checks++;

    const first = engine.hostedRegistry().libraries[0]!;
    const forged: HostedRegistry = Object.freeze({ ...engine.hostedRegistry(), libraries: Object.freeze([
      Object.freeze({ ...first, schemaDigest: "forged" }), engine.hostedRegistry().libraries.at(-1)!,
    ]) });
    assert.throws(() => normalize_locus_effective_projection(policy(forged), { libraries: ["a"] }), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
    assert.throws(() => registry_from_entries(forged.libraries), /Schema identity/);
    const malformed: LocusEffectiveProjection = Object.freeze({ ...both,
      libraries: JSON.parse(JSON.stringify([{ ...first, schema: "<invalid" }])) });
    for (let n = 0; n < 2; n++) assert.throws(() => projected_registry_digest(malformed));
    assert.throws(() => registry_from_entries([{ ...first, validation: "hson-part-collection-v1" }]), /Part|part/);
    checks++;

    engine.captureHosted();
    let topology: HostedAggregateCommit | undefined;
    const stop = engine.observe(commit => { topology = commit.hosted; });
    map.addLibraries({ extra: { json: { count: 1 }, schema: Count } });
    stop();
    const acceptedTopology = topology;
    assert.ok(acceptedTopology?.topology);
    const expanded = await normalize_locus_effective_projection(policy(), { libraries: ["a", "extra"] });
    const event = project_locus_live_transition_internal(acceptedTopology, expanded);
    assert.equal(event.kind, "commit");
    if (event.kind !== "commit") throw Error("Expected visible topology");
    assert.equal(event.commit.registryDigest, uncached(expanded));
    assert.equal(event.commit.previousRegistryDigest, projected_registry_digest(plain));
    calls = 0;
    assert.deepEqual(project_locus_live_transition_internal(acceptedTopology, expanded), event);
    assert.equal(calls, 1, "derived previous-registry subset computes its own evidence");
    const hidden = project_locus_live_transition_internal(acceptedTopology, plain);
    assert.equal(hidden.kind, "progress");
    assert.equal(hidden.kind === "progress" && hidden.progress.registryDigest, projected_registry_digest(plain));
    const expandedSystem = await normalize_locus_effective_projection(policy(),
      { libraries: ["a", "extra"], systemFeatures: ["interactions"] });
    assert.throws(() => project_locus_live_transition_internal(acceptedTopology, expandedSystem), /interaction state/);
    const systemRoot = engine.systemRoot(engine.systemState("@hson/canonical-interactions")!);
    const systemEvent = project_locus_live_transition_internal(acceptedTopology, expandedSystem, systemRoot, systemRoot);
    assert.equal(systemEvent.kind, "commit");
    assert.equal(systemEvent.kind === "commit" && systemEvent.commit.previousRegistryDigest, projected_registry_digest(system));
    assert.equal(systemEvent.kind === "commit" && systemEvent.commit.registryDigest, uncached(expandedSystem));
    checks++;

    let authorizations = 0;
    const host = hsonLiveMap.locus.create({ a: { json: { count: 0 }, schema: Count, access: "shared" },
      b: { json: { count: 0 }, schema: Count, access: "shared" } },
    { authorizeProjection: () => { authorizations++; return { libraries: ["a", "b"] }; } });
    try {
      const session = await host.session.create({ libraries: ["a", "b"] });
      calls = 0;
      await host.data.must("a").at(["count"]).set(1);
      assert.equal(calls, 0, "a session without a live feed incurs no publication preflight");
      const rev = host.rev;
      await assert.rejects(host.stage(draft => { draft.data.must("a").at(["count"]).set("invalid"); }), /schema/i);
      assert.equal(host.rev, rev, "cached evidence cannot certify new Data");
      const managed = locus_map_internal(host).data.must("a");
      assert.throws(() => managed.schema.use(ANY_DATA), /managed|authority|controlled/i);
      for (const libraries of [["a"], ["a", "b"]]) {
        assert.equal((await session.update({ libraries })).changed, true);
        calls = 0;
        await host.data.must("a").at(["count"]).set(host.rev + 10);
        assert.equal(calls, 0);
        assert.deepEqual(session.now().libs.libraries.map(entry => entry.name), libraries);
      }
      assert.equal(authorizations, 3);
      const feed = await connect_feed(host, session);
      calls = 0;
      for (let n = 2; n < 6; n++) await host.data.must("a").at(["count"]).set(n);
      assert.equal(feed.outputs.filter(output => output.type === "commit").length, 4);
      assert.equal(calls, 0, "connected successors reuse the qualified projection");
      assert.equal(authorizations, 4);
      assert.equal(session.revoke(), true);
      feed.close();
      assert.throws(() => session.now(), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
      await assert.rejects(session.update({ libraries: ["a"] }), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
      calls = 0;
      await host.data.must("a").at(["count"]).set(host.rev + 20);
      assert.equal(calls, 0, "revoked sessions are absent from preparation roster");
      const replacement = await host.session.create({ libraries: ["a", "b"] });
      calls = 0;
      await host.data.must("a").at(["count"]).set(host.rev + 30);
      assert.equal(calls, 0, "a fresh session without a live feed incurs no publication preflight");
      assert.equal(replacement.now().libs.revision, host.rev);
      host.dispose();
      assert.throws(() => replacement.now(), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
    } finally { host.dispose(); }
    checks++;

    const definitions = { a: { json: { count: 0 }, schema: Count, access: "shared" } } as const;
    const configuration = { logicalMapId: "r1-restoration",
      authorizeProjection: () => ({ libraries: ["a"] }) };
    let saved: LiveMapCut | undefined;
    for (let runtime = 0; runtime < 2; runtime++) {
      const host = hsonLiveMap.locus.create(definitions, saved === undefined ? configuration : { ...configuration, restore: saved });
      try {
        const session = await host.session.create({ libraries: ["a"] });
        const feed = await connect_feed(host, session);
        const snapshot = feed.outputs.find(output => output.type === "recovery-snapshot");
        assert.equal(snapshot?.snapshot.authority.incarnationId, host.incarnationId);
        assert.equal(snapshot.snapshot.revision, 0);
        calls = 0;
        await host.data.must("a").at(["count"]).set(runtime * 10 + 1);
        await host.data.must("a").at(["count"]).set(runtime * 10 + 2);
        assert.equal(feed.outputs.filter(output => output.type === "commit").length, 2);
        assert.equal(calls, 0);
        saved = host.cut();
        feed.close();
      } finally { host.dispose(); }
    }
    checks++;
  } finally { HsonSchema.fromHson = sourceAdmission; }

  if (isMainThread) {
    const worker = repository_typescript_worker(new URL(import.meta.url));
    try {
      const count = await new Promise<number>((resolve, reject) => {
        worker.once("message", resolve); worker.once("error", reject);
        worker.once("exit", code => reject(Error(`Registry reuse Worker exited ${code}`)));
      });
      assert.equal(count, checks);
    } finally { await worker.terminate(); }
    console.log(`Projected registry reuse passed (${checks} Node and ${checks} Worker groups; first use 4 admissions, steady state 0).`);
  } else parentPort!.postMessage(checks);
}

if (isMainThread) await test("Projected registries reuse source admission in Node and Worker", checkAcceptance);
else await checkAcceptance();

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Hson, activate_interactions, add_interaction, bind_locus_http, hsonLiveMap, hsonLiveTree, type LiveMap } from "../src/index.ts";
import { activate_document_interactions_internal, type DispatchHostedEvent } from "../src/api/interactions/interactions.ts";
import { project_authority_interaction_state_internal } from "../src/api/interactions/interactions.projection.ts";
import { decode_ignition } from "../src/api/continuation/hosted-ignition.ts";
import { assert_full_hosted_registry, decode_hosted_root, registry_from_entries } from "../src/api/livemap/livemap.hosted.ts";
import { install_libraries_snapshot } from "../src/api/livemap/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { deliver_hosted_document } from "../src/api/ssr/hosted-delivery.ts";
import { hson_schema_state } from "../src/internal/hson-schema/compiled-handle.ts";
import { qualify_builtin_schema } from "../src/internal/hson-schema/qualified-definition.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../src/internal/interaction-storage.ts";
import { DOCUMENT_CLICK_LISTENER } from "../src/internal/listener-config.ts";
import { hson_data_from_value } from "../src/api/data/hson-data.ts";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.ts";
import { FakeElement, install_fake_document } from "./helpers/fake-document.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import type { LiveMapCut, LiveMapSnapshot } from "../src/types/livemap.types.ts";
import type { LocusClientActionResult } from "../src/types/locus.protocol.types.ts";

install_fake_document();

function composed(event: string) {
  const lexical = event.includes("^{privateLabel}");
  return hsonLiveMap.create({
    parts: { parts: { form: { document: `<button hson:part event:send id="form"${lexical ? ' str:privateLabel=%{label}' : ""}/>`,
      events: { send: event } } } },
    page: { document: `<html <head/> <body <hson-part lib:at=parts/form${lexical ? ' :label:str="private-operand"' : ""}/>/>/>` },
  });
}

function current_interactions(map: LiveMap) {
  const aggregate = internal_livemap_aggregate_authority(map);
  const system = aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY);
  assert.ok(system);
  return aggregate.systemRoot(system);
}

function attach(map: LiveMap) {
  const tree = hsonLiveTree.attach(map.doc.must("page"));
  const button = tree.find.must.byId("form").dom.must.el();
  assert.ok(button instanceof FakeElement);
  return { tree, button };
}

function later<T>() {
  let resolve!: (result: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

const settlements = () => new Promise<void>(resolve => setImmediate(resolve));

test("composed Part outcomes detach lexical values and correlate overlapping local settlements", async t => {
  class TestPointerEvent extends Event {
    constructor(readonly position: number) { super("pointermove"); }
    get clientX() { return this.position; }
    get pointerType() { return "mouse"; }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, "PointerEvent");
  Object.defineProperty(globalThis, "PointerEvent", { configurable: true, value: TestPointerEvent });
  t.after(() => {
    if (previous === undefined) Reflect.deleteProperty(globalThis, "PointerEvent");
    else Object.defineProperty(globalThis, "PointerEvent", previous);
  });
  const map = composed(`<hson:event on:pointer:move
    num:argument_x=^{pointer.clientX} {local:PRIMARY(<'x' ^{argument_x}>)}
    pend {local:OBSERVE(<'notice' <arg ^{args.0.x} phase ^{settlement.status}>>)}
    ok {local:OBSERVE(<'notice' <arg ^{args.0.x} result «^{result.message},<label ^{privateLabel} missing ^{result.missing?} present null>»>>)}
    fail {local:OBSERVE(<'arg' ^{args.0.x}>)}>`);
  const { tree, button } = attach(map);
  t.after(() => tree.disposeAttachment());
  const running = new Map<number, ReturnType<typeof later<{ message: string }>>>();
  const observed: unknown[] = [];
  map.actions.define("PRIMARY", (_ctx, data) => {
    const name = data?.entries()?.[0]?.[1].scalar();
    assert.equal(typeof name, "number");
    if (typeof name !== "number") throw new Error("missing primary argument");
    const call = later<{ message: string }>();
    running.set(name, call);
    return call.promise;
  });
  map.actions.define("OBSERVE", (ctx, data) => {
    assert.equal(ctx.event, undefined);
    observed.push(data?.materialize());
  });
  const failures: string[] = [];
  const dispose = activate_interactions({ map, tree, onFailure: item => failures.push(String(item.cause)) });
  t.after(dispose);
  const emit = (value: number) => button.dispatchEvent(new TestPointerEvent(value));
  emit(1); emit(2);
  assert.deepEqual(observed, [{ notice: { arg: 1, phase: "pend" } }, { notice: { arg: 2, phase: "pend" } }], String(failures));
  running.get(2)?.resolve({ message: "done" });
  running.get(1)?.reject(new Error("known failure"));
  await settlements();
  assert.deepEqual(observed, [{ notice: { arg: 1, phase: "pend" } }, { notice: { arg: 2, phase: "pend" } },
    { notice: { arg: 2, result: ["done", { label: "private-operand", present: null }] } }, { arg: 1 }]);
  assert.ok(failures.some(failure => failure.includes("known failure")));
  emit(3);
  dispose();
  running.get(3)?.resolve({ message: "late" });
  await settlements();
  assert.deepEqual(observed.at(-1), { notice: { arg: 3, phase: "pend" } });
});

test("authority projection omits lexical outcomes and ordinary projection emits only granted primary intent", () => {
  const map = composed(`<hson:event on:click {host:PRIMARY()}
    pend {local:PRIVATE_REACTION(<'notice' <value ^{privateLabel} phase ^{settlement.status}>>)}
    ok {local:PUBLIC_REACTION(<'notice' <value "public-literal" phase ^{settlement.status}>>)}>`);
  const root = current_interactions(map);
  const documents = new Set(["page"]);
  const source = (value: typeof root) => JSON.stringify(projected_value_from_hson_node(value));
  assert.match(source(root), /private-operand/);
  const explicit = source(project_authority_interaction_state_internal(root, documents));
  assert.doesNotMatch(explicit, /PRIVATE_REACTION|private-operand/);
  assert.match(explicit, /PUBLIC_REACTION.*public-literal/);
  const omitted: string[] = [];
  const ordinary = source(project_authority_interaction_state_internal(root, documents, {
    document: "page", eventActions: ["PRIMARY"], onLocalActionOmitted: (_doc, key) => omitted.push(key),
  }));
  assert.match(ordinary, /PRIMARY/);
  assert.doesNotMatch(ordinary, /eventOutcomes|REACTION|private-operand|public-literal/);
  assert.deepEqual(omitted, ["PRIVATE_REACTION", "PUBLIC_REACTION"]);
});

test("an explicit ordinary Action allowlist preserves origin-only registrations", () => {
  const map = hsonLiveMap.create({ page: { document: "<main/>", events: {
    connectivity: "<hson:event on:network:online {host:CONNECTIVITY()}>",
    literal: "<hson:event on:network:online str:argument_label=\"private-value\" {host:LITERAL(<'label' ^{argument_label}>)}>",
    native: "<hson:event on:network:online str:argument_kind=^{network.type} {host:NATIVE(<'kind' ^{argument_kind}>)}>",
    unlisted: "<hson:event on:network:online {host:UNLISTED()}>",
  } } });
  let omissions = 0;
  const result = project_authority_interaction_state_internal(current_interactions(map), new Set(["page"]), {
    document: "page", eventActions: ["CONNECTIVITY", "LITERAL", "NATIVE"], onEventOmitted: () => { omissions++; },
  });
  const projected = JSON.stringify(projected_value_from_hson_node(result));
  assert.match(projected, /CONNECTIVITY/);
  assert.doesNotMatch(projected, /private-value|LITERAL|NATIVE|UNLISTED/);
  assert.equal(omissions, 2);
});

test("automatic delivery keeps outcomes outside ignition, recovery, and live updates", async t => {
  const scope = { libraries: ["page"], systemFeatures: ["interactions"] } as const;
  const event = (key: string) => `<hson:event on:click {host:${key}()} ok {local:REACTION(<'secret' "outcome-operand">)}>`;
  const locus = hsonLiveMap.locus.create({ page: { document: '<html <head/> <body/>/>', access: "shared",
    events: { original: event("ORIGINAL") } } }, { authorizeProjection: ({ requested }) => requested });
  t.after(() => locus.dispose());
  const automatic = await locus.session.create(scope);
  const original = automatic.now({ html: "page" });
  assert.match(JSON.stringify(original.libs.system), /ORIGINAL.*REACTION/);
  const response = deliver_hosted_document(automatic, original, { endpoint: "/events", module: "/hosted-document.js" });
  const payload = (await response.text()).match(/data-hson-ignition="([^"]+)"/)?.[1];
  const ignition = decode_ignition(payload);
  const omitted = /eventOutcomes|outcome-operand|REACTION/;
  assert.match(JSON.stringify(ignition.now.libs.system), /ORIGINAL/);
  assert.doesNotMatch(JSON.stringify(ignition.now.libs.system), omitted);
  assert.doesNotMatch(JSON.stringify(automatic.now().libs.system), omitted);
  assert.match(JSON.stringify((await locus.session.create(scope)).now().libs.system), /REACTION/);
  const map = client_projection_map({ authority: ignition.now.libs, local: {} });
  const binding = bind_locus_http(locus, { endpoint: "/events" });
  const transport = hsonLiveMap.echo.transport.http({ endpoint: "http://local.test/events",
    fetch: (input, init) => binding.handle(new Request(input, init), {}) });
  const echo = create_recovery_test_driver({ map, transport, session: { credential: ignition.credential } });
  t.after(() => { echo.dispose(); transport.dispose(); binding.dispose(); });
  await locus.doc.must("page").listen.event(event("RECOVERED"));
  echo.connect();
  await echo.session.reattach();
  await echo.completeRecovery();
  assert.equal(echo.sync.appliedRev, locus.rev);
  const wireState = () => JSON.stringify(projected_value_from_hson_node(current_interactions(map)));
  assert.match(wireState(), /RECOVERED/);
  assert.doesNotMatch(wireState(), omitted);
  await locus.doc.must("page").listen.event(event("LIVE"));
  for (let i = 0; i < 50 && echo.sync.appliedRev !== locus.rev; i++) await settlements();
  assert.equal(echo.sync.appliedRev, locus.rev);
  assert.match(wireState(), /LIVE/);
  assert.doesNotMatch(wireState(), omitted);
});

test("structured outcome references retain phase, array density and required-path checks", () => {
  for (const application of [
    'fail {local:OBSERVE(<value ^{result.value}>)}',
    'ok {local:OBSERVE(<value ^{settlement.extra}>)}',
    'ok {local:OBSERVE(«^{result.value?}»)}',
    'ok {local:OBSERVE(<value ^{formdata:get("item").name}>)}',
  ]) assert.throws(() => composed(`<hson:event on:click {local:PRIMARY()} ${application}>`));
});

test("canonical admission refuses implicit applications in primary and outcome plans", () => {
  const map = hsonLiveMap.create({ page: { document: "<button/>" } });
  const descriptor = {
    id: "implicit", subject: { kind: "document" as const, library: "page" },
    listener: { ...DOCUMENT_CLICK_LISTENER, target: "document" as const }, kind: "browser" as const, key: "RUN",
  };
  assert.throws(() => add_interaction(map, {...descriptor,
    eventArgs: Hson.data.from([["@effect", "once"], ["value", "num", 1]])}), /requires an explicit application/);
  assert.throws(() => add_interaction(map, {...descriptor,
    eventArgs: Hson.data.from([["@apply", []]]),
    eventOutcomes: Hson.data.from([["ok", "OBSERVE", [["value", "num", 1]]]])}), /requires an explicit application/);
  assert.equal(map.rev, 0);
});

test("canonical admission rejects outcomes that a local primary cannot observe", () => {
  const map = hsonLiveMap.create({ page: { document: '<button/>' } });
  assert.throws(() => add_interaction(map, { id: "unobservable", kind: "browser", key: "PRIMARY",
    subject: { library: "page", kind: "document" }, listener: { ...DOCUMENT_CLICK_LISTENER, target: "document" },
    eventOutcomes: Hson.data.from([["unk", "OBSERVE", [], true]]) }), /unk Event outcome requires a host Action/);
});

test("canonical hosted outcomes distinguish waiting, acknowledgement, rejection, and uncertainty", async t => {
  const map = composed(`<hson:event on:click str:argument_source="captured" {host:PRIMARY(<'source' ^{argument_source}>)}
    pend {local:OBSERVE(<'phase' ^{settlement.status}>)}
    ok {local:OBSERVE(<'phase' ^{settlement.status} 'message' ^{result.message} 'source' ^{args.0.source}>)}
    fail {local:OBSERVE(<'phase' ^{settlement.status}>)}
    unk {local:OBSERVE(<'phase' ^{settlement.status}>)}>`);
  const { tree, button } = attach(map);
  t.after(() => tree.disposeAttachment());
  const calls: ReturnType<typeof later<LocusClientActionResult>>[] = [];
  const observed: unknown[] = [];
  let transportReady = true;
  map.actions.define("OBSERVE", (ctx, data) => {
    assert.equal(ctx.event, undefined);
    observed.push(data?.materialize());
  });
  const submit: DispatchHostedEvent = (key, data) => {
    assert.equal(key, "PRIMARY");
    assert.deepEqual(data?.materialize(), [[{ source: "captured" }]]);
    const attempt = later<LocusClientActionResult>();
    calls.push(attempt);
    return { waiting: calls.length !== 3, reply: attempt.promise };
  };
  const dispose = activate_document_interactions_internal({ map, tree, dispatch: async () => { throw new Error("wrong dispatch"); } },
    () => tree, undefined, () => transportReady, undefined, submit, () => true);
  t.after(dispose);
  for (let n = 0; n < 3; n++) button.dispatchEvent(new Event("click"));
  assert.deepEqual(observed, [{ phase: "pend" }, { phase: "pend" }]);
  transportReady = false;
  calls[0]?.reject(new Error("lost connection"));
  calls[1]?.resolve({ type: "ack", ok: true, id: "second", seq: 1, result: Hson.data.from({ message: "done" }) });
  calls[2]?.reject(Object.assign(new Error("never submitted"), { delivery: "not-submitted" }));
  await settlements();
  assert.deepEqual(observed, [{ phase: "pend" }, { phase: "pend" }, { phase: "unk" },
    { phase: "ok", message: "done", source: "captured" }, { phase: "fail" }]);
  calls[0]?.resolve({ type: "ack", ok: true, id: "first", seq: 2 });
  button.dispatchEvent(new Event("click"));
  await settlements();
  assert.equal(observed.length, 5);
  assert.equal(calls.length, 3);
});

test("the EV01 canonical interaction schema is lifted only for detached local captures", t => {
  const common = {
    id: "string", subject: { object: { library: "string", path: { optional: { array: { number: { int: true, min: 0 } } } },
      kind: { optional: { exact: "document" } } } },
    listener: { object: { event: "string", target: { union: [{ exact: "element" }, { exact: "document" }, { exact: "window" }] },
      capture: "boolean", once: "boolean", passive: "boolean",
      missingTarget: { union: [{ exact: "ignore" }, { exact: "warn" }, { exact: "throw" }] },
      preventDefault: "boolean", stopPropagation: "boolean", stopImmediatePropagation: "boolean" } },
  };
  const eventArgs = { optional: { array: { array: "any" } } };
  const { source: schema, digest: schemaDigest } = hson_schema_state(qualify_builtin_schema({ type: "data",
    root: { object: { descriptors: { array: { union: [
      { object: { ...common, kind: { exact: "browser" }, key: "string", args: { optional: "any" }, eventArgs } },
      { object: { ...common, kind: { exact: "locus" }, key: "string", payload: { optional: "any" }, eventArgs } },
    ] } } } },
  }));
  assert.equal(schemaDigest, "6d15e9fb38135f5a93c15e628ab2da75380a22771f45da6d24d02dbceb172438");
  function withPriorRegistry(snapshot: LiveMapSnapshot): LiveMapSnapshot {
    const registry = registry_from_entries(snapshot.registry.libraries.map(entry => entry.scope === "hson-internal"
      ? { ...entry, schema, schemaDigest } : entry));
    return { ...snapshot, registry, registryDigest: registry.digest, libraries: snapshot.libraries.map(entry =>
      entry.name === INTERACTION_RESERVED_LIBRARY_KEY ? { ...entry, schema, schemaDigest } : entry) };
  }
  const map = hsonLiveMap.create({ page: { document: '<button/>' } });
  map.doc.must("page").listen.event("<hson:event on:click active {host:PAST()}>");
  const snapshot = map.capture();
  const prior = withPriorRegistry(snapshot);
  assert.throws(() => assert_full_hosted_registry(prior.registry.libraries), /required canonical interaction binding/);
  assert.deepEqual(install_libraries_snapshot(prior).map.capture(), snapshot);
  map.restore(prior);
  assert.equal(map.capture().registryDigest, snapshot.registryDigest);
  map.doc.must("page").listen.event("<hson:event on:click active debounce=16 {host:PAST()}>");
  assert.throws(() => install_libraries_snapshot(withPriorRegistry(map.capture())), /Schema validation failed/);

  const definitions = { page: { document: '<button/>', access: "shared" } } as const;
  const original = hsonLiveMap.locus.create(definitions);
  t.after(() => original.dispose());
  const restore = { libs: withPriorRegistry(original.cut().libs) };
  const restored = hsonLiveMap.locus.create(definitions, { restore });
  t.after(() => restored.dispose());
  assert.equal(restored.cut().libs.registryDigest, original.cut().libs.registryDigest);
});

// Original captures. The producer cuts and fixture introductions are recorded
// in project-records/qualification/README.md.
function historicalInteractionFixture(name: string, sha256: string): string {
  const bytes = readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256, name);
  return bytes.toString("utf8");
}

const priorLocus: LiveMapCut = JSON.parse(historicalInteractionFixture(
  "ev03-prior-locus-cut", "d5e881397df8a746361ccd2dbb44426f5eb583971210b4445e83a852934b3ba0",
));
const priorOrdered: LiveMapSnapshot = JSON.parse(historicalInteractionFixture(
  "ev03-iii-ordered-capture", "3461dd338e7226253eb14735fe8daf914f62afb8fcd5090709b43f06a4f2d71c",
));

test("historical interaction captures retain their original reserved Schema identities", () => {
  for (const [snapshot, digest] of [
    [priorLocus.libs, "743ee40c50dc50cea835609f950f5eaeddccad4a891d97d9a539880cd8931c4d"],
    [priorOrdered, "a2495c85138e47f7500e63e3bb35cb4893362011ceae2134c85f7e694ad2b5f9"],
  ] as const) {
    const entry = snapshot.registry.libraries.find(item => item.name === INTERACTION_RESERVED_LIBRARY_KEY);
    assert.ok(entry);
    assert.equal(entry.schemaDigest, digest);
    assert.equal(hson_schema_state(Hson.schema.fromHson(entry.schema)).digest, digest);
  }
});

test("hosted registries require the current reserved interaction binding", () => {
  for (const snapshot of [priorLocus.libs, priorOrdered]) {
    assert.throws(() => assert_full_hosted_registry(snapshot.registry.libraries), /required canonical interaction binding/);
  }
  const migrated = install_libraries_snapshot(priorLocus.libs).map.capture();
  assert_full_hosted_registry(migrated.registry.libraries);
});

test("the pre-EV03 Boolean passive policies survive detached Library and Locus restoration", t => {
  const prior = priorLocus;
  const installed = install_libraries_snapshot(prior.libs).map.capture();
  const expected = installed.libraries.at(-1)!.root;
  const payload = hson_data_from_value(projected_value_from_hson_node(decode_hosted_root(expected)));
  const descriptors = new Map(payload.entries()).get("descriptors")!.items()!;
  assert.deepEqual(descriptors.map(descriptor => {
    const fields = new Map(descriptor.entries());
    const listener = new Map(fields.get("listener")!.entries());
    return [fields.get("key")!.scalar(), listener.get("passive")!.scalar(), listener.get("preventDefault")!.scalar(),
      fields.get("eventArgs")?.materialize()];
  }), [
    ["ACTIVE", false, false, [["@effect", "preventDefault"], ["@dispatch", true]]],
    ["PASSIVE", true, false, undefined],
  ]);
  assert_full_hosted_registry(installed.registry.libraries);
  const locus = hsonLiveMap.locus.create({ page: { document: "<button/>", access: "shared" } }, { restore: prior });
  t.after(() => locus.dispose());
  assert.deepEqual(locus.cut().libs.libraries.at(-1)?.root, expected);
  assert.equal(locus.cut().libs.registryDigest, installed.registryDigest);
});

test("a detached EV03-III capture cannot authorize implicit Event application", () => {
  assert.throws(() => install_libraries_snapshot(priorOrdered), /requires an explicit application/);
});

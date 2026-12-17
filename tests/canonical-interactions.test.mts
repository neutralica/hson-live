import { capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import { mixed_stage_interaction_cases } from "./fixtures/interaction-mixed-stage-cases.mts";
import { local_behavior_cases } from "./fixtures/local-behavior-cases.mts";
import { document_listener_cases } from "./fixtures/document-listener-cases.mts";
import { activate_document_interactions_internal } from "../src/api/interactions/interactions.ts";
import { retained_subject } from "./helpers/retained-livetree-subject.mts";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { invoke_fixture_action, create_locus_fixture, authority_definitions_from_catalog_fixture, authority_definitions_from_map_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import type { LocusActionContext } from "../src/types/locus.core.types.ts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { test_application_catalog, test_public_projection } from "./helpers/hosted-catalog.mts";
// @hson-live-external-test
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { ANY_DATA, Hson, HsonDataValue, activate_interactions, add_interaction, enable_interactions, hsonLiveMap, hsonLiveTree, remove_interaction, replace_interaction, type BrowserInteractionDescriptor, type HsonSchema, type InteractionDescriptor, type InteractionActionDispatcher, type InteractionFailure, type InteractionListener, type LocusInteractionDescriptor, type LocalBehaviorContext } from "../src/index.ts";
import type { LiveMap } from "../src/types/livemap.types.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { validate_document_path } from "../src/api/livemap/index.ts";
import {
  set_interaction_activation_initialization_hook_for_tests,
  set_interaction_activation_initialization_materialization_hook_for_tests,
} from "../src/api/interactions/interactions.ts";
import { project_livetree } from "../src/api/livetree/creation/project-live-tree.ts";
import { FakeElement, install_fake_document } from "./helpers/fake-document.mts";
import { create_test_event_emitter } from "./test-events.mjs";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../src/internal/exact-runtime-node-admission.ts";
import { acquire_document_identity } from "./helpers/livemap-identity-internal.mts";
import { set_livemap_document_quid_candidate_source_for_tests } from "../src/api/livemap/livemap.document.registration.ts";
import { projected_value_from_hson_node, projected_value_to_hson_root } from "../src/core/projected-value-graph.ts";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object } from "../src/core/ordered-projected-value.ts";
import { encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { authority_projection_as_client_composition_internal } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { hson_data_from_value } from "../src/api/data/hson-data.ts";
import { livemap_document_listener_binding } from "../src/api/livemap/livemap.document.registration.ts";
import { lifecycle_resource_counts_for_subject } from "../src/api/livetree/managers/lifecycle-registry.ts";
import { runtime_for_tree } from "../src/api/livetree/runtime/livetree-runtime.ts";

install_fake_document();

const PageSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "button" content "empty">]>>]>>]>>`);
const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
let quidSequence = 8340;
let currentQ = "000008340";
const listener: InteractionListener = Object.freeze({
  event: "click",
  target: "element",
  capture: true,
  once: false,
  passive: false,
  missingTarget: "throw",
  preventDefault: true,
  stopPropagation: true,
  stopImmediatePropagation: true,
});

class Target {
  readonly registrations: Array<Readonly<{ type: string; listener: EventListener; options: AddEventListenerOptions }>> = [];
  addEventListener(type: string, listener: EventListener, options: AddEventListenerOptions): void {
    this.registrations.push({ type, listener, options });
  }
  removeEventListener(_type: string, listener: EventListener): void {
    const index = this.registrations.findIndex((entry) => entry.listener === listener);
    if (index >= 0) this.registrations.splice(index, 1);
  }
  fire(event = new Event("click")): void {
    for (const entry of [...this.registrations]) {
      if (entry.type !== event.type) continue;
      entry.listener(event);
      if (entry.options.once) this.removeEventListener(entry.type, entry.listener);
    }
  }
}

function event_element(element: Element): FakeElement {
  assert.ok(element instanceof FakeElement);
  return element;
}

function registrations(target: FakeElement) {
  return [...target.listeners.values()].flatMap(records => [...records]);
}

function fire(target: FakeElement | Target, event = new Event("click")): void {
  if (target instanceof FakeElement) target.dispatchEvent(event);
  else target.fire(event);
}

function map_fixture() {
  quidSequence += 1;
  currentQ = quidSequence.toString().padStart(9, "0");
  const map = admit_exact_runtime_livemap_libraries({
    state: { json: { count: 0 }, schema: StateSchema },
    page: { document: parse_hson_exact_runtime(`<html <head/> <body <main <button @${currentQ}/>/>/>/>`, { allowTopLevelDocumentText: true }), schema: PageSchema },
  });
  enable_interactions(map);
  return map;
}

function socket_pair(): Readonly<{ client: LocusWebSocketLike; server: LocusWebSocketLike }> {
  const toClient = new Set<(raw: string) => void>();
  const toServer = new Set<(raw: string) => void>();
  const client = Object.freeze({
    send: (raw: string) => { for (const listener of [...toServer]) listener(raw); },
    close: () => undefined,
    onMessage: (listener: (raw: string) => void) => { toClient.add(listener); return () => toClient.delete(listener); },
    onClose: (_listener: () => void) => () => undefined,
  });
  const server = Object.freeze({
    send: (raw: string) => { for (const listener of [...toClient]) listener(raw); },
    close: () => undefined,
    onMessage: (listener: (raw: string) => void) => { toServer.add(listener); return () => toServer.delete(listener); },
    onClose: (_listener: () => void) => () => undefined,
  });
  return Object.freeze({ client, server });
}

async function activate_echo(echo: Readonly<{
  connect: () => unknown;
  session: Readonly<{ credential: string | undefined; create: () => Promise<unknown>; reattach: () => Promise<unknown> }>;
  completeRecovery: () => Promise<unknown>;
}>): Promise<void> {
  echo.connect();
  if (echo.session.credential === undefined) await echo.session.create();
  else await echo.session.reattach();
  await echo.completeRecovery();
}

const buttonSubject = Object.freeze({ library: "page", path: [0, 0, 1, 0, 0, 0, 0] });
function local(id: string, key: string, args: HsonDataValue = Hson.data.from({}), override: Partial<InteractionListener> = {}): BrowserInteractionDescriptor {
  return Object.freeze({ id, subject: buttonSubject, listener: Object.freeze({ ...listener, ...override }), kind: "browser", key, args });
}
function authoritative(id: string, key: string, payload?: HsonDataValue): LocusInteractionDescriptor {
  return Object.freeze({ id, subject: buttonSubject, listener, kind: "locus", key, ...(payload === undefined ? {} : { payload }) });
}

function canonical_descriptors(map: LiveMap) {
  const aggregate = internal_livemap_aggregate_authority(map);
  const system = aggregate.systemState("@hson/canonical-interactions");
  if (system === undefined) throw new Error("Missing interaction system state.");
  const root = projected_value_from_hson_node(aggregate.systemRoot(system));
  if (!is_ordered_projected_object(root)) throw new Error("Malformed interaction root.");
  const descriptors = root.entries.find(([name]) => name === "descriptors")?.[1];
  if (!Array.isArray(descriptors)) throw new Error("Malformed interaction descriptors.");
  return { aggregate, system, descriptors };
}

const testEvents = create_test_event_emitter("canonical-interactions", undefined, import.meta.url);
let checks = 0;
async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  testEvents.case_begin(name, name);
  try { await run(); testEvents.case_end(name, "pass"); }
  catch (error) { testEvents.case_end(name, "fail"); testEvents.terminal("fail"); throw error; }
  process.stdout.write(`ok ${++checks} - ${name}\n`);
}

await check("mixed-stage descriptors follow their logical subjects atomically", mixed_stage_interaction_cases);

await check("hidden storage is aggregate state but not public selection", () => {
  let map = map_fixture();
  let aggregate = internal_livemap_aggregate_authority(map);
  assert.equal(map.rev, 0);
  enable_interactions(map);
  assert.equal(map.rev, 0);
  assert.equal(aggregate.inspect().libraries.length, 2);
  const snapshot = capture_current_test_snapshot(aggregate);
  assert.equal(snapshot.registry.libraries.filter((entry) => entry.scope === "hson-internal").length, 1);
  assert.throws(() => map.data.must("@hson/canonical-interactions" as "state"), /Library name .*governed Hson identifier/);
  let publicOperations: readonly unknown[] | undefined;
  const stop = map.commits.observe((commit) => { publicOperations = commit.operations; });
  add_interaction(map, local("a", "run"));
  assert.equal(map.rev, 1);
  assert.deepEqual(publicOperations, []);
  assert.notDeepEqual(capture_current_test_snapshot(aggregate), snapshot);
  stop();
  assert.deepEqual(map.data.must("state").snap(), { count: 0 });

  const late = admit_exact_runtime_livemap_libraries({
    state: { json: { count: 0 }, schema: StateSchema },
    page: { document: parse_hson_exact_runtime(`<html <head/> <body <main <button @${currentQ}/>/>/>/>`, { allowTopLevelDocumentText: true }), schema: PageSchema },
  });
  const lateRegistry = internal_livemap_aggregate_authority(late).hostedRegistry();
  assert.equal(lateRegistry.libraries.filter(entry => entry.scope === "hson-internal").length, 1);
  late.data.must("state").at(["count"]).set(1);
  enable_interactions(late);
  assert.equal(late.rev, 1);
  assert.equal(internal_livemap_aggregate_authority(late).hostedRegistry(), lateRegistry);
});

await check("strict Schema and authoring semantics reject before revision movement", () => {
  const map = map_fixture();
  add_interaction(map, local("a", "run"));
  assert.throws(() => add_interaction(map, local("a", "run")), /already exists/);
  const before = map.rev;
  assert.throws(() => add_interaction(map, { ...local("bad", "run"), subject: { library: "page", path: [-1] } }), /path|index/i);
  assert.equal(map.rev, before);
  assert.throws(() => add_interaction(map, { ...local("extra", "run"), extra: true } as unknown as InteractionDescriptor), /unknown or missing/);
  assert.equal(map.rev, before);
  assert.throws(() => replace_interaction(map, local("missing", "run")), /does not exist/);
  for (const path of [[-1], [1.5], [Number.MAX_SAFE_INTEGER + 1]]) {
    assert.throws(() => add_interaction(map, { ...local(`bad-${path[0]}`, "run"), subject: { library: "page", path } }), /path|index/i);
    assert.equal(map.rev, before);
  }
  assert.throws(() => add_interaction(map, { ...local("data-target", "run"), subject: { library: "state", path: [0] } }), /document Library/);
  assert.equal(map.rev, before);
  assert.throws(() => add_interaction(map, {
    ...local("bad-target", "run"), listener: { ...listener, target: "body" },
  } as unknown as InteractionDescriptor), /Invalid native listener placement/);
  assert.throws(() => add_interaction(map, {
    ...local("bad-policy", "run"), listener: { ...listener, missingTarget: "later" },
  } as unknown as InteractionDescriptor), /Schema/);
  assert.throws(() => add_interaction(map, {
    ...local("hybrid", "run"), payload: Hson.data.from(null),
  } as unknown as InteractionDescriptor), /unknown or missing/);
  assert.throws(() => add_interaction(map, {
    ...local("hybrid-absent", "run"), args: undefined, payload: undefined,
  } as unknown as InteractionDescriptor), /unknown or missing/);
  assert.throws(() => add_interaction(map, local("reserved", "run", { _hson_bad: 1 } as never)), /Reserved Hson prefix/);
  assert.throws(() => Hson.data.fromSource(Hson.canonical`<main/>`), /data/i);
  assert.equal(map.rev, before);
  remove_interaction(map, "a");
  assert.equal(map.rev, before + 1);
  assert.throws(() => remove_interaction(map, "a"), /does not exist/);
});

await check("lower-level interaction admission rejects duplicate IDs atomically", () => {
  const map = map_fixture();
  add_interaction(map, local("duplicate", "run"));
  const { aggregate, system, descriptors } = canonical_descriptors(map);
  const before = map.rev;
  assert.throws(() => aggregate.commit([{
    target: aggregate.systemTarget(system, ["descriptors"]), kind: "replace",
    value: ordered_projected_array([descriptors[0]!, descriptors[0]!]),
  }]), /duplicate|already exists/i);
  assert.equal(map.rev, before);
  assert.equal(canonical_descriptors(map).descriptors.length, 1);
});

await check("portable restore rejects duplicate descriptor IDs atomically", () => {
  const map = map_fixture();
  add_interaction(map, local("duplicate", "run"));
  const { aggregate, descriptors } = canonical_descriptors(map);
  const snapshot = map.capture();
  const duplicateRoot = projected_value_to_hson_root(ordered_projected_object([
    ["descriptors", ordered_projected_array([descriptors[0]!, descriptors[0]!])],
  ]));
  const forged = { ...snapshot,
    libraries: snapshot.libraries.map((entry) => entry.name === "@hson/canonical-interactions"
      ? { ...entry, root: encode_hosted_root(duplicateRoot) } : entry) };
  const before = map.rev;
  assert.throws(() => aggregate.restorePortableLibraries(forged), /duplicate/i);
  assert.equal(map.rev, before);
  assert.equal(canonical_descriptors(map).descriptors.length, 1);
});

await check("LiveMap behavior registry owns eventless execution and exact Data admission", local_behavior_cases);

await check("local registration leaves the cut unchanged and restores no executable handlers", async () => {
  const logicalMapId = "local-behavior-registration";
  const definitions = { page: { document: "<main <button/>/>", access: "shared" } } as const;
  const options = { logicalMapId, interactions: [local("durable-intent", "run")] };
  const locus = hsonLiveMap.locus.create(definitions, options);
  const cut = locus.cut();
  try {
    const map = locus_map_internal(locus);
    const revision = locus.rev;
    map.actions.define("run", () => undefined);
    assert.deepEqual(locus.cut(), cut);
    assert.equal(locus.rev, revision);
  } finally { locus.dispose(); }

  const restored = hsonLiveMap.locus.create(definitions, { ...options, restore: cut });
  try {
    const result = await locus_map_internal(restored).actions.trigger("run");
    assert.equal(result.ok, false);
    assert.match(result.error.message, /Unknown local action/);
  } finally { restored.dispose(); }
});

await check("canonical reorder changes listener order within one activation", () => {
  const map = map_fixture();
  add_interaction(map, local("first", "first"));
  add_interaction(map, local("second", "second"));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  const calls: string[] = [];
  map.actions.define("first", () => { calls.push("first"); });
  map.actions.define("second", () => { calls.push("second"); });
  const dispose = activate_interactions({ map, tree: reflection });
  const firstListener = registrations(target)[0]?.listener;
  const secondListener = registrations(target)[1]?.listener;
  fire(target);
  assert.deepEqual(calls, ["first", "second"]);
  calls.length = 0;
  const { aggregate, system, descriptors } = canonical_descriptors(map);
  aggregate.commit([{ target: aggregate.systemTarget(system, ["descriptors"]), kind: "replace",
    value: ordered_projected_array([...descriptors].reverse()) }]);
  assert.equal(registrations(target).length, 2);
  assert.equal(registrations(target)[0]?.listener, secondListener);
  assert.equal(registrations(target)[1]?.listener, firstListener);
  fire(target);
  assert.deepEqual(calls, ["second", "first"]);
  dispose(); reflection.disposeAttachment();
});

for (const fault of ["reentrant once", "failed native add", "disposal during add"] as const) {
  await check(`canonical reorder isolates ${fault}`, () => {
    const map = map_fixture();
    add_interaction(map, local("first", "first"));
    add_interaction(map, local("second", "second", Hson.data.from({}), { once: true }));
    add_interaction(map, local("third", "third"));
    const tree = hsonLiveTree.fromHson(map.doc.must("page").hson());
    project_livetree(retained_subject(tree));
    const target = event_element(tree.find.must.byTag("button").dom.must.el());
    const calls: string[] = [];
    const failures: InteractionFailure[] = [];
    for (const name of ["first", "replacement", "second", "third"]) {
      map.actions.define(name, () => { calls.push(name); });
    }
    const add = target.addEventListener;
    let additions: number | undefined;
    let stop = () => {};
    target.addEventListener = function (type, callback, options) {
      const faultAtThisAdd = additions !== undefined && ++additions === 2;
      if (faultAtThisAdd && fault === "disposal during add") {
        try { stop(); } catch { /* The native rebind still has a release in progress. */ }
      }
      add.call(this, type, callback, options);
      if (!faultAtThisAdd) return;
      if (fault === "failed native add") throw new Error("Injected native add failure after installation.");
      if (fault === "reentrant once") fire(target);
    };
    stop = activate_interactions({ map, tree, onFailure: failure => { failures.push(failure); } });
    try {
      additions = 0;
      replace_interaction(map, local("first", "replacement"));
      assert.equal(additions, fault === "disposal during add" ? 2 : 3);
      additions = undefined;
      assert.ok(!calls.includes("second"), "Reentrant native add invoked its suspended registration.");
      calls.length = 0;
      fire(target);
      fire(target);
      const expected = fault === "disposal during add" ? []
        : fault === "failed native add" ? ["replacement", "third", "replacement", "third"]
        : ["replacement", "second", "third", "replacement", "third"];
      assert.deepEqual(calls, expected);
      assert.deepEqual(failures.map(failure => [failure.descriptor.id, failure.phase]),
        fault === "reentrant once" ? [] : [["second", "listener-installation"]]);
      if (fault === "disposal during add") assert.equal(registrations(target).length, 0);
    } finally {
      stop();
      tree.remove();
    }
  });
}

await check("retired local Event activation releases its listeners and stays retired across readmission", () => {
  const map = map_fixture();
  const { aggregate } = canonical_descriptors(map);
  const binding = aggregate.libraryBindings().find(entry => entry.name === "page")!;
  const descriptor = local("retired", "count");
  let calls = 0;
  let deferred: Event | undefined;
  map.actions.define("count", () => { calls++; });
  add_interaction(map, descriptor);
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  const stop = activate_interactions({ map, tree: reflection });
  let retireDuringPublication = true;
  const observe = map.commits.observe(() => {
    if (!retireDuringPublication) return;
    retireDuringPublication = false;
    aggregate.accept(aggregate.prepareRetirement({ libraries: [binding], queries: [] }));
    deferred = new Event("click", { cancelable: true });
    fire(target, deferred);
  });
  try {
    fire(target);
    assert.equal(calls, 1);
    map.data.must("state").at(["count"]).set(1);
    assert.equal(deferred?.defaultPrevented, false);
    assert.equal(calls, 1);
    assert.equal(registrations(target).length, 0);
    const dynamicMap: LiveMap = map;
    dynamicMap.admit({ page: { document: Hson.document`<html <head/> <body <main <button/>/>/>/>`, schema: PageSchema } });
    add_interaction(map, descriptor);
    assert.equal(registrations(target).length, 0);
    const result = map.actions.trigger("count");
    assert.ok(result instanceof Promise);
    assert.equal(calls, 2);
  } finally { observe(); stop(); reflection.disposeAttachment(); }
});

await check("unaffected consumed once survives an active descriptor reorder", () => {
  const map = map_fixture();
  add_interaction(map, local("a", "a"));
  add_interaction(map, local("b", "b"));
  add_interaction(map, local("c", "c", Hson.data.from({}), { once: true }));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  const calls: string[] = [];
  for (const name of ["a", "b", "c"]) map.actions.define(name, () => { calls.push(name); });
  const dispose = activate_interactions({ map, tree: reflection });
  fire(target);
  assert.deepEqual(calls, ["a", "b", "c"]);
  assert.equal(registrations(target).length, 2);
  const { aggregate, system, descriptors } = canonical_descriptors(map);
  aggregate.commit([{ target: aggregate.systemTarget(system, ["descriptors"]), kind: "replace",
    value: ordered_projected_array([descriptors[1]!, descriptors[0]!, descriptors[2]!]) }]);
  assert.equal(registrations(target).length, 2);
  calls.length = 0;
  fire(target);
  assert.deepEqual(calls, ["b", "a"]);
  dispose(); reflection.disposeAttachment();
});

await check("moved consumed once stays consumed until its descriptor changes", () => {
  const map = map_fixture();
  add_interaction(map, local("a", "a"));
  add_interaction(map, local("b", "b"));
  add_interaction(map, local("c", "c", Hson.data.from({}), { once: true }));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  const calls: string[] = [];
  for (const name of ["a", "b", "c"]) map.actions.define(name, () => { calls.push(name); });
  const dispose = activate_interactions({ map, tree: reflection });
  fire(target);
  assert.deepEqual(calls, ["a", "b", "c"]);
  const { aggregate, system, descriptors } = canonical_descriptors(map);
  aggregate.commit([{ target: aggregate.systemTarget(system, ["descriptors"]), kind: "replace",
    value: ordered_projected_array([descriptors[2]!, descriptors[1]!, descriptors[0]!]) }]);
  calls.length = 0;
  fire(target);
  assert.deepEqual(calls, ["b", "a"]);
  replace_interaction(map, local("c", "c", Hson.data.from({ step: 1 }), { once: true }));
  calls.length = 0;
  fire(target);
  assert.deepEqual(calls, ["c", "b", "a"]);
  calls.length = 0;
  fire(target);
  assert.deepEqual(calls, ["b", "a"]);
  dispose(); reflection.disposeAttachment();
});

await check("revoking shared interaction feature removes installed listeners", async () => {
  const authorityMap = hsonLiveMap.create({
    state: { json: { count: 0 }, schema: StateSchema },
    page: { document: "<main <button/>/>", schema: PageSchema },
  });
  enable_interactions(authorityMap);
  add_interaction(authorityMap, local("revoked", "run"));
  const captured = capture_current_test_snapshot(internal_livemap_aggregate_authority(authorityMap));
  const configured = test_public_projection(authorityMap);
  const policy = make_locus_hosted_projection_policy(captured.registry, captured.authority,
    configured.libraries, configured.defaultProjection, configured.authorizeProjection);
  const granted = await normalize_locus_effective_projection(policy, configured.defaultProjection);
  const revoked = await normalize_locus_effective_projection(policy, { libraries: ["page", "state"], systemFeatures: [] });
  const client = client_projection_map({ authority: capture_selected_authority_projection_snapshot(authorityMap, granted), local: {} });
  const replica = create_echo_aggregate_replica_capability_internal(client);
  const clientPage = client.doc.must("page");
  if (clientPage.mode !== "document") throw new Error("Expected projected page document.");
  const reflection = hsonLiveTree.attach(clientPage);
  const subject = reflection.find.must.byTag("button");
  const target = event_element(subject.dom.must.el());
  const failures: unknown[] = [];
  client.actions.define("run", () => undefined);
  const dispose = activate_interactions({ map: client, tree: reflection,
    onFailure: (failure) => { failures.push(failure); } });
  assert.equal(registrations(target).length, 1);
  replica.restoreHosted(authority_projection_as_client_composition_internal(capture_selected_authority_projection_snapshot(authorityMap, revoked)));
  assert.equal(registrations(target).length, 0);
  assert.deepEqual(failures, []);
  dispose(); reflection.disposeAttachment(); replica.dispose();
});

await check("document and interaction effects accept or reject as one authority transition", async () => {
  let map = map_fixture();
  let aggregate = internal_livemap_aggregate_authority(map);
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, test_application_catalog(map)), actions: {
      mixed: (context) => (() => { const draft = context.stage; draft.doc.must("page").graph(Object.freeze({
          domain: "graph",
          op: "set-attr",
          target: Object.freeze({ kind: "path", path: validate_document_path([0]) }),
          name: "title",
          value: "accepted",
        }));
add_interaction(draft, local("mixed", "run")); })(),
      invalid: (context) => (() => { const draft = context.stage; draft.doc.must("page").graph(Object.freeze({
          domain: "graph",
          op: "set-attr",
          target: Object.freeze({ kind: "path", path: validate_document_path([0]) }),
          name: "blocked",
          value: "rejected",
        }));
add_interaction(draft, { ...local("invalid", "run"), subject: { library: "page", path: [-1] } }); })(),
    } });
  map = locus_map_internal(locus);
  aggregate = internal_livemap_aggregate_authority(map);

  const accepted = await invoke_fixture_action(locus, "mixed");
  assert.equal(accepted.state, "succeeded");
  assert.equal(map.rev, 1);
  assert.equal(map.doc.must("page").document.attrs.get({ kind: "path", path: [0] }, "title"), "accepted");
  const acceptedCapture = capture_current_test_snapshot(aggregate);
  assert.match(JSON.stringify(acceptedCapture), /mixed/);

  const beforeRevision = map.rev;
  const beforeIssued = aggregate.identityEpoch().issued().size;
  const beforeCapture = JSON.stringify(acceptedCapture);
  const rejected = await invoke_fixture_action(locus, "invalid");
  assert.equal(rejected.state, "failed");
  assert.equal(map.rev, beforeRevision);
  assert.equal(aggregate.identityEpoch().issued().size, beforeIssued);
  assert.equal(map.doc.must("page").document.attrs.get({ kind: "path", path: [0] }, "blocked"), undefined);
  assert.equal(JSON.stringify(capture_current_test_snapshot(aggregate)), beforeCapture);
  locus.dispose();
});

await check("batch and stage each admit document movement with interaction maintenance once", async () => {
  const standalone = hsonLiveMap.create({ page: { document: "<main <button id=\"one\"/> <button id=\"two\"/>/>" } });
  enable_interactions(standalone);
  const moved = Object.freeze({ domain: "graph" as const, op: "move-content" as const,
    target: Object.freeze({ kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0, 0]) }), from: 0, to: 1 });
  const batchCommit = standalone.batch(batch => {
    batch.doc.must("page").graph(moved);
    add_interaction(batch, local("batch-move", "run"));
  });
  assert.equal(batchCommit.rev, 1);
  assert.equal(standalone.rev, 1);
  assert.match(JSON.stringify(capture_current_test_snapshot(internal_livemap_aggregate_authority(standalone))), /batch-move/);

  const map = hsonLiveMap.create({ page: { document: "<main <button id=\"one\"/> <button id=\"two\"/>/>" } });
  enable_interactions(map);
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, test_application_catalog(map)) });
  try {
    await locus.stage(stage => {
      stage.doc.must("page").graph(moved);
      add_interaction(stage, local("stage-move", "run"));
    });
    assert.equal(locus.rev, 1);
    assert.match(JSON.stringify(capture_current_test_snapshot(internal_livemap_aggregate_authority(locus_map_internal(locus)))), /stage-move/);
  } finally { locus.dispose(); }
});

await check("Locus staging authors hidden descriptors while direct managed writes are fenced", async () => {
  const map = map_fixture();
  const descriptor = local("managed", "run", Hson.data.from(-0));
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(map, test_application_catalog(map)), actions: {
      add: (context) => (() => { const draft = context.stage; add_interaction(draft, descriptor); })(),
      replace: (context) => (() => { const draft = context.stage; replace_interaction(draft, local("managed", "next")); })(),
      remove: (context) => (() => { const draft = context.stage; remove_interaction(draft, "managed"); })(),
    } });
  assert.throws(() => add_interaction(locus_map_internal(locus), descriptor), /exclusive Locus authority/i);
  assert.equal((await invoke_fixture_action(locus, "add")).state, "succeeded");
  assert.equal(locus.rev, 1);
  assert.equal((await invoke_fixture_action(locus, "replace")).state, "succeeded");
  assert.equal(locus.rev, 2);
  assert.equal((await invoke_fixture_action(locus, "remove")).state, "succeeded");
  assert.equal(locus.rev, 3);
  locus.dispose();
});

await check("local to local to authoritative reconciliation owns one exact subject", async () => {
  const map = map_fixture();
  add_interaction(map, local("progress", "a", Hson.data.from({ offset: -0 })));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  const aggregate = internal_livemap_aggregate_authority(map);
  const revisionBeforeActivation = map.rev;
  const issuedBeforeActivation = aggregate.identityEpoch().issued().size;
  let a = 0, b = 0, authority = 0;
  let received: HsonDataValue | undefined;
  let context: LocalBehaviorContext | undefined;
  map.actions.define("a", function (ctx, args) {
    assert.equal(arguments.length, 2);
    a += 1; received = args; context = ctx;
  }, {
    args: { required: true, schema: ANY_DATA },
  });
  map.actions.define("b", () => { b += 1; });
  const dispose = activate_interactions({
    map,
    tree: reflection,
    dispatch: async (_key, payload) => { authority += 1; received = payload; },
  });
  assert.equal(registrations(target).length, 1);
  assert.deepEqual(registrations(target)[0]?.options, { capture: true, once: false, passive: false });
  const event = new Event("click");
  fire(target, event);
  assert.equal(a, 1);
  assert.equal(context?.map, map);
  assert.equal(context?.event, event);
  assert.ok(context?.subject);
  assert.equal(retained_subject(context.subject), retained_subject(subject));
  assert.equal(Object.is(received === undefined ? undefined : received.entries()?.[0]?.[1].scalar(), -0), true);
  assert.equal(map.rev, revisionBeforeActivation);
  assert.equal(aggregate.identityEpoch().issued().size, issuedBeforeActivation);
  replace_interaction(map, local("progress", "b"));
  assert.equal(registrations(target).length, 1);
  fire(target);
  assert.deepEqual([a, b, authority], [1, 1, 0]);
  const exact = Hson.data.fromSource(Hson.canonical`<'2' 2 __proto__ -0 '1' 1>`);
  replace_interaction(map, authoritative("progress", "save", exact));
  assert.equal(registrations(target).length, 1);
  fire(target);
  await Promise.resolve();
  assert.deepEqual([a, b, authority], [1, 1, 1]);
  assert.ok(received?.equals(exact));
  dispose(); dispose();
  assert.equal(registrations(target).length, 0);
  assert.equal(map.rev, 3);
  reflection.disposeAttachment();
});

await check("fingerprinting retains owned exact data without parsing or materialization", () => {
  const values = [
    undefined,
    Hson.data.from({ nested: [null, [], {}, "", "123", "true", "null", -0, Number.MIN_VALUE, Number.MAX_VALUE] }),
    Hson.data.parse`<'10' -0 '2' <__proto__ true constructor null> '1' []>`,
    ...[-0, "123", "true", "null", "", null, [], 123, true].map(value => Hson.data.from({ value })),
    Hson.data.from({}),
  ];
  const map = map_fixture();
  for (const [index, value] of values.entries()) {
    add_interaction(map, { ...local(`browser-${index}`, "run"), args: value });
    add_interaction(map, authoritative(`locus-${index}`, "save", value));
  }
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const target = event_element(reflection.find.must.byQuid(currentQ).dom.must.el());
  const received: (HsonDataValue | undefined)[] = [];
  map.actions.define("run", (_ctx, args) => { received.push(args); });
  const fromHson = HsonDataValue.fromSource;
  const toHson = HsonDataValue.prototype.toHson, materialize = HsonDataValue.prototype.materialize;
  let serializations = 0;
  let dispose: (() => void) | undefined;
  try {
    HsonDataValue.fromSource = () => { throw new Error("Reconciliation must not parse Hson data."); };
    HsonDataValue.prototype.materialize = () => { throw new Error("Reconciliation must not materialize exact data."); };
    HsonDataValue.prototype.toHson = function () { serializations += 1; return toHson.call(this); };
    dispose = activate_interactions({
      map, tree: reflection,
      dispatch: async (_key, payload) => { received.push(payload); },
    });
    assert.equal(serializations, 0, "public descriptor projection retains carriers");
    const listeners = registrations(target).map(({ listener }) => listener);
    assert.equal(listeners.length, values.length * 2);
    fire(target);
    assert.equal(serializations, 0, "invocation must reuse authenticated values");
    serializations = 0;
    map.data.must("state").at(["count"]).set(1);
    assert.equal(serializations, 0, "fingerprints must not serialize data");
    assert.deepEqual(registrations(target).map(({ listener }) => listener), listeners);
    fire(target);
    assert.equal(serializations, 0);
  } finally {
    HsonDataValue.fromSource = fromHson;
    HsonDataValue.prototype.toHson = toHson;
    HsonDataValue.prototype.materialize = materialize;
    dispose?.(); reflection.disposeAttachment();
  }
  const expected = values.flatMap((value) => [value, value]);
  assert.deepEqual(received.map(value => value?.toHson()), [...expected, ...expected].map(value => value?.toHson()));
  assert.ok(received.every(value => value === undefined || value instanceof HsonDataValue));
});

await check("native and direct invocations enforce the same input contract and report rejections", async () => {
  const map = map_fixture();
  add_interaction(map, local("typed-once", "typed", Hson.data.from({}), { once: true }));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const target = event_element(reflection.find.must.byQuid(currentQ).dom.must.el());
  const failures: InteractionFailure[] = [];
  let calls = 0;
  const rejected = new Error("native behavior rejection");
  map.actions.define("typed", async ({ event }, input) => {
    calls++;
    if (event !== undefined) throw rejected;
    return input;
  }, { args: { required: true, schema: Hson.schema`<hson:schema:data <object <'value' <number>>>>` } });
  const dispose = activate_interactions({ map, tree: reflection, onFailure: failure => { failures.push(failure); } });
  try {
    const directFailure = await map.actions.trigger("typed", {});
    assert.equal(directFailure.ok, false);
    fire(target);
    assert.equal(failures[0]?.phase, "browser-invocation");
    assert.ok(failures[0].cause instanceof Error);
    assert.equal(failures[0].cause.message, directFailure.error.message);
    assert.equal(calls, 0);
    map.data.must("state").at(["count"]).set(1);
    assert.equal(registrations(target).length, 0, "a failed invocation still consumes its native once registration");

    replace_interaction(map, local("typed-once", "typed", Hson.data.from({ value: -0 }), { once: true }));
    fire(target);
    await Promise.resolve();
    assert.equal(failures[1]?.phase, "browser-invocation");
    assert.equal(failures[1]?.cause, rejected);
    const direct = await map.actions.trigger("typed", { value: -0 });
    assert.ok(direct.ok && Object.is(direct.result?.entries()?.[0]?.[1].scalar(), -0));
    assert.equal(calls, 2);
  } finally { dispose(); reflection.disposeAttachment(); }
});

await check("canonical local clicks distinguish omitted arguments from an empty object", () => {
  const map = map_fixture();
  const schema = Hson.schema`<hson:schema:data <object <>>>`;
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const target = event_element(reflection.find.must.byQuid(currentQ).dom.must.el());
  const seen: unknown[] = [];
  const failures: InteractionFailure[] = [];
  const record: Parameters<typeof map.actions.define>[1] = (_ctx, input) => { seen.push(input?.materialize()); };
  map.actions.define("optional", record, { args: { schema } });
  map.actions.define("required", record, { args: { required: true, schema } });
  const base = { id: "presence", subject: buttonSubject, listener: { ...listener, once: true }, kind: "browser" as const };
  add_interaction(map, { ...base, key: "optional" });
  const dispose = activate_interactions({ map, tree: reflection, onFailure: failure => { failures.push(failure); } });
  try {
    fire(target);
    assert.equal(registrations(target).length, 0);
    replace_interaction(map, { ...base, key: "optional", args: {} });
    fire(target);
    replace_interaction(map, { ...base, key: "required" });
    fire(target);
    assert.deepEqual(seen, [undefined, {}]);
    assert.equal(failures.length, 1);
    assert.equal(failures[0]?.phase, "browser-invocation");
    assert.equal(Object.hasOwn(failures[0]!.descriptor, "args"), false);
    assert.match(String(failures[0]?.cause), /requires arguments/);
    assert.equal(registrations(target).length, 0);
  } finally { dispose(); reflection.disposeAttachment(); }
});

await check("fingerprints normalize descriptor fields and distinguish exact data changes", () => {
  const map = map_fixture();
  add_interaction(map, local("fingerprint", "run", Hson.data.parse`<'10' -0 '2' 2>`));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const target = event_element(reflection.find.must.byQuid(currentQ).dom.must.el());
  let received: HsonDataValue | undefined;
  map.actions.define("run", (_ctx, args) => { received = args; });
  const dispose = activate_interactions({ map, tree: reflection });
  try {
    let installed = registrations(target)[0]?.listener;
    assert.ok(installed);
    const { aggregate, system, descriptors } = canonical_descriptors(map);
    const descriptor = descriptors[0]!;
    const reordered = ordered_projected_object([...descriptor.entries].reverse().map(([key, value]) => [key,
      key === "listener" && is_ordered_projected_object(value)
        ? ordered_projected_object([...value.entries].reverse()) : value,
    ]));
    aggregate.commit([{ target: aggregate.systemTarget(system, ["descriptors"]), kind: "replace",
      value: ordered_projected_array([reordered]) }]);
    assert.equal(registrations(target)[0]?.listener, installed);
    for (const data of [Hson.data.parse`<'2' 2 '10' -0>`, Hson.data.parse`<'2' 2 '10' 0>`,
      Hson.data.from({ value: "123" }), Hson.data.from({ value: 123 })]) {
      replace_interaction(map, local("fingerprint", "run", data));
      assert.equal(registrations(target).length, 1);
      assert.notEqual(registrations(target)[0]?.listener, installed);
      installed = registrations(target)[0]?.listener;
      fire(target);
      assert.ok(received?.equals(data));
    }
  } finally { dispose(); reflection.disposeAttachment(); }
});

await check("failure observers receive frozen public descriptors with authenticated Data values", async () => {
  const map = map_fixture();
  const data = Hson.data.parse`<'10' -0 '2' <nested [null, "123"]>>`;
  const descriptors = [local("browser-failure", "run", data), authoritative("locus-failure", "save", data)];
  for (const descriptor of descriptors) add_interaction(map, descriptor);
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const target = event_element(reflection.find.must.byQuid(currentQ).dom.must.el());
  const failures: InteractionFailure[] = [];
  const cause = new Error("invocation failed");
  const observerFailure = new Error("observer rejected");
  const diagnostics: Error[] = [];
  const reporter = Object.getOwnPropertyDescriptor(globalThis, "reportError");
  Object.defineProperty(globalThis, "reportError", { configurable: true, value: (error: Error) => { diagnostics.push(error); } });
  map.actions.define("run", (_ctx, args) => { assert.ok(args?.equals(data)); throw cause; });
  const dispose = activate_interactions({ map, tree: reflection,
    dispatch: (_key, payload) => { assert.ok(payload?.equals(data)); throw cause; },
    onFailure: async (failure) => { failures.push(failure); throw observerFailure; },
  });
  try {
    fire(target);
    assert.deepEqual(failures.map(({ descriptor }) => [descriptor.id, descriptor.kind, descriptor.key]),
      descriptors.map(descriptor => [descriptor.id, descriptor.kind, descriptor.key]));
    for (const { descriptor } of failures) {
      assert.equal(descriptor.listener.preventDefault, false);
      assert.ok(descriptor.eventArgs !== undefined);
      const plan = Hson.data.from(descriptor.eventArgs);
      assert.deepEqual(plan.items()?.slice(0, 3).map(step => step.materialize()),
        [["@effect", "stopImmediateProp"], ["@effect", "stopProp"], ["@effect", "preventDefault"]]);
      assert.ok(plan.items()?.[3]?.items()?.[1]?.equals(data));
    }
    assert.deepEqual(failures.map(({ phase }) => phase), ["browser-invocation", "locus-invocation"]);
    for (const failure of failures) {
      assert.equal(failure.cause, cause);
      assert.ok(Object.isFrozen(failure));
      assert.ok(Object.isFrozen(failure.descriptor));
      assert.ok(Object.isFrozen(failure.descriptor.subject));
      assert.ok(Object.isFrozen(failure.descriptor.listener));
    }
    fire(target);
    assert.equal(failures[2]?.descriptor, failures[0]?.descriptor);
    assert.equal(failures[3]?.descriptor, failures[1]?.descriptor);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(diagnostics.length, 4);
    assert.ok(diagnostics.every(error => error.cause === observerFailure && /failure observer failed/.test(error.message)));
  } finally {
    if (reporter === undefined) Reflect.deleteProperty(globalThis, "reportError");
    else Object.defineProperty(globalThis, "reportError", reporter);
    dispose(); reflection.disposeAttachment();
  }
});

await check("interaction data admission shares action string rules and strict ownership checks", () => {
  const map = map_fixture();
  const ordinary = { nested: [null, [], {}, -0, "123", "true", "null"] };
  add_interaction(map, local("ordinary", "run", ordinary as never));
  ordinary.nested.push("caller mutation");
  add_interaction(map, local("encoded", "run", Hson.data.fromSource("123")));
  add_interaction(map, local("literal", "run", Hson.data.from("123")));
  const admitted = canonical_descriptors(map).descriptors;
  const data = (index: number) => {
    const descriptor = admitted[index];
    assert.ok(is_ordered_projected_object(descriptor));
    const input = descriptor.entries.find(([key]) => key === "args")?.[1];
    const plan = descriptor.entries.find(([key]) => key === "eventArgs")?.[1];
    const capture = Array.isArray(plan) ? plan.find(row => Array.isArray(row) && row[0] === "@data") : undefined;
    return input ?? (Array.isArray(capture) ? capture[1] : undefined);
  };
  assert.equal(data(1), 123);
  assert.equal(data(2), "123");
  const ordinaryValue = data(0);
  assert.ok(ordinaryValue !== undefined);
  assert.deepEqual(hson_data_from_value(ordinaryValue).materialize(), { nested: [null, [], {}, -0, "123", "true", "null"] });
  let getterCalls = 0;
  const accessor = Object.defineProperty({}, "value", { enumerable: true, get: () => { getterCalls += 1; return 1; } });
  const cycle: Record<string, unknown> = {}; cycle.self = cycle;
  const invalid = [accessor, cycle, new Date(), [, 1], { value: undefined }, { value: NaN },
    { _hson_bad: 1 }, Object.create(HsonDataValue.prototype),
    { $_meta: { quid: '000000001' } }, { _hson_quid: '000000001' }];
  const before = map.capture(), rev = map.rev;
  for (const value of invalid) {
    assert.throws(() => add_interaction(map, local("invalid", "run", value as never)));
    assert.equal(map.rev, rev);
    assert.deepEqual(map.capture(), before);
  }
  assert.equal(getterCalls, 0);
});

await check("once is retained per materialization and reset by replacement/reactivation", () => {
  const map = map_fixture();
  add_interaction(map, local("once", "a", Hson.data.from({}), { once: true }));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  let calls = 0;
  map.actions.define("a", () => { calls += 1; });
  let dispose = activate_interactions({ map, tree: reflection });
  fire(target); fire(target);
  assert.equal(calls, 1);
  const afterFirstInvocation = map.rev;
  map.data.must("state").at(["count"]).set(1);
  assert.equal(registrations(target).length, 0);
  assert.equal(map.rev, afterFirstInvocation + 1);
  replace_interaction(map, local("once", "a", Hson.data.from({ step: 1 }), { once: true }));
  assert.equal(registrations(target).length, 1);
  fire(target); assert.equal(calls, 2);
  remove_interaction(map, "once");
  add_interaction(map, local("once", "a", Hson.data.from({ step: 2 }), { once: true }));
  assert.equal(registrations(target).length, 1);
  fire(target); assert.equal(calls, 3);
  dispose();
  dispose = activate_interactions({ map, tree: reflection });
  fire(target); assert.equal(calls, 4);
  dispose(); reflection.disposeAttachment();
});

await check("authoritative to local replacement uses no cross-capability fallback", async () => {
  const map = map_fixture();
  add_interaction(map, authoritative("reverse", "save", Hson.data.from(1)));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  let dispatched = 0, localCalls = 0;
  map.actions.define("run", () => { localCalls += 1; });
  const dispose = activate_interactions({
    map, tree: reflection,
    dispatch: async () => { dispatched += 1; },
  });
  fire(target); await Promise.resolve();
  replace_interaction(map, local("reverse", "run"));
  fire(target); await Promise.resolve();
  assert.deepEqual([dispatched, localCalls], [1, 1]);
  dispose(); reflection.disposeAttachment();
});

await check("activation observation precedes its deterministic initialization transition", () => {
  const map = map_fixture();
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  map.actions.define("run", () => undefined);
  set_interaction_activation_initialization_hook_for_tests(() => add_interaction(map, local("race", "run")));
  const dispose = activate_interactions({ map, tree: reflection });
  set_interaction_activation_initialization_hook_for_tests(undefined);
  assert.equal(registrations(target).length, 1);
  dispose(); reflection.disposeAttachment();
});

await check("activation keeps its tree and diagnostics while late registration serves new descriptors", async () => {
  const map = map_fixture();
  add_interaction(map, local("fixed-local", "run"));
  add_interaction(map, local("fixed-removal", "removable", Hson.data.from({}), { event: "removal" }));
  add_interaction(map, local("fixed-absence", "added", Hson.data.from({}), { event: "addition" }));
  add_interaction(map, {
    ...authoritative("fixed-dispatch", "save", Hson.data.from(-0)),
    listener: Object.freeze({ ...listener, event: "authoritative" }),
  });

  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const firstTarget = event_element(subject.dom.must.el());

  const alternatePage = hsonLiveMap.create({ page: {
    document: "<main <button/>/>", schema: PageSchema,
  } }).doc.must("page");
  const alternateReflection = hsonLiveTree.attach(alternatePage);
  const alternateSubject = alternateReflection.find.must.byTag("button");
  const alternateTarget = event_element(alternateSubject.dom.must.el());

  let localA = 0, removable = 0, added = 0;
  let dispatchA = 0, dispatchB = 0, failureA = 0, failureB = 0;
  map.actions.define("run", () => { localA += 1; });
  map.actions.define("removable", () => { removable += 1; });
  const options = {
    map,
    tree: reflection,
    dispatch: async () => { dispatchA += 1; },
    onFailure: () => { failureA += 1; },
  };
  const dispose = activate_interactions(options);
  const failuresAfterActivation = failureA;

  map.actions.define("added", () => { added += 1; });
  options.tree = alternateReflection;
  options.dispatch = async () => { dispatchB += 1; };
  options.onFailure = () => { failureB += 1; };

  map.data.must("state").at(["count"]).set(1);
  fire(firstTarget, new Event("click"));
  fire(firstTarget, new Event("removal"));
  fire(firstTarget, new Event("addition"));
  fire(firstTarget, new Event("authoritative"));
  fire(alternateTarget, new Event("click"));
  await Promise.resolve();

  assert.deepEqual([localA, removable, added], [1, 1, 0]);
  assert.deepEqual([dispatchA, dispatchB], [1, 0]);
  assert.equal(failureA > failuresAfterActivation, true);
  assert.equal(failureB, 0);
  assert.equal(registrations(alternateTarget).length, 0);
  add_interaction(map, local("new-local", "added", Hson.data.from({}), { event: "addition" }));
  fire(firstTarget, new Event("addition"));
  assert.equal(added, 1, "only the new descriptor resolves the late definition");
  dispose(); reflection.disposeAttachment(); alternateReflection.disposeAttachment();
});

await check("document current-tree provider fails safely while retaining its registered behavior", () => {
  const map = map_fixture();
  add_interaction(map, local("current-provider", "run"));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const target = event_element(reflection.find.must.byQuid(currentQ).dom.must.el());
  let available = true, calls = 0, failures = 0;
  map.actions.define("run", () => { calls++; });
  const dispose = activate_document_interactions_internal({ map, tree: reflection,
    onFailure: () => { failures++; } }, () => {
    if (!available) throw new Error("current document tree unavailable");
    return reflection;
  });
  fire(target, new Event("click")); assert.equal(calls, 1);
  available = false;
  fire(target, new Event("click")); assert.equal(calls, 1); assert.ok(failures > 0);
  map.data.must("state").at(["count"]).set(1);
  fire(target, new Event("click")); assert.equal(calls, 1);
  available = true;
  map.data.must("state").at(["count"]).set(2);
  fire(target, new Event("click")); assert.equal(calls, 2);
  dispose(); fire(target, new Event("click")); assert.equal(calls, 2);
  reflection.disposeAttachment();
});

await check("Document once waits for an occurrence with a current subject", () => {
  const map = map_fixture();
  const mirror = hsonLiveTree.attach(map.doc.must("page"));
  const doc = globalThis.document, { addEventListener, removeEventListener } = doc;
  const target = new EventTarget();
  Object.assign(doc, { addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target) });
  const calls: string[] = [];
  const failures: InteractionFailure[] = [];
  for (const [event, once] of [["suppressed", true], ["persistent", false], ["normal", true]] as const) {
    map.actions.define(event, () => { calls.push(event); });
    add_interaction(map, { id: event, subject: { library: "page", kind: "document" }, kind: "browser", key: event,
      listener: { ...listener, target: "document", event, once } });
  }
  let available = true;
  const stop = activate_document_interactions_internal({ map, tree: mirror, onFailure: failure => failures.push(failure) }, () => {
    if (!available) throw new Error("current document tree unavailable");
    return mirror;
  });
  try {
    assert.equal(getEventListeners(target, "suppressed").length, 1);
    const persistent = getEventListeners(target, "persistent")[0];
    const normal = getEventListeners(target, "normal")[0];
    assert.ok(persistent && normal);
    available = false;
    target.dispatchEvent(new Event("suppressed"));
    assert.deepEqual(calls, []);
    assert.deepEqual(failures.map(({ phase }) => phase), ["subject-resolution"]);
    assert.equal(getEventListeners(target, "suppressed").length, 1);

    available = true;
    const { aggregate, system, descriptors } = canonical_descriptors(map);
    aggregate.commit([{ target: aggregate.systemTarget(system, ["descriptors"]), kind: "replace",
      value: ordered_projected_array([descriptors[1]!, descriptors[0]!, descriptors[2]!]) }]);
    assert.equal(getEventListeners(target, "suppressed").length, 1, "reordering retains an unconsumed registration");
    assert.deepEqual(getEventListeners(target, "persistent"), [persistent]);
    assert.deepEqual(getEventListeners(target, "normal"), [normal]);
    target.dispatchEvent(new Event("suppressed"));
    target.dispatchEvent(new Event("normal"));
    target.dispatchEvent(new Event("normal"));
    assert.deepEqual(calls, ["suppressed", "normal"]);
    assert.equal(getEventListeners(target, "suppressed").length, 0);
  } finally {
    stop(); mirror.disposeAttachment();
    Object.assign(doc, { addEventListener, removeEventListener });
  }
});

await check("prototype names require explicit registration and missing behavior is actionable", () => {
  const map = map_fixture();
  add_interaction(map, local("prototype-only", "inherited"));
  add_interaction(map, local("prototype-to-string", "toString", Hson.data.from({}), { event: "to-string" }));
  add_interaction(map, local("prototype-constructor", "constructor", Hson.data.from({}), { event: "constructor" }));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());

  const failures: InteractionFailure[] = [];
  const dispose = activate_interactions({ map, tree: reflection, onFailure: failure => { failures.push(failure); } });
  assert.equal(registrations(target).length, 0);
  fire(target);
  assert.deepEqual(failures.map(failure => failure.descriptor.key), ["inherited", "toString", "constructor"]);
  for (const failure of failures) {
    assert.equal(failure.phase, "browser-capability-resolution");
    assert.ok(failure.cause instanceof Error);
    assert.match(failure.cause.message, /map\.actions/);
  }
  dispose();

  let calls = 0;
  map.actions.define("constructor", () => { calls++; });
  const reactivate = activate_interactions({ map, tree: reflection });
  assert.equal(registrations(target).length, 1);
  fire(target, new Event("constructor"));
  assert.equal(calls, 1);
  reactivate();
  assert.equal(registrations(target).length, 0);
  reflection.disposeAttachment();
});

await check("an activation created without a dispatcher cannot gain one by option mutation", async () => {
  const map = map_fixture();
  add_interaction(map, authoritative("fixed-dispatch-absence", "save", Hson.data.from(-0)));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  let dispatched = 0;
  const options: {
    map: typeof map;
    tree: typeof reflection;
    dispatch?: InteractionActionDispatcher;
  } = { map, tree: reflection };
  const dispose = activate_interactions(options);
  options.dispatch = async () => { dispatched += 1; };
  map.data.must("state").at(["count"]).set(1);
  fire(target);
  await Promise.resolve();
  assert.equal(dispatched, 0);
  assert.equal(registrations(target).length, 0);
  dispose(); reflection.disposeAttachment();
});

await check("failed initialization rolls back installed listeners and every observer", () => {
  const map = map_fixture();
  map.actions.define("run", () => undefined);
  add_interaction(map, local("rollback-a", "run"));
  add_interaction(map, local("rollback-b", "run"));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  let imperative = 0;
  const imperativeSub = subject.listen.onCustom("click", () => { imperative += 1; });

  let materializations = 0;
  set_interaction_activation_initialization_materialization_hook_for_tests(() => {
    materializations += 1;
    throw new Error("forced post-materialization initialization failure");
  });
  try {
    assert.throws(
      () => activate_interactions({ map, tree: reflection }),
      /forced post-materialization/,
    );
  } finally {
    set_interaction_activation_initialization_materialization_hook_for_tests(undefined);
  }
  assert.equal(materializations, 1);
  assert.equal(registrations(target).length, 1);
  fire(target);
  assert.equal(imperative, 1);

  const beforeCommit = map.rev;
  assert.doesNotThrow(() => map.data.must("state").at(["count"]).set(1));
  assert.equal(map.rev, beforeCommit + 1);
  assert.equal(registrations(target).length, 1);

  set_interaction_activation_initialization_hook_for_tests(() => { throw new Error("forced initialization barrier failure"); });
  try {
    assert.throws(
      () => activate_interactions({ map, tree: reflection }),
      /forced initialization barrier/,
    );
  } finally {
    set_interaction_activation_initialization_hook_for_tests(undefined);
  }
  assert.equal(registrations(target).length, 1);
  assert.doesNotThrow(() => map.data.must("state").at(["count"]).set(2));
  assert.equal(registrations(target).length, 1);
  imperativeSub.off(); reflection.disposeAttachment();
});

await check("concurrent activations share definitions and own independent listeners and diagnostics", async () => {
  const map = map_fixture();
  add_interaction(map, local("concurrent", "run"));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  let imperative = 0, failureA = 0, failureB = 0;
  let calls = 0;
  const imperativeSub = subject.listen.onCustom("click", () => { imperative += 1; });
  map.actions.define("run", () => {
    if (++calls === 1) throw new Error("activation A failure");
  });
  const disposeA = activate_interactions({
    map, tree: reflection,
    onFailure: () => { failureA += 1; },
  });
  const disposeB = activate_interactions({
    map, tree: reflection,
    onFailure: () => { failureB += 1; },
  });
  fire(target); await Promise.resolve(); await Promise.resolve();
  assert.deepEqual([imperative, calls, failureA, failureB], [1, 2, 1, 0]);
  disposeA();
  fire(target); await Promise.resolve();
  assert.deepEqual([imperative, calls], [2, 3]);
  disposeB();
  fire(target);
  assert.deepEqual([imperative, calls], [3, 3]);
  assert.equal(registrations(target).length, 1);
  assert.deepEqual(await map.actions.trigger("run"), { ok: true });
  assert.equal(calls, 4);
  imperativeSub.off(); reflection.disposeAttachment();
});

await check("concurrent authoritative activations retain independent dispatchers", async () => {
  const map = map_fixture();
  add_interaction(map, authoritative("concurrent-authority", "save", Hson.data.from(-0)));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  let a = 0, b = 0;
  const disposeA = activate_interactions({ map, tree: reflection, dispatch: async () => { a += 1; } });
  const disposeB = activate_interactions({ map, tree: reflection, dispatch: async () => { b += 1; } });
  fire(target); await Promise.resolve();
  assert.deepEqual([a, b], [1, 1]);
  disposeA(); fire(target); await Promise.resolve();
  assert.deepEqual([a, b], [1, 2]);
  disposeB(); assert.equal(registrations(target).length, 0);
  reflection.disposeAttachment();
});

await check("an ignored missing listener target remains eligible for later realization", () => {
  const map = map_fixture();
  add_interaction(map, local("late-target", "run", Hson.data.from({}), { missingTarget: "ignore" }));
  const tree = hsonLiveTree.fromHson(map.doc.must("page").hson());
  let calls = 0;
  map.actions.define("run", () => { calls += 1; });
  const dispose = activate_interactions({ map, tree });
  const subject = tree.find.must.byTag("button");
  assert.equal(subject.dom.el(), undefined);
  project_livetree(retained_subject(tree));
  const element = subject.dom.must.el();
  element.dispatchEvent(new Event("click"));
  assert.equal(calls, 1);
  dispose(); tree.remove();
});

await check("exact subject replacement retires A and a new descriptor materializes once on B", () => {
  const map = map_fixture(), page = map.doc.must("page");
  const once = local("replace-subject", "run", Hson.data.from({}), { once: true });
  let calls = 0;
  map.actions.define("run", () => { calls++; });
  add_interaction(map, once);
  const tree = hsonLiveTree.attach(page, { interactions: {} });
  try {
    const first = tree.find.must.byQuid(currentQ), firstElement = event_element(first.dom.must.el());
    assert.equal(registrations(firstElement).length, 1);
    fire(firstElement);
    assert.equal(calls, 1);
    page.at([1, 0, 0]).replace({ $_tag: "button", $_content: [] });
    const second = tree.find.must.byTag("button"), secondElement = event_element(second.dom.must.el());
    assert.equal(tree.find.byQuid(currentQ), undefined);
    assert.equal(first.isDisposed, true);
    assert.notEqual(secondElement, firstElement);
    assert.notEqual(second.quid, currentQ);
    assert.equal(registrations(firstElement).length, 0);
    assert.equal(registrations(secondElement).length, 0);
    add_interaction(map, once);
    assert.equal(registrations(secondElement).length, 1);
    fire(firstElement);
    fire(secondElement);
    fire(secondElement);
    assert.equal(calls, 2);
  } finally { tree.disposeAttachment(); }
});

await check("snapshot restore makes current hidden descriptors reconciliation truth", () => {
  const map = map_fixture();
  add_interaction(map, local("recover", "a"));
  const snapshot = map.capture();
  replace_interaction(map, local("recover", "b"));
  let a = 0, b = 0;
  map.actions.define("a", () => { a += 1; });
  map.actions.define("b", () => { b += 1; });
  const tree = hsonLiveTree.attach(map.doc.must("page"), { interactions: {} });
  try {
    const before = event_element(tree.find.must.byQuid(currentQ).dom.must.el());
    fire(before);
    map.restore(snapshot);
    const after = event_element(tree.currentRoot()!.find.must.byTag("button").dom.must.el());
    assert.equal(registrations(after).length, 1);
    if (before !== after) {
      assert.equal(registrations(before).length, 0);
      fire(before);
    }
    fire(after);
    assert.deepEqual([a, b], [1, 1]);
  } finally { tree.disposeAttachment(); }
});

await check("runtime failures are isolated and canonical descriptors remain", async () => {
  const map = map_fixture();
  add_interaction(map, local("unknown", "missing"));
  add_interaction(map, { ...local("missing-subject", "ok"), subject: { library: "page", path: [99] } });
  add_interaction(map, authoritative("no-dispatch", "save", Hson.data.from(1)));
  add_interaction(map, local("missing-target", "ok", Hson.data.from(null), { target: "window" }));
  add_interaction(map, local("working", "ok"));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  const phases: string[] = [];
  let calls = 0;
  map.actions.define("ok", () => { calls += 1; });
  const dispose = activate_interactions({
    map, tree: reflection,
    onFailure: (failure) => { phases.push(failure.phase); },
  });
  fire(target); await Promise.resolve();
  assert.equal(calls, 1);
  assert.equal(phases.includes("browser-capability-resolution"), true);
  assert.equal(phases.includes("subject-resolution"), true);
  assert.equal(phases.includes("locus-capability-resolution"), true);
  assert.equal(phases.includes("listener-installation"), true);
  assert.equal(map.rev, 5);
  dispose(); reflection.disposeAttachment();
});

await check("invocation rejection is isolated and disposal leaves imperative listeners intact", async () => {
  const map = map_fixture();
  add_interaction(map, authoritative("reject", "save", Hson.data.from(1)));
  const reflection = hsonLiveTree.attach(map.doc.must("page"));
  const subject = reflection.find.must.byQuid(currentQ);
  const target = event_element(subject.dom.must.el());
  let imperative = 0;
  const imperativeSub = subject.listen.onCustom("click", () => { imperative += 1; });
  const phases: string[] = [];
  const dispose = activate_interactions({
    map, tree: reflection, dispatch: async () => { throw new Error("rejected"); },
    onFailure: (failure) => { phases.push(failure.phase); },
  });
  fire(target); await Promise.resolve(); await Promise.resolve();
  assert.equal(phases.includes("locus-invocation"), true);
  assert.equal(imperative, 1);
  const beforeDispose = map.rev;
  dispose(); dispose();
  replace_interaction(map, local("reject", "missing"));
  assert.equal(map.rev, beforeDispose + 1);
  assert.equal(registrations(target).length, 1);
  fire(target);
  assert.equal(imperative, 2);
  imperativeSub.off(); reflection.disposeAttachment();
});

await check("public Echo dispatcher preserves exact payload through configured Locus authority", async () => {
  const exact = Hson.data.fromSource(Hson.canonical`<'10' -0 '2' <__proto__ <constructor 1 prototype 2>> __proto__ <polluted true>>`);
  currentQ = "000008999";
  const authorityMap = hsonLiveMap.create({
    state: { json: { count: 0 }, schema: StateSchema },
    page: { document: "<main <button/>/>", schema: PageSchema },
  });
  enable_interactions(authorityMap);
  set_livemap_document_quid_candidate_source_for_tests(authorityMap.doc.must("page").document, () => currentQ);
  acquire_document_identity(authorityMap.doc.must("page").document, { kind: "path", path: validate_document_path([0, 0, 1, 0, 0, 0, 0]) });
  add_interaction(authorityMap, authoritative("echo", "save", exact));
  let handled: HsonDataValue | undefined;
  const configured = test_public_projection(authorityMap);
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...configured, map: authorityMap }),
    interactions: [authoritative("echo", "save", exact)],
    authorizeFixtureAction: ({ action }) => action === "save",
    actions: { save: (_context: LocusActionContext, payload: HsonDataValue | undefined) => { handled = payload; } } });
  const captured = capture_current_test_snapshot(internal_livemap_aggregate_authority(locus_map_internal(locus)));
  const policy = make_locus_hosted_projection_policy(captured.registry, captured.authority,
    configured.libraries, configured.defaultProjection, configured.authorizeProjection);
  const effective = await normalize_locus_effective_projection(policy, configured.defaultProjection);
  const echoMap = client_projection_map({ authority: capture_selected_authority_projection_snapshot(locus_map_internal(locus), effective),
    local: {} }) as typeof authorityMap;
  const pair = socket_pair();
  bind_locus_websocket(locus, pair.server);
  const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: echoMap });
  await activate_echo(echo);
  assert.throws(() => add_interaction(echoMap, local("replica-write", "save")), /library mutation authority/i);
  const reflection = hsonLiveTree.attach(echoMap.doc.must("page"));
  const page = echoMap.doc.must("page");
  if (!("document" in page)) throw new Error("Expected document library.");
  const localQ = "000009999";
  set_livemap_document_quid_candidate_source_for_tests(page.document, () => localQ);
  acquire_document_identity(page.document, { kind: "path", path: validate_document_path([0, 0, 1, 0, 0, 0, 0]) });
  assert.equal(page.document.byQuid(currentQ), undefined);
  const subject = reflection.find.must.byQuid(localQ);
  const target = event_element(subject.dom.must.el());
  let localCalls = 0;
  echoMap.actions.define("save", () => { localCalls += 1; });
  const dispose = activate_interactions({
    map: echoMap,
    tree: reflection,
    dispatch: async (key, payload) => {
      const result = await echo.action(key, payload);
      if (result.type !== "ack") throw result.error;
    },
  });
  fire(target);
  for (let attempt = 0; attempt < 20 && handled === undefined; attempt += 1) await Promise.resolve();
  assert.equal(localCalls, 0);
  assert.ok(handled?.equals(exact));
  assert.deepEqual(handled === undefined ? undefined : (handled).entries()?.map(([name]) => name), ["10", "2", "__proto__"]);
  assert.equal(Object.is(handled === undefined ? undefined : ((handled).entries()?.[0]?.[1]!).materialize(), -0), true);
  dispose(); reflection.disposeAttachment(); echo.dispose(); locus.dispose();
});

await check("Document Events retain Library ownership, independent once state, and attachment disposal", async () => {
  const nativeDocument = new Target(), nativeWindow = new Target();
  const doc = globalThis.document;
  Object.assign(doc, { addEventListener: nativeDocument.addEventListener.bind(nativeDocument),
    removeEventListener: nativeDocument.removeEventListener.bind(nativeDocument), defaultView: nativeWindow });
  const map = hsonLiveMap.create({ page: { document: "<main/>", events: {
    key: "<hson:event on:key:down str:argument_pressed=\"Escape\" {local:KEY(<'pressed' ^{argument_pressed}>)}>",
    once: "<hson:event on:click once window {local:ONCE()}>",
  } } });
  const page = map.doc.must("page");
  const seen: LocalBehaviorContext[] = [];
  const args: unknown[] = [];
  let once = 0;
  map.actions.define("KEY", (ctx, input) => { seen.push(ctx); args.push(input?.materialize()); });
  map.actions.define("ONCE", () => { once++; });
  assert.equal(nativeDocument.registrations.length, 0);
  const failures: InteractionFailure[] = [];
  const mirror = hsonLiveTree.attach(page, { interactions: { onFailure: failure => failures.push(failure) } });
  assert.equal(nativeDocument.registrations.length, 1);
  const fixedFailures: InteractionFailure[] = [];
  const b = activate_interactions({ map, tree: mirror, onFailure: failure => fixedFailures.push(failure) });
  try {
    assert.deepEqual(failures, []);
    assert.equal(nativeDocument.registrations.length, 2);
    assert.equal(nativeWindow.registrations.length, 2);
    const key = Object.assign(new Event("keydown"), { key: "Escape" });
    nativeDocument.fire(key);
    assert.equal(seen.length, 2);
    assert.ok(seen.every(ctx => ctx.subjectKind === "document" && ctx.subject === page && ctx.event === key));
    assert.deepEqual(Object.keys(seen[0]!), ["map", "subjectKind", "subject", "event"]);
    assert.deepEqual(args, [{ pressed: "Escape" }, { pressed: "Escape" }]);
    nativeWindow.fire();
    assert.equal(once, 2);
    page.at([1, 0]).asElement()!.replace({ $_tag: "article", $_content: [] });
    nativeWindow.fire();
    assert.equal(once, 2);
    nativeDocument.fire(key);
    assert.equal(seen.length, 4);
    const previousRoot = mirror.currentRoot();
    const replacement = hsonLiveMap.create({ page: { document: "<section/>" } }).doc.must("page").root();
    map.batch(stage => stage.doc.must("page").graph({ domain: "graph", op: "replace-root", mode: "document", root: replacement }));
    assert.ok(previousRoot?.isDisposed);
    assert.equal(mirror.realization!.status, "active");
    nativeWindow.fire();
    nativeDocument.fire(key);
    assert.equal(once, 2);
    assert.equal(seen.length, 5);
    assert.deepEqual(failures, []);
    assert.deepEqual(fixedFailures.map(failure => failure.phase), ["subject-resolution", "subject-resolution"]);
    b(); b();
    nativeDocument.fire(key);
    assert.equal(seen.length, 6);
    assert.equal(nativeDocument.registrations.length, 1);
    const { descriptors: intent } = canonical_descriptors(map);
    mirror.disposeAttachment();
    assert.equal(nativeDocument.registrations.length, 0);
    assert.deepEqual(canonical_descriptors(map).descriptors, intent);
    const direct = await map.actions.trigger("KEY");
    assert.equal(direct.ok, true);
    assert.deepEqual(seen.at(-1), { map });
  } finally { b(); mirror.disposeAttachment(); }
});

for (const route of ["callback", "canonical"] as const) {
  await check(`Attachment disposes a partially installed Document ${route} listener`, () => {
    const installationFailure = new Error("native registration threw after attaching");
    class FailingTarget extends EventTarget {
      removals = 0;
      override addEventListener(type: string, callback: EventListenerOrEventListenerObject, options?: AddEventListenerOptions | boolean): void {
        super.addEventListener(type, callback, options);
        throw installationFailure;
      }
      override removeEventListener(type: string, callback: EventListenerOrEventListenerObject, options?: EventListenerOptions | boolean): void {
        if (++this.removals === 1) throw new Error("native rollback threw before removing");
        super.removeEventListener(type, callback, options);
      }
    }
    const target = new FailingTarget();
    const doc = globalThis.document, { addEventListener, removeEventListener } = doc;
    Object.assign(doc, { addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target) });
    const map = hsonLiveMap.create({ page: { document: "<main/>" } });
    const page = map.doc.must("page"), mirror = hsonLiveTree.attach(page);
    let stop: (() => void) | undefined;
    let calls = 0;
    try {
          const binding = livemap_document_listener_binding(page.document);
      assert.ok(binding);
      if (route === "callback") {
        assert.throws(() => page.listen.onClick(() => { calls++; }), error => error === installationFailure);
      } else {
        map.actions.define("run", () => { calls++; });
        add_interaction(map, { id: "partial-install", subject: { library: "page", kind: "document" },
          kind: "browser", key: "run", listener: { ...listener, target: "document" } });
        const failures: InteractionFailure[] = [];
        stop = activate_interactions({ map, tree: mirror, onFailure: failure => failures.push(failure) });
        assert.deepEqual(failures.map(({ phase, cause }) => [phase, cause]), [["listener-installation", installationFailure]]);
      }
      assert.equal(getEventListeners(target, "click").length, 1);
      assert.equal(target.removals, 1);
      assert.equal(lifecycle_resource_counts_for_subject(binding, binding.runtime).listener, 1);
      target.dispatchEvent(new Event("click"));
      assert.equal(calls, 0);

      mirror.disposeAttachment();
      stop?.(); stop?.(); mirror.disposeAttachment();
      assert.equal(getEventListeners(target, "click").length, 0);
      assert.equal(target.removals, 2);
      assert.equal(lifecycle_resource_counts_for_subject(binding, binding.runtime).total, 0);
      target.dispatchEvent(new Event("click"));
      assert.equal(calls, 0);
    } finally {
      stop?.(); mirror.disposeAttachment();
      Object.assign(doc, { addEventListener, removeEventListener });
    }
  });
}

for (const scenario of ["standalone activation", "attachment activation", "reentrant callback", "reentrant canonical"] as const) {
  await check(`Document failed-install cleanup survives ${scenario}`, () => {
    const reentrant = scenario === "reentrant callback" || scenario === "reentrant canonical";
    const map = hsonLiveMap.create({ page: { document: "<main/>" } });
    const page = map.doc.must("page");
    const mirror = scenario === "standalone activation" ? undefined : hsonLiveTree.attach(page);
    const tree = mirror ?? hsonLiveTree.fromHson("<main/>");
    const runtime = runtime_for_tree(tree);
    const binding = livemap_document_listener_binding(page.document);
    const target = new EventTarget();
    const installationFailure = new Error("native add failed after attachment");
    const rollbackFailure = new Error("first native removal failed");
    const doc = globalThis.document, { addEventListener, removeEventListener } = doc;
    let failAdd = false, removals = 0, calls = 0;
    let healthy: (() => void) | undefined, stop: (() => void) | undefined;
    Object.assign(doc, {
      addEventListener(...args: Parameters<EventTarget["addEventListener"]>) {
        target.addEventListener(...args);
        if (failAdd) throw installationFailure;
      },
      removeEventListener(...args: Parameters<EventTarget["removeEventListener"]>) {
        removals++;
        if (reentrant) mirror?.disposeAttachment();
        if (removals === 1) throw rollbackFailure;
        target.removeEventListener(...args);
      },
    });
    try {
      if (mirror === undefined) project_livetree(retained_subject(tree));
      const existingOwners = new Set(runtime.ownerDisposables.keys());
      let healthyOwner: object | undefined;
      if (scenario === "reentrant callback") {
        failAdd = true;
        assert.throws(() => page.listen.onClick(() => { calls++; }), error => error === installationFailure);
      } else {
        map.actions.define("run", () => { calls++; });
        add_interaction(map, { id: "failed-attempt", subject: { library: "page", kind: "document" },
          kind: "browser", key: "run", listener: { ...listener, target: "document" } });
        if (!reentrant) {
          healthy = activate_interactions({ map, tree });
          healthyOwner = binding ?? [...runtime.ownerDisposables.keys()].find(owner => !existingOwners.has(owner));
        }
        failAdd = true;
        const failures: InteractionFailure[] = [];
        stop = activate_interactions({ map, tree, onFailure: failure => failures.push(failure) });
        assert.deepEqual(failures.map(({ phase, cause }) => [phase, cause]), [["listener-installation", installationFailure]]);
      }
      const failedOwner = binding ?? [...runtime.ownerDisposables.keys()].find(owner =>
        !existingOwners.has(owner) && owner !== healthyOwner && "kind" in owner && owner.kind === "document");
      assert.ok(failedOwner);
      assert.equal(lifecycle_resource_counts_for_subject(failedOwner, runtime).listener, binding !== undefined && !reentrant ? 2 : 1);
      assert.equal(removals, 1);
      assert.equal(getEventListeners(target, "click").length, reentrant ? 1 : 2);
      target.dispatchEvent(new Event("click"));
      assert.equal(calls, reentrant ? 0 : 1);
      if (reentrant) {
        assert.equal(mirror?.realization?.status, "disposed");
        mirror?.disposeAttachment(); mirror?.disposeAttachment();
      } else {
        stop?.(); stop?.();
        assert.equal(mirror?.realization?.status, binding === undefined ? undefined : "active");
      }
      assert.equal(getEventListeners(target, "click").length, reentrant ? 0 : 1);
      assert.equal(removals, 2);
      if (binding !== undefined) {
        assert.equal(lifecycle_resource_counts_for_subject(binding, runtime).total, reentrant ? 0 : 1);
      } else {
        assert.equal([...runtime.ownerDisposables.keys()].filter(owner => !existingOwners.has(owner)).length, 1);
        assert.equal(lifecycle_resource_counts_for_subject(failedOwner, runtime).total, 0);
      }
      target.dispatchEvent(new Event("click"));
      assert.equal(calls, reentrant ? 0 : 2);
      mirror?.disposeAttachment();
      healthy?.(); healthy?.();
      stop?.(); mirror?.disposeAttachment();
      assert.equal(getEventListeners(target, "click").length, 0);
      assert.equal(removals, reentrant ? 2 : 3);
      assert.equal([...runtime.ownerDisposables.keys()].filter(owner => !existingOwners.has(owner)).length, 0);
      if (binding !== undefined) assert.equal(lifecycle_resource_counts_for_subject(binding, runtime).total, 0);
    } finally {
      try { stop?.(); healthy?.(); mirror?.disposeAttachment(); }
      finally { Object.assign(doc, { addEventListener, removeEventListener }); }
    }
  });
}

await check("Document owners remain distinct when they share a native Document", () => {
  const target = new Target();
  Object.assign(globalThis.document, { addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target) });
  const map = hsonLiveMap.create({ first: { document: "<main/>" }, second: { document: "<aside/>" } });
  const first = map.doc.must("first"), second = map.doc.must("second");
  const a = hsonLiveTree.fromHson(first.hson()), b = hsonLiveTree.fromHson(second.hson());
  project_livetree(retained_subject(a));
  project_livetree(retained_subject(b));
  const subjects: unknown[] = [];
  map.actions.define("run", ctx => { subjects.push(ctx.subject); });
  const intent: InteractionDescriptor = { id: "retarget", subject: { library: "first", kind: "document" },
    listener: { ...listener, target: "document", once: true }, kind: "browser", key: "run" };
  add_interaction(map, intent);
  const stopA = activate_interactions({ map, tree: a, document: "first" });
  const stopB = activate_interactions({ map, tree: b, document: "second" });
  try {
    fire(target);
    replace_interaction(map, { ...intent, subject: { library: "second", kind: "document" } });
    fire(target); fire(target);
    assert.deepEqual(subjects, [first, second]);
  } finally { stopA(); stopB(); a.remove(); b.remove(); }
});

await check("selected document listeners use their governing authority and exact subject", document_listener_cases);
testEvents.terminal("pass");
process.stdout.write(`1..${checks}\n`);

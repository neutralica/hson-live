import { enumerate_livemap_issued_quids } from "../src/api/livemap/livemap.identity-epoch.ts";
import type { PortableAggregateSnapshot } from "../src/api/livemap/livemap.hosted.internal.types.ts";
import { open_test_ordinary_receiver, publish_test_stage, publish_test_writes, capture_current_test_snapshot, project_test_transition } from "./helpers/authority-current.mts";
import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { echo_map_internal } from "../src/internal/governor-maps.js";
import { authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { test_public_projection } from "./helpers/hosted-catalog.mts";
// @hson-live-external-test
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { make_echo_document_authority } from "../src/api/echo/echo.document-authority.ts";
import { echo_document_authority_for } from "../src/api/echo/echo.document-authority-registry.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_livemap_client_composition_from_portable_aggregate_internal } from "../src/api/livemap/livemap.libraries.ts";
import { make_hosted_commit, make_portable_aggregate_commit, type HostedRegistryBinding } from "../src/api/livemap/livemap.hosted.ts";

import { LOCUS_LIVE_PROJECTED_WIRE_FORMAT, projected_registry_digest } from "../src/api/locus/locus.live-projection.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT } from "../src/api/locus/locus.aggregate.protocol.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { attach_locus_semantic_transport_internal } from "../src/api/locus/locus.transport.internal.ts";
import type { EchoAttachmentEvent, EchoCancellationSignal, EchoFiniteOperationRequest, EchoReplicaTransport,
  EchoSynchronizationObserver, EchoSynchronizationRequest } from "../src/types/echo.transport.types.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import type { LiveMap } from "../src/types/livemap.types.ts";
import { create_test_event_emitter } from "./test-events.mjs";


const events = create_test_event_emitter("echo.authority-progress", undefined, import.meta.url);
let checks = 0;
async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  events.case_begin(name, name);
  try { await run(); events.case_end(name, "pass"); }
  catch (error) {
    events.diagnostic(name, "assertion", error instanceof Error ? error.message : String(error));
    events.case_end(name, "fail"); events.terminal("fail"); throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

async function bounded<T>(promise: Promise<T>, milliseconds: number, message: () => string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message())), milliseconds);
    })]);
  } finally { clearTimeout(timer); }
}

const DataSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
const PageSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>`);

function make_map() {
  return hsonLiveMap.create({
    state: { json: { value: 0 }, schema: DataSchema },
    page: { document: "<main/>", schema: PageSchema },
  });
}

function effective_for(source: LiveMap) {
  const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(source));
  const configured = test_public_projection(source);
  const policy = make_locus_hosted_projection_policy(snapshot.registry, snapshot.authority,
    configured.libraries, configured.defaultProjection, configured.authorizeProjection);
  const effective = normalize_locus_effective_projection(policy, configured.defaultProjection);
  if (effective instanceof Promise) throw new Error("Expected synchronous test projection.");
  return effective;
}

function projection_fence(source: LiveMap) {
  return { projectionSequence: 0, projectionDigest: effective_for(source).digest };
}

function projected_client_map(source: LiveMap): LiveMap {
  return client_projection_map({ authority: capture_selected_authority_projection_snapshot(source, effective_for(source)), local: {} });
}

function fixture() {
  const authority = make_map();
  const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
  const map = make_livemap_client_composition_from_portable_aggregate_internal(snapshot);
  const replica = create_echo_aggregate_replica_capability_internal(map);
  const aggregate = internal_livemap_aggregate_authority(map);
  const state = map.data.must("state");
  const page = map.doc.must("page");
  if (!("snap" in state) || !("document" in page)) throw new Error("Expected hosted test Libraries.");
  return { authority, map, replica, aggregate, state, page, snapshot };
}

function progress(snapshot: PortableAggregateSnapshot, prevRev: number) {
  return Object.freeze({
    logicalMapId: snapshot.authority.logicalMapId,
    incarnationId: snapshot.authority.incarnationId,
    registryDigest: snapshot.registryDigest,
    prevRev,
    rev: prevRev + 1,
  });
}

function live_progress(snapshot: PortableAggregateSnapshot, prevRev: number) {
  return Object.freeze({ ...progress(snapshot, prevRev),
    registryDigest: projected_registry_digest(effective_for(make_livemap_client_composition_from_portable_aggregate_internal(snapshot))) });
}

await check("progress advances the managed authority position without replacing the verified root", () => {
  const { map, replica, aggregate, state, page, snapshot } = fixture();
  const treeRoot = aggregate.currentReceivingDocument("page")?.document.root;
  assert.ok(treeRoot);
  const beforeRoots = capture_current_test_snapshot(aggregate).libraries;
  const issued = aggregate.identityEpoch().issued();
  const beforeValue = state.snap(["value"]);
  let commits = 0;
  let values = 0;
  const positions: number[] = [];
  const installed: number[] = [];
  map.commits.observe(() => { commits += 1; });
  aggregate.watch(aggregate.libraries()[0]!, ["value"], () => { values += 1; });
  aggregate.observeAuthorityPosition((revision) => { positions.push(revision); });
  aggregate.observeAuthorityPosition((revision) => { installed.push(revision); }, "installed");
  assert.equal(Reflect.has(map, "advanceHostedProgress"), false);
  assert.equal(Reflect.has(state, "advanceHostedProgress"), false);
  replica.advanceHostedProgress(progress(snapshot, 0));
  replica.advanceHostedProgress(progress(snapshot, 1));
  assert.equal(map.rev, 0);
  assert.equal(replica.clientProjection()?.revision, 2);
  assert.deepEqual(positions, []);
  assert.deepEqual(installed, [1, 2]);
  assert.equal(commits, 0);
  assert.equal(values, 0);
  assert.equal(state.snap(["value"]), beforeValue);
  assert.deepEqual(capture_current_test_snapshot(aggregate).libraries, beforeRoots);
  assert.equal(aggregate.identityEpoch().issued(), issued);
  assert.equal(aggregate.currentReceivingDocument("page")?.document.root, treeRoot);
  assert.equal(page.rev, 0);
  replica.dispose();
});

for (const kind of ["cut", "progress"] as const) {
  await check(`${kind} qualifies the accepted consequence before advancing the receiver`, () => {
    const { authority, map, replica, aggregate, snapshot } = fixture();
    publish_test_stage(authority, writer => writer.doc.must("page").at([]).asElement().attrs.set("title", "successor"));
    const successor = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
    const apply = kind === "cut" ? () => replica.restoreHosted(successor)
      : () => replica.advanceHostedProgress(progress(snapshot, snapshot.revision));
    const before = capture_current_test_snapshot(aggregate);
    const freeze = Object.freeze;
    const fault = new Error("Injected receiving consequence preparation failure.");
    let notices = 0;
    const stop = aggregate.observeReceivingConsequences(() => { notices += 1; });
    try {
      Object.defineProperty(Object, "freeze", { value: (value: unknown) => {
        if (typeof value === "object" && value !== null && "kind" in value && value.kind === kind
          && "owner" in value && value.owner === aggregate && "delivery" in value) throw fault;
        return freeze(value);
      } });
      try { assert.throws(apply, error => error === fault); }
      finally { Object.defineProperty(Object, "freeze", { value: freeze }); }
      assert.equal(replica.clientProjection()?.revision, snapshot.revision);
      assert.equal(map.rev, before.revision);
      assert.deepEqual(capture_current_test_snapshot(aggregate), before);
      assert.equal(notices, 0);

      apply();
      assert.equal(replica.clientProjection()?.revision, successor.revision);
      assert.deepEqual(capture_current_test_snapshot(aggregate).libraries,
        kind === "cut" ? successor.libraries : before.libraries);
      assert.equal(notices, 1);
    } finally { stop(); replica.dispose(); }
  });
}

await check("progress requires the owner, contiguous revision, and exact authority fence", () => {
  const { map, replica, aggregate, snapshot } = fixture();
  const valid = progress(snapshot, 0);
  assert.throws(() => aggregate.advanceHostedProgressManaged(Object.freeze({}), valid));
  assert.equal(map.rev, 0);
  for (const invalid of [
    { ...valid, logicalMapId: "wrong" },
    { ...valid, incarnationId: "wrong" },
    { ...valid, registryDigest: "0".repeat(64) },
    { ...valid, prevRev: 1, rev: 2 },
    { ...valid, prevRev: 0, rev: 2 },
  ]) {
    assert.throws(() => replica.advanceHostedProgress(invalid));
    assert.equal(map.rev, 0);
  }
  replica.advanceHostedProgress(valid);
  assert.equal(replica.clientProjection()?.revision, 1);
  assert.throws(() => replica.advanceHostedProgress(valid));
  assert.equal(replica.clientProjection()?.revision, 1);
  assert.equal(map.rev, 0);
  replica.dispose();
});

await check("ordinary local registry LiveMap cannot advance authority position", () => {
  const map = hsonLiveMap.create({ state: { json: { value: 0 }, schema: DataSchema } });
  assert.equal(Reflect.has(map, "advanceHostedProgress"), false);
  assert.equal(map.rev, 0);
  map.data.must("state").at(["value"]).set(1);
  assert.equal(map.rev, 1);
});

function socket_pair(): Readonly<{
  client: LocusWebSocketLike;
  server: LocusWebSocketLike;
  serverSent: string[];
  sendFromServer: (message: Readonly<Record<string, unknown>>) => void;
  replaceServerDelivery: (replace: (message: Readonly<Record<string, unknown>>) => readonly Readonly<Record<string, unknown>>[]) => void;
}> {
  const clientMessages = new Set<(raw: string) => void>();
  const serverMessages = new Set<(raw: string) => void>();
  const serverSent: string[] = [];
  let replacement: ((message: Readonly<Record<string, unknown>>) => readonly Readonly<Record<string, unknown>>[]) | undefined;
  const client: LocusWebSocketLike = Object.freeze({
    send(raw: string) { for (const listener of [...serverMessages]) listener(raw); },
    close() {},
    onMessage(listener: (raw: string) => void) { clientMessages.add(listener); return () => clientMessages.delete(listener); },
    onClose() { return () => {}; },
  });
  const server: LocusWebSocketLike = Object.freeze({
    send(raw: string) {
      serverSent.push(raw);
      const parsed: Readonly<Record<string, unknown>> = JSON.parse(raw);
      for (const message of replacement?.(parsed) ?? [parsed]) {
        const delivered = JSON.stringify(message);
        for (const listener of [...clientMessages]) listener(delivered);
      }
    },
    close() {},
    onMessage(listener: (raw: string) => void) { serverMessages.add(listener); return () => serverMessages.delete(listener); },
    onClose() { return () => {}; },
  });
  return Object.freeze({
    client, server, serverSent,
    sendFromServer: (message: Readonly<Record<string, unknown>>) => server.send(JSON.stringify({ format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT, ...message })),
    replaceServerDelivery: (replace: (message: Readonly<Record<string, unknown>>) => readonly Readonly<Record<string, unknown>>[]) => { replacement = replace; },
  });
}

function fresh_test_authority(source: LiveMap) {
  const map = make_map();
  internal_livemap_aggregate_authority(map).setInitialHostedAuthority(internal_livemap_aggregate_authority(source).hostedPosition().authority);
  map.restore(source.capture());
  return map;
}

function live_committed_value(source: LiveMap, value: number) {
  const aggregate = internal_livemap_aggregate_authority(source);
  const library = aggregate.libraries()[0]!;
  capture_current_test_snapshot(aggregate);
  const commit = publish_test_writes(aggregate, [{ target: aggregate.target(library, ["value"]), kind: "set", value }]).hosted;
  if (commit === undefined) throw new Error("Expected hosted graph commit.");
  const system = aggregate.systemRoot(aggregate.systemState("@hson/canonical-interactions")!);
  const event = project_test_transition(commit, effective_for(source), system, system);
  if (event.kind !== "commit") throw new Error("Expected visible projected commit.");
  return Object.freeze({ format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT,
    logicalMapId: commit.authority.logicalMapId, incarnationId: commit.authority.incarnationId,
    registryDigest: event.commit.registryDigest, commit: event.commit,
  });
}

await check("Echo processes commit, consecutive progress, commit as one contiguous authority stream", async () => {
  const authority = make_map();
  const source = internal_livemap_aggregate_authority(authority);
  for (let revision = 1; revision <= 9; revision += 1) {
    source.commit([{ target: source.target(source.libraries()[0]!, ["value"]), kind: "set", value: revision }]);
  }
  const snapshot = capture_current_test_snapshot(source);
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(authority), map: authority });
  const pair = socket_pair();
  bind_locus_websocket(server, pair.server);
  const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId });
  const recovery = await client.connect();
  assert.equal(recovery.revision, 9);
  const map = client.map;
  if (map === undefined) throw new Error("Expected bootstrapped Echo map.");
  const state = map.data.must("state");
  const page = map.doc.must("page");
  if (!("snap" in state) || !("document" in page)) throw new Error("Expected hosted test Libraries.");
  const id = JSON.parse(pair.serverSent.find((raw) => JSON.parse(raw).type === "recovery-caught-up")!).id;
  const origin = fresh_test_authority(authority);
  let commits = 0;
  map.commits.observe(() => { commits += 1; });
  pair.sendFromServer({ type: "commit", id, ...projection_fence(authority), commit: live_committed_value(origin, 1) });
  await Promise.resolve();
  assert.equal(map.rev, 1);
  assert.equal(state.snap(["value"]), 1);
  pair.sendFromServer({ type: "progress", id, ...projection_fence(authority), progress: live_progress(snapshot, 10) });
  pair.sendFromServer({ type: "progress", id, ...projection_fence(authority), progress: live_progress(snapshot, 11) });
  assert.equal(map.rev, 1);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(client.lastAppliedRev, 12);
  assert.equal(state.snap(["value"]), 1);
  assert.equal(commits, 1);
  for (const value of ["first", "second"]) publish_test_stage(origin, writer =>
    writer.doc.must("page").at([]).asElement().attrs.set("title", value));
  pair.sendFromServer({ type: "commit", id, ...projection_fence(authority), commit: live_committed_value(origin, 2) });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(map.rev, 2);
  assert.equal(client.lastAppliedRev, 13);
  assert.equal(state.snap(["value"]), 2);
  assert.equal(commits, 2);
  assert.equal(page.rev, 2);
  client.dispose();
  server.dispose();
});

await check("a current cut precedes ordered invisible progress and visible live successors", async () => {
  const authority = make_map();
  const aggregate = internal_livemap_aggregate_authority(authority);
  for (let revision = 1; revision <= 4; revision += 1) {
    aggregate.commit([{ target: aggregate.target(aggregate.libraries()[0]!, ["value"]), kind: "set", value: revision }]);
  }
  const snapshot = capture_current_test_snapshot(aggregate);
  const source = fresh_test_authority(authority);
  publish_test_stage(source, writer => writer.doc.must("page").at([]).asElement().attrs.set("title", "hidden"));
  const sixth = live_committed_value(source, 6);
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(authority), map: authority });
  const pair = socket_pair();
  pair.replaceServerDelivery((message) => {
    if (message.type === "recovery-caught-up") {
      const id = message.id;
      return [
        message,
        Object.freeze({ format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT, type: "progress", id, ...projection_fence(authority), progress: live_progress(snapshot, 4) }),
        Object.freeze({ format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT, type: "commit", id, ...projection_fence(authority), commit: sixth }),
        Object.freeze({ format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT, type: "progress", id, ...projection_fence(authority), progress: live_progress(snapshot, 6) }),
      ];
    }
    return [message];
  });
  bind_locus_websocket(server, pair.server);
  const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId });
  const recovered = await client.connect();
  const map = client.map;
  if (map === undefined) throw new Error("Expected snapshot-installed Echo map.");
  const state = map.data.must("state");
  if (!("snap" in state)) throw new Error("Expected data Library.");
  assert.equal(recovered.outcome, "reconcile");
  assert.equal(recovered.revision, 4);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(client.lastAppliedRev, 7);
  assert.equal(map.rev, 1);
  assert.equal(state.snap(["value"]), 6);
  client.dispose();
  server.dispose();
});

await check("Echo rejects progress gaps, stale duplicates, and wrong authority fences", async () => {
  const cases: readonly Readonly<{
    name: string;
    make: (base: ReturnType<typeof progress>) => ReturnType<typeof progress>;
    firstValid?: true;
  }>[] = [
    { name: "gap", make: (base) => ({ ...base, prevRev: 1, rev: 2 }) },
    { name: "jump after current position", make: (base) => ({ ...base, rev: 2 }) },
    { name: "wrong previous revision", make: (base) => ({ ...base, prevRev: 3, rev: 4 }) },
    { name: "wrong logical map", make: (base) => ({ ...base, logicalMapId: "wrong" }) },
    { name: "wrong incarnation", make: (base) => ({ ...base, incarnationId: "wrong" }) },
    { name: "wrong registry", make: (base) => ({ ...base, registryDigest: "0".repeat(64) }) },
    { name: "stale duplicate", make: (base) => base, firstValid: true },
  ];
  for (const scenario of cases) {
    const authority = make_map();
    const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
    const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(authority), map: authority });
    const pair = socket_pair();
    bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId });
    await client.connect();
    const id = JSON.parse(pair.serverSent.find((raw) => JSON.parse(raw).type === "recovery-caught-up")!).id;
    const base = live_progress(snapshot, 0);
    if (scenario.firstValid === true) {
      pair.sendFromServer({ type: "progress", id, ...projection_fence(authority), progress: base });
      assert.equal(client.map?.rev, 0);
    }
    if (scenario.name === "jump after current position") {
      pair.sendFromServer({ type: "progress", id, ...projection_fence(authority), progress: scenario.make(base) });
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.notEqual(client.diagnostics().status, "live", "malformed frame interrupts the feed");
    } else {
      pair.sendFromServer({ type: "progress", id, ...projection_fence(authority), progress: scenario.make(base) });
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.equal(client.diagnostics().status, "failed", scenario.name);
    }
    assert.equal(client.map?.rev, 0, scenario.name);
    client.dispose();
    server.dispose();
  }
});

await check("Echo rejects authority traffic stamped for another projection sequence or digest", async () => {
  for (const stale of [{ projectionSequence: 1 }, { projectionDigest: "0".repeat(64) }]) {
    const authority = make_map();
    const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
    const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(authority), map: authority });
    const pair = socket_pair();
    bind_locus_websocket(server, pair.server);
    const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), logicalMapId: server.logicalMapId });
    await client.connect();
    const id = JSON.parse(pair.serverSent.find((raw) => JSON.parse(raw).type === "recovery-caught-up")!).id;
    const before = client.lastAppliedRev;
    pair.sendFromServer({ type: "progress", id, ...projection_fence(authority), ...stale,
      progress: live_progress(snapshot, before ?? 0) });
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(client.diagnostics().status, "failed");
    assert.equal(client.lastAppliedRev, before);
    client.dispose();
    server.dispose();
  }
});

await check("completionRev waits through ordered progress while local identity stays independent", async () => {
  const { map, replica, aggregate, page, snapshot } = fixture();
  const documentAuthority = make_echo_document_authority(
    async () => Object.freeze({ accepted: true, completionRev: 2 }),
    () => replica.clientProjection()!.revision,
    (listener) => aggregate.observeAuthorityPosition(listener, "installed"),
    () => true,
    replica.onDispose,
    replica.waitUntilReady,
    () => ({ logicalMapId: snapshot.authority.logicalMapId, incarnationId: snapshot.authority.incarnationId }),
    replica.onStateChange,
    () => replica.failure,
  );
  let settled = false;
  let settlements = 0;
  const pending = documentAuthority.enqueue(() => Object.freeze({
    name: "document.attrs.clear" as const,
    payload: { target: { kind: "path" as const, path: [0] } },
  }));
  void pending.then(() => { settled = true; settlements += 1; });
  for (let turn = 0; turn < 8 && documentAuthority.pendingRevisionWaits() === 0; turn += 1) await Promise.resolve();
  assert.equal(documentAuthority.pendingRevisionWaits(), 1);
  assert.equal(map.rev, 0); // The acknowledged completion revision is not a stream event.
  assert.equal(settled, false);
  replica.markRecovering(); // Lost feed does not revoke an admitted completionRev wait.
  assert.equal(documentAuthority.pendingRevisionWaits(), 1);
  assert.equal(settled, false);
  replica.advanceHostedProgress(progress(snapshot, 0));
  const binding = aggregate.libraryBindings().find(entry => entry.name === "page");
  assert.ok(binding);
  const quid = "000000124";
  aggregate.acquireLocalDocumentIdentity(binding.identity, validate_document_path([0, 0, 1, 0, 0]), quid);
  assert.equal(page.document.byQuid(quid)?.$_tag, "main");
  assert.equal(replica.clientProjection()?.revision, 1);
  assert.equal(map.rev, 0);
  assert.equal(settled, false);
  replica.markReady();
  replica.advanceHostedProgress(progress(snapshot, 1));
  await pending;
  assert.equal(settled, true);
  assert.equal(settlements, 1);
  assert.equal(documentAuthority.pendingRevisionWaits(), 0);
  assert.equal(replica.clientProjection()?.revision, 2);
  assert.equal(map.rev, 0);
  assert.equal(page.document.byQuid(quid)?.$_tag, "main");
  documentAuthority.dispose();
  replica.dispose();
});

await check("admitted document completionRev survives semantic interruption through a fresh covering cut", async () => {
  const authority = make_map();
  const options = { ...test_public_projection(authority), map: authority };
  const locus = create_locus_fixture(authority_definition_from_fixture_options(options));
  const session = await locus.session.create({ libraries: ["state", "page"] });
  const notices = new Set<(event: EchoAttachmentEvent) => void>();
  const attachment = attach_locus_semantic_transport_internal(locus, {
    notice(event) {
      if (event.type === "session-fenced") for (const listener of notices) listener({ kind: "fenced", sessionId: event.sessionId, epoch: event.epoch });
    },
  });
  const plans: string[] = [];
  let holdLive = false;
  let heldLive = 0;
  let dispatches = 0;
  let actionRequest: Extract<EchoFiniteOperationRequest, { type: "action" }> | undefined;
  let releaseRecovery: () => void = () => {};
  const recoveryGate = new Promise<void>((resolve) => { releaseRecovery = resolve; });
  let pauseRecovery = false;
  let current: { interrupt(): void } | undefined;
  const transport: EchoReplicaTransport = Object.freeze({
    operations: Object.freeze({ async submit(request: EchoFiniteOperationRequest) {
      if (request.type === "action" && request.name === "document.attrs.set") {
        dispatches += 1;
        actionRequest = request;
      }
      try { return Object.freeze({ kind: "response" as const, outcome: await attachment.operations.submit(request) }); }
      catch (cause) { return Object.freeze({ kind: "uncertain" as const, cause }); }
    } }),
    attachment: Object.freeze({ observe(listener: (event: EchoAttachmentEvent) => void) {
      notices.add(listener); listener({ kind: "available" }); return () => { notices.delete(listener); };
    } }),
    synchronization: Object.freeze({ async open(request: EchoSynchronizationRequest, observer: EchoSynchronizationObserver,
      options?: Readonly<{ signal?: EchoCancellationSignal }>) {
      if (options?.signal?.aborted) throw new Error("Synchronization opening aborted.");
      if (pauseRecovery && plans.length > 0) await recoveryGate;
      let ended = false;
      const onOutput: import("../src/api/locus/locus.transport.internal.ts").LocusOrderedSynchronizationSink = output => {
        if (ended) return;
        if (output.type === "closed-cut" || output.type === "closed-update" || output.type === "closed-incompatible") {
          throw new Error("Ordinary Echo test received a closed synchronization frame.");
        }
        if (output.type === "recovery-plan") plans.push(output.outcome);
        if (holdLive && output.type === "commit") { heldLive += 1; return; }
        return observer.onOutput(output);
      };
      const stop = attachment.synchronization.open(request, onOutput, (cause) => {
        if (ended) return;
        ended = true;
        observer.onEnd({ kind: cause === undefined ? "cancelled" : "interrupted", cause });
      });
      const feed = { interrupt() {
        if (ended) return;
        ended = true;
        observer.onEnd({ kind: "interrupted" });
        stop();
      } };
      current = feed;
      return Object.freeze({ cancel() { if (ended) return; ended = true; stop(); observer.onEnd({ kind: "cancelled" }); } });
    } }),
  });
  const echo = await bounded(hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport }), 1_000,
    () => `Replica establishment stalled: ${JSON.stringify({ plans, binding: attachment.binding.attached })}`);
  const documentAuthority = echo_document_authority_for(echo_map_internal(echo).doc.must("page"));
  assert.ok(documentAuthority);
  holdLive = true;
  const pending = documentAuthority.enqueue(() => Object.freeze({ name: "document.attrs.set" as const,
    payload: { target: { kind: "path" as const, path: [0] }, name: "title", value: "restored" } }));
  let settlements = 0;
  void pending.then(() => { settlements += 1; }, () => { settlements += 1; });
  for (let turn = 0; turn < 100 && (heldLive === 0 || documentAuthority.pendingRevisionWaits() === 0); turn++) {
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.equal(heldLive, 1);
  assert.equal(documentAuthority.pendingRevisionWaits(), 1);
  assert.equal(settlements, 0);
  holdLive = false;
  pauseRecovery = true;
  current?.interrupt();
  assert.notEqual(echo.sync.status, "caught_up");
  assert.ok(actionRequest);
  const firstAttempt = actionRequest.attemptId;
  assert.equal((await echo.actionStatus(actionRequest.requestId!)).state, "succeeded");
  const retry = await echo.retryAction({ requestId: actionRequest.requestId!, name: actionRequest.name,
    ...(actionRequest.payload === undefined ? {} : { payload: actionRequest.payload }) });
  assert.equal(retry.type, "ack");
  assert.notEqual(actionRequest.attemptId, firstAttempt);
  await assert.rejects(echo.action("document.attrs.set", {
    library: "page", target: { kind: "path", path: [0] }, name: "title", value: "new-work",
  }), /disconnect|unavailable/i);
  releaseRecovery();
  for (let turn = 0; turn < 100 && echo.sync.status !== "caught_up"; turn++) await new Promise((resolve) => setTimeout(resolve, 1));
  await bounded(pending, 2_000,
    () => `Completion stalled: ${JSON.stringify({ plans, status: echo.sync.status, rev: echo.sync.appliedRev, waits: documentAuthority.pendingRevisionWaits() })}`);
  assert.equal(plans.at(-1), "reconcile");
  assert.equal(settlements, 1);
  assert.equal(dispatches, 2, "retry uses the existing logical request");
  assert.equal(locus.rev, 1);
  assert.equal(echo.sync.appliedRev, 1);
  echo.dispose(); attachment.close(); locus.dispose();
});

await check("portable connected effects preserve Data and omit authority identity-only operations", () => {
  const authority = make_map();
  const aggregate = internal_livemap_aggregate_authority(authority);
  const snapshot = capture_current_test_snapshot(aggregate);
  const identities = aggregate.libraries();
  const pageIdentity = identities[1]!;
  const bindings = new Map<object, HostedRegistryBinding>([
    [identities[0]!, Object.freeze({ name: "state", identity: identities[0]!, mode: "data-object", schema: DataSchema })],
    [pageIdentity, Object.freeze({ name: "page", identity: pageIdentity, mode: "document", schema: PageSchema })],
  ]);
  const mixed = make_hosted_commit(snapshot.authority, aggregate.hostedRegistry(), bindings, Object.freeze({
    changed: true,
    prevRev: 0,
    rev: 1,
    operations: Object.freeze([
      Object.freeze({
        target: aggregate.target(identities[0]!, ["value"]),
        operation: Object.freeze({ kind: "set" as const, path: Object.freeze(["value"]), prev: 0, next: 1 }),
      }),
      Object.freeze({
        target: Object.freeze({ library: pageIdentity }),
        operation: Object.freeze({
          domain: "graph" as const,
          op: "ensure-quid" as const,
          target: Object.freeze({ kind: "path" as const, path: validate_document_path([0]) }),
          quid: "000004b31",
        }),
      }),
    ]),
  }));
  const client = make_portable_aggregate_commit(mixed);
  assert.equal(client?.rev, 1);
  assert.equal(client?.operations.length, 1);
  assert.equal(client?.operations[0]?.kind, "set");
  assert.equal(JSON.stringify(client).includes("000004b31"), false);
  if (client === undefined) throw new Error("Mixed authority commit lost its graph effect.");
  const mirror = make_livemap_client_composition_from_portable_aggregate_internal(snapshot);
  const receiver = internal_livemap_aggregate_authority(mirror);
  const clientIdentityBefore = enumerate_livemap_issued_quids(receiver.identityEpoch().issued());
  const receiving = open_test_ordinary_receiver(mirror);
  try { receiving.replay(client); } finally { receiving.dispose(); }
  const state = mirror.data.must("state");
  if (!("snap" in state)) throw new Error("Expected projected state Library.");
  assert.equal(state.snap(["value"]), 1);
  assert.deepEqual(enumerate_livemap_issued_quids(receiver.identityEpoch().issued()), clientIdentityBefore);
});

await check("flat live commit completion retains contiguous replay accepted by an installation observer", async () => {
  const authority = make_map(), snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
  const origin = fresh_test_authority(authority);
  const first = live_committed_value(origin, 1), second = live_committed_value(origin, 2);
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(authority), map: authority });
  const pair = socket_pair(); bind_locus_websocket(server, pair.server);
  const map = projected_client_map(authority), aggregate = internal_livemap_aggregate_authority(map);
  const client = create_echo_aggregate_client_internal({ transport: test_echo_transport(pair.client), map });
  try {
    await client.connect();
    const id = JSON.parse(pair.serverSent.find(raw => JSON.parse(raw).type === "recovery-caught-up")!).id;
    let hit = false, reentrantError: unknown;
    const off = aggregate.observeAuthorityPosition(() => {
      if (hit) return; hit = true;
      try { client.replica.replayHosted({ ...second.commit, format: "hson-portable-aggregate-commit" }, first.commit.rev); }
      catch (error) { reentrantError = error; }
    }, "installed");
    const positions: number[] = [], stop = client.observeAuthorityPosition(revision => positions.push(revision));
    pair.sendFromServer({ type: "commit", id, ...projection_fence(authority), commit: first });
    await new Promise<void>(resolve => setImmediate(resolve)); off();
    assert.equal(hit, true); assert.equal(reentrantError, undefined);
    assert.equal(aggregate.clientProjection()!.revision, second.commit.rev);
    assert.equal(client.lastAppliedRev, second.commit.rev); assert.deepEqual(positions, [second.commit.rev]);
    const third = live_committed_value(origin, 3);
    pair.sendFromServer({ type: "commit", id, ...projection_fence(authority), commit: third });
    await new Promise<void>(resolve => setImmediate(resolve)); stop();
    assert.equal(aggregate.clientProjection()!.revision, third.commit.rev);
    assert.equal(client.lastAppliedRev, third.commit.rev);
    assert.equal(client.replica.ready, true); assert.equal(client.diagnostics().status, "live");
    assert.equal(client.session.status, "attached"); assert.deepEqual(positions, [second.commit.rev, third.commit.rev]);
    const state = map.data.must("state"); if (String(state.mode) === "document") throw Error("Expected data Library.");
    assert.equal(state.snap(["value"]), 3);
  } finally { client.dispose(); server.dispose(); }
});

process.stdout.write(`1..${checks}\n`);
events.terminal("pass");

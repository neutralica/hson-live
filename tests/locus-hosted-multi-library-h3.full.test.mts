import { capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { authority_definition_from_fixture_options, create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { body_root } from "./helpers/document-library.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { test_application_catalog, test_public_projection } from "./helpers/hosted-catalog.mts";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Hson, hsonLiveMap, hsonLiveTree, type HsonSchema } from "../src/index.ts";
import { validate_document_path } from "../src/api/livemap/index.ts";
import type { HsonNode } from "../src/core/types.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import type { LiveMap } from "../src/types/livemap.types.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";

import { encode_locus_graph_content, encode_locus_portable_graph_content } from "../src/api/locus/locus.graph-content-codec.ts";
import {
  create_echo_aggregate_client_internal,
} from "../src/api/echo/echo.aggregate-replica.ts";
import type { LocusOrderedSynchronizationOutput } from "../src/api/locus/locus.transport.internal.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import type {
  LocusHostedAggregateDataStage,
  LocusHostedAggregateDocumentStage,
  LocusHostedAggregateStageWriter,
} from "../src/api/locus/locus.aggregate.ts";
import { install_fake_document } from "./helpers/fake-document.mts";
import { create_test_event_emitter } from "./test-events.mjs";
import { acquire_document_identity } from "./helpers/livemap-identity-internal.mts";
import { set_livemap_document_quid_candidate_source_for_tests } from "../src/api/livemap/livemap.document.registration.ts";
import { livemap_identity_epoch_accounting } from "../src/api/livemap/livemap.identity-epoch.ts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_authority_projection_snapshot, capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";

const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'theme' <string> 'count' <number int min=0> 'box' <object <'id' <number>>>>>>`;
const ColorsSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'theme' <string> 'accent' <string>>>>`;
const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "item" content "empty">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
const QUID = "000008203";


const testEvents = create_test_event_emitter("locus.aggregate-h3", undefined, import.meta.url);
let checks = 0;
async function check(name: string, run: () => void | Promise<void>): Promise<void> {

  testEvents.case_begin(name, name);
  try {
    await run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

function socket_pair(): Readonly<{
  client: LocusWebSocketLike;
  server: LocusWebSocketLike;
  clientSent: string[];
  serverSent: string[];
  before_server_delivery: (listener: (message: Record<string, unknown>) => Record<string, unknown> | void) => void;
  close: () => void;
}> {
  const clientMessages = new Set<(raw: string) => void>();
  const serverMessages = new Set<(raw: string) => void>();
  const clientCloses = new Set<() => void>();
  const serverCloses = new Set<() => void>();
  const clientSent: string[] = [];
  const serverSent: string[] = [];
  let beforeServerDelivery: ((message: Record<string, unknown>) => Record<string, unknown> | void) | undefined;
  const client = Object.freeze({
    send(raw: string) {
      clientSent.push(raw);
      for (const listener of [...serverMessages]) listener(raw);
    },
    close() {},
    onMessage(listener: (raw: string) => void) {
      clientMessages.add(listener);
      return () => clientMessages.delete(listener);
    },
    onClose(listener: () => void) {
      clientCloses.add(listener);
      return () => clientCloses.delete(listener);
    },
  });
  const server = Object.freeze({
    send(raw: string) {
      serverSent.push(raw);
      const message = JSON.parse(raw) as Record<string, unknown>;
      const delivered = beforeServerDelivery?.(message) ?? message;
      const deliveredRaw = JSON.stringify(delivered);
      for (const listener of [...clientMessages]) listener(deliveredRaw);
    },
    close() {},
    onMessage(listener: (raw: string) => void) {
      serverMessages.add(listener);
      return () => serverMessages.delete(listener);
    },
    onClose(listener: () => void) {
      serverCloses.add(listener);
      return () => serverCloses.delete(listener);
    },
  });
  return Object.freeze({
    client,
    server,
    clientSent,
    serverSent,
    before_server_delivery(listener) { beforeServerDelivery = listener; },
    close() {
      for (const listener of [...clientCloses]) listener();
      for (const listener of [...serverCloses]) listener();
    },
  });
}

function make_map(libraries = 3) {
  const input = {
    state: { json: { theme: "light", count: 0, box: { id: 0 } }, schema: StateSchema },
    colors: { json: { theme: "light", accent: "#000" }, schema: ColorsSchema },
    page: { document: "<main/>", schema: PageSchema },
    ...(libraries >= 4 ? { extra: { json: { theme: "light", accent: "#111" }, schema: ColorsSchema } } : {}),
  };
  return hsonLiveMap.create(input);
}

function projected_client_map(authority: LiveMap): LiveMap {
  const captured = capture_current_test_snapshot(internal_livemap_aggregate_authority(authority));
  const configured = test_public_projection(authority);
  const policy = make_locus_hosted_projection_policy(captured.registry, captured.authority,
    configured.libraries, configured.defaultProjection, configured.authorizeProjection);
  const effective = normalize_locus_effective_projection(policy, configured.defaultProjection);
  if (effective instanceof Promise) throw new Error("Expected synchronous test projection.");
  return client_projection_map({ authority: capture_selected_authority_projection_snapshot(authority, effective), local: {} });
}

function data(draft: LocusHostedAggregateStageWriter, name: string): LocusHostedAggregateDataStage {
  const selected = draft.data.must(name);
  if (String(selected.mode) === "document") throw new Error(`Expected data library ${name}.`);
  return selected;
}

function document(draft: LocusHostedAggregateStageWriter, name: string): LocusHostedAggregateDocumentStage {
  const selected = draft.doc.must(name);
  if (!("graph" in selected)) throw new Error(`Expected document library ${name}.`);
  return selected;
}

function data_library(map: LiveMap, name: string) {
  const selected = map.data.must(name);
  if (!("snap" in selected)) throw new Error(`Expected data library ${name}.`);
  return selected;
}

function page_library(map: LiveMap) {
  const selected = map.doc.must("page");
  if (!("document" in selected)) throw new Error("Expected page document library.");
  return selected;
}

function page_item(map: LiveMap): HsonNode | undefined {
  const main = body_root(page_library(map).root());
  if (typeof main !== "object" || main === null) return undefined;
  const wrapper = main.$_content[0];
  if (typeof wrapper !== "object" || wrapper === null) return undefined;
  const item = wrapper.$_content[0];
  return typeof item === "object" && item !== null ? item : undefined;
}

function insert_item(quid?: string) {
  const item: HsonNode = { $_tag: "item", ...(quid === undefined ? {} : { $_meta: { quid } }), $_content: [] };
  const content: HsonNode = { $_tag: "_hson_elem", $_content: [item] };
  return Object.freeze({
    domain: "graph" as const,
    op: "insert-content" as const,
    target: Object.freeze({ kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0]) }),
    index: 0,
    content,
  });
}

async function attach(server: Readonly<{ logicalMapId: string }>, options: Readonly<{ map?: LiveMap }> = {}) {
  const pair = socket_pair();
  const detach = bind_locus_websocket(server, pair.server);
  const client = create_echo_aggregate_client_internal({
    transport: test_echo_transport(pair.client),
    logicalMapId: server.logicalMapId,
    ...options,
  });
  const started = performance.now();
  const recovery = await client.connect();
  return Object.freeze({ pair, client, recovery, detach, elapsedMs: performance.now() - started });
}

await check("actual socket aggregate bootstrap establishes one projected QUID-free client replica", async () => {
  const map = make_map(2);
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(map), map });
  const attached = await attach(server);
  assert.equal(attached.recovery.outcome, "reconcile");
  assert.ok(attached.client.map);
  assert.equal(data_library(attached.client.map!, "state").snap(["theme"]), "light");
  assert.equal(data_library(attached.client.map!, "colors").snap(["accent"]), "#000");
  const sent = attached.pair.serverSent.map((raw) => JSON.parse(raw) as Record<string, unknown>);
  assert.equal(sent.some((message) => message.type === "hello"), false);
  assert.equal(sent.find((message) => message.type === "recovery-snapshot")?.format, "hson-locus-hosted-aggregate-message");
  assert.equal((sent.find((message) => message.type === "recovery-snapshot")?.snapshot as { format: string }).format,
    "hson-authority-projection-snapshot");
  assert.equal(attached.pair.serverSent.some((raw) => raw.includes("issuedQuids") || raw.includes("identityEpoch")), false);
  server.dispose();
});

await check("a commit or wire discriminator cannot identify a hosted socket message", async () => {
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(make_map()), map: make_map() });
  const pair = socket_pair();
  bind_locus_websocket(server, pair.server);
  pair.before_server_delivery((message) => message.type === "recovery-snapshot"
    ? { ...message, format: "hson-locus-live-projected-client-wire" }
    : message);
  const endpoint = create_echo_aggregate_client_internal({
    transport: test_echo_transport(pair.client),
    logicalMapId: server.logicalMapId,
  });
  await assert.rejects(endpoint.connect(), /synchronization failed|format|incompatible/i);
  assert.equal(endpoint.map, undefined);
  endpoint.dispose();
  server.dispose();
});

await check("projected bootstrap admission rejects generated authority QUID claims", () => {
  const map = make_map();
  const captured = capture_current_test_snapshot(internal_livemap_aggregate_authority(map));
  const configured = test_public_projection(map);
  const policy = make_locus_hosted_projection_policy(captured.registry, captured.authority,
    configured.libraries, configured.defaultProjection, configured.authorizeProjection);
  const effective = normalize_locus_effective_projection(policy, configured.defaultProjection);
  if (effective instanceof Promise) throw new Error("Expected synchronous test projection.");
  const snapshot = capture_selected_authority_projection_snapshot(map, effective);
  const poisoned = Object.freeze({
    ...snapshot,
    libraries: snapshot.libraries.map((entry) => entry.name === "page"
      ? Object.freeze({ ...entry, root: encode_hosted_root(parse_hson_exact_runtime('<main @000008299/>')) })
      : entry),
  });
  assert.throws(() => admit_authority_projection_snapshot(poisoned), /malformed/i);
});

await check("custom socket action preserves one global projected commit", async () => {
  const map = make_map();
  const server = create_locus_fixture({
    ...authority_definition_from_fixture_options({ ...test_public_projection(map), map }),
    actions: {
      "theme-all": {
        authorize: ({ action }) => action === "theme-all",
        handler({ stage }) {
          data(stage, "state").at(["theme"]).set("dark");
          data(stage, "colors").at(["theme"]).set("blue");
        },
      },
    },
  });
  const attached = await attach(server);
  const clientMap = attached.client.map!;
  await attached.client.action("theme-all");
  assert.equal(clientMap.rev, 1);
  assert.equal(data_library(clientMap, "state").snap(["theme"]), "dark");
  assert.equal(data_library(clientMap, "colors").snap(["theme"]), "blue");
  await server.stage((draft) => data(draft, "colors").at(["accent"]).set("#fff"));
  assert.equal(clientMap.rev, 2);
  assert.equal(data_library(clientMap, "colors").snap(["accent"]), "#fff");
  server.dispose();
});

await check("a stale map installs QUID-free current state without per-library cursors", async () => {
  const map = make_map();
  const stale = projected_client_map(map);
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(map), map });
  await server.stage((draft) => data(draft, "state").at(["theme"]).set("dark"));
  await server.stage((draft) => {
    data(draft, "colors").at(["accent"]).set("#fff");
    document(draft, "page").graph(insert_item());
  });
  const attached = await attach(server, { map: stale });
  assert.equal(attached.recovery.outcome, "reconcile");
  assert.equal(attached.client.lastAppliedRev, 2);
  assert.equal(data_library(stale, "state").snap(["theme"]), "dark");
  assert.equal(data_library(stale, "colors").snap(["accent"]), "#fff");
  assert.equal(page_item(stale)?.$_tag, "item");
  assert.equal(page_library(stale).document.byQuid(QUID), undefined);
  for (const raw of attached.pair.serverSent) {
    assert.equal(raw.includes(QUID), false, "authority QUID crossed the aggregate client wire");
    assert.equal(raw.includes('"quid"') || raw.includes('\\"quid\\"'), false, "aggregate client wire contains a node QUID field");
  }
  assert.equal(data_library(stale, "state").snap(["theme"]), "dark");
  server.dispose();
});

await check("aggregate reconcile restores the retained LiveMap and qualifies the selected native Document", async () => {
  install_fake_document();
  const map = make_map();
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(map), map });
  const stale = projected_client_map(map);
  const stateHandle = data_library(stale, "state").at(["theme"]);
  const pageHandle = page_library(stale).at([]);
  assert.throws(() => hsonLiveTree.attach(page_library(stale)), /no current realization authority/);
  await server.stage((draft) => {
    data(draft, "state").at(["theme"]).set("dark");
    document(draft, "page").graph(insert_item());
  });
  const attached = await attach(server, { map: stale });
  assert.equal(attached.recovery.outcome, "reconcile");
  assert.equal(attached.client.map, stale);
  assert.equal(stateHandle.snap(), "dark");
  assert.equal(page_library(stale).root().$_tag, "_hson_root");
  assert.equal(page_item(stale)?.$_tag, "item");
  assert.equal(page_library(stale).document.byQuid(QUID), undefined);
  const reflected = hsonLiveTree.attach(page_library(stale));
  assert.equal(reflected.realization?.realizedRevision, 1);
  reflected.disposeAttachment();
  server.dispose();
});

await check("a state-only gap snapshot retires the old Document claim and qualifies its fresh realization", async () => {
  install_fake_document();
  const map = make_map();
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(map), map });
  const stale = projected_client_map(map);
  set_livemap_document_quid_candidate_source_for_tests(page_library(stale).document, () => "000008299");
  const oldSubject = acquire_document_identity(page_library(stale).document, { kind: "path", path: validate_document_path([0, 0, 1, 0, 0]) });
  const oldEpoch = livemap_identity_epoch_accounting(page_library(stale).document).epoch;
  const oldRoot = encode_hosted_root(page_library(stale).root());
  assert.throws(() => hsonLiveTree.attach(page_library(stale)), /no current realization authority/);
  await server.stage((draft) => data(draft, "state").at(["theme"]).set("dark"));
  const attached = await attach(server, { map: stale });
  assert.equal(attached.recovery.outcome, "reconcile");
  const reflected = hsonLiveTree.attach(page_library(stale));
  assert.equal(reflected.realization?.realizedRevision, 1);
  assert.equal(oldSubject.active, false);
  assert.equal(livemap_identity_epoch_accounting(page_library(stale).document).epoch, oldEpoch);
  assert.deepEqual(encode_hosted_root(page_library(stale).root()), oldRoot);
  assert.equal(page_library(stale).document.byQuid("000008299"), undefined);
  set_livemap_document_quid_candidate_source_for_tests(page_library(stale).document, () => "000008300");
  const fresh = acquire_document_identity(page_library(stale).document, { kind: "path", path: validate_document_path([0, 0, 1, 0, 0]) });
  assert.equal(fresh.active, true);
  assert.ok(page_library(stale).document.byQuid("000008300"));
  assert.equal(reflected.realization?.status, "active");
  reflected.disposeAttachment();
  server.dispose();
});

await check("socket document action requires a named document library and updates the receiving Document", async () => {
  const map = make_map();
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(map), map });
  const attached = await attach(server);
  const content = encode_locus_portable_graph_content(insert_item().content);
  await attached.client.action("document.content.insert", {
    library: "page",
    target: { kind: "path", path: [0, 0, 1, 0, 0] },
    index: 0,
    content,
  });
  assert.equal(page_item(attached.client.map!)?.$_tag, "item");
  assert.equal(page_library(attached.client.map!).document.byQuid(QUID), undefined);
  const invalid = await attached.client.action("document.content.insert", {
      library: "state",
      target: { kind: "path", path: [0, 0, 1, 0, 0] },
      index: 0,
      content,
    });
  assert.equal(invalid.type, "error");
  if (invalid.type === "error") assert.match(invalid.error.message, /document/i);
  server.dispose();
});

await check("aggregate action rejects generated QUID content before authority admission", async () => {
  const map = make_map();
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(map), map });
  const attached = await attach(server);
  const before = capture_current_test_snapshot(internal_livemap_aggregate_authority(map));
  const ledger = livemap_identity_epoch_accounting(page_library(map).document);
  const exact = encode_locus_graph_content(insert_item(QUID).content);
  const result = await attached.client.action("document.content.insert", {
    library: "page",
    target: { kind: "path", path: [0, 0, 1, 0, 0] },
    index: 0,
    content: { format: "hson-graph-portable", payload: exact.payload },
  });
  assert.equal(result.type, "error");
  assert.deepEqual(capture_current_test_snapshot(internal_livemap_aggregate_authority(map)), before);
  assert.deepEqual(livemap_identity_epoch_accounting(page_library(map).document), ledger);
  server.dispose();
});

await check("authority retains local issued-QUID history while client bootstrap omits the authority ledger", async () => {
  const map = make_map();
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(map), map });
  await server.stage((draft) => document(draft, "page").graph(insert_item()));
  set_livemap_document_quid_candidate_source_for_tests(page_library(map).document, () => QUID);
  acquire_document_identity(page_library(map).document, { kind: "path", path: validate_document_path([0, 0, 1, 0, 0, 0, 0]) });
  await server.stage((draft) => document(draft, "page").content.remove({ kind: "path", path: validate_document_path([0, 0, 1, 0, 0]) }, 0));
  const attached = await attach(server);
  const mirror = attached.client.map!;
  const snapshot = capture_current_test_snapshot(internal_livemap_aggregate_authority(mirror));
  assert.equal(page_library(mirror).document.byQuid(QUID), undefined);
  assert.equal("identity" in snapshot, false);
  assert.equal(JSON.stringify(snapshot).includes(QUID), false);
  await assert.rejects(
    () => server.stage((draft) => document(draft, "page").graph(insert_item(QUID))),
    /QUID|reuse|identity/i,
  );
  assert.equal(attached.client.lastAppliedRev, 2);
  assert.equal(mirror.rev, 0);
  server.dispose();
});

await check("registry mismatch requires a current snapshot for an existing topology and leaves its mirror unchanged", async () => {
  const map = make_map();
  const stale = projected_client_map(map);
  const before = capture_current_test_snapshot(internal_livemap_aggregate_authority(stale));
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(map), map });
  const attachment = server.attach(() => {});
  const outputs: LocusOrderedSynchronizationOutput[] = [];
  attachment.synchronization.open({ type: "recover", id: "bootstrap-registry", logicalMapId: server.logicalMapId },
    output => { outputs.push(output); });
  await new Promise<void>(resolve => setImmediate(resolve));
  const initial = outputs.find(output => output.type === "recovery-plan");
  if (initial === undefined) throw new Error("Expected initial cut.");
  attachment.synchronization.open({ type: "recover", id: "bad-registry", logicalMapId: server.logicalMapId,
    cursor: { incarnationId: initial.incarnationId, registryDigest: "0".repeat(64), projectionDigest: initial.projectionDigest,
      projectionSequence: initial.projectionSequence ?? 0, lastAppliedRev: initial.headRev, cutSessionBinding: initial.cutSessionBinding } },
    output => { outputs.push(output); });
  await new Promise<void>(resolve => setImmediate(resolve));
  const plan = outputs.find(output => output.type === "recovery-plan" && output.id === "bad-registry");
  assert.equal(plan?.type === "recovery-plan" && plan.outcome, "reconcile");
  assert.equal(plan?.type === "recovery-plan" && plan.outcome === "reconcile" && plan.reason, "registry_mismatch");
  attachment.close();
  assert.deepEqual(capture_current_test_snapshot(internal_livemap_aggregate_authority(stale)), before);
  server.dispose();
});

await check("snapshot cut buffers an accepted aggregate tail and drains it in global order", async () => {
  const map = make_map();
  const stale = projected_client_map(map);
  let server!: ReturnType<typeof create_locus_hosted_aggregate_authority_internal>;
  server = create_locus_hosted_aggregate_authority_internal({
    ...test_public_projection(map),
    map,
    internal: {
      afterRecoveryCut: async () => {
        await server.stage((draft) => {
          data(draft, "state").at(["theme"]).set("dark");
          data(draft, "colors").at(["accent"]).set("#fff");
        });
      },
    },
  });
  await server.stage((draft) => data(draft, "state").at(["count"]).set(1));
  const attached = await attach(server, { map: stale });
  assert.equal(attached.recovery.outcome, "reconcile");
  assert.equal(attached.client.lastAppliedRev, 2);
  assert.equal(data_library(stale, "state").snap(["theme"]), "dark");
  assert.equal(data_library(stale, "colors").snap(["accent"]), "#fff");
  server.dispose();
});

await check("current recovery preserves the global cursor and projected mirror", async () => {
  const server = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(make_map()), map: make_map() });
  const attached = await attach(server);
  const mirror = attached.client.map;
  attached.client.disconnect();
  attached.detach();
  const detach = bind_locus_websocket(server, attached.pair.server);
  const recovered = await attached.client.connect();
  assert.equal(recovered.outcome, "current");
  assert.equal(recovered.revision, 0);
  assert.equal(attached.client.map, mirror);
  assert.equal(data_library(attached.client.map!, "state").snap(["theme"]), "light");
  detach();
  server.dispose();
});

await check("H3 socket telemetry captures two/four-library bootstrap and effective four-megabyte live bound", async () => {
  const two = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(make_map(2)), map: make_map(2) });
  const four = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(make_map(4)), map: make_map(4) });
  const bootstrapTwo = await attach(two);
  const bootstrapFour = await attach(four);
  assert.equal(two.debug().effectiveLiveWireBytes, 4 * 1_024 * 1_024);
  process.stdout.write(`# telemetry ${JSON.stringify({
    bootstrapTwoMs: bootstrapTwo.elapsedMs,
    bootstrapFourMs: bootstrapFour.elapsedMs,
    twoBytes: bootstrapTwo.pair.serverSent.reduce((sum, raw) => sum + new TextEncoder().encode(raw).byteLength, 0),
    fourBytes: bootstrapFour.pair.serverSent.reduce((sum, raw) => sum + new TextEncoder().encode(raw).byteLength, 0),
    effectiveLiveWireBytes: two.debug().effectiveLiveWireBytes,
  })}\n`);
  two.dispose();
  four.dispose();
});

process.stdout.write(`1..${checks}\n`);
process.stdout.write(`Hosted multi-library H3 acceptance: ${checks}/${checks}\n`);
testEvents.terminal("pass");

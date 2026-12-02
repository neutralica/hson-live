import { body_root } from "./helpers/document-library.mts";
import type { DocumentGraphReplaceContentOp } from "../src/api/livemap/livemap.document.lineage.ts";
import { retained_subject, retained_historic_root } from "./helpers/retained-livetree-subject.mts";
import { echo_map_internal } from "../src/internal/governor-maps.js";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { invoke_fixture_action, create_locus_fixture, resume_locus_fixture, authority_definitions_from_map_fixture, authority_definition_from_fixture_options } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import { test_application_catalog, test_public_projection } from "./helpers/hosted-catalog.mts";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Hson, hsonLiveMap, hsonMirror, type HsonSchema } from "../src/index.ts";
import { validate_document_path } from "../src/api/livemap/index.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { create_livehost_locus_registry } from "../src/api/livehost/index.ts";
import { install_fake_document } from "./helpers/fake-document.mts";
import { create_livetree } from "../src/api/livetree/creation/create-livetree.ts";
import { create_test_event_emitter } from "./test-events.mjs";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { read_locus_retained_action_status_internal } from "../src/api/locus/locus.action-status.internal.ts";
import { encode_locus_portable_graph_content } from "../src/api/locus/locus.graph-content-codec.ts";
import { project_authority_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { MemoryCheckpointAdapter } from "./helpers/memory-checkpoint-adapter.mts";
import type { LocusHostedAggregatePersistedCommit } from "../src/api/locus/locus.aggregate.persistence.ts";

const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'theme' <string> 'count' <number int min="0">>>>`;
const ColorsSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'theme' <string> 'accent' <string>>>>`;
const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "item" content "empty">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
const QUID = "000008205";
const RECOVERY_QUID = "000008207";
const RECOVERY_NEXT_QUID = "000008208";
const PERSISTED_QUID = "000008209";
const PERSISTED_NEXT_QUID = "000008210";
const LOCUS_RESTART_A_QUID = "000008211";
const LOCUS_RESTART_B_QUID = "000008212";


const testEvents = create_test_event_emitter("locus.aggregate-h5", undefined, import.meta.url);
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
}> {
  const clientMessages = new Set<(raw: string) => void>();
  const serverMessages = new Set<(raw: string) => void>();
  const clientCloses = new Set<() => void>();
  const serverCloses = new Set<() => void>();
  const clientSent: string[] = [];
  const serverSent: string[] = [];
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
      for (const listener of [...clientMessages]) listener(raw);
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
  return Object.freeze({ client, server, clientSent, serverSent });
}

function make_map() {
  return hsonLiveMap.fromLibraries({
    state: { json: { theme: "light", count: 0 }, schema: StateSchema },
    colors: { json: { theme: "light", accent: "#000" }, schema: ColorsSchema },
    page: { document: "<main/>", schema: PageSchema },
  });
}

function make_client_map(server: ReturnType<typeof make_map>): ReturnType<typeof make_map> {
  const captured = internal_livemap_aggregate_authority(server).captureHosted();
  const configured = test_public_projection(server);
  const policy = make_locus_hosted_projection_policy(captured.registry, captured.authority,
    configured.libraries, configured.defaultProjection, configured.authorizeProjection);
  const effective = normalize_locus_effective_projection(policy, configured.defaultProjection);
  if (effective instanceof Promise) throw new Error("Test projection must be synchronous.");
  return client_projection_map({ authority: project_authority_snapshot(captured, effective), local: {} }) as ReturnType<typeof make_map>;
}

function reflected_document_element(reflection: ReturnType<typeof hsonMirror>) {
  return reflection.tree.find.must.byTag("main");
}

function wait_for_aggregate_revision(map: ReturnType<typeof make_map>, revision: number): Promise<void> {
  if (map.rev >= revision) return Promise.resolve();
  return new Promise((resolve) => {
    const off = map.commits.observe(() => {
      if (map.rev < revision) return;
      off();
      resolve();
    });
  });
}

class MemoryPersistence extends MemoryCheckpointAdapter {
  failAppends = false;

  snapshot(): unknown { return this.states.values().next().value; }

  override async appendCommit(record: LocusHostedAggregatePersistedCommit): Promise<void> {
    if (this.failAppends) throw new Error("append rejected");
    await super.appendCommit(record);
  }

  corrupt(): void {
    const key = this.states.keys().next().value;
    if (key !== undefined) this.states.set(key, Object.freeze({ checkpoint: Object.freeze({}) as never, commits: Object.freeze([]) }));
  }
}

function insert_item(_quid = QUID) {
  return {
    domain: "graph" as const,
    op: "insert-content" as const,
    target: { kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0]) },
    index: 0,
    content: {
      $_tag: "_hson_elem" as const,
      $_content: [{ $_tag: "item", $_content: [] }],
    },
  };
}

function remove_item() {
  return {
    domain: "graph" as const,
    op: "remove-content" as const,
    target: { kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0]) },
    index: 0,
  };
}

function page_item(map: ReturnType<typeof make_map>): import("../src/core/types.js").HsonNode | undefined {
  const main = body_root(map.doc.must("page").root());
  if (typeof main !== "object" || main === null) return undefined;
  const wrapper = main.$_content[0];
  if (typeof wrapper !== "object" || wrapper === null) return undefined;
  const item = wrapper.$_content[0];
  return typeof item === "object" && item !== null ? item : undefined;
}

await check("the public Locus and Echo paths bootstrap one typed aggregate mirror and receive atomic named-library Actions", async () => {
  install_fake_document();
  let serverMap = make_map();
  const locus = create_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(serverMap), map: serverMap }),
    authorizeFixtureAction: ({ action }) => ["theme.all", "state.only", "invalid"].includes(action),
    actions: {
      "theme.all": async (context) => {
        await (() => { const draft = context.stage; draft.data.must("state").at(["theme"]).set("dark");
draft.data.must("colors").at(["theme"]).set("blue");
draft.doc.must("page").graph(insert_item()); })();
        return Hson.data.from("ok");
      },
      "state.only": async (context) => {
        assert.equal("emitEvent" in context, false);
        assert.equal("map" in context, false);
        const current = context.data.must("state");
        assert.notEqual(current.snap(["count"]), undefined);
        assert.equal("emit_event" in context, false);
        await (() => { const draft = context.stage; draft.data.must("state").at(["count"]).set(1); })();
      },
      invalid: async (context) => {
        await (() => { const draft = context.stage; draft.data.must("state").at(["count"]).set("invalid"); })();
      },
    } });
  serverMap = locus_map_internal(locus);
  const pair = socket_pair();
  assert.equal(typeof locus.dispatchAction, "function");
  assert.equal("dispatch_action" in locus, false);
  bind_locus_websocket(locus, pair.server);
  const clientMap = make_client_map(serverMap);
  const client = create_recovery_test_driver({
    transport: test_echo_transport(pair.client),
    map: clientMap,
  });
  assert.equal(typeof client.retryAction, "function");
  assert.equal(typeof client.actionStatus, "function");
  assert.equal(typeof client.dispose, "function");
  for (const removed of ["recover", "close", "retry_action", "action_status"]) {
    assert.equal(removed in client, false, `unexpected multi-library Echo method ${removed}`);
  }
  const started = performance.now();
  client.connect();
  const established = await client.session.create();
  assert.equal(established.logicalMapId, locus.logicalMapId);
  assert.equal(established.incarnationId, locus.incarnationId);
  assert.equal(client.session.logicalMapId, locus.logicalMapId);
  assert.equal(client.session.incarnationId, locus.incarnationId);
  const bootstrap = await client.completeRecovery();
  const bootstrapMs = performance.now() - started;
  assert.equal(bootstrap.headRev, 0);
  assert.equal(client.map, clientMap);
  assert.equal(client.rev, 0);
  assert.throws(() => clientMap.data.must("state").at(["count"]).set(9), /library mutation authority/i);
  assert.equal("subscribe" in client, false);
  assert.equal("unsubscribe" in client, false);
  const beforeInvalid = [serverMap.capture(), clientMap.capture()];
  const invalid = await client.action("invalid");
  assert.ok(invalid.type === "error" && !invalid.ok);
  assert.deepEqual(invalid.error, { code: "LOCUS_ACTION_FAILED", message: "Hosted aggregate action failed." });
  assert.deepEqual([serverMap.capture(), clientMap.capture()], beforeInvalid);
  const localInvalid = await invoke_fixture_action(locus, "invalid");
  assert.equal(localInvalid.state, "failed");
  assert.equal(localInvalid.error.code, "LOCUS_ACTION_FAILED");
  assert.match(localInvalid.error.message, /schema/i);
  assert.deepEqual([serverMap.capture(), clientMap.capture()], beforeInvalid);
  const wrongLibrary = await client.action("document.content.remove", {
      library: "state",
      target: { kind: "path", path: [0, 0, 1, 0, 0] },
      index: 0,
    });
  assert.equal(wrongLibrary.type, "error");
  if (wrongLibrary.type === "error") assert.match(wrongLibrary.error.message, /document/i);
  assert.deepEqual([serverMap.rev, clientMap.rev], [0, 0]);
  const page = client.doc.must("page");
  if (page.mode !== "document") throw new Error("Expected document Library.");
  const reflection = hsonMirror(page);
  const stateValues: unknown[] = [];
  const colorsValues: unknown[] = [];
  const theme = (name: string) => {
    const library = client.data.must(name);
    if (String(library.mode) === "document") throw new Error("Expected data Library.");
    return library.snap(["theme"]);
  };
  const stopState = client.commits.observe((commit) => stateValues.push([theme("state"), commit.rev]));
  const stopColors = client.commits.observe((commit) => colorsValues.push([theme("colors"), commit.rev]));
  const aggregateStarted = performance.now();
  const themeAll = await client.action("theme.all");
  assert.equal(themeAll.type, "ack");
  if (themeAll.type === "ack") assert.equal(themeAll.result === undefined ? undefined : (themeAll.result).materialize(), "ok");
  const stateColorsPageMs = performance.now() - aggregateStarted;
  assert.deepEqual([serverMap.rev, clientMap.rev], [1, 1]);
  assert.equal(clientMap.data.must("state").snap(["theme"]), "dark");
  assert.equal(clientMap.data.must("colors").snap(["theme"]), "blue");
  assert.equal(clientMap.doc.must("page").document.byQuid(QUID), undefined);
  const serverAuthority = internal_livemap_aggregate_authority(serverMap);
  const serverPage = serverAuthority.libraries()[2];
  if (serverPage === undefined) throw new Error("Expected server page Library.");
  serverAuthority.acquireLocalDocumentIdentity(serverPage, validate_document_path([0, 0, 1, 0, 0, 0, 0]), QUID);
  assert.equal(serverMap.rev, 1);
  assert.equal(page_item(clientMap)?.$_tag, "item");
  assert.equal(reflection.sourceRevision, 1);
  assert.equal(reflection.diagnostics().updatesApplied, 1);
  assert.deepEqual(stateValues.at(-1), ["dark", 1]);
  assert.deepEqual(colorsValues.at(-1), ["blue", 1]);
  const published = pair.serverSent
    .map((raw) => JSON.parse(raw) as Record<string, unknown>)
    .find((message) => message.type === "commit") as Record<string, any> | undefined;
  assert.deepEqual(published?.commit?.commit?.operations?.map((operation: { library: string }) => operation.library), ["state", "colors", "page"]);
  assert.deepEqual([published?.commit?.commit?.prevRev, published?.commit?.commit?.rev], [0, 1]);
  assert.equal(JSON.stringify(published).includes(QUID), false);
  const stateOnlyStarted = performance.now();
  await client.action("state.only");
  const stateOnlyMs = performance.now() - stateOnlyStarted;
  assert.equal(reflection.sourceRevision, 2);
  assert.equal(reflection.diagnostics().updatesApplied, 1);
  assert.equal(client.sync.appliedRev, 2);
  const reflectedMain = reflected_document_element(reflection);
  const reflectedWrite = reflectedMain.async.attrs.set("title", "echoed");
  assert.equal(serverMap.doc.must("page").document.attrs.get({ kind: "path", path: [0, 0, 1, 0, 0] }, "title"), undefined);
  await wait_for_aggregate_revision(clientMap, 3);
  await reflectedWrite;
  assert.equal(serverMap.doc.must("page").document.attrs.get({ kind: "path", path: [0, 0, 1, 0, 0] }, "title"), "echoed");
  assert.equal(reflectedMain.attrs.get("title"), "echoed");
  assert.equal(reflection.sourceRevision, 3);
  const replacementRequest = JSON.parse(JSON.stringify({
    library: "page",
    target: { kind: "path", path: [0, 0, 1, 0, 0, 0] },
    index: 0,
    replacement: encode_locus_portable_graph_content({ $_tag: "item", $_attrs: { title: "lineage" }, $_content: [] }),
    lineage: [{ source: [], destination: [] }],
  }));
  const beforeReplacement = serverMap.capture(), clientBefore = clientMap.capture();
  const rejected = await client.action("document.content.replace", replacementRequest);
  assert.equal(rejected.type, "error", JSON.stringify(rejected));
  assert.deepEqual(serverMap.capture(), beforeReplacement); assert.deepEqual(clientMap.capture(), clientBefore);
  delete replacementRequest.lineage;
  const replacementResult = await client.action("document.content.replace", replacementRequest);
  assert.equal(replacementResult.type, "ack", JSON.stringify(replacementResult));
  await wait_for_aggregate_revision(clientMap, 4);
  assert.equal(serverMap.doc.must("page").document.byQuid(QUID), undefined);
  assert.equal(clientMap.doc.must("page").document.byQuid(QUID), undefined);
  assert.equal(page_item(clientMap)?.$_attrs?.title, "lineage");
  assert.equal(reflection.sourceRevision, 4);
  stopState();
  stopColors();
  reflection.dispose();
  process.stdout.write(`# telemetry ${JSON.stringify({ bootstrapMs, stateOnlyMs, stateColorsPageMs, aggregateCommitBytes: new TextEncoder().encode(JSON.stringify(published)).byteLength })}\n`);
  client.dispose();
  locus.dispose();
});

await check("named Document Echo authoring reflects an authorized write after a read-only rejection", async () => {
  install_fake_document();
  let serverMap = make_map();
  const inputs = test_public_projection(serverMap);
  const locus = create_locus_fixture({
    ...authority_definition_from_fixture_options({ ...inputs, map: serverMap }),
    authorizeProjection: ({ connection }) => ({
      ...inputs.authorizeProjection(),
      writableDocuments: connection?.principalId === "editor" ? ["page"] : [],
    }),
  });
  serverMap = locus_map_internal(locus);
  const viewerPair = socket_pair();
  bind_locus_websocket(locus, viewerPair.server, { principalId: "viewer" });
  const viewer = hsonLiveMap.echo.create({ transport: test_echo_transport(viewerPair.client) });
  const pair = socket_pair();
  bind_locus_websocket(locus, pair.server, { principalId: "editor" });
  const clientMap = make_client_map(serverMap);
  const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: clientMap });
  viewer.connect();
  await viewer.session.create();
  const denied = await viewer.action("document.attrs.set", {
    library: "page", target: { kind: "path", path: [0] }, name: "title", value: "denied",
  });
  assert.ok(denied.type === "error" && denied.error.code === "LOCUS_ACTION_FORBIDDEN");
  assert.equal(serverMap.rev, 0);
  echo.connect();
  await echo.session.create();
  await echo.completeRecovery();
  const reflection = hsonMirror(clientMap.doc.must("page"));
  try {
    const main = reflected_document_element(reflection);
    await main.async.attrs.set("id", "accepted");
    await wait_for_aggregate_revision(clientMap, 1);
    assert.equal(serverMap.rev, 1);
    assert.equal(clientMap.rev, 1);
    assert.equal(main.attrs.get("title"), undefined);
    assert.equal(main.attrs.get("id"), "accepted");
    assert.equal(reflection.status, "active");
  } finally {
    reflection.dispose();
    viewer.dispose();
    echo.dispose();
    locus.dispose();
  }
});

await check("named Mirror text replacement carries empty portable lineage through Echo and Locus", async () => {
  install_fake_document();
  const TextPageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "item" content "string">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const definitions = { page: { document: "<main <item \"old\"/>/>", schema: TextPageSchema } } as const;
  let serverMap = hsonLiveMap.fromLibraries(definitions);
  const locus = create_locus_fixture(authority_definition_from_fixture_options({ ...test_public_projection(serverMap), map: serverMap }));
  serverMap = locus_map_internal(locus);
  const pair = socket_pair();
  bind_locus_websocket(locus, pair.server);
  const clientMap = client_projection_map({
    authority: (() => {
      const captured = internal_livemap_aggregate_authority(serverMap).captureHosted();
      const configured = test_public_projection(serverMap);
      const policy = make_locus_hosted_projection_policy(captured.registry, captured.authority,
        configured.libraries, configured.defaultProjection, configured.authorizeProjection);
      const effective = normalize_locus_effective_projection(policy, configured.defaultProjection);
      if (effective instanceof Promise) throw new Error("Test projection must be synchronous.");
      return project_authority_snapshot(captured, effective);
    })(), local: {},
  }) as typeof serverMap;
  const echo = create_recovery_test_driver({ transport: test_echo_transport(pair.client), map: clientMap });
  echo.connect();
  await echo.session.create();
  await echo.completeRecovery();
  const reflection = hsonMirror(clientMap.doc.must("page"));
  const lineages: unknown[] = [];
  const stop = serverMap.commits.observe((commit) => {
    for (const entry of commit.operations) {
      if ("op" in entry.operation && entry.operation.op === "replace-content") {
        const operation: DocumentGraphReplaceContentOp = entry.operation;
        lineages.push(operation.lineage);
      }
    }
  });
  await reflection.tree.find.must.byTag("item").async.text.set("new");
  assert.deepEqual(lineages, [[]]);
  assert.equal(serverMap.rev, 1);
  assert.equal(clientMap.rev, 1);
  assert.equal(reflection.sourceRevision, 1);
  assert.equal(reflection.tree.find.must.byTag("item").text.get(), "new");
  assert.equal(clientMap.doc.must("page").document.byQuid(QUID), undefined);
  stop(); reflection.dispose(); echo.dispose(); locus.dispose();
});

await check("current replacements and live successors keep the observed authority Document binding", async () => {
  install_fake_document();
  const serverMap = make_map();
  const staleMap = make_client_map(serverMap);
  const locus = create_locus_hosted_aggregate_authority_internal({ ...test_public_projection(serverMap), map: serverMap });
  const stateHandle = staleMap.data.must("state").at(["theme"]);
  const reflection = hsonMirror(staleMap.doc.must("page"));
  const staleMain = reflected_document_element(reflection);
  const staleMainNode = retained_subject(staleMain);
  await locus.stage((draft) => { const state = draft.data.must("state"); if (String(state.mode) !== "document") state.at(["theme"]).set("x".repeat(6_000)); });
  await locus.stage((draft) => {
    const state = draft.data.must("state");
    const page = draft.doc.must("page");
    if (String(state.mode) !== "document") state.at(["theme"]).set("dark");
    if ("graph" in page) page.graph(insert_item());
  });
  const first = socket_pair();
  bind_locus_websocket(locus, first.server);
  const snapshotClient = create_recovery_test_driver({ transport: test_echo_transport(first.client), map: staleMap });
  snapshotClient.connect();
  await snapshotClient.session.create();
  await snapshotClient.completeRecovery();
  assert.equal(snapshotClient.map, staleMap);
  assert.equal(snapshotClient.sync.appliedRev, 2);
  assert.equal(stateHandle.snap(), "dark");
  assert.equal(page_item(staleMap)?.$_tag, "item");
  assert.equal(reflection.sourceRevision, 1);
  const restoredMain = reflected_document_element(reflection);
  assert.equal(staleMain.isDisposed, true);
  assert.notEqual(retained_subject(restoredMain), staleMainNode);
  snapshotClient.dispose();

  await locus.stage((draft) => {
    const state = draft.data.must("state");
    const page = draft.doc.must("page");
    if (String(state.mode) !== "document") state.at(["count"]).set(2);
    if ("graph" in page) {
      page.graph(remove_item());
      page.graph(insert_item());
    }
  });
  const second = socket_pair();
  bind_locus_websocket(locus, second.server);
  const currentClient = create_recovery_test_driver({ transport: test_echo_transport(second.client), map: staleMap });
  currentClient.connect();
  await currentClient.session.create();
  await currentClient.completeRecovery();
  assert.equal(currentClient.sync.status, "caught_up");
  assert.equal(currentClient.sync.appliedRev, 3);
  assert.deepEqual(second.serverSent.map(raw => JSON.parse(raw).type), [
    "session-created", "recovery-plan", "recovery-snapshot", "recovery-caught-up",
  ]);
  assert.deepEqual([staleMap.rev, stateHandle.snap(), reflection.sourceRevision], [2, "dark", 2]);
  assert.equal(page_item(staleMap)?.$_tag, "item");
  const beforeSuccessor = second.serverSent.length;
  const settled = wait_for_aggregate_revision(staleMap, 3);
  await locus.stage(draft => draft.data.must("state").at(["count"]).set(3));
  await settled;
  assert.equal(staleMap.data.must("state").snap(["count"]), 3);
  assert.deepEqual(second.serverSent.slice(beforeSuccessor).map(raw => JSON.parse(raw).type), ["commit"]);
  currentClient.dispose();
  reflection.dispose();
  locus.dispose();
});

await check("LiveHost lifecycle composition treats the multi-library Locus as one ordinary authority", async () => {
  const locus = create_locus_fixture(authority_definition_from_fixture_options({ ...test_public_projection(make_map()), map: make_map() }));
  const registry = create_livehost_locus_registry({
    maxLoci: 1,
    idleMs: 0,
    automaticSweep: false,
    create: () => locus,
  });
  const acquired = await registry.acquire("h5-livehost");
  assert.equal(acquired.ok, true);
  if (!acquired.ok) throw new Error("Expected LiveHost acquisition.");
  assert.equal(acquired.value.locus, locus);
  acquired.value.release();
  await registry.dispose();
});

await check("the public socket confirms a qualified current cut and rejects an ahead cursor", async () => {
  const map = make_map();
  const projection = test_public_projection(map);
  const locus = create_locus_fixture(authority_definition_from_fixture_options({ ...projection, map }));
  const retained = await locus.session.create(projection.defaultProjection);
  const credential = retained.credential;
  assert.ok(credential);

  async function openSocket() {
    const pair = socket_pair();
    bind_locus_websocket(locus, pair.server);
    pair.client.send(JSON.stringify({ type: "session-attach", id: "attach", credential }));
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(pair.serverSent.some(raw => JSON.parse(raw).type === "session-attached"), true);
    return pair;
  }

  try {
    const first = await openSocket();
    first.client.send("{");
    assert.equal(first.serverSent.some(raw => JSON.parse(raw).code === "LOCUS_PROTOCOL_INVALID"), true);
    first.client.send(JSON.stringify({ type: "recover", id: "bootstrap", logicalMapId: locus.logicalMapId }));
    await new Promise<void>(resolve => setImmediate(resolve));
    const cut = first.serverSent.map(raw => JSON.parse(raw)).slice(-3);
    assert.deepEqual(cut.map(message => message.type), ["recovery-plan", "recovery-snapshot", "recovery-caught-up"]);
    const [plan, body, complete] = cut;
    assert.equal(body.snapshot.revision, complete.throughRev);
    const cursor = {
      type: "recover",
      logicalMapId: locus.logicalMapId,
      incarnationId: plan.incarnationId,
      registryDigest: plan.registryDigest,
      projectionDigest: plan.projectionDigest,
      projectionSequence: plan.projectionSequence ?? 0,
      cutSessionBinding: plan.cutSessionBinding,
      lastAppliedRev: complete.throughRev,
    };
    const confirmation = await openSocket();
    confirmation.client.send(JSON.stringify({ ...cursor, id: "confirmed" }));
    await new Promise<void>(resolve => setImmediate(resolve));
    const confirmed = confirmation.serverSent.slice(1).map(raw => JSON.parse(raw));
    assert.deepEqual(confirmed.map(message => message.type), ["recovery-plan", "recovery-caught-up"]);
    assert.equal(confirmed[1].throughRev, complete.throughRev);

    const future = await openSocket();
    future.client.send(JSON.stringify({ ...cursor, id: "ahead", lastAppliedRev: complete.throughRev + 1 }));
    await new Promise<void>(resolve => setImmediate(resolve));
    const rejection = future.serverSent.map(raw => JSON.parse(raw))
      .find(message => message.type === "error" && message.code === "REVISION_AHEAD_OF_AUTHORITY");
    assert.match(rejection?.message ?? "", /ahead/i);
    assert.equal(locus.rev, 0);
  } finally { locus.dispose(); }
});

await check("the public persistence path checkpoints, reloads, recovers, and continues one global aggregate stream", async () => {
  install_fake_document();
  const persistence = new MemoryPersistence();
  let serverMap = make_map();
  const host = await resume_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(serverMap), map: serverMap, logicalMapId: "h5-persisted-map", persistence }),
    authorizeFixtureAction: ({ action }) => action === "state.page" || action === "page.retire", actions: {
      "state.page": async (context) => {
        await (() => { const draft = context.stage; draft.data.must("state").at(["count"]).set(2);
draft.doc.must("page").graph(insert_item()); })();
      },
      "page.retire": async (context) => {
        await (() => { const draft = context.stage; draft.doc.must("page").graph(remove_item()); })();
      },
    } });
  serverMap = locus_map_internal(host);
  const first = socket_pair();
  bind_locus_websocket(host, first.server);
  const clientMap = make_client_map(serverMap);
  const fallbackMap = make_client_map(serverMap);
  const client = create_recovery_test_driver({ transport: test_echo_transport(first.client), map: clientMap });
  client.connect();
  await client.session.create();
  await client.completeRecovery();
  const reflection = hsonMirror(clientMap.doc.must("page"));
  const echoMainQuid = reflected_document_element(reflection).quid;
  const retainedAction = client.action("state.page");
  await retainedAction;
  const retainedStatus = read_locus_retained_action_status_internal(host, {
    clientId: client.clientId,
    requestId: retainedAction.request.requestId,
  });
  assert.equal(retainedStatus.ok && retainedStatus.state, "succeeded");
  assert.equal(clientMap.rev, 1);
  await client.action("page.retire");
  assert.equal(clientMap.rev, 2);
  assert.equal(clientMap.doc.must("page").document.byQuid(PERSISTED_QUID), undefined);
  const locusA = internal_livemap_aggregate_authority(serverMap);
  const locusPageA = locusA.libraries()[2];
  if (locusPageA === undefined) throw new Error("Expected page Library.");
  locusA.acquireLocalDocumentIdentity(locusPageA, validate_document_path([0, 0, 1, 0, 0]), LOCUS_RESTART_A_QUID);
  assert.equal(serverMap.rev, 2);
  assert.equal(clientMap.doc.must("page").document.byQuid(LOCUS_RESTART_A_QUID), undefined);
  const checkpointStarted = performance.now();
  await hsonLiveMap.locus.checkpoint(host);
  assert.equal(JSON.stringify(persistence.snapshot()).includes(LOCUS_RESTART_A_QUID), false);
  const checkpointMs = performance.now() - checkpointStarted;
  host.dispose();
  assert.throws(() => read_locus_retained_action_status_internal(host, {
    clientId: client.clientId,
    requestId: retainedAction.request.requestId,
  }), /authority is unavailable/i);
  client.dispose();

  let restoredMap = make_map();
  const restartStarted = performance.now();
  const restored = await resume_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(restoredMap), map: restoredMap, logicalMapId: "h5-persisted-map", persistence }),
    authorizeFixtureAction: ({ action }) => action === "state.page", actions: {
      "state.page": async (context) => {
        await (() => { const draft = context.stage; draft.data.must("state").at(["count"]).set(3);
draft.doc.must("page").graph(insert_item()); })();
      },
    } });
  restoredMap = locus_map_internal(restored);
  const restartLoadMs = performance.now() - restartStarted;
  assert.ok(restored);
  assert.equal(locus_map_internal(restored), restoredMap);
  assert.equal(restoredMap.rev, 2);
  const locusB = internal_livemap_aggregate_authority(restoredMap);
  const locusPageB = locusB.libraries()[2];
  if (locusPageB === undefined) throw new Error("Expected restored page Library.");
  assert.equal(locusB.resolveQuid(LOCUS_RESTART_A_QUID), undefined);
  locusB.acquireLocalDocumentIdentity(locusPageB, validate_document_path([0, 0, 1, 0, 0]), LOCUS_RESTART_B_QUID);
  assert.equal(restoredMap.rev, 2);
  assert.equal(clientMap.doc.must("page").document.byQuid(LOCUS_RESTART_B_QUID), undefined);
  const restoredRetainedStatus = read_locus_retained_action_status_internal(restored, {
    clientId: client.clientId,
    requestId: retainedAction.request.requestId,
  });
  assert.equal(restoredRetainedStatus.ok && restoredRetainedStatus.state, "unknown");
  const second = socket_pair();
  bind_locus_websocket(restored, second.server);
  const recovered = create_recovery_test_driver({ transport: test_echo_transport(second.client), map: clientMap });
  const reconnectStarted = performance.now();
  recovered.connect();
  await recovered.session.create();
  await recovered.completeRecovery();
  assert.equal(recovered.sync.status, "caught_up");
  assert.equal(second.serverSent.some(raw => JSON.parse(raw).type === "recovery-snapshot"), true);
  assert.equal(reflected_document_element(reflection).quid, echoMainQuid);
  assert.equal(second.serverSent.join("\n").includes(LOCUS_RESTART_A_QUID), false);
  assert.equal(second.serverSent.join("\n").includes(LOCUS_RESTART_B_QUID), false);
  const fallbackPair = socket_pair();
  bind_locus_websocket(restored, fallbackPair.server);
  const fallback = create_recovery_test_driver({
    transport: test_echo_transport(fallbackPair.client), map: fallbackMap,
  });
  fallback.connect();
  await fallback.session.create();
  await fallback.completeRecovery();
  assert.equal(fallback.sync.status, "caught_up");
  assert.equal(fallbackPair.serverSent.some(raw => JSON.parse(raw).type === "recovery-snapshot"), true);
  assert.equal(fallbackMap.rev, 1);
  assert.equal(fallbackMap.data.must("state").snap(["count"]), 2);
  assert.equal(fallbackMap.doc.must("page").document.byQuid(LOCUS_RESTART_A_QUID), undefined);
  assert.equal(fallbackMap.doc.must("page").document.byQuid(LOCUS_RESTART_B_QUID), undefined);
  assert.equal(fallbackPair.serverSent.join("\n").includes(LOCUS_RESTART_A_QUID), false);
  assert.equal(fallbackPair.serverSent.join("\n").includes(LOCUS_RESTART_B_QUID), false);
  fallback.dispose();
  const reconnectMs = performance.now() - reconnectStarted;
  assert.equal(clientMap.doc.must("page").document.byQuid(PERSISTED_QUID), undefined);
  assert.equal(reflection.sourceRevision, 2);
  assert.equal(internal_livemap_aggregate_authority(restoredMap).captureHosted().identity.issuedQuids.includes(PERSISTED_QUID), false);
  assert.equal(clientMap.rev, 2);
  const continuedStatePageStarted = performance.now();
  await recovered.action("state.page");
  const continuedStatePageMs = performance.now() - continuedStatePageStarted;
  assert.deepEqual([restored.rev, clientMap.rev, clientMap.data.must("state").snap(["count"])], [3, 3, 3]);
  assert.equal(clientMap.doc.must("page").document.byQuid(PERSISTED_NEXT_QUID), undefined);
  assert.equal(page_item(clientMap)?.$_tag, "item");
  assert.equal(reflection.sourceRevision, 3);
  process.stdout.write(`# telemetry ${JSON.stringify({ checkpointMs, restartLoadMs, reconnectMs, continuedStatePageMs })}\n`);
  recovered.dispose();
  reflection.dispose();
  restored.dispose();

  await assert.rejects(
    () => resume_locus_fixture({ ...authority_definitions_from_map_fixture(hsonLiveMap.fromLibraries({
        state: { json: { theme: "light", count: 0 }, schema: StateSchema },
      }), test_application_catalog(hsonLiveMap.fromLibraries({
        state: { json: { theme: "light", count: 0 }, schema: StateSchema },
      }))), logicalMapId: "h5-persisted-map", persistence }),
    /registry.*topology/i,
  );

  persistence.corrupt();
  await assert.rejects(
    () => resume_locus_fixture(authority_definition_from_fixture_options({
    ...test_public_projection(make_map()), map: make_map(), logicalMapId: "h5-persisted-map", persistence })),
    /persisted state is invalid/i,
  );
});

await check("public hosted failures reject before acceptance and leave the aggregate unchanged", async () => {
  const persistence = new MemoryPersistence();
  const map = make_map();
  const host = await resume_locus_fixture({ ...authority_definition_from_fixture_options({ ...test_public_projection(map), map,
    logicalMapId: "h5-failed-append", persistence }), actions: {
      increment: async (context) => {
        await (() => { const draft = context.stage; draft.data.must("state").at(["count"]).set(1); })();
      },
    } });
  persistence.failAppends = true;
  const result = await invoke_fixture_action(host, "increment");
  assert.equal(result.state, "failed");
  assert.equal(map.rev, 0);
  host.dispose();
});

process.stdout.write(`1..${checks}\n`);
testEvents.terminal("pass");

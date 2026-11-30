import { resume_locus_fixture, authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import assert from "node:assert/strict";
import { MemoryCheckpointAdapter } from "./helpers/memory-checkpoint-adapter.mts";
import { Hson, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { create_registry_locus_internal } from "../src/api/locus/locus.registry.ts";
import { create_echo_aggregate_client_internal } from "../src/api/echo/echo.aggregate-replica.ts";
import { local_initializers } from "./helpers/client-projection.mts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { test } from "node:test";

await test("Selected capture excludes unselected state and remains checkpointable", async () => {
  const Data: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const Page: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "p" content "string">]>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const privateValue = `PRIVATE_ROOT_SENTINEL${"x".repeat(65 * 1024 * 1024)}`;
  assert.ok(privateValue.length > 64 * 1024 * 1024);
  const map = hsonLiveMap.fromLibraries({
    page: { document: '<main <p "PUBLIC_PAGE_SENTINEL"/>/>', schema: Page },
    PRIVATE_NAME_SENTINEL: { json: { value: privateValue }, schema: Data },
    privateSignal: { json: { value: "PRIVATE_SIGNAL_INITIAL" }, schema: Data },
  });
  const aggregate = internal_livemap_aggregate_authority(map);
  const libraries = [{ name: "page", ownership: "shared" as const },
    { name: "PRIVATE_NAME_SENTINEL", ownership: "private" as const },
    { name: "privateSignal", ownership: "private" as const }];
  assert.throws(() => aggregate.captureHosted(), /bound|limit|size|payload/i);
  const { locus } = create_registry_locus_internal({ map, libraries,
    defaultProjection: { libraries: ["page"] },
    authorizeProjection: () => ({ libraries: ["page"] }),
  }, { maxHistoryBytes: 1 });

  const serverListeners = new Set<(raw: string) => void>();
  const clientListeners = new Set<(raw: string) => void>();
  const sent: string[] = [];
  const clientSocket: LocusWebSocketLike = {
    send(raw) { for (const listener of [...serverListeners]) listener(raw); }, close() {},
    onMessage(listener) { clientListeners.add(listener); return () => { clientListeners.delete(listener); }; },
    onClose() { return () => {}; },
  };
  const serverSocket: LocusWebSocketLike = {
    send(raw) { sent.push(raw); for (const listener of [...clientListeners]) listener(raw); }, close() {},
    onMessage(listener) { serverListeners.add(listener); return () => { serverListeners.delete(listener); }; },
    onClose() { return () => {}; },
  };
  let detach = bind_locus_websocket(locus, serverSocket);
  const echo = create_echo_aggregate_client_internal({ transport: test_echo_transport(clientSocket), logicalMapId: locus.logicalMapId,
    initializers: local_initializers({ local: { json: { value: "LOCAL_SENTINEL" }, schema: Data } }) });
  const initial = await echo.connect();
  assert.equal(initial.outcome, "reconcile");
  const session = sent.map((raw) => JSON.parse(raw)).find((message) => message.type === "session-created");
  assert.equal(typeof session?.sessionId, "string");
  const cut = locus.session.get(session.sessionId)!.now({ html: "page" });
  assert.match(cut.html, /PUBLIC_PAGE_SENTINEL/);
  const artifact = JSON.stringify(cut.libs);
  for (const hidden of ["PRIVATE_NAME_SENTINEL", "PRIVATE_ROOT_SENTINEL", "hson:quid", "issuedQuids", "registryDigest"]) {
    assert.equal(artifact.includes(hidden), false, hidden);
  }
  assert.match(artifact, /PUBLIC_PAGE_SENTINEL/);
  assert.equal(cut.libs.libraries.length, 1);
  const oldCut = JSON.stringify(cut);
  const local = echo.map?.data.must("local");
  if (local === undefined || String(local.mode) === "document") throw new Error("Local Library missing.");
  const localHandle = local.at(["value"]);
  echo.disconnect();
  detach();
  localHandle.set("LOCAL_AFTER_DISCONNECT");
  await locus.stage((draft) => { const page = draft.doc.must("page"); if ("attrs" in page) page.attrs.set({ kind: "path", path: validate_document_path([0]) }, "title", "PUBLIC_NEXT_SENTINEL"); });
  await locus.stage((draft) => { const privateLib = draft.data.must("privateSignal"); privateLib.at(["value"]).set(`PRIVATE_SMALL_COMMIT_SENTINEL${"q".repeat(2 * 1024 * 1024)}`); });
  assert.equal(JSON.stringify(cut), oldCut);
  const nextCut = locus.session.get(session.sessionId)!.now({ html: "page" });
  assert.equal(nextCut.libs.revision, locus.rev);
  assert.match(nextCut.html, /PUBLIC_NEXT_SENTINEL/);
  detach = bind_locus_websocket(locus, serverSocket);
  const recovered = await echo.connect();
  assert.equal(recovered.outcome, "reconcile");
  assert.equal(echo.lastAppliedRev, locus.rev);
  assert.equal(localHandle.snap(), "LOCAL_AFTER_DISCONNECT");
  assert.equal(echo.map?.data.must("local"), local);
  const snapshots = sent.filter((raw) => JSON.parse(raw).type === "recovery-snapshot");
  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[1]?.includes("PRIVATE_NAME_SENTINEL"), false);
  assert.equal(snapshots[1]?.includes("PRIVATE_SMALL_COMMIT_SENTINEL"), false);

  const policy = make_locus_hosted_projection_policy(aggregate.hostedRegistry(), aggregate.hostedPosition().authority,
    libraries, undefined, () => ({ libraries: [] }));
  const zero = await normalize_locus_effective_projection(policy, { libraries: [] });
  const empty = capture_selected_authority_projection_snapshot(map, zero);
  assert.deepEqual(empty.libraries, []);
  assert.equal(empty.revision, locus.rev);

  echo.dispose();
  detach();
  locus.dispose();

  const { locus: zeroLocus } = create_registry_locus_internal({ map, libraries,
    defaultProjection: { libraries: [] }, authorizeProjection: () => ({ libraries: [] }),
  }, { maxHistoryBytes: 1 });
  let detachZero = bind_locus_websocket(zeroLocus, serverSocket);
  const endpoint = create_echo_aggregate_client_internal({ transport: test_echo_transport(clientSocket), logicalMapId: zeroLocus.logicalMapId });
  const zeroInitial = await endpoint.connect();
  assert.equal(zeroInitial.outcome, "reconcile");
  assert.equal(endpoint.map, undefined);
  assert.equal(endpoint.lastAppliedRev, zeroLocus.rev);
  endpoint.disconnect();
  detachZero();
  await zeroLocus.stage((draft) => { const privateLib = draft.data.must("privateSignal");
    privateLib.at(["value"]).set(`PRIVATE_ENDPOINT_SENTINEL${"z".repeat(3 * 1024 * 1024)}`); });
  detachZero = bind_locus_websocket(zeroLocus, serverSocket);
  const zeroRecovered = await endpoint.connect();
  assert.equal(zeroRecovered.outcome, "reconcile");
  assert.equal(endpoint.map, undefined);
  assert.equal(endpoint.lastAppliedRev, zeroLocus.rev);
  assert.equal(sent.filter((raw) => JSON.parse(raw).type === "recovery-snapshot").at(-1)?.includes("PRIVATE_ENDPOINT_SENTINEL"), false);
  endpoint.dispose();
  detachZero();
  zeroLocus.dispose();

  // A selected root may exceed the historical 4 MiB exact codec default, while
  // the actual projected artifact still has the existing 64 MiB ceiling.
  const medium = hsonLiveMap.fromLibraries({ selected: { json: { value: "m".repeat(5 * 1024 * 1024) }, schema: Data } });
  const mediumAuthority = internal_livemap_aggregate_authority(medium);
  const mediumPolicy = make_locus_hosted_projection_policy(mediumAuthority.hostedRegistry(),
    mediumAuthority.hostedPosition().authority, [{ name: "selected", ownership: "shared" }], undefined,
    () => ({ libraries: ["selected"] }));
  const mediumEffective = await normalize_locus_effective_projection(mediumPolicy, { libraries: ["selected"] });
  const mediumSnapshot = capture_selected_authority_projection_snapshot(medium, mediumEffective);
  assert.ok(JSON.stringify(mediumSnapshot).length > 4 * 1024 * 1024);
  const installed = client_projection_map({ authority: mediumSnapshot,
    local: { local: { json: { value: "local" }, schema: Data } } });
  assert.equal(installed.data.must("selected").mode, "data-object");

  const oversized = hsonLiveMap.fromLibraries({ selected: { json: { value: "o".repeat(65 * 1024 * 1024) }, schema: Data } });
  const oversizedAuthority = internal_livemap_aggregate_authority(oversized);
  const oversizedPolicy = make_locus_hosted_projection_policy(oversizedAuthority.hostedRegistry(),
    oversizedAuthority.hostedPosition().authority, [{ name: "selected", ownership: "shared" }], undefined,
    () => ({ libraries: ["selected"] }));
  const oversizedEffective = await normalize_locus_effective_projection(oversizedPolicy, { libraries: ["selected"] });
  assert.throws(() => capture_selected_authority_projection_snapshot(oversized, oversizedEffective), /malformed/i);

  const persistence = new MemoryCheckpointAdapter();
  const persistentMap = hsonLiveMap.fromLibraries({
    page: { document: '<main <p "PERSISTENT_PUBLIC"/>/>', schema: Page },
    privateSignal: { json: { value: "small" }, schema: Data },
  });
  const persistent = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(persistentMap, [{ name: "page", ownership: "shared" }, { name: "privateSignal", ownership: "private" }]),
    logicalMapId: "selected-capture-z3a", persistence, defaultProjection: { libraries: ["page"] }, authorizeProjection: () => ({ libraries: ["page"] }) });
  await persistent.stage((draft) => { const privateLib = draft.data.must("privateSignal");
    privateLib.at(["value"]).set("p".repeat(5 * 1024 * 1024)); });
  assert.equal(persistence.appendCalls.length, 1);
  await hsonLiveMap.locus.checkpoint(persistent);
  persistent.dispose();
  process.stdout.write("Z3A selected capture acceptance passed.\n");
});

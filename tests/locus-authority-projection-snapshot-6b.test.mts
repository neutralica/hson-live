import { capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import { create_recovery_test_driver } from "./helpers/replica-driver.mts";
import { corrupt_tagged_payload } from "./helpers/tagged-codec-fixture.mts";
import { client_projection_map } from "./helpers/client-projection.mts";
import assert from "node:assert/strict";
import { Hson, add_interaction, enable_interactions, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { admit_authority_projection_snapshot, capture_locus_session_authority_projection_snapshot, decode_authority_projection_snapshot, encode_authority_projection_snapshot, capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { make_locus_session_manager } from "../src/api/locus/locus.session.ts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { test_echo_transport } from "./helpers/echo-websocket-transport.mts";
import { test } from "node:test";

await test("Authority projection snapshots round trip session state", async () => {
  const DataSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const PageSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>`);
  const LocalDocSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "aside" content "empty">]>>]>>`);
  const PrivateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'PRIVATE_SCHEMA_SENTINEL' <string>>>>`;
  const UnselectedSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'UNSELECTED_SCHEMA_SENTINEL' <string>>>>`;
  const HiddenDocSchema: HsonSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "hidden" content "empty">]>>]>>`);
  const listener = Object.freeze({ event: "click", target: "element" as const, capture: false, once: false,
    passive: false, missingTarget: "ignore" as const, preventDefault: false, stopPropagation: false, stopImmediatePropagation: false });

  const map = hsonLiveMap.fromLibraries({
    allowedData: { json: { value: "ALLOWED_ROOT_SENTINEL" }, schema: DataSchema },
    allowedPage: { document: "<main/>", schema: PageSchema },
    PRIVATE_NAME_SENTINEL: { json: { PRIVATE_SCHEMA_SENTINEL: "PRIVATE_ROOT_SENTINEL" }, schema: PrivateSchema },
    hiddenDoc: { document: "<hidden/>", schema: HiddenDocSchema },
    UNSELECTED_NAME_SENTINEL: { json: { UNSELECTED_SCHEMA_SENTINEL: "UNSELECTED_ROOT_SENTINEL" }, schema: UnselectedSchema },
  });
  enable_interactions(map);
  add_interaction(map, { id: "allowed", subject: { library: "allowedPage", path: [99] }, listener,
    kind: "browser", key: "ALLOWED_INTERACTION_SENTINEL", args: Hson.data.from(null) });
  add_interaction(map, { id: "hidden", subject: { library: "hiddenDoc", path: [99] }, listener,
    kind: "browser", key: "PRIVATE_INTERACTION_SENTINEL", args: Hson.data.from(null) });

  const aggregate = internal_livemap_aggregate_authority(map);
  const complete = capture_current_test_snapshot(aggregate);
  const libraries = [
    { name: "allowedData", ownership: "shared" as const },
    { name: "allowedPage", ownership: "shared" as const },
    { name: "PRIVATE_NAME_SENTINEL", ownership: "private" as const },
    { name: "hiddenDoc", ownership: "private" as const },
    { name: "UNSELECTED_NAME_SENTINEL", ownership: "shared" as const },
  ];
  const policy = make_locus_hosted_projection_policy(complete.registry, complete.authority, libraries, undefined,
    () => ({ libraries: ["allowedData", "allowedPage", "PRIVATE_NAME_SENTINEL", "hiddenDoc", "UNSELECTED_NAME_SENTINEL"],
      systemFeatures: ["interactions"], writableDocuments: ["allowedPage"] }));
  const effective = await normalize_locus_effective_projection(policy,
    { libraries: ["allowedData", "allowedPage", "PRIVATE_NAME_SENTINEL", "hiddenDoc"], systemFeatures: ["interactions"] });
  assert.deepEqual(effective.libraries.map((entry) => entry.name), ["allowedData", "allowedPage"]);
  const sessions = make_locus_session_manager();
  const created = sessions.create("projection-session", true, { fence() {} }, () => {}, () => 0, undefined, effective);
  assert.equal(created.ok, true);
  const projected = capture_locus_session_authority_projection_snapshot(map, sessions, "projection-session");
  assert.deepEqual(projected, capture_selected_authority_projection_snapshot(map, effective));
  const encoded = encode_authority_projection_snapshot(projected);
  const decoded = decode_authority_projection_snapshot(encoded);
  for (const kind of ["empty metadata", "nested empty metadata"] as const) {
    const malformed = { ...decoded, libraries: decoded.libraries.map(entry => ({ ...entry,
      root: { ...entry.root, payload: corrupt_tagged_payload(entry.root.payload, kind) } })) };
    assert.throws(() => admit_authority_projection_snapshot(malformed));
    assert.throws(() => decode_authority_projection_snapshot(JSON.stringify(malformed)));
    assert.throws(() => client_projection_map({ authority: malformed,
      local: { localData: { json: { value: "safe" }, schema: DataSchema } } }));
  }
  assert.deepEqual(decoded, projected);
  const equivalentSource = { ...decoded, libraries: decoded.libraries.map(entry => ({ ...entry, schema: ` ${entry.schema} ` })) };
  assert.deepEqual(admit_authority_projection_snapshot(equivalentSource), decoded);
  assert.throws(() => admit_authority_projection_snapshot({ ...equivalentSource,
    libraries: equivalentSource.libraries.map(entry => ({ ...entry, schema: '<hson:schema:data <any>>' })) }), /malformed/i);
  assert.equal(decoded.revision, map.rev);
  assert.equal(decoded.projectionDigest, effective.digest);
  assert.deepEqual(decoded.writableDocuments, ["allowedPage"]);
  assert.deepEqual(decoded.libraries.map((entry) => entry.name), ["allowedData", "allowedPage"]);
  assert.equal(decoded.libraries[0]?.schema, DataSchema.toHson());
  assert.equal(decoded.libraries[1]?.schema, PageSchema.toHson());
  assert.ok(encoded.includes("ALLOWED_ROOT_SENTINEL"));
  assert.ok(encoded.includes("ALLOWED_INTERACTION_SENTINEL"));
  assert.equal(encoded.includes("localData"), false);
  assert.equal(encoded.includes("localDoc"), false);
  for (const sentinel of ["PRIVATE_NAME_SENTINEL", "PRIVATE_ROOT_SENTINEL", "PRIVATE_SCHEMA_SENTINEL",
    "PRIVATE_INTERACTION_SENTINEL", "UNSELECTED_NAME_SENTINEL", "UNSELECTED_ROOT_SENTINEL", "UNSELECTED_SCHEMA_SENTINEL", "hiddenDoc"]) {
    assert.equal(encoded.includes(sentinel), false, `Excluded sentinel leaked: ${sentinel}`);
  }
  for (const forbidden of ["registryDigest", "issuedQuids", "epoch", "catalog", "ownership", "totalLibraries", "originalIndex", "policy"]) {
    assert.equal(Object.hasOwn(decoded, forbidden), false);
    assert.equal(encoded.includes(`"${forbidden}"`), false);
  }
  assert.equal(encoded.toLowerCase().includes("quid"), false);

  const client = client_projection_map({ authority: decoded, local: {
    localData: { json: { value: "local" }, schema: DataSchema },
    localDoc: { document: "<aside/>", schema: LocalDocSchema },
  } });
  assert.equal(client.rev, 0);
  assert.equal(client.data.must("allowedData").mode, "data-object");
  assert.equal(client.doc.must("allowedPage").mode, "document");
  assert.equal(client.data.must("localData").mode, "data-object");
  assert.equal(client.doc.must("localDoc").mode, "document");
  const clientCaptureText = JSON.stringify(client.capture());
  assert.ok(clientCaptureText.includes("ALLOWED_INTERACTION_SENTINEL"));
  assert.equal(clientCaptureText.includes("PRIVATE_INTERACTION_SENTINEL"), false);
  const replica = create_echo_aggregate_replica_capability_internal(client);
  assert.equal(replica.clientProjection()?.revision, decoded.revision);
  replica.dispose();
  const echo = create_recovery_test_driver({ map: client,
    transport: test_echo_transport({ send() {}, close() {}, onMessage() { return () => {}; }, onClose() { return () => {}; } }) });
  assert.equal(echo.sync.appliedRev, decoded.revision);
  assert.equal(client.rev, 0);
  echo.dispose();
  assert.throws(() => client_projection_map({ authority: decoded,
    local: { allowedData: { json: { value: "collision" }, schema: DataSchema } } }), /collides/i);

  const disabled = await normalize_locus_effective_projection(policy, { libraries: ["allowedData"] });
  const noSystem = capture_selected_authority_projection_snapshot(map, disabled);
  assert.equal(noSystem.system, null);
  assert.deepEqual(noSystem.systemFeatures, []);
  assert.deepEqual(noSystem.libraries.map((entry) => entry.name), ["allowedData"]);
  const unauthorizedPolicy = make_locus_hosted_projection_policy(complete.registry, complete.authority, libraries, undefined,
    () => ({ libraries: ["allowedData"] }));
  const unauthorized = capture_selected_authority_projection_snapshot(map, await normalize_locus_effective_projection(unauthorizedPolicy,
    { libraries: ["allowedPage", "allowedData"] }));
  assert.deepEqual(unauthorized.libraries.map((entry) => entry.name), ["allowedData"]);
  const readonlyPolicy = make_locus_hosted_projection_policy(complete.registry, complete.authority, libraries, undefined,
    () => ({ libraries: ["allowedPage"] }));
  const readonlyPage = capture_selected_authority_projection_snapshot(map, await normalize_locus_effective_projection(readonlyPolicy, { libraries: ["allowedPage"] }));
  assert.deepEqual(readonlyPage.libraries.map((entry) => entry.name), ["allowedPage"]);
  assert.deepEqual(readonlyPage.writableDocuments, []);
  const zero = await normalize_locus_effective_projection(policy, { libraries: [], systemFeatures: ["interactions"] });
  const zeroSnapshot = capture_selected_authority_projection_snapshot(map, zero);
  assert.deepEqual(zeroSnapshot.libraries, []);
  assert.ok(zeroSnapshot.system);
  assert.equal(encode_authority_projection_snapshot(zeroSnapshot).includes("ALLOWED_INTERACTION_SENTINEL"), false);
  const localOnly = client_projection_map({ authority: zeroSnapshot,
    local: { localData: { json: { value: "only" }, schema: DataSchema } } });
  assert.equal(localOnly.rev, 0);
  assert.equal(localOnly.data.must("localData").mode, "data-object");
  const localDocumentOnly = client_projection_map({ authority: zeroSnapshot,
    local: { localDoc: { document: "<aside/>", schema: LocalDocSchema } } });
  assert.equal(localDocumentOnly.doc.must("localDoc").mode, "document");
  assert.throws(() => client_projection_map({ authority: zeroSnapshot, local: {} }), /no LiveMap/i);
  const zeroDisabled = capture_selected_authority_projection_snapshot(map, await normalize_locus_effective_projection(policy, { libraries: [] }));
  assert.equal(zeroDisabled.system, null);
  const localOnlyWithoutSystem = client_projection_map({ authority: zeroDisabled,
    local: { localData: { json: { value: "only" }, schema: DataSchema } } });
  assert.equal(localOnlyWithoutSystem.rev, 0);
  assert.equal(localOnlyWithoutSystem.data.must("localData").mode, "data-object");
  assert.throws(() => client_projection_map({ authority: zeroDisabled, local: {} }), /no LiveMap/i);

  const malformed = { ...decoded, libraries: [...decoded.libraries, decoded.libraries[0]] };
  assert.throws(() => admit_authority_projection_snapshot(malformed), /malformed/i);
  assert.throws(() => admit_authority_projection_snapshot({ ...decoded, projectionDigest: "0".repeat(64) }), /malformed/i);
  assert.throws(() => admit_authority_projection_snapshot({ ...decoded, identity: { issuedQuids: ["000000001"] } }), /malformed/i);
  assert.throws(() => admit_authority_projection_snapshot({ ...decoded,
    libraries: decoded.libraries.map((entry) => entry.name === "allowedData" ? { ...entry, root: decoded.libraries[1]!.root } : entry),
  }), /malformed/i);
  assert.throws(() => client_projection_map({ authority: { ...decoded, projectionDigest: "0".repeat(64) },
    local: { localData: { json: { value: "safe" }, schema: DataSchema } } }), /malformed/i);
  assert.throws(() => decode_authority_projection_snapshot(encoded.replace('"format":"hson-exact-value"', '"format":"invalid"')), /malformed/i);
  const quidRoot = encode_hosted_root(parse_hson_exact_runtime("<main @000000001/>", { allowTopLevelDocumentText: true }));
  assert.throws(() => admit_authority_projection_snapshot({ ...decoded,
    libraries: decoded.libraries.map((entry) => entry.name === "allowedPage" ? { ...entry, root: quidRoot } : entry),
  }), /malformed/i);

  // The capture is one revision even when authority advances after the cut.
  map.data.must("allowedData").at(["value"]).set("after-capture");
  const older = projected;
  assert.equal(older.revision, complete.revision);
  assert.equal(encode_authority_projection_snapshot(older).includes("after-capture"), false);
  assert.equal(capture_selected_authority_projection_snapshot(map, effective).revision, map.rev);
  sessions.dispose();

  process.stdout.write("Step 6B authority projection snapshot acceptance passed.\n");
});

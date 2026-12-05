import { project_test_transition, publish_test_writes, capture_current_test_snapshot } from "./helpers/authority-current.mts";
import { assign_hson_node_quid } from "../src/core/hson-node-quid.ts";
import { client_projection_map } from "./helpers/client-projection.mts";
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../src/api/locus/locus.projection.ts";
import { capture_selected_authority_projection_snapshot } from "../src/api/locus/locus.authority-projection-snapshot.ts";
import { decode_locus_live_projected_envelope_internal, LOCUS_LIVE_PROJECTED_WIRE_FORMAT } from "../src/api/locus/locus.live-projection.ts";
import { create_echo_aggregate_replica_capability_internal } from "../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { test } from "node:test";

await test("Replacement lineage is preserved across live projection", async () => {
  const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "item" content "string">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const DataSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const authority = hsonLiveMap.fromLibraries({
    page: { document: "<main <item \"old\"/>/>", schema: PageSchema },
    privateData: { json: { value: "PRIVATE_SENTINEL" }, schema: DataSchema },
  });
  const engine = internal_livemap_aggregate_authority(authority);
  const pageId = engine.libraries()[0]!;
  const quid = "000009c01";
  engine.acquireLocalDocumentIdentity(pageId, validate_document_path([0, 0, 1, 0, 0, 0, 0]), quid);
  const before = capture_current_test_snapshot(engine);
  const policy = make_locus_hosted_projection_policy(before.registry, before.authority, [
    { name: "page", ownership: "shared" }, { name: "privateData", ownership: "private" },
  ], undefined, () => ({ libraries: ["page"] }));
  const effective = await normalize_locus_effective_projection(policy, { libraries: ["page"] });
  const projected = capture_selected_authority_projection_snapshot(authority, effective);
  const client = client_projection_map({ authority: projected, local: {} });
  const replica = create_echo_aggregate_replica_capability_internal(client);
  const clientEngine = internal_livemap_aggregate_authority(client);
  const clientId = clientEngine.libraries()[0]!, clientQuid = "000009c02";
  clientEngine.acquireLocalDocumentIdentity(clientId, validate_document_path([0, 0, 1, 0, 0, 0, 0]), clientQuid);
  const target = { kind: "path" as const, path: validate_document_path([0, 0, 1, 0, 0, 0]) };
  const graph = { domain: "graph" as const, op: "replace-content" as const, target, index: 0,
    replacement: { $_tag: "item", $_content: [{ $_tag: "_hson_elem", $_content: [
      { $_tag: "_hson_str", $_content: ["VISIBLE_LINEAGE_SENTINEL"] },
    ] }] } };
  assign_hson_node_quid(graph.replacement, quid);
  const hosted = publish_test_writes(engine, [{ target: engine.target(pageId, target.path), kind: "graph", operation: graph }]).hosted;
  assert.ok(hosted);
  const event = project_test_transition(hosted, effective);
  assert.equal(event.kind, "commit");
  if (event.kind !== "commit") throw new Error("Expected visible replacement.");
  assert.equal(event.commit.operations.length, 1);
  const encoded = JSON.stringify({ format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT,
    logicalMapId: effective.authority.logicalMapId, incarnationId: effective.authority.incarnationId,
    registryDigest: event.commit.registryDigest, commit: event.commit });
  assert.ok(encoded.includes("VISIBLE_LINEAGE_SENTINEL"));
  assert.ok(encoded.includes("lineage"));
  assert.equal(encoded.includes("PRIVATE_SENTINEL"), false);
  assert.equal(encoded.toLowerCase().includes("quid"), false);
  const decoded = decode_locus_live_projected_envelope_internal(JSON.parse(encoded), {
    ...effective.authority, registryDigest: replica.clientProjection()!.registry.digest,
  });
  const clientBefore = client.capture(), clientOverlay = clientEngine.documentOverlay(clientId);
  let publications = 0; const stop = client.commits.observe(() => publications++);
  for (const lineage of [
    [{ source: [99], destination: [] }],
    [{ source: [], destination: [] }, { source: [], destination: [] }],
  ]) {
    const operation = decoded.operations[0]!;
    assert.equal(operation.domain, "graph");
    if (operation.domain !== "graph") throw Error("Expected flat graph effect");
    const payload = JSON.parse(operation.payload);
    payload.lineage = lineage;
    const damaged = { ...decoded, operations: [{ ...operation, payload: JSON.stringify(payload) }] };
    assert.throws(() => replica.replayHosted(damaged, before.revision));
    assert.deepEqual(client.capture(), clientBefore); assert.equal(clientEngine.documentOverlay(clientId), clientOverlay);
    assert.equal(publications, 0);
  }
  replica.replayHosted(decoded, before.revision);
  assert.equal(client.rev, 1);
  assert.deepEqual(clientEngine.documentOverlay(clientId).pathForQuid(clientQuid), [0, 0, 1, 0, 0, 0, 0]);
  assert.equal(clientEngine.documentOverlay(clientId).pathForQuid(quid), undefined);
  const page = client.doc.must("page");
  if (page.mode !== "document") throw new Error("Expected document.");
  const main = page.root().$_content[0];
  assert.equal(typeof main, "object");
  stop(); replica.dispose();
  process.stdout.write("Step 6C replacement lineage acceptance passed.\n");
});

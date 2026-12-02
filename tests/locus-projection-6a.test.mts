import { create_locus_fixture, resume_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import assert from "node:assert/strict";
import { MemoryCheckpointAdapter } from "./helpers/memory-checkpoint-adapter.mts";
import { Hson, hsonLiveMap, enable_interactions, type HsonSchema } from "../src/index.ts";
import { decode_locus_message } from "../src/api/locus/locus.protocol.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection, HOSTED_PROJECTION_EGRESS_COMPLETE } from "../src/api/locus/locus.projection.ts";
import type { LocusLibraryCatalogEntry, LocusProjectionAuthorization } from "../src/types/locus.types.ts";
import { test } from "node:test";

await test("Ownership catalogue and session projection preserve admitted data", async () => {
  const PageSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "p" content "empty">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
  const PresentationSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string>>>>`;
  const PresentationSchemaChanged: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <string> 'extra' <string>>>>`;
  const CredentialsSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'password' <string>>>>`;
  const CredentialsSchemaChanged: HsonSchema = Hson.schema`<hson:schema:data <object <'password' <string> 'token' <string>>>>`;
  const CATALOG: readonly LocusLibraryCatalogEntry[] = Object.freeze([
    { name: "page", ownership: "shared" },
    { name: "presentation", ownership: "shared" },
    { name: "credentials", ownership: "private" },
  ]);
  const FENCE = Object.freeze({ logicalMapId: "projection-map", incarnationId: "projection-incarnation" });

  function map(options: { presentationValue?: string; changedPublicSchema?: boolean; changedPrivateSchema?: boolean } = {}) {
    return hsonLiveMap.fromLibraries({
      page: { document: "<main/>", schema: PageSchema },
      presentation: options.changedPublicSchema
        ? { json: { value: options.presentationValue ?? "slides", extra: "x" }, schema: PresentationSchemaChanged }
        : { json: { value: options.presentationValue ?? "slides" }, schema: PresentationSchema },
      credentials: options.changedPrivateSchema
        ? { json: { password: "SECRET_ROOT", token: "SECRET_TOKEN" }, schema: CredentialsSchemaChanged }
        : { json: { password: "SECRET_ROOT" }, schema: CredentialsSchema },
    });
  }

  function policy(authority: ReturnType<typeof map>, catalog = CATALOG) {
    return make_locus_hosted_projection_policy(internal_livemap_aggregate_authority(authority).hostedRegistry(), FENCE, catalog);
  }

  function grant(principal?: string): LocusProjectionAuthorization {
    if (principal === "alice") return { libraries: ["page", "presentation", "credentials"], systemFeatures: ["interactions"], writableDocuments: ["page"] };
    if (principal === "bob") return { libraries: ["page"], systemFeatures: [] };
    return {};
  }

  function attachment(server: ReturnType<typeof create_locus_hosted_aggregate_authority_internal>, principalId: string) {
    const finite: Array<{ type: string; readonly [field: string]: unknown }> = [];
    const attached = server.attach((notice) => { finite.push(notice); }, { principalId });
    return { attached: Object.freeze({ ...attached, operations: Object.freeze({
      async submit(request: Parameters<typeof attached.operations.submit>[0]) {
        const outcome = await attached.operations.submit(request);
        finite.push(outcome);
        return outcome;
      },
    }) }), finite };
  }

  assert.equal(HOSTED_PROJECTION_EGRESS_COMPLETE, true);

  // Flat construction owns every authority Library and rejects ambiguous names.
  {
    const authority = map();
    enable_interactions(authority);
    assert.throws(() => hsonLiveMap.locus.create({ libraries: CATALOG } as never), /input object/i);
    // @ts-expect-error Exercise the collision runtime guard.
    assert.throws(() => hsonLiveMap.locus.create({ "page": { document: "<main/>", access: "shared" } }, { local: [{ name: "page", initializer: { document: "<aside/>" } }] }), /duplicate/i);
    assert.throws(() => hsonLiveMap.locus.create({ page: { document: "<main/>", ownership: "private" } } as never), /unsupported/i);
    const hosted = create_locus_fixture({ ...authority_definitions_from_map_fixture(authority, CATALOG) });
    hosted.dispose();

    const one = hsonLiveMap.fromLibraries({ page: { document: "<main/>", schema: PageSchema } });
    const empty = hsonLiveMap.locus.create({  });
    assert.deepEqual(locus_map_internal(empty).capture().registry.libraries.map(entry => entry.scope), ["hson-internal"]);
    empty.dispose();
    create_locus_fixture({ ...authority_definitions_from_map_fixture(one, [{ name: "page", ownership: "private" }]) }).dispose();
    const allPrivate = create_locus_fixture({ ...authority_definitions_from_map_fixture(map(), CATALOG.map((entry) => ({ name: entry.name, ownership: "private" as const }))) });
    allPrivate.dispose();
  }

  // Request, libraries, and read authorization are independent. No authorizer denies all.
  {
    const authority = map();
    enable_interactions(authority);
    const base = policy(authority);
    const denied = await normalize_locus_effective_projection(base, { libraries: ["page", "presentation"] });
    assert.deepEqual(denied.libraries, []);
    assert.equal(denied.includesLibrary("page"), false);
    const authorized = make_locus_hosted_projection_policy(base.registry, FENCE, CATALOG, undefined,
      ({ connection }) => grant(connection?.principalId));
    const alice = await normalize_locus_effective_projection(authorized,
      { libraries: ["presentation", "credentials", "page"], systemFeatures: ["interactions"] }, { principalId: "alice" });
    assert.deepEqual(alice.libraries.map((entry) => entry.name), ["page", "presentation"]);
    assert.equal(alice.includesLibrary("credentials"), false);
    assert.equal(alice.canAuthorDocument("page"), true);
    assert.equal(alice.canAuthorDocument("presentation"), false);
    assert.equal(alice.hasSystemFeature("interactions"), true);
    assert.equal(Object.isFrozen(alice) && Object.isFrozen(alice.libraries) && Object.isFrozen(alice.authority), true);
    const bob = await normalize_locus_effective_projection(authorized,
      { libraries: ["page", "presentation", "credentials"], systemFeatures: ["interactions"] }, { principalId: "bob" });
    assert.deepEqual(bob.libraries.map((entry) => entry.name), ["page"]);
    assert.equal(bob.canAuthorDocument("page"), false);
    assert.equal(bob.hasSystemFeature("interactions"), false);
    const anonymous = await normalize_locus_effective_projection(authorized, { libraries: ["page"] });
    assert.deepEqual(anonymous.libraries, []);
    const empty = await normalize_locus_effective_projection(authorized, { libraries: [] }, { principalId: "alice" });
    assert.deepEqual(empty.libraries, []);
    assert.deepEqual((await normalize_locus_effective_projection(authorized, undefined, { principalId: "alice" })).libraries, []);
    const configuredDefault = make_locus_hosted_projection_policy(base.registry, FENCE, CATALOG,
      { libraries: ["presentation", "page"] }, ({ connection }) => grant(connection?.principalId));
    assert.deepEqual((await normalize_locus_effective_projection(configuredDefault, undefined, { principalId: "alice" }))
      .libraries.map((entry) => entry.name), ["page", "presentation"]);

    const allPrivatePolicy = make_locus_hosted_projection_policy(base.registry, FENCE,
      CATALOG.map((entry) => ({ name: entry.name, ownership: "private" as const })), undefined, () => ({ libraries: ["page"] }));
    assert.deepEqual((await normalize_locus_effective_projection(allPrivatePolicy, { libraries: ["page"] })).libraries, []);
  }

  // Digest binds only the included authority contract, not roots, revisions, hidden topology, or local identity.
  {
    const request = { libraries: ["presentation"] };
    const authorize = () => ({ libraries: ["presentation"] });
    const first = await normalize_locus_effective_projection(
      make_locus_hosted_projection_policy(policy(map()).registry, FENCE, CATALOG, undefined, authorize), request);
    const same = await normalize_locus_effective_projection(
      make_locus_hosted_projection_policy(policy(map({ presentationValue: "changed" })).registry, FENCE, CATALOG, undefined, authorize), request);
    const hiddenChanged = await normalize_locus_effective_projection(
      make_locus_hosted_projection_policy(policy(map({ changedPrivateSchema: true })).registry, FENCE, CATALOG, undefined, authorize), request);
    const includedChanged = await normalize_locus_effective_projection(
      make_locus_hosted_projection_policy(policy(map({ changedPublicSchema: true })).registry, FENCE, CATALOG, undefined, authorize), request);
    const differentSet = await normalize_locus_effective_projection(
      make_locus_hosted_projection_policy(policy(map()).registry, FENCE, CATALOG, undefined,
        () => ({ libraries: ["page", "presentation"] })), { libraries: ["page", "presentation"] });
    assert.equal(first.digest, same.digest);
    assert.equal(first.digest, hiddenChanged.digest);
    assert.notEqual(first.digest, includedChanged.digest);
    assert.notEqual(first.digest, differentSet.digest);
    const changedRevisionMap = hsonLiveMap.fromLibraries({
      page: { document: "<main/>", schema: PageSchema },
      presentation: { json: { value: "slides" }, schema: PresentationSchema },
      credentials: { json: { password: "SECRET_ROOT" }, schema: CredentialsSchema },
    });
    const changedRevisionPolicy = make_locus_hosted_projection_policy(
      internal_livemap_aggregate_authority(changedRevisionMap).hostedRegistry(), FENCE, CATALOG, undefined, authorize);
    const beforeRevision = await normalize_locus_effective_projection(changedRevisionPolicy, request);
    changedRevisionMap.data.must("presentation").at(["value"]).set("after-revision");
    assert.equal(changedRevisionMap.rev, 1);
    assert.equal((await normalize_locus_effective_projection(changedRevisionPolicy, request)).digest, beforeRevision.digest);
    assert.equal(JSON.stringify(first).includes("credentials"), false);
    assert.equal(JSON.stringify(first).includes("SECRET_"), false);
    assert.equal(JSON.stringify(first).includes("password"), false);
    assert.equal(JSON.stringify(first).toLowerCase().includes("quid"), false);
  }

  // Session creation stores one frozen scope. Reattachment can confirm it and explicit revocation terminates it.
  {
    const authority = map();
    const server = create_locus_hosted_aggregate_authority_internal({ map: authority, libraries: CATALOG,
      authorizeProjection: ({ connection }) => grant(connection?.principalId) });
    const first = attachment(server, "alice");
    await first.attached.operations.submit({ type: "session-create", id: "a", projection: { libraries: ["page"] } });
    const created = first.finite.find((entry) => entry.type === "session-created");
    assert.ok(created && typeof created.sessionId === "string" && typeof created.credential === "string");
    const scope = server.sessions.projection(created.sessionId);
    assert.ok(scope);
    assert.deepEqual(scope.libraries.map((entry) => entry.name), ["page"]);
    await first.attached.operations.submit({ type: "session-create", id: "conflict", projection: { libraries: ["presentation"] } });
    assert.equal(first.finite.some((entry) => entry.type === "session-rejected" && entry.id === "conflict"), true);
    const conflictingAttach = decode_locus_message(JSON.stringify({ type: "session-attach", id: "widen", credential: created.credential,
      projection: { libraries: ["page", "presentation"] } }));
    assert.equal(conflictingAttach.ok, false);
    const second = attachment(server, "alice");
    await second.attached.operations.submit({ type: "session-attach", id: "reattach", credential: created.credential });
    assert.equal(second.finite.some((entry) => entry.type === "session-attached"), true);
    assert.strictEqual(server.sessions.projection(created.sessionId), scope);
    assert.equal(first.finite.some(entry => entry.type === "session-fenced"), true);
    const otherPrincipal = attachment(server, "bob");
    await otherPrincipal.attached.operations.submit({ type: "session-attach", id: "wrong-principal", credential: created.credential });
    assert.equal(otherPrincipal.finite.some((entry) => entry.type === "session-rejected"), true);
    const third = attachment(server, "alice");
    await third.attached.operations.submit({ type: "session-create", id: "b", projection: { libraries: ["presentation"] } });
    const createdB = third.finite.find((entry) => entry.type === "session-created");
    assert.ok(createdB && typeof createdB.sessionId === "string");
    assert.deepEqual(server.sessions.projection(createdB.sessionId)?.libraries.map((entry) => entry.name), ["presentation"]);
    assert.equal(server.sessions.revoke(created.sessionId), true);
    assert.equal(server.sessions.projection(created.sessionId), undefined);
    assert.equal(second.finite.some((entry) => entry.type === "session-ended"), true);
    const afterRevocation = attachment(server, "alice");
    await afterRevocation.attached.operations.submit({ type: "session-attach", id: "revoked", credential: created.credential });
    assert.equal(afterRevocation.finite.some((entry) => entry.type === "session-rejected"), true);
    first.attached.close(); second.attached.close(); third.attached.close(); otherPrincipal.attached.close(); afterRevocation.attached.close();
    server.dispose();
  }

  // An asynchronous read decision must finish before the session exists, and a
  // second request on the same attachment cannot replace that pending scope.
  {
    let decide: ((grant: LocusProjectionAuthorization) => void) | undefined;
    const server = create_locus_hosted_aggregate_authority_internal({ map: map(), libraries: CATALOG,
      authorizeProjection: () => new Promise<LocusProjectionAuthorization>((resolve) => { decide = resolve; }) });
    const context = { principalId: "alice" };
    const finite: Array<{ type: string; readonly [field: string]: unknown }> = [];
    const rawAttachment = server.attach(() => {}, context);
    const client = { attached: Object.freeze({ ...rawAttachment, operations: Object.freeze({
      async submit(request: Parameters<typeof rawAttachment.operations.submit>[0]) {
        const outcome = await rawAttachment.operations.submit(request);
        finite.push(outcome);
        return outcome;
      },
    }) }), finite };
    const pending = client.attached.operations.submit({ type: "session-create", id: "pending",
      projection: { libraries: ["page"] } });
    assert.equal(server.sessions.debug().activeSessionCount, 0);
    context.principalId = "bob";
    await client.attached.operations.submit({ type: "session-create", id: "widen",
      projection: { libraries: ["page", "presentation"] } });
    assert.equal(client.finite.some((entry) => entry.type === "session-rejected" && entry.id === "widen"), true);
    assert.ok(decide);
    decide({ libraries: ["page", "presentation"] });
    await pending;
    const created = client.finite.find((entry) => entry.type === "session-created" && entry.id === "pending");
    assert.ok(created && typeof created.sessionId === "string" && typeof created.credential === "string");
    assert.deepEqual(server.sessions.projection(created.sessionId)?.libraries.map((entry) => entry.name), ["page"]);
    const reattached = attachment(server, "alice");
    await reattached.attached.operations.submit({ type: "session-attach", id: "same-principal", credential: created.credential });
    assert.equal(reattached.finite.some((entry) => entry.type === "session-attached"), true);
    reattached.attached.close();
    client.attached.close();
    server.dispose();
  }

  // The source definition supplies original ownership; checkpoint metadata carries runtime additions only.
  {
    const adapter = new MemoryCheckpointAdapter();
    const first = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(map(), CATALOG), logicalMapId: "projection-persist", persistence: adapter });
    await hsonLiveMap.locus.checkpoint(first);
    const checkpoint = adapter.state("projection-persist")?.checkpoint;
    assert.equal(JSON.stringify(checkpoint).includes("private"), false);
    assert.equal(JSON.stringify(checkpoint).includes("shared"), false);
    first.dispose();
    await assert.rejects(() => hsonLiveMap.locus.resume(Object.fromEntries(Object.entries(authority_definitions_from_map_fixture(map(), CATALOG).definitions).filter(([, definition]) => definition.access === "shared")), { logicalMapId: "projection-persist", persistence: adapter }), /source definition conflicts/i);
    const restored = await resume_locus_fixture({ ...authority_definitions_from_map_fixture(map(), CATALOG), logicalMapId: "projection-persist", persistence: adapter });
    restored.dispose();
  }

  process.stdout.write("Step 6A ownership catalog and session projection acceptance passed.\n");
});

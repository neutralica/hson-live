import assert from "node:assert/strict";
import test from "node:test";
import { Hson, bind_locus_http, decode_ssr_bootstrap, encode_ssr_bootstrap, hsonLiveMap } from "../../../src/index.js";
import { hson_schema_digest, compiled_hson_schema_of } from "../../../src/api/schema/hson-schema.js";
import { HsonSchemaError } from "../../../src/api/livemap/livemap.error.js";

test("governed writes, SSR continuation, Echo current replacement and selected restoration use the authored wildcard", async () => {
  const schema = Hson.schema`<hson:schema:data <object <any <number> 'id' <string>>>>`;
  const digest = "095d5e58ed3ed2cb083fe8a57decbb92485a25fe3f0e6d1f3071bb92bb559821";
  const inputs = { state: { json: { id: "a", x: 2 }, schema, access: "shared" },
    page: { document: '<main "Ready"/>', access: "shared" } } as const;
  const map = hsonLiveMap.fromLibraries({ state: { json: inputs.state.json, schema } });
  const state = map.data.must("state");
  const object = state.at([]).asObject()!.object;
  let publications = 0;
  const stop = map.commits.observe(() => { publications++; });
  try {
    object.setKey("added", -0);
    assert.ok(Object.is(state.snap(["added"]), -0));
    const before = map.capture();
    for (const mutation of [() => state.at(["id"]).replace(7), () => state.at(["x"]).replace(false),
      () => object.renameKey("id", "other")]) {
      assert.throws(mutation, HsonSchemaError);
      assert.deepEqual(map.capture(), before);
      assert.equal(publications, 1);
    }
  } finally { stop(); }

  const logicalMapId = "schema2-wildcard";
  const config = { logicalMapId, authorizeProjection: () => ({ libraries: ["page", "state"] }) };
  const locus = hsonLiveMap.locus.create(inputs, config);
  let saved = "";
  try {
    const session = await locus.session.create({ libraries: ["page","state"] }, { connection: { principalId: "reader" } });
    const cut = session.now({ html: "page" });
    assert.match(cut.html, /Ready/);
    const decoded = decode_ssr_bootstrap(encode_ssr_bootstrap(cut));
    assert.equal(decoded.kind, "hosted-projection");
    const now = decoded.bootstrap;
    const entry = now.libs.libraries.find(entry => entry.name === "state");
    assert.equal(entry?.schema, schema.toHson());
    assert.equal(entry.schemaDigest, digest);
    const libraries = now.libs.libraries.map(library => library === entry ? { ...entry, schemaDigest: "0".repeat(64) } : library);
    assert.throws(() => encode_ssr_bootstrap({ ...now, libs: { ...now.libs, libraries } }), { code: "SSR_BOOTSTRAP_INPUT_INVALID" });

    await locus.stage(draft => draft.data.must("state").at(["x"]).set(3));
    const binder = bind_locus_http(locus, { endpoint: "/_hson" });
    try {
      const transport = hsonLiveMap.echo.transport.http({ endpoint: "https://fixture.test/_hson",
        fetch: (url, init) => binder.handle(new Request(url, init), { principalId: "reader" }) });
      const echo = await hsonLiveMap.echo.create({ now, credential: session.credential!, transport });
      try {
        assert.equal(echo.sync.appliedRev, locus.rev);
        const replica = echo.data.must("state");
        assert.equal(replica.snap(["x"]), 3);
        const restored = replica.schema.get();
        assert.equal(hson_schema_digest(restored), digest);
        assert.deepEqual(compiled_hson_schema_of(restored).graph, compiled_hson_schema_of(schema).graph);
      } finally { echo.dispose(); }
    } finally { binder.dispose(); }
    await locus.stage(draft => draft.data.must("state").at(["x"]).set(-0));
    saved = JSON.stringify(locus.cut({ data: ["state"], documents: [] }));
    await locus.stage(draft => draft.data.must("state").at(["x"]).set(4));
  } finally { locus.dispose(); }

  const save: ReturnType<typeof locus.cut> = JSON.parse(saved);
  const { libs } = save;
  assert.equal(libs.registry.libraries.find(entry => entry.name === "state")?.schemaDigest, digest);
  const registry = { ...libs.registry, libraries: libs.registry.libraries.map(entry =>
    entry.name === "state" ? { ...entry, schemaDigest: "0".repeat(64) } : entry) };
  const libraries = libs.libraries.map(entry =>
    entry.name === "state" ? { ...entry, schemaDigest: "0".repeat(64) } : entry);
  for (const corrupt of [{ ...libs, registry }, { ...libs, registryDigest: "0".repeat(64) }, { ...libs, libraries }]) {
    assert.throws(() => hsonLiveMap.locus.create(inputs, { ...config, restore: { libs: corrupt } }));
  }
  const recovered = hsonLiveMap.locus.create(inputs, { ...config, restore: save });
  try {
    const state = recovered.data.must("state");
    assert.ok(Object.is(state.snap(["x"]), -0));
    assert.equal(hson_schema_digest(state.schema.get()), digest);
    const rev = recovered.rev;
    await assert.rejects(recovered.stage(draft => {
      const target = draft.data.must("state");
      target.at(["x"]).set(8);
      target.at(["id"]).set(8);
    }));
    assert.equal(recovered.rev, rev);
    assert.ok(Object.is(state.snap(["x"]), -0));
    assert.equal(recovered.doc.must("page").render().includes("Ready"), true);
  } finally { recovered.dispose(); }
});

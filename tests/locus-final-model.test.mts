import { locus_map_internal } from "../src/internal/governor-maps.js";
import { INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../src/internal/interaction-storage.ts";
import assert from "node:assert/strict";
import { hsonLiveMap } from "../src/index.ts";
import { test } from "node:test";

await test("Final Locus construction and Library ownership", async () => {
  for (const [definitions, configuration] of [
    [{ onlyPrivate: { json: 1 } }, {}],
    [{ onlyShared: { document: "<main/>", access: "shared" } }, {}],
    [{}, { local: [{ name: "onlyLocal", initializer: { json: 1 } }] }],
    [{}, {}],
  ] as const) {
    const created = hsonLiveMap.locus.create(definitions, configuration);
    assert.equal(created.rev, 0);
    assert.equal("lib" in created, false);
    created.dispose();
  }

  const fresh = hsonLiveMap.locus.create({ "secret": { json: { value: 1 }, access: "private" }, "public": { json: { value: 2 }, access: "shared" } }, { local: [{ name: "ui", initializer: { json: { selected: false } } }] });
  assert.equal(fresh.rev, 0);
  assert.deepEqual(locus_map_internal(fresh).capture().registry.libraries.map((entry) => entry.name),
    ["secret", "public", INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME]);
  assert.throws(() => fresh.data.must("ui"), /Unknown LiveMap Library/);
  assert.throws(() => Reflect.apply(hsonLiveMap.locus.create, undefined, [hsonLiveMap.create()]), /unsupported|definition|Library/i);
  // @ts-expect-error Literal duplicate names are rejected before runtime.
  assert.throws(() => hsonLiveMap.locus.create({ "x": { json: 1, access: "shared" } }, { local: [{ name: "x", initializer: { json: 2 } }] }), /duplicate/i);
  fresh.dispose();

  const validation = hsonLiveMap.locus.create({  });
  await assert.rejects(validation.admit({  }), /requires a Library/i);
  // @ts-expect-error Local runtime additions are intentionally absent.
  await assert.rejects(validation.admit({ local: { json: 1, access: "local" } }), /access/i);
  validation.dispose();
});

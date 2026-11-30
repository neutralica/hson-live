import assert from "node:assert/strict";
import { Hson, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { admit_exact_runtime_livemap_libraries } from "../src/internal/exact-runtime-node-admission.ts";
import { test } from "node:test";

await test("LiveMap shape handles preserve reads, mutation and revision semantics", async () => {
  type RuntimeShape = Readonly<{
    count: number;
    nested: Readonly<{ value: number }>;
  }>;
  type ArrayShape = Readonly<{ flags: readonly number[] }>;

  const DataSchema = Hson.schema`<hson:schema:data <object <'count' <number> 'nested' <object <'value' <number>>>>>>` as HsonSchema<RuntimeShape, "data">;
  const ArraySchema = Hson.schema`<hson:schema:data <object <'flags' <array unique minlen="1" maxlen="3" <number>>>>>` as HsonSchema<ArrayShape, "data">;
  const DynamicSchema = Hson.schema`<hson:schema:data <object <'maybe' optional <any> 'choice' <any>>>>`;
  const PageSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" attrs <props <id "string" hidden <optional "flag">>> content <sequence [<tag "section" content "string">]>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);

  const map = admit_exact_runtime_livemap_libraries({
    state: {
      json: {
        count: 1,
        nested: { value: 1 },
      },
      schema: DataSchema,
    },
    sequence: {
      json: { flags: [1] },
      schema: ArraySchema,
    },
    dynamic: {
      json: { choice: [1] },
      schema: DynamicSchema,
    },
    page: {
      document: parse_hson_exact_runtime(`<html <head/> <body <main @000009991 id="hero" <section "body"/>/>/>/>`, { allowTopLevelDocumentText: true }),
      schema: PageSchema,
    },
  });

  const state = map.data.must("state");
  assert.equal(state.at(["nested"]).kind(), "object");
  state.at(["nested"]).object.setKey("value", 2);
  assert.equal(state.at(["nested", "value"]).snap(), 2);
  assert.equal(state.at(["nested"]).asArray(), undefined);

  const sequence = map.data.must("sequence");
  assert.equal(sequence.at(["flags"]).kind(), "array");
  sequence.at(["flags"]).array.push(2);
  assert.deepEqual(sequence.at(["flags"]).snap(), [1, 2]);
  assert.equal(sequence.at(["flags"]).asObject(), undefined);

  assert.equal(state.at(["count"]).kind(), "scalar");
  assert.notEqual(state.at(["count"]).asScalar(), undefined);
  assert.equal(state.at(["count"]).asObject(), undefined);
  const dynamic = map.data.must("dynamic");
  assert.equal(dynamic.at(["maybe"]).kind(), "missing");
  assert.equal(dynamic.at(["maybe"]).present(), undefined);

  const staleArray = dynamic.at(["choice"]).asArray();
  assert.notEqual(staleArray, undefined);
  dynamic.at(["choice"]).replace({ value: 3 });
  const revisionBeforeStaleUse = map.rev;
  assert.throws(() => staleArray!.array.push(4), /array/i);
  assert.equal(map.rev, revisionBeforeStaleUse);
  assert.deepEqual(dynamic.at(["choice"]).snap(), { value: 3 });
  dynamic.at(["choice"]).asObject()!.object.setKey("value", 4);
  assert.deepEqual(dynamic.at(["choice"]).snap(), { value: 4 });

  const page = map.doc.must("page");
  page.at([1, 0]).asElement()!.attrs.set("id", "root");
  page.at([1, 0]).asElement()!.flags.set("hidden");
  assert.equal(page.at([1, 0]).asElement()!.attrs.get("id"), "root");
  assert.equal(page.at([1, 0]).asElement()!.flags.has("hidden"), true);
  assert.equal(page.at([1, 0, 0, 0]).kind(), "text");
  assert.notEqual(page.at([1, 0, 0, 0]).asText(), undefined);
  assert.equal(page.at([1, 0, 0, 0]).asElement(), undefined);
  page.at([1, 0, 0, 0]).replace("next");
  assert.equal(page.at([1, 0, 0, 0]).snap(), "next");
  assert.equal(page.document.byQuid("000009991")?.$_tag, "main");

  assert.equal(map.rev, 7);
  process.stdout.write("livemap shape handles acceptance passed\n");
});

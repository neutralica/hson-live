import { create_test_event_emitter } from "./test-events.mjs";
import assert from "node:assert/strict";
import { make_locus_application_catalog, admit_locus_local_initializers } from "../src/api/locus/locus.local-initializer.ts";
import { spawnSync } from "node:child_process";
import { Hson, hsonTransform, hsonLiveMap } from "../src/index.ts";
import { HsonSchema, hson_schema_digest, hson_schema_source_digest } from "../src/api/schema/hson-schema.ts";
import { make_hosted_registry, registry_from_entries } from "../src/api/livemap/livemap.hosted.ts";
import { install_libraries_snapshot } from "../src/api/livemap/index.ts";
import { portable_aggregate_inputs_internal } from "../src/api/livemap/livemap.libraries.ts";
import { compiled_hson_schema_of } from "../src/api/schema/hson-schema.ts";
export const HSON_LIVE_TEST_METADATA = Object.freeze({ id: "hson.definition-identity", title: "Ordered Schema definition identity", category: "Schema", runtime: "node", tags: Object.freeze(["schema", "identity", "admission"]) });
const testEvents = create_test_event_emitter(HSON_LIVE_TEST_METADATA.id);
testEvents.case_begin("ordered-definition-contracts", HSON_LIVE_TEST_METADATA.title);
try {
  const digest = hson_schema_source_digest;
  const registry = (source: string) => make_hosted_registry([{ name: "state", identity: {}, mode: "data-object", schema: HsonSchema.fromHson(source) }]);
  const a = '<schema "hson:schema" type "data" defs <T <object <value "string">>> root <ref "T">>';
  const b = String.raw`// presentation
  <schema "hson:schema"  type "data" defs <T <object <value "string"> >> root <ref "\u0054"> >`;
  assert.equal(digest(a), digest(b));
  assert.equal(registry(a).digest, registry(b).digest);
  const ra = registry(a);
  assert.equal(registry_from_entries(ra.libraries.map(entry => ({ ...entry, schema: b as typeof entry.schema }))).digest, ra.digest);
  assert.throws(() => registry_from_entries(ra.libraries.map(entry => ({ ...entry, schema: '<schema "hson:schema" type "data" root "any">' as typeof entry.schema }))));
  const different = [
    [a, '<schema "hson:schema" type "data" defs <U <object <value "string">>> root <ref "U">>'],
    [a, '<schema "hson:schema" type "data" defs <T <object <value "string">>> root <object <value "string">>>'],
    ['<schema "hson:schema" type "data" root "any">', '<schema "hson:schema" type "data" defs <Unused "string"> root "any">'],
    ['<schema "hson:schema" type "data" root <object <v <union «"string","number"»>>>>', '<schema "hson:schema" type "data" root <object <v <union «"number","string"»>>>>'],
    [`<schema "hson:schema" type "data" root <object <'10' "string" '2' "number">>>`, `<schema "hson:schema" type "data" root <object <'2' "number" '10' "string">>>`],
    ['<schema "hson:schema" type "data" root <object <v <exact 0>>>>', '<schema "hson:schema" type "data" root <object <v <exact -0>>>>'],
    ['<schema "hson:schema" type "data" root <object <v "string">>>', '<schema "hson:schema" type "data" root <object <v <optional "string">>>>'],
    ['<schema "hson:schema" type "document" content <sequence «<tag "a" content "empty">,<tag "b" content "empty">»>>', '<schema "hson:schema" type "document" content <sequence «<tag "b" content "empty">,<tag "a" content "empty">»>>'],
    ['<schema "hson:schema" type "data" root "any">', '<schema "hson:schema" type "document">'],
    ['<schema "hson:schema" type "data" defs <A "string" B "number"> root "any">', '<schema "hson:schema" type "data" defs <B "number" A "string"> root "any">'],
    ["<schema \"hson:schema\" type \"data\" defs <'10' \"string\" '2' \"number\"> root \"any\">", "<schema \"hson:schema\" type \"data\" defs <'2' \"number\" '10' \"string\"> root \"any\">"],
  ];
  for (const [left, right] of different) assert.notEqual(digest(left!), digest(right!));
  const ordered = HsonSchema.fromHson(`<schema "hson:schema" type "data" root <object <'10' "string" '2' "number">>>`);
  const semantic = compiled_hson_schema_of(ordered).semantic;
  assert.equal(semantic.kind, "object");
  if (semantic.kind === "object") assert.deepEqual(semantic.members.map(m => m.name), ["10", "2"]);
  assert.throws(() => HsonSchema.fromHson('<schema "hson:schema" type "data" defs <Unused <bogus "string">> root "any">'));
  assert.throws(() => HsonSchema.fromHson('<schema "hson:schema" type "data" defs <Unused <ref "Missing">> root "any">'));
  for (let run = 0; run < 2; run++) {
    const child = spawnSync(process.execPath, ["--import=tsx", "--input-type=module", "-e", `import {hson_schema_source_digest} from './src/api/schema/hson-schema.ts'; process.stdout.write(hson_schema_source_digest(${JSON.stringify(a)}));`], { encoding: "utf8" });
    assert.equal(child.status, 0, child.stderr); assert.equal(child.stdout, digest(a));
  }
  for (const source of ["< a 1 b -0 >", "[1, 2,]", "«1,2,»"]) {
    const generic = hsonTransform.fromHson(source).toHson().serialize();
    assert.equal((Hson.data.fromSource(source as never)).toHson(), (Hson.data.fromSource(generic)).toHson());
    assert.equal((Hson.data.fromSource(hsonTransform.fromHson(source).toHson().noBreak().serialize())).toHson(), (Hson.data.fromSource(generic)).toHson());
  }
  assert.deepEqual((Hson.data.fromSource("<'10' 0 '2' -0>" as never)).entries()?.map(([name]) => name), ["10", "2"]);
  assert.notEqual((Hson.data.fromSource('<a "">' as never)).toHson(), (Hson.data.fromSource('<>' as never)).toHson());
  for (const source of ["<a 1 a 2>", "<a 1 'a' 2>", "<_hson_reserved 1>", "<x @000000001/>", "1e999", "<main hidden/>"]) assert.throws(() => Hson.data.fromSource(source as never));
  assert.equal(Hson.document.fromHson(' <main  "a" "" "b" /> ' as never), Hson.document`<main "a" "" "b"/>`);
  assert.equal(hson_schema_digest(HsonSchema.fromHson(a)), digest(b));
  console.log("ordered definition identity and relaxed admission passed");

  const unique = (cases: string) => `<schema "hson:schema" type "data" root <object <items <array <content <object <key "string">> unique <by "key" cases ${cases}>>>>>>`;
  assert.notEqual(digest(unique('[["a",["A"]],["b",["B"]]]')), digest(unique('[["b",["B"]],["a",["A"]]]')));
  assert.notEqual(digest(unique('[["a",["A","B"]]]')), digest(unique('[["a",["B","A"]]]')));
  const authority = hsonLiveMap.fromLibraries({ shared: { json: {} } });
  const catalog = (source: string, value = "x") => make_locus_application_catalog(authority, [
    { name: "shared", ownership: "shared" },
    { name: "local", ownership: "local", initializer: { json: { value }, schema: HsonSchema.fromHson(source) } },
  ]);
  const first = catalog(a).local.get("local")!;
  const second = catalog(b).local.get("local")!;
  assert.equal(first.fingerprint, second.fingerprint);
  assert.notEqual(first.fingerprint, catalog(a, "y").local.get("local")!.fingerprint);
  assert.equal(admit_locus_local_initializers([{ ...first, schema: b }])[0]!.fingerprint, first.fingerprint);
  assert.throws(() => admit_locus_local_initializers([{ ...first, schema: '<schema "hson:schema" type "data" root "any">' }]));

  assert.throws(() => HsonSchema.fromHson('<schema "hson:schema" type "data" defs <Unused <ref "Unused">> root "any">'), /consuming/);
  assert.throws(() => HsonSchema.fromHson('<schema "hson:schema" type "data" defs <A <ref "B"> B <ref "A">> root "any">'), /consuming/);

  const sourceMap = hsonLiveMap.fromLibraries({ state: { json: { value: "x" }, schema: HsonSchema.fromHson(a) } });
  const snapshot = sourceMap.capture();
  const presentedSnapshot = { ...snapshot, registry: { ...snapshot.registry,
    libraries: snapshot.registry.libraries.map(entry => entry.name === "state"
      ? { ...entry, schema: b as typeof entry.schema } : entry) } };
  const installed = install_libraries_snapshot(presentedSnapshot).map;
  assert.equal(installed.capture().registryDigest, snapshot.registryDigest);
  const installedLibrary = installed.data.must("state");
  assert.equal(installedLibrary.mode, "data-object");
  assert.deepEqual(installedLibrary.snap(), { value: "x" });
  assert.doesNotThrow(() => portable_aggregate_inputs_internal({ ...presentedSnapshot, format: "hson-portable-aggregate-snapshot",
    authority: { logicalMapId: "presentation-test", incarnationId: "presentation-test-incarnation" } }));
  assert.throws(() => install_libraries_snapshot({ ...presentedSnapshot,
    registry: { ...presentedSnapshot.registry, format: "wrong" } } as never));
  assert.throws(() => install_libraries_snapshot({ ...presentedSnapshot,
    registry: { ...presentedSnapshot.registry, libraries: presentedSnapshot.registry.libraries.map(entry => ({ ...entry, rootCodec: "wrong" })) } } as never));

  testEvents.case_end("ordered-definition-contracts", "pass");
  testEvents.terminal("pass");
} catch (error) {
  testEvents.diagnostic("ordered-definition-contracts", "assertion", error instanceof Error ? error.message : String(error));
  testEvents.case_end("ordered-definition-contracts", "fail");
  testEvents.terminal("fail");
  throw error;
}

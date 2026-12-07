// Run from an installed consumer. Counts are function entries in precise V8 coverage.
import assert from "node:assert/strict";
import { Session } from "node:inspector/promises";

const inspector = new Session();
const tracked = {
  "parse-hson-source.js": ["parse_hson_source"],
  "compile-source.js": ["compile_hson_schema_declaration"],
  "portable-definition.js": ["compile_portable_schema_definition"],
  "compiler.js": ["compile_hson_schema_definition"],
  "livemap.document.quad-authoring.js": ["parse_authored_document_library"],
  "livemap.document.composition.js": ["expand_document_composition"],
  "authored-events.js": ["parse_authored_event"],
  "livemap.parts.js": ["validate_part_collection"],
  "portable-document-stylesheet.js": ["decode_portable_document_stylesheet"],
};
async function counts() {
  const { result } = await inspector.post("Profiler.takePreciseCoverage");
  return Object.fromEntries(Object.entries(tracked).flatMap(([file, names]) => {
    const functions = result.filter(script => script.url.endsWith("/" + file)).flatMap(script => script.functions);
    return names.map(name => [name, functions.filter(fn => fn.functionName === name)
      .reduce((sum, fn) => sum + fn.ranges[0].count, 0)]);
  }));
}

inspector.connect();
try {
  await inspector.post("Profiler.enable");
  await inspector.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
  const { hsonLiveMap } = await import("hson-live/livemap/data");
  const initialization = await counts();
  const { Hson, HsonDataValue } = await import("hson-live/hson");
  const schema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
  const ordered = HsonDataValue.fromSource('{"10":"ten","2":-0,"1":"one"}');
  await counts();
  const map = hsonLiveMap.create({ state: { json: { count: 0 }, schema }, ordered: { json: ordered } });
  const state = map.data.must("state"), count = state.at(["count"]), seen = [];
  const stop = count.watch(value => seen.push(value));
  count.set(17);
  map.admit({ extra: { json: { enabled: true } } });
  const accepted = map.batch(writer => {
    writer.data.must("state").at(["count"]).set(18);
    writer.data.must("extra").at(["enabled"]).set(false);
  });
  assert.equal(accepted.operations.length, 2);
  assert.throws(() => map.batch(writer => {
    writer.data.must("extra").at(["enabled"]).set(true);
    writer.data.must("state").at(["count"]).set("bad");
  }));
  assert.equal(map.rev, accepted.rev);
  assert.equal(map.data.must("extra").snap(["enabled"]), false);
  assert.deepEqual(seen, [17, 18]);
  const dataOperations = await counts();
  const snapshot = map.capture();
  const capture = await counts();
  count.set(19);
  map.restore(JSON.parse(JSON.stringify(snapshot)));
  const restore = await counts();
  assert.equal(count.snap(), 18);
  assert.ok(Object.is(map.data.must("ordered").snap(["2"]), -0));
  assert.deepEqual(map.data.must("ordered").at([]).asObject().object.keys(), ["10", "2", "1"]);
  assert.deepEqual(map.capture(), snapshot);
  stop();
  console.log(JSON.stringify({ node: process.version, initialization, dataOperations, capture, restore }, null, 2));
} finally {
  await inspector.post("Profiler.stopPreciseCoverage");
  inspector.disconnect();
}

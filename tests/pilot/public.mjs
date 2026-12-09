import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { Hson, LiveTree, hsonLiveMap, hsonLiveTree, hsonTransform as T } from "hson-live";
import { LiveTree as NarrowTree } from "hson-live/livetree";
import { Hson as NarrowHson, HsonDataValue } from "hson-live/hson";

export async function publicSurface() {
  // Independent anchors from the public API map and the hosted browser entry convention.
  const entries = {
    ".": "LiveTree",
    "./diagnostics": "create_live_trace_collector",
    "./diagnostics/transform-test-oracle": "assertCanonicalClosure",
    "./diagnostics/universal-circuit": "verify_universal_circuit",
    "./echo": "EchoSyncError",
    "./hosted-document/bootstrap": null,
    "./hson": "Hson",
    "./livehost": "hsonLiveHost",
    "./livehost/node": "start_node_application_host",
    "./livemap": "hsonLiveMap",
    "./livemap/authoring": "documentAuthoring",
    "./livemap/data": "hsonLiveMap",
    "./livetree": "LiveTree",
    "./locus": "bind_locus_http",
    "./locus/node": "bind_node_locus_websocket",
    "./mirror": "hsonMirror",
    "./number": "hsonCalc",
    "./ssr": "encode_ssr_bootstrap",
    "./transform": "hsonTransform",
  };
  const manifest = new URL("../package.json", import.meta.resolve("hson-live"));
  const { exports } = JSON.parse(readFileSync(manifest));
  assert.deepEqual(Object.keys(exports).sort(), Object.keys(entries), "public package entrypoints");
  const options = { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext };
  const declarations = new Map();
  for (const [entry, marker] of Object.entries(entries)) {
    const specifier = "hson-live" + entry.slice(1);
    const runtime = import.meta.resolve(specifier);
    const resolution = ts.resolveModuleName(specifier, fileURLToPath(import.meta.url), options, ts.sys,
      undefined, undefined, ts.ModuleKind.ESNext).resolvedModule;
    assert.ok(resolution?.resolvedFileName.endsWith(".d.ts"), "NodeNext declaration for " + specifier);
    declarations.set(resolution.resolvedFileName, [specifier, marker]);
    if (marker === null) {
      assert.match(runtime, /\/dist\/hosted-document\.js$/);
      assert.match(resolution.resolvedFileName, /\/api\/continuation\/hosted-bootstrap\.d\.ts$/);
    } else {
      assert.ok(Object.hasOwn(await import(specifier), marker), specifier + " must export " + marker);
    }
  }
  assert.equal(declarations.size, Object.keys(entries).length, "distinct public declaration entrypoints");
  const program = ts.createProgram([...declarations.keys()], options);
  const checker = program.getTypeChecker();
  for (const [path, [specifier, marker]] of declarations) {
    const file = program.getSourceFile(path);
    assert.ok(file, "public declaration " + specifier);
    const module = checker.getSymbolAtLocation(file);
    assert.ok(module, "public declaration module " + specifier);
    const names = checker.getExportsOfModule(module).map(symbol => symbol.name);
    if (marker === null) assert.deepEqual(names, [], "browser bootstrap is a side effect module");
    else assert.ok(names.includes(marker), specifier + " declaration must export " + marker);
  }
  assert.equal(LiveTree, NarrowTree);
  assert.equal(Hson, NarrowHson);
  for (const key of ["id", "classlist"]) {
    assert.equal(typeof Object.getOwnPropertyDescriptor(LiveTree.prototype, key)?.get, "function", key);
  }
}

const plain = graph => JSON.parse(JSON.stringify(graph));

function interchange() {
  const data = Hson.data.parse`<'10' -0 '2' <__proto__ true>>`;
  assert.ok(data instanceof HsonDataValue);
  assert.deepEqual(data.entries().map(([key, entry]) => [key, entry.materialize()]), [
    ["10", -0], ["2", { ["__proto__"]: true }],
  ], "Hson Data preserves authored order and signed zero");
  const leaf = { $_tag: "_hson_str", $_content: ["x"] };
  const complete = { $_tag: "_hson_root", $_content: [leaf] };
  for (const value of [T.fromTrustedHtml("x"), T.fromJsonValue("x"), T.fromJson({ _hson_elem: ["x"] })]) {
    assert.deepEqual(plain(value.toNode()), complete, "complete HTML/JSON text has one primitive carrier");
    const projected = value.toJson().value();
    assert.equal(process.env.HSON_PILOT_CONTROL === "wrong-canonical" ? "wrong" : projected, "x",
      "complete HTML/JSON text projected the wrong canonical scalar");
  }
  const nested = { _hson_elem: [{ p: { _hson_elem: ["x"] } }] };
  assert.deepEqual(plain(T.fromTrustedHtml("<p>x</p>").toJson().value()), nested, "HTML producer keeps named content");
  assert.deepEqual(plain(T.fromJson(nested).toNode()), {
    $_tag: "_hson_root", $_content: [{ $_tag: "_hson_elem", $_content: [
      { $_tag: "p", $_content: [{ $_tag: "_hson_elem", $_content: [leaf] }] },
    ] }],
  }, "structural JSON reader keeps named content");
  const html = T.fromJsonValue({ count: 42 }).toHtml().serialize();
  assert.equal(html.replaceAll("\n", ""), '<_hson_obj><count><_hson_obj><_hson_val>42</_hson_val></_hson_obj></count></_hson_obj>',
    "HTML producer uses a typed carrier inside the named data member");
  assert.deepEqual(plain(T.fromTrustedHtml(html).toJson().value()), { count: 42 }, "HTML reader retains the typed member");

  const quid = "000000001";
  const canonical = T.fromTrustedHtml("<main></main>").toNode();
  const claimed = structuredClone(canonical.$_content[0]);
  claimed.$_content[0].$_meta = { quid };
  // Established wire oracle GOLDEN_QUID in binary-hson.full.test.mts.
  const wire = Buffer.from(`48534f4e 15000000000001 1000000004006d00610069006e
    00 0100000001 000000040071007500690064 00000009003000300030003000300030003000300031 00000000`
    .replace(/\s/g, ""), "hex");
  const main = Hson.schema`<hson:schema:document any>`;
  for (const [name, read] of [
    ["Hson", () => T.fromHson(`<main @${quid}/>`).toNode()],
    ["structural JSON", () => T.fromJson({ main: "", $_meta: { quid } }).toNode()],
    ["Binary", () => T.fromBinary(wire).toNode()],
    ["trusted HTML", () => T.fromTrustedHtml(`<main hson:quid="${quid}"></main>`).toNode()],
    ["untrusted HTML", () => T.fromUntrustedHtml(`<main hson:quid="${quid}"></main>`).toNode()],
    ["node Transform", () => T.fromNode(claimed)],
    ["LiveTree", () => hsonLiveTree.fromNode(claimed)],
    ["LiveMap", () => hsonLiveMap.create({ page: { document: claimed, schema: main } })],
  ]) assert.throws(read, /runtime QUID metadata is invalid|generated QUID/i, name);

  const out = T.fromNode(canonical.$_content[0]);
  canonical.$_content[0].$_content[0].$_meta = { quid };
  for (const value of [out.toHson().serialize(), out.toJson().serialize(), out.toHtml().serialize()]) {
    assert.doesNotMatch(value, /quid|hson:quid|000000001/i, "portable serialization contains an identity claim");
  }
  const emptyMain = Buffer.from("48534f4e150000000000011000000004006d00610069006e000000000000", "hex");
  assert.deepEqual(Buffer.from(out.toBinary().serialize()), emptyMain, "fixed portable Binary vector");
  const negativeZero = Buffer.from("48534f4e120000238000000000000000", "hex");
  assert.deepEqual(Buffer.from(T.fromJsonValue(-0).toBinary().serialize()), negativeZero, "fixed negative zero Binary vector");
  assert.ok(Object.is(T.fromBinary(negativeZero).toJson().value(), -0), "Binary decoder retains signed zero");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await publicSurface();
  interchange();
  process.send?.({ witness: "construction-and-interchange" });
}

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { create_test_event_emitter } from "./test-events.mjs";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "core.public-entrypoint-runtime",
  title: "Public entrypoint runtime boundary",
  category: "Core",
  runtime: "node",
  tags: Object.freeze(["entrypoints", "runtime", "exports", "built-package"]),
});

const testEvents = create_test_event_emitter("core.public-entrypoint-runtime");

type PackageManifest = Readonly<{
  name: string;
  exports: Readonly<Record<string, unknown>>;
}>;

const repositoryRoot = resolve(import.meta.dirname, "..");
const manifest = JSON.parse(
  readFileSync(resolve(repositoryRoot, "package.json"), "utf8"),
) as PackageManifest;

function package_specifier(exportPath: string): string {
  return exportPath === "."
    ? manifest.name
    : `${manifest.name}/${exportPath.slice(2)}`;
}

function import_in_fresh_process(specifiers: readonly string[]): void {
  const caseId = `fresh import: ${specifiers.join(" -> ")}`;
  testEvents.case_begin(caseId, caseId);
  const source = specifiers
    .map((specifier) => `await import(${JSON.stringify(specifier)});`)
    .join("\n");
  const child = spawnSync(
    process.execPath,
    ["--input-type=module", "--eval", source],
    { cwd: repositoryRoot, encoding: "utf8" },
  );
  try {
    assert.equal(
      child.status,
      0,
      `fresh import failed for ${specifiers.join(" -> ")}\n${child.stderr || child.stdout}`,
    );
    testEvents.case_end(caseId, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(caseId, "assertion", message.slice(0, 1_000));
    testEvents.case_end(caseId, "fail");
    testEvents.terminal("fail");
    throw error;
  }
}

function run_in_fresh_process(caseId: string, source: string): void {
  testEvents.case_begin(caseId, caseId);
  const child = spawnSync(
    process.execPath,
    ["--input-type=module", "--eval", source],
    { cwd: repositoryRoot, encoding: "utf8" },
  );
  try {
    assert.equal(child.status, 0, `${caseId}\n${child.stderr || child.stdout}`);
    testEvents.case_end(caseId, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(caseId, "assertion", message.slice(0, 1_000));
    testEvents.case_end(caseId, "fail");
    testEvents.terminal("fail");
    throw error;
  }
}

function check(name: string, run: () => void): void {
  testEvents.case_begin(name, name);
  try {
    run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
}

const publicSpecifiers = Object.keys(manifest.exports)
  .map(package_specifier)
  .sort();

for (const specifier of publicSpecifiers) {
  import_in_fresh_process([specifier]);
}

import_in_fresh_process(["hson-live/livetree", "hson-live/mirror"]);
import_in_fresh_process(["hson-live/mirror", "hson-live/livetree"]);

check("diagnostics entrypoints exist in the package and built output", () => {
  assert.notEqual(manifest.exports["./diagnostics"], undefined);
  assert.notEqual(manifest.exports["./diagnostics/universal-circuit"], undefined);
  assert.equal(existsSync(resolve(repositoryRoot, "dist", "diagnostics", "index.js")), true);
  assert.equal(existsSync(resolve(repositoryRoot, "dist", "diagnostics", "verify-universal-circuit.js")), true);
});

check("HsonDataValue is the same nominal class across intended entrypoints", () => {
  const source = `
    import { Hson as RootHson, HsonDataValue as RootValue } from "hson-live";
    import { Hson as NarrowHson, HsonDataValue as NarrowValue } from "hson-live/hson";
    if (RootHson !== NarrowHson) throw new Error("Hson identity diverged");
    const exact = NarrowHson.data.parse\`<'10' -0 '2' <__proto__ true>>\`;
    if (RootValue !== NarrowValue || !(exact instanceof NarrowValue)) throw new Error("Data carrier identity diverged");
    if (typeof exact.toHson() !== "string") throw new Error("HsonData text unavailable");
    const entries = exact.entries();
    if (!Object.is(entries[0][1].materialize(), -0)) throw new Error("signed zero was lost");
    if (entries.map(([name]) => name).join(",") !== "10,2") throw new Error("object order was lost");
  `;
  const child = spawnSync(process.execPath, ["--input-type=module", "--eval", source], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
  assert.equal(child.status, 0, child.stderr || child.stdout);
});

check("HsonDocument is a primitive semantic string across root and Hson entrypoints", () => {
  const source = `
    import { Hson as RootHson, HsonDataValue as RootValue } from "hson-live";
    import { Hson as NarrowHson, HsonDataValue as NarrowValue } from "hson-live/hson";
    if (RootHson !== NarrowHson) throw new Error("Hson identity diverged");
    let emptyRejected = false;
    try { NarrowHson.document.fromHson(""); } catch { emptyRejected = true; }
    if (!emptyRejected) throw new Error("empty document source admitted");
    const quotedEmpty = NarrowHson.document.fromHson(String.fromCharCode(34, 34));
    if (typeof quotedEmpty !== "string" || NarrowHson.document.toNode(quotedEmpty).$_content.length !== 1) throw new Error("empty text semantics diverged");
    if (NarrowHson.document\`<main \${undefined}/>\` !== NarrowHson.document\`<main/>\`) throw new Error("document absence diverged");
    let wholeRejected = false;
    try { NarrowHson.document\`\${undefined}\`; } catch { wholeRejected = true; }
    if (!wholeRejected) throw new Error("whole document absence admitted");
    const value = NarrowHson.document.fromHson('<main id="root"/>');
    if (RootHson.document.fromHson(value) !== value) throw new Error("document round trip failed");
  `;
  const child = spawnSync(process.execPath, ["--input-type=module", "--eval", source], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
  assert.equal(child.status, 0, child.stderr || child.stdout);
});

check("construction facades preserve root and subpath identity and immutability", () => {
  const source = `
    import { Hson, hson, hsonTransform, hsonLiveMap as rootMap, hsonLiveTree as rootTree } from "hson-live";
    import { hsonLiveMap as subpathMap } from "hson-live/livemap";
    import { hsonLiveTree as subpathTree } from "hson-live/livetree";
    if (hson.liveMap !== rootMap || rootMap !== subpathMap) throw new Error("LiveMap facade identity diverged");
    if (hson.liveTree !== rootTree || rootTree !== subpathTree) throw new Error("LiveTree facade identity diverged");
    if (!Object.isFrozen(rootMap) || !Object.isFrozen(hson.liveMap)) throw new Error("LiveMap facade is mutable");
    if (!Object.isFrozen(rootTree) || !Object.isFrozen(hson.liveTree)) throw new Error("LiveTree facade is mutable");
    if ("fromTrustedHtml" in hson.liveMap || "fromUntrustedHtml" in hson.liveMap) throw new Error("browser compatibility shape remains");
    const registry = rootMap.fromLibraries({ page: { document: "<main/>", schema: Hson.schema.fromHson(\`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>\`) } });
    if (registry.doc.must("page").mode !== "document" || registry.doc.must("page").root().$_content.length !== 1) throw new Error("named document registry did not close");
    if (subpathMap.fromLibraries !== rootMap.fromLibraries) throw new Error("registry constructor identity diverged");
    let genericEmptyRejected = false;
    try { hson.fromHson("").toNode(); } catch { genericEmptyRejected = true; }
    if (!genericEmptyRejected) throw new Error("generic Transform admitted empty source");
    for (const output of [hson.fromHson("<root/>"), hson.fromJson({ ready: true }), hsonTransform.fromNode({ $_tag: "_hson_elem", $_content: [{ $_tag: "main", $_content: [] }] })]) {
      if ("sanitizeBEWARE" in output) throw new Error("Transform sanitizer compatibility shape remains");
    }
    if (Reflect.set(rootMap, "replacement", null)) throw new Error("LiveMap facade accepted an addition");
    if (Reflect.deleteProperty(rootTree, "fromJson")) throw new Error("LiveTree facade accepted a deletion");
  `;
  const child = spawnSync(process.execPath, ["--input-type=module", "--eval", source], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
  assert.equal(child.status, 0, child.stderr || child.stdout);
});

run_in_fresh_process("native JSON value ingress is shared by root and Transform package facades", `
  import assert from "node:assert/strict";
  import { hson, hsonTransform as rootTransform } from "hson-live";
  import { hsonTransform } from "hson-live/transform";
  assert.equal(rootTransform, hsonTransform);
  assert.equal(hson.transform, hsonTransform);
  assert.equal(hson.fromJsonValue, hsonTransform.fromJsonValue);
  assert.equal(hson.fromJsonValue("42").toJson().value(), "42");
  assert.equal(hsonTransform.fromJsonValue("null").toJson().value(), "null");
  assert.equal(hson.fromJson("42").toJson().value(), 42);
`);

check("SSR root and subpath exports share runtime identity", () => {
  const source = `
    import {
      DocumentSsrError as RootError,
      SsrBootstrapCodecError as RootBootstrapError,
      encode_ssr_bootstrap as rootEncode,
      decode_ssr_bootstrap as rootDecode,
    } from "hson-live";
    import {
      DocumentSsrError as SsrError,
      SsrBootstrapCodecError as SsrBootstrapError,
      encode_ssr_bootstrap as ssrEncode,
      decode_ssr_bootstrap as ssrDecode,
    } from "hson-live/ssr";
    if (RootError !== SsrError || RootBootstrapError !== SsrBootstrapError
      || rootEncode !== ssrEncode || rootDecode !== ssrDecode ) {
      throw new Error("SSR entrypoint identity diverged");
    }
  `;
  const child = spawnSync(process.execPath, ["--input-type=module", "--eval", source], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
  assert.equal(child.status, 0, child.stderr || child.stdout);
});

check("SSR declarations expose only the approved semantic surface", () => {
  const declaration = readFileSync(resolve(repositoryRoot, "dist", "api", "ssr", "index.d.ts"), "utf8");
  for (const approved of [
    "BrowserRealizationHtml",
    "DocumentSsrError",
    "SsrBootstrapKind",
    "EncodedSsrBootstrap",
    "DecodedSsrBootstrap",
    "SsrBootstrapCodecOptions",
    "SsrBootstrapCodecError",
    "encode_ssr_bootstrap",
    "decode_ssr_bootstrap",
  ]) assert.equal(declaration.includes(approved), true, `${approved} must be exported`);
  for (const privateName of [
    "SsrBootstrapEncodingError",
    "BrowserRealizationPlan",
    "BrowserRealizationIncompatibilityError",
    "plan_browser_realization",
    "serialize_browser_realization",
    "set_document_ssr_hook_for_tests",
  ]) assert.equal(declaration.includes(privateName), false, `${privateName} must remain private`);
});

check("stale public terminology is absent from maintained declarations", () => {
  const declarations = [
    "index.d.ts",
    "api/mirror/mirror.document.d.ts",
    "api/mirror/mirror.document.error.d.ts",
    "api/locus/index.d.ts",
    "api/ssr/index.d.ts",
    "api/transform/index.d.ts",
    "types/constructor.types.d.ts",
    "types/locus.core.types.d.ts",
  ].map((path) => readFileSync(resolve(repositoryRoot, "dist", path), "utf8")).join("\n");
  for (const stale of [
    "ProjectedLocusOptions",
    '"projected-data"',
    "OutputConstructor_2",
    "SsrBootstrapEncodingError",
    "DocumentReflectError",
    "DocumentReflectStatus",
    "sanitizeBEWARE",
  ]) assert.equal(declarations.includes(stale), false, `${stale} must be absent`);
  for (const retained of [
    "TransformOutput",
    "SsrBootstrapCodecError",
  ]) assert.equal(declarations.includes(retained), true, `${retained} must be present`);
});

const directHsonDataSources = new Map<string, string>([
  ["root", `
    import { Hson } from "hson-live";
    const value = Hson.data.parse\`<'10' -0 '2' <__proto__ true>>\`;
    if (Hson.data.from(value) !== value) throw new Error("root round trip failed");
  `],
  ["hson", `
    import { Hson } from "hson-live/hson";
    const value = Hson.data.parse\`<'10' -0 '2' <__proto__ true>>\`;
    if (Hson.data.from(value) !== value) throw new Error("Hson round trip failed");
  `],
  ["transform", `
    import { Hson } from "hson-live/hson";
    const value = Hson.data.from({ value: -0, nested: { constructor: true } });
    if (Hson.data.from(value) !== value) throw new Error("Transform round trip failed");
  `],
  ["livemap", `
    import { hsonLiveMap } from "hson-live/livemap";
    import { Hson } from "hson-live/hson";

    const schema = Hson.schema\`<hson:schema:data <object <'value' <number>>>>\`;
    const map = hsonLiveMap.fromLibraries({ state: { json: { value: -0 }, schema } });
    if ("behaviors" in map || map.behaviors !== undefined) throw new Error("LiveMap exposes the retired receiver");
    const value = Hson.data.from(map.data.must("state").snap());
    const roundTrip = hsonLiveMap.fromLibraries({ state: { json: value.materialize(), schema } });
    if (!Object.is(roundTrip.data.must("state").snap(["value"]), -0)) throw new Error("LiveMap round trip failed");
    map.actions.define("probe", (ctx, input) => ctx.map === map ? input : undefined, { args: { schema } });
    const result = await map.actions.trigger("probe", value);
    if (!result.ok || result.result !== value) throw new Error("LiveMap action lost the exact Data carrier");
  `],
  ["livetree", `
    import { hsonLiveTree, LiveTree } from "hson-live/livetree";
    import { Hson } from "hson-live/hson";
    const tree = hsonLiveTree.fromHson("<main <button/>/>");
    const child = new LiveTree(tree.find.must.byTag("button"));
    const value = Hson.data.parse\`<'10' -0 '2' null>\`;
    tree.actions.define("probe", (ctx, input) => ctx.tree === tree && !("event" in ctx) ? input : undefined);
    const result = await child.actions.trigger("probe", value);
    if (tree.actions !== child.actions || !result.ok || result.result !== value) {
      throw new Error("LiveTree action lost its owner or exact Data carrier");
    }
    tree.remove();
  `],
  ["echo", `
    import { hsonLiveMap } from "hson-live/livemap";
    const transport = { operations: { submit: async () => ({ kind: "not-submitted" }) },
      attachment: { observe(listener) { listener({ kind: "available" }); return () => {}; } } };
    const echo = hsonLiveMap.echo.create({ transport });
    echo.connect();
    const call = echo.action("probe", { value: -0, nested: { constructor: true } });
    void call.catch(() => {});
    const value = call.request.payload;
    if (typeof value !== "object" || typeof value?.toHson !== "function") throw new Error("Echo Data carrier unavailable");
    echo.dispose();
  `],
]);

for (const [entrypoint, source] of directHsonDataSources) {
  run_in_fresh_process(`HsonData conversion works from fresh ${entrypoint} entrypoint`, source);
}

for (const order of [
  ["hson-live/livemap", "hson-live"],
  ["hson-live", "hson-live/livemap"],
  ["hson-live/transform", "hson-live/hson", "hson-live"],
  ["hson-live/hson", "hson-live", "hson-live/transform"],
] as const) {
  run_in_fresh_process(`HsonData conversion is stable for ${order.join(" -> ")}`, `
    const modules = [];
    ${order.map((specifier) => `modules.push(await import(${JSON.stringify(specifier)}));`).join("\n")}
    if (modules.some((module) => Object.hasOwn(module, "HsonData"))) throw new Error("retired public constructor returned");
    const { hsonLiveMap } = await import("hson-live/livemap");
    const { Hson } = await import("hson-live/hson");
    const map = hsonLiveMap.fromLibraries({ state: { json: { value: -0 }, schema: Hson.schema\`<hson:schema:data <object <'value' <number>>>>\` } });
    if (!Object.is(map.data.must("state").snap(["value"]), -0)) throw new Error("conversion changed by import order");
  `);
}

for (const order of [
  ["hson-live/hson", "hson-live"],
  ["hson-live", "hson-live/hson"],
] as const) {
  run_in_fresh_process(`HsonDocument identity is stable for ${order.join(" -> ")}`, `
    const modules = [];
    ${order.map((specifier) => `modules.push(await import(${JSON.stringify(specifier)}));`).join("\n")}
    if (modules.some((module) => Object.hasOwn(module, "HsonDocument"))) throw new Error("retired public constructor returned");
    const value = modules[0].Hson.document.fromHson('<main/>');
    if (modules[1].Hson.document.fromHson(value) !== value) throw new Error("round trip changed by import order");
    const child = modules[0].Hson.document\`<button @:next "Next"/>\`;
    const authored = modules[1].Hson.document\`<nav @:navigation \${child} \${undefined}/>\`;
    const { hsonLiveMap } = await import("hson-live/livemap");
    const page = hsonLiveMap.fromLibraries({ page: { document: authored } }).doc.must("page");
    if (!page.q("navigation") || !page.q("next")) throw new Error("authored names lost across entrypoints");
    if (modules.some((module) => Object.hasOwn(module, "HsonAuthored"))) throw new Error("authored type became a wrapper");
  `);
}

check("private ordered projected carriers stay out of root declarations", () => {
  const rootDeclaration = readFileSync(resolve(repositoryRoot, "dist", "index.d.ts"), "utf8");
  for (const privateName of ["OrderedProjectedValue", "OrderedProjectedObject"]) {
    assert.equal(rootDeclaration.includes(privateName), false, `${privateName} must remain private`);
  }
});

check("removed LiveMap pseudo-QUID declarations and runtime modules stay absent", () => {
  const removedSymbols = [
    "LiveMapQuid",
    "LiveMapQuidOwner",
    "LiveMapQuidRef",
    "debug_livemap_quids",
    "drop_livemap_quid",
    "ensure_livemap_quid",
    "get_livemap_owner",
    "get_livemap_quid",
    "reindex_livemap_quid",
    "remint_livemap_quid",
  ];
  const declarationText = [
    resolve(repositoryRoot, "dist", "index.d.ts"),
    resolve(repositoryRoot, "dist", "api", "livemap", "index.d.ts"),
    resolve(repositoryRoot, "dist", "types", "livemap.types.d.ts"),
  ].map((path) => readFileSync(path, "utf8")).join("\n");
  for (const symbol of removedSymbols) {
    assert.equal(
      declarationText.includes(symbol),
      false,
      `built declarations must not expose removed LiveMap pseudo-QUID symbol ${symbol}`,
    );
  }
  assert.equal(existsSync(resolve(repositoryRoot, "dist", "api", "livemap", "livemap.quid.js")), false);
  assert.equal(existsSync(resolve(repositoryRoot, "dist", "api", "livemap", "livemap.quid.d.ts")), false);
});

console.log(JSON.stringify({
  publicEntrypointRuntime: "ok",
  freshProcesses: publicSpecifiers.length + 2,
  entrypoints: publicSpecifiers,
  importOrders: [
    ["hson-live/livetree", "hson-live/mirror"],
    ["hson-live/mirror", "hson-live/livetree"],
  ],
}));
testEvents.terminal("pass");

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import ts from "typescript";
import { create_test_event_emitter } from "./test-events.mjs";


const testEvents = create_test_event_emitter("core.production-dependency-boundary", undefined, import.meta.url);

const repositoryRoot = resolve(import.meta.dirname, "..");
const sourceRoot = resolve(repositoryRoot, "src");
const excludedSourceDirectories = new Set(["_refactor", "_tests", "diagnostics"]);
const sourceExtensions = new Set([".ts", ".mts", ".js", ".mjs"]);
const importSpecifierPattern = /(?:\bfrom\s*|\bimport\s*\(\s*)["']([^"']+)["']/g;
const testOnlySpecifierPattern = /(?:^|\/)(?:_tests|tests?|fixtures?)(?:\/|$)|(?:^|\/)(?:test-exports|transform-test-oracle|test-circuit)(?:\.[cm]?[jt]s)?$/;

function extension(path: string): string {
  const match = /\.[^.\/]+$/.exec(path);
  return match?.[0] ?? "";
}

function production_source_files(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && excludedSourceDirectories.has(entry.name)) continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...production_source_files(path));
    else if (entry.isFile() && sourceExtensions.has(extension(entry.name))) files.push(path);
  }
  return files;
}

const violations: string[] = [];
const files = production_source_files(sourceRoot);
const require = createRequire(new URL("../editors/vscode-hson/package.json", import.meta.url));
type BundleOutput = Readonly<{
  entryPoint?: string;
  imports: readonly Readonly<{ path: string; kind: string; external?: boolean }>[];
  inputs: Readonly<Record<string, Readonly<{ bytesInOutput: number }>>>;
}>;
type BundleResult = Readonly<{
  metafile?: Readonly<{ outputs: Readonly<Record<string, BundleOutput>> }>;
  outputFiles?: readonly Readonly<{ path: string; contents: Uint8Array }>[];
}>;
const esbuild: Readonly<{ buildSync: (options: object) => BundleResult }> = require("esbuild");
for (const file of files) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(importSpecifierPattern)) {
    const specifier = match[1];
    if (specifier !== undefined && testOnlySpecifierPattern.test(specifier)) {
      violations.push(`${relative(repositoryRoot, file)} -> ${specifier}`);
    }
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

check("production runtime modules do not import test-only modules", () => {
  assert.deepEqual(
    violations,
    [],
    `production runtime modules must not import test-only modules:\n${violations.join("\n")}`,
  );
});

check("Collection Mirror production facilities remain absent", () => {
  for (const path of ["api/mirror/mirror.collection.ts", "api/mirror/mirror.collection.error.ts", "types/mirror.types.ts"]) {
    assert.equal(existsSync(resolve(sourceRoot, path)), false, path);
  }
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /CollectionMirror|COLLECTION_MIRROR_|reflect_collection|mirror\.collection|mirror\.types|reflectSourceReadMs|reflectRendererCreateMs|reflectSurvivorUpdateMs|reflectAttachmentMs/, relative(repositoryRoot, file));
  }
});

check("side-effect metadata retains the hosted bootstrap and Schema tooling startup", () => {
  const manifest = JSON.parse(readFileSync(resolve(repositoryRoot, "package.json"), "utf8")) as { sideEffects?: unknown };
  assert.deepEqual(manifest.sideEffects, [
    "./dist/hosted-document.js",
    "./dist/internal/hson-schema/compiler-project-watch.js",
    "./dist/hson-schema.mjs",
  ]);
  for (const path of manifest.sideEffects as string[]) {
    assert.ok(existsSync(resolve(repositoryRoot, path)), `${path} is not an emitted package path`);
  }
  const bootstrap = browser_graph("hosted-bootstrap-import.mjs", 'import "hson-live/hosted-document/bootstrap";');
  assert.ok(bootstrap.inputs.some(input => input.endsWith("/hosted-document.js")), "Hosted bootstrap was discarded");
});

check("endpoint-only Echo has no replica, LiveMap, Mirror, or LiveTree runtime dependency", () => {
  const endpointClient = readFileSync(resolve(sourceRoot, "api", "echo", "echo.client.ts"), "utf8");
  const specifiers = [...endpointClient.matchAll(importSpecifierPattern)]
    .map((match) => match[1])
    // The shared socket discriminator is a constant-only module, not replica machinery.
    .filter((specifier): specifier is string => specifier !== undefined
      && specifier !== "../locus/locus.aggregate.protocol.js");
  for (const forbidden of ["livemap", "locus.protocol", "recovery", "aggregate", "echo.solo", "reflect", "livetree"]) {
    assert.equal(
      specifiers.some((specifier) => specifier.toLowerCase().includes(forbidden)),
      false,
      `endpoint-only Echo must not import ${forbidden} runtime machinery`,
    );
  }
});

function browser_graph(sourcefile: string, contents: string, preserveNames = false): Readonly<{
  inputs: readonly string[];
  allInputs: readonly string[];
  functions: ReadonlySet<string>;
  raw: number;
  gzip: number;
}> {
  const build = esbuild.buildSync({
    absWorkingDir: repositoryRoot,
    stdin: {
      contents,
      resolveDir: repositoryRoot,
      sourcefile,
    },
    bundle: true,
    splitting: true,
    write: false,
    outdir: "dependency-boundary-out",
    format: "esm",
    platform: "browser",
    target: "es2022",
    treeShaking: true,
    minify: !preserveNames,
    legalComments: "none",
    metafile: true,
  });
  const outputs = build.metafile?.outputs;
  assert.ok(outputs !== undefined, `${sourcefile} requires an esbuild metafile`);
  const entry = Object.entries(outputs).find(([, output]) => output.entryPoint?.endsWith(sourcefile));
  assert.ok(entry !== undefined, `${sourcefile} could not locate its entry output`);
  const byAbsolutePath = new Map(Object.keys(outputs).map((path) => [resolve(repositoryRoot, path), path]));
  const initialOutputs = new Set<string>();
  const visit = (path: string): void => {
    if (initialOutputs.has(path)) return;
    initialOutputs.add(path);
    const output = outputs[path];
    if (output === undefined) return;
    for (const imported of output.imports) {
      if (imported.kind === "dynamic-import" || imported.external) continue;
      const target = byAbsolutePath.get(resolve(repositoryRoot, imported.path))
        ?? byAbsolutePath.get(resolve(repositoryRoot, dirname(path), imported.path));
      if (target !== undefined) visit(target);
    }
  };
  visit(entry[0]);
  const initialInputs = new Set<string>();
  for (const outputPath of initialOutputs) {
    const output = outputs[outputPath];
    if (output === undefined) continue;
    for (const [input, contribution] of Object.entries(output.inputs)) {
      if (contribution.bytesInOutput > 0) initialInputs.add(input);
    }
  }
  const allInputs = Object.values(outputs).flatMap((output) => Object.keys(output.inputs));
  assert.deepEqual(allInputs.filter((input) => /api\/(?:locus|livehost)\/node\//i.test(input)), [],
    `${sourcefile} retained Node adapters in an initial or lazy chunk`);
  const initialBytes = Buffer.concat([...initialOutputs].flatMap((outputPath) => {
    const absolute = resolve(repositoryRoot, outputPath);
    const file = build.outputFiles?.find((candidate) => resolve(candidate.path) === absolute);
    return file === undefined ? [] : [file.contents, Buffer.from("\n")];
  }));
  assert.ok(initialBytes.length > 0, `${sourcefile} browser bundle is empty`);
  const functions = new Set<string>();
  if (preserveNames) {
    for (const match of initialBytes.toString("utf8").matchAll(/\bfunction ([\w$]+)\(/g)) {
      if (match[1] !== undefined) functions.add(match[1]);
    }
  }
  return { inputs: [...initialInputs], allInputs: [...new Set(allInputs)], functions,
    raw: initialBytes.length, gzip: gzipSync(initialBytes).length };
}

function assert_deferred_part_processing(graph: ReturnType<typeof browser_graph>): void {
  const implementations = ["validate_part_definition_flags", "transform_part_parameter_strings", "part_receiving_interface"];
  const owners = (paths: readonly string[], name: string): string[] => paths.filter((path) => {
    const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
    return source.statements.some((node) => ts.isFunctionDeclaration(node) && node.body !== undefined && node.name?.text === name);
  });
  const emittedInputs = graph.allInputs.map((input) => resolve(repositoryRoot, input))
    .filter((path) => path.startsWith(resolve(repositoryRoot, "dist") + "/") && path.endsWith(".js"));
  const initialInputs = new Set(graph.inputs.map((input) => resolve(repositoryRoot, input)));
  const retained: string[] = [];
  for (const name of implementations) {
    const sourceOwners = owners(files, name);
    assert.equal(sourceOwners.length, 1, `${name} requires one source implementation owner`);
    const expectedOwner = resolve(repositoryRoot, "dist", relative(sourceRoot, sourceOwners[0]).replace(/\.[cm]?ts$/, ".js"));
    // Check the actual bundle inputs too: stale emission must not invalidate source ownership.
    const emittedOwners = owners(emittedInputs, name);
    assert.deepEqual(emittedOwners, [expectedOwner], `${name} source/emitted implementation ownership differs`);
    // Metafile contributions cover minification/inlining across the complete static closure.
    // Deliberately conservative: even partial retention of an owner is forbidden, whether
    // this particular function was tree-shaken or moved into an eager vocabulary module.
    if (initialInputs.has(expectedOwner)) retained.push(`${name}: ${relative(repositoryRoot, expectedOwner)}`);
  }
  assert.deepEqual(retained, [], `endpoint Echo retained Part processing owners:\n${retained.join("\n")}`);
}

check("native /livemap namespace keeps LiveMap, Echo, and Locus browser graphs separate", () => {
  const prefix = 'import { hsonLiveMap } from "hson-live/livemap/data";';
  const plain = browser_graph("livemap-create-public.mjs", `${prefix} globalThis.map = hsonLiveMap.create();`);
  const libraries = browser_graph("livemap-libraries-public.mjs", `${prefix}
    globalThis.map = hsonLiveMap.create({ state: { json: { value: 1 } } });`);
  const echo = browser_graph("livemap-echo-public.mjs", `import { echo } from "hson-live/livemap";
    const transport = { operations: { async submit() { return { kind: "not-submitted" }; } },
      attachment: { observe() { return () => {}; } } };
    globalThis.echo = echo.create({ transport });`);
  const locus = browser_graph("livemap-locus-public.mjs", `import { locus } from "hson-live/livemap";
    globalThis.locus = locus.create({ state: { json: { value: 1 }, access: "shared" } });`);
  const subsystem = (graph: typeof plain, name: "livemap" | "echo" | "locus"): string[] =>
    graph.inputs.filter((input) => input.includes(`/api/${name}/`));
  const noSibling = (graph: typeof plain, name: "livemap" | "echo" | "locus", label: string): void => {
    assert.deepEqual(subsystem(graph, name), [], `${label} retained ${name} implementation`);
  };
  for (const [graph, label] of [[plain, "LiveMap create"], [libraries, "LiveMap create"]] as const) {
    assert.ok(subsystem(graph, "livemap").length > 8, `${label} construction implementation is missing`);
    noSibling(graph, "echo", label);
    noSibling(graph, "locus", label);
    assert.deepEqual(graph.inputs.filter(input => /livemap[.]document[.](authoring|composition)[.]js$/.test(input)), []);
  }
  assert.ok(subsystem(echo, "echo").length > 0, "Echo endpoint implementation is missing");
  assert_deferred_part_processing(echo);
  assert.deepEqual(echo.inputs.filter((input) =>
    /(?:internal\/css\/inline-css|node_modules\/css-tree\/|attrs-utils\/parse-style|hson-utils\/split-attrs-meta|parsers\/parse-hson\.)/.test(input)), [],
    "endpoint data admission retained document/CSS attribute decoding");
  assert.ok(subsystem(echo, "livemap").length <= 8, "endpoint Echo retained full LiveMap construction");
  assert.ok(subsystem(echo, "locus").length <= 4, "endpoint Echo retained Locus authority/session/persistence");
  assert.deepEqual(subsystem(echo, "locus").filter((input) =>
    /(?:authority|session|persist|registry|projection|stage|action|activity)/i.test(input)), [],
    "endpoint Echo retained a Locus authority/session/persistence family");
  assert.ok(subsystem(locus, "locus").length > 8, "Locus authority implementation is missing");
  noSibling(locus, "echo", "Locus create");
  assert.ok(plain.gzip < 320 * 1024, `plain LiveMap drifted to ${plain.gzip} gzip bytes`);
  assert.ok(libraries.gzip < 320 * 1024, `LiveMap create drifted to ${libraries.gzip} gzip bytes`);
  // Endpoint data admission now retains the shared Hson parser rather than a second codec.
  // Owner-authorized temporary ceiling; dependency ownership is enforced independently above.
  // Continue investigating unexplained growth below this ceiling (see the D4d Echo packaging report).
  assert.ok(echo.gzip < 90_000, `endpoint Echo drifted to ${echo.gzip} gzip bytes`);
  assert.ok(locus.gzip < 360 * 1024, `Locus drifted to ${locus.gzip} gzip bytes`);
  console.log(JSON.stringify({ livemapNamespaceBundles: {
    empty: { raw: plain.raw, gzip: plain.gzip },
    data: { raw: libraries.raw, gzip: libraries.gzip },
    echo: { raw: echo.raw, gzip: echo.gzip },
    locus: { raw: locus.raw, gzip: locus.gzip },
  } }));
});

check("specialist /echo and /locus resolve in browser bundles without Node adapters", () => {
  browser_graph("echo-contract-public.mjs", 'import { EchoSessionError } from "hson-live/echo"; globalThis.error = EchoSessionError;');
  browser_graph("locus-contract-public.mjs", 'import { LocusAuthorityError } from "hson-live/locus"; globalThis.error = LocusAuthorityError;');
  browser_graph("root-livemap-public.mjs", 'import { hsonLiveMap } from "hson-live"; globalThis.map = hsonLiveMap.create();');
});

check("direct local attachment tree-shakes hosted Echo and Locus machinery", () => {
  const build = esbuild.buildSync({
    absWorkingDir: repositoryRoot,
    stdin: {
      contents: `
        import { attach_document } from "./dist/api/livetree/attach-document.js";
        globalThis.__attach_document__ = attach_document;
      `,
      resolveDir: repositoryRoot,
      sourcefile: "local-document-continuation-public.mjs",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
    treeShaking: true,
    minify: true,
    legalComments: "none",
    metafile: true,
  });
  const outputs = build.metafile?.outputs;
  assert.ok(outputs !== undefined, "local continuation proof requires an esbuild metafile");
  const retainedInputs = Object.values(outputs).flatMap((output) => Object.entries(output.inputs))
    .filter(([, contribution]) => contribution.bytesInOutput > 0)
    .map(([input]) => input);
  const prohibited = retainedInputs.filter((input) => /\/api\/(?:locus|livehost)\//.test(input)
    || /\/api\/echo\/(?!echo\.document-authority-registry\.js$)/.test(input));
  assert.deepEqual(
    prohibited,
    [],
    `local continuation retained hosted authority modules:\n${prohibited.join("\n")}`,
  );
  const outputText = build.outputFiles?.map((file) => Buffer.from(file.contents).toString("utf8")).join("\n") ?? "";
  assert.equal(outputText.includes("continue_hosted_document"), false);

  const rootBuild = esbuild.buildSync({
    absWorkingDir: repositoryRoot,
    stdin: {
      contents: `
        import { hsonLiveTree } from "hson-live";
        globalThis.__attach_document__ = hsonLiveTree.attach;
      `,
      resolveDir: repositoryRoot,
      sourcefile: "local-document-continuation-root-public.mjs",
    },
    bundle: true,
    splitting: true,
    write: false,
    outdir: "dependency-boundary-continuation-out",
    format: "esm",
    platform: "browser",
    target: "es2022",
    treeShaking: true,
    minify: true,
    legalComments: "none",
    metafile: true,
  });
  const rootOutputs = rootBuild.metafile?.outputs ?? {};
  const rootEntry = Object.entries(rootOutputs).find(([, output]) => output.entryPoint?.endsWith("local-document-continuation-root-public.mjs"));
  assert.ok(rootEntry !== undefined, "root continuation proof could not locate its entry output");
  const rootInputs = Object.entries(rootEntry[1].inputs)
    .filter(([, contribution]) => contribution.bytesInOutput > 0)
    .map(([input]) => input);
  assert.equal(
    rootInputs.some((input) => input.includes("/api/continuation/continue-hosted-document")),
    false,
    "the root umbrella must tree-shake the unused hosted continuation implementation",
  );
});

check("standalone LiveTree separates local actions, Document activation, and hosted authority", () => {
  // C07 qualifies the responsibilities retained by each supported entrypoint.
  // The frozen public facade includes direct attachment and its native Event activation.
  const localAction = `
    tree.actions.define("run", (_context, input) => input);
    globalThis.actionSub = tree.listen.event("<hson:event on:click {local:run()}>");
  `;
  const facade = browser_graph("livetree-local-actions.mjs", `
    import { hsonLiveTree } from "hson-live/livetree";
    const tree = hsonLiveTree.fromHson("<button/>");
    ${localAction}
  `, true);
  const attach = browser_graph("livetree-attach-capability.mjs", `
    import { attach_document } from "./dist/api/livetree/attach-document.js";
    globalThis.attachDocument = attach_document;
  `, true);
  const constructor = browser_graph("livetree-class-local-actions.mjs", `
    import { LiveTree } from "hson-live/livetree";
    import { hsonTransform } from "hson-live/transform";
    const authored = hsonTransform.fromHson("<button/>").toNode();
    const tree = new LiveTree(authored.$_content[0]);
    ${localAction}
  `, true);
  const parse = browser_graph("livetree-parse-control.mjs", `
    import { hsonTransform } from "hson-live/transform";
    globalThis.parsed = hsonTransform.fromHson("<button/>").toNode();
  `, true);

  const interactionOwners = (graph: typeof facade) => graph.inputs.filter(path =>
    /\/api\/interactions\//.test(path) || /\/internal\/interaction-storage\.js$/.test(path)).sort();
  assert.deepEqual(interactionOwners(facade), interactionOwners(attach),
    "The standalone facade retained interaction code outside direct attachment.");
  for (const graph of [constructor, parse]) {
    assert.deepEqual(interactionOwners(graph), [], "The control retained canonical Document activation.");
    assert.equal(graph.functions.has("activate_document_interactions_internal"), false);
  }
  for (const graph of [facade, constructor]) {
    assert.ok(graph.functions.has("parse_livetree_authored_event"), "LiveTree lost authored local Events.");
  }
  for (const graph of [facade, attach]) {
    for (const capability of ["require_interaction_system_internal", "interaction_descriptor", "activate_document_interactions_internal"]) {
      assert.ok(graph.functions.has(capability), "Direct attachment lost " + capability);
    }
    for (const capability of ["commit_interaction_edit_internal", "register_interaction_draft_internal",
      "add_interaction", "replace_interaction", "remove_interaction"]) {
      assert.equal(graph.functions.has(capability), false, "Direct attachment retained " + capability);
    }
  }
  for (const [name, graph] of Object.entries({ facade, attach, constructor, parse })) {
    const prohibited = graph.allInputs.filter(path => /\/api\/(?:locus|livehost)\//.test(path)
      || /\/api\/echo\/(?!echo\.document-authority-registry\.js$)/.test(path)
      || /\/api\/continuation\/(?:closed\/|continue-hosted-document|hosted-bootstrap)/.test(path));
    assert.deepEqual(prohibited, [], name + " retained hosted authority, transport, or continuation.");
    for (const capability of ["register_echo_document_authority", "create_deferred_echo_document_authority_internal"]) {
      assert.equal(graph.functions.has(capability), false, name + " retained " + capability);
    }
  }
});

check("SSR subpath excludes DOM realization, LiveHost, Echo, and Node adapters", () => {
  const build = esbuild.buildSync({
    absWorkingDir: repositoryRoot,
    stdin: {
      contents: `
        import { encode_ssr_bootstrap } from "hson-live/ssr";
        globalThis.__document_ssr__ = { encode_ssr_bootstrap };
      `,
      resolveDir: repositoryRoot,
      sourcefile: "document-ssr-public.mjs",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    treeShaking: true,
    minify: true,
    legalComments: "none",
    metafile: true,
  });
  const outputs = build.metafile?.outputs;
  assert.ok(outputs !== undefined, "SSR dependency proof requires an esbuild metafile");
  const retainedInputs = Object.values(outputs).flatMap((output) => Object.entries(output.inputs))
    .filter(([, contribution]) => contribution.bytesInOutput > 0)
    .map(([input]) => input);
  const prohibited = retainedInputs.filter((input) =>
    /browser-realization-dom|\/api\/(?:livehost|echo|livetree|reflect)\//i.test(input)
    || /locus\.node|node:http|node:https|node:fs|node:crypto/i.test(input)
  );
  assert.deepEqual(
    prohibited,
    [],
    `SSR public graph retained forbidden implementation modules:\n${prohibited.join("\n")}`,
  );
});

check("Transform subpath excludes browser sanitation and adjacent runtime families", () => {
  const build = esbuild.buildSync({
    absWorkingDir: repositoryRoot,
    stdin: {
      contents: `
        import { hsonTransform } from "hson-live/transform";
        globalThis.__transform_boundary__ = hsonTransform.fromJson({ ready: true }).toHson().serialize();
      `,
      resolveDir: repositoryRoot,
      sourcefile: "transform-worker-public.mjs",
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    treeShaking: true,
    minify: true,
    legalComments: "none",
    metafile: true,
  });
  const outputs = build.metafile?.outputs;
  assert.ok(outputs !== undefined, "Transform dependency proof requires an esbuild metafile");
  const retainedInputs = Object.values(outputs).flatMap((output) => Object.entries(output.inputs))
    .filter(([, contribution]) => contribution.bytesInOutput > 0)
    .map(([input]) => input);
  const prohibited = retainedInputs.filter((input) =>
    /dompurify|parse-external-html|transform\.browser|browser-realization/i.test(input)
    || /\/api\/(?:livetree|reflect|livehost|echo)\//i.test(input)
    || /node:http|node:https|node:fs/i.test(input)
  );
  assert.deepEqual(
    prohibited,
    [],
    `Transform public graph retained forbidden environment modules:\n${prohibited.join("\n")}`,
  );
});

check("removed LiveTree construction engine and graft_body stay absent", () => {
  const productionSource = files.map((path) => readFileSync(path, "utf8")).join("\n");
  assert.equal(
    productionSource.includes("construct_tree") || productionSource.includes("construct-tree"),
    false,
    "the obsolete LiveTree construction engine must not remain reachable in source",
  );
  assert.equal(
    productionSource.includes("graft_body"),
    false,
    "the obsolete graft_body compatibility alias must not remain reachable",
  );
  assert.equal(existsSync(resolve(repositoryRoot, "dist", "api", "livetree", "creation", "construct-tree.js")), false);
  assert.equal(existsSync(resolve(repositoryRoot, "dist", "api", "livetree", "creation", "construct-tree.d.ts")), false);
});

check("removed constructor declarations stay absent", () => {
  const declarations = readFileSync(
    resolve(repositoryRoot, "dist", "types", "constructor.types.d.ts"),
    "utf8",
  );
  for (const symbol of [
    "TreeConstructor_Source",
    "DomQuerySourceConstructor",
    "DomQueryLiveTreeConstructor",
    "LiveTreeConstructor_3",
  ]) {
    assert.equal(
      declarations.includes(symbol),
      false,
      `built declarations must not retain obsolete constructor symbol ${symbol}`,
    );
  }
});

console.log(JSON.stringify({
  productionDependencyBoundary: "ok",
  filesScanned: files.length,
  excludedDiagnosticAndTestRoots: [...excludedSourceDirectories].sort(),
}));
testEvents.terminal("pass");

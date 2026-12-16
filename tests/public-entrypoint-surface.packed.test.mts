import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import ts from "typescript";
import { packedRoot } from "../scripts/pack-validation.mjs";
import { linkPackedDependencies, unpackHson } from "./packed-hson.mjs";
import { create_test_event_emitter } from "./test-events.mjs";


const testEvents = create_test_event_emitter("core.public-entrypoint-surface", undefined, import.meta.url);
const repositoryRoot = resolve(import.meta.dirname, "..");

const ROOT_EXPORTS = `
LibraryFamily LibraryFamilySelector LibraryFamilyNamespaces
LibraryArrayCommands LibraryArrayRead LibraryObjectCommands LibraryObjectRead
LiveMapAdmittedLibraries LiveMapLibraryAdmission
LocusLibrary LocusDataLibrary LocusDataLocation LocusDocumentLibrary LocusDocumentLocation
ReadLibrary ReadDataLibrary ReadDataLocation ReadDocumentLibrary
ANY_DATA ANY_DOCUMENT AsyncLiveTree AsyncLiveTreeAttrs AsyncLiveTreeClasslist AsyncLiveTreeFlags AsyncLiveTreeForm AsyncLiveTreeId AsyncLiveTreeText LocusInteractionDescriptor
AuthorityProjectionSnapshot BinaryDecodeOptions BrowserRealizationHtml DataLiveMapMode DecodedSsrBootstrap DetachedLiveContent DocumentContinuationError
DocumentSsrError Echo EchoActionFn EchoActionPromise EchoActionRequest
EchoActionStatusResult EchoAttachmentEvent EchoEndpointTransport EchoReplicaTransport EchoSubmission EchoHttpTransport EchoHttpTransportOptions EchoWebSocketConstructor EchoWebSocketLike EchoWebSocketTransport EchoWebSocketTransportOptions EchoOptions EchoReplicaOptions EchoSyncError EchoRetryActionFn EchoSession EchoSessionError EchoSessionFailure EchoSessionOptions
EchoSessionResult EchoSessionStatus EncodedSsrBootstrap HostedDocumentContinuation LocusLocalInitializer LocusSessionApi LocusSession LocusSessionCreateOptions LocusSessionNow LocusSessionHtmlNow Hson HsonCanonical
HsonAuthored HsonData HsonDataValue HsonDataInput HsonDocument HsonEventSource HsonFacade HsonNumber HsonQuerySource HsonSchema HsonSchemaData InteractionActionDispatcher
InteractionActivationOptions InteractionDescriptor InteractionFailure InteractionListener InteractionLocalBehavior InteractionLocalBehaviors LiveHost LiveHostActionAuthorizationContext LiveHostActionCatalog LiveHostActionContext LiveHostActionDefinition LiveHostGovernedActionDefinition
LocalBehaviorContext LocalBehaviorDefinitionOptions LocalBehaviorResult
LiveHostApplication LiveHostApplicationContext LiveHostRuntime LiveHostConnection LiveHostConnectionRoute LiveHostCreateInput LiveHostLocusAcquisition LiveHostLocusEvictionResult LiveHostLocusRegistry LiveHostLocusRegistryOptions
LiveHostLocusRegistryResult LiveHostPrincipal LiveHostRequestRoute LiveMap LiveMapDataLibrary LiveMapDataLibraryInput LiveMapDocumentAttributeNotFoundError LiveMapDocumentIdentityProvenanceError
LiveMapDocumentIdentityRegistrationError LiveMapDocumentInstallError LiveMapDocumentLibrary LiveMapDocumentLibraryInput LiveMapDocumentLocation LiveMapDocumentQuadLocation LiveMapDocumentMode LiveMapDocumentMutationError LiveMapDocumentStagingError LiveMapInput
LiveMapLibraryAddOperation LiveMapLibraryDefinition LiveMapDefinitions LiveMapDynamicLibrary LiveMapKnownNames LiveMapLibraryInput LiveMapLibrarySchemaUseOperation LiveMapDocumentPart LiveMapPartCollection LiveMapPartsLibraryInput LiveMapQueryCollectionInput LiveMapStagedWriter LiveMapStagedDataLibrary LiveMapStagedDocumentLibrary LiveTree LiveTreeAttachOptions LiveTreeRealization LiveTreeAlreadyAttachedError LiveTreeAttributeError LiveTreeBatchError LiveTreeDisposedError LiveTreeLifecycleResult LiveTreeLinkedIdentityRequiredError
LiveTreeProtectedRootError LiveTreeQuidReuseError BrowserInteractionDescriptor Locus LocusActionContext LocusActionTerminalOutcome LocusActionName LocusActionPayloads
LocusActivity LocusActivityKind LocusActivitySnapshot LocusActivityState LocusAuthorityError LocusDisconnectedError LocusHttpBinding
LocusDuplicateActionIdError LocusLibraryDefinition LocusDefinitions LocusLocalLibraryDefinition LocusDefinitionOptions LocusResult LocusStage LocusWebSocketLike ReadonlyHsonNode HsonFromSchema JsonFromSchema SsrBootstrapCodecError SsrBootstrapCodecOptions
SsrBootstrapKind TransformBinarySerialize TransformError TransformErrorDetails TransformErrorRelated TransformErrorSource TreeSelector activate_interactions
add_interaction bind_locus_http bind_locus_websocket continue_hosted_document create_livehost_locus_registry decode_ssr_bootstrap enable_interactions
encode_ssr_bootstrap hson hsonCalc hsonLiveMap hsonLiveTree hsonLiveHost
hsonTransform is_transform_error read_transform_error_details remove_interaction replace_interaction
`.trim().split(/\s+/).sort();

const DIAGNOSTICS_EXPORTS = `
begin_livetree_materialization_profile create_live_trace_collector
create_live_trace_console_sink
LiveTraceCollector LiveTraceCollectorOptions
LiveTraceConsoleSinkOptions LiveTraceConsoleWriter LiveTraceDetails LiveTraceDetailValue LiveTraceEvent
LiveTraceSink LiveTraceStatus LiveTraceSubsystem LiveTreeMaterializationProfile
`.trim().split(/\s+/).sort();

const PACKAGE_EXPORTS = `
.
./diagnostics
./diagnostics/transform-test-oracle
./diagnostics/universal-circuit
./echo
./hson
./livehost
./livehost/node
./livemap
./livemap/authoring
./livemap/data
./livetree
./locus
./locus/node
./number
./hosted-document/bootstrap
./ssr
./transform
`.trim().split(/\s+/).sort();

const declarationFiles = [
  "dist/index.d.ts",
  "dist/diagnostics/index.d.ts",
  "dist/hson-authoring.d.ts",
  "dist/api/transform/index.d.ts",
  "dist/number.d.ts",
  "dist/api/livemap/index.d.ts",
  "dist/api/livetree/index.d.ts",
  "dist/api/echo/index.d.ts",
  "dist/api/locus/index.d.ts",
  "dist/api/locus/node/index.d.ts",
  "dist/api/ssr/index.d.ts",
  "dist/api/continuation/hosted-bootstrap.d.ts",
  "dist/api/livehost/index.d.ts",
  "dist/api/livehost/node/index.d.ts",
  "dist/diagnostics/transform-test-oracle.d.ts",
].map((file) => resolve(repositoryRoot, file));
const program = ts.createProgram(declarationFiles, {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  skipLibCheck: false,
});
const checker = program.getTypeChecker();

function declaration_exports(relativeFile: string): string[] {
  const source = program.getSourceFile(resolve(repositoryRoot, relativeFile));
  assert.ok(source !== undefined, `missing declaration ${relativeFile}`);
  const symbol = checker.getSymbolAtLocation(source);
  assert.ok(symbol !== undefined, `missing declaration module symbol ${relativeFile}`);
  return checker.getExportsOfModule(symbol).map((item) => item.getName()).sort();
}

function check(name: string, run: () => void | Promise<void>): Promise<void> {
  testEvents.case_begin(name, name);
  return Promise.resolve().then(run).then(
    () => testEvents.case_end(name, "pass"),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : "Check failed.";
      testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
      testEvents.case_end(name, "fail");
      testEvents.terminal("fail");
      throw error;
    },
  );
}

await check("Installed LiveMap declarations type-check in bare, DOM, and Worker consumers", () => {
  const temporary = realpathSync(mkdtempSync(join(tmpdir(), "livemap-portable-behavior-")));
  try {
    const archiveName = "hson-live.tgz";
    const dependency = "file:./" + archiveName;
    const archive = readFileSync(packedRoot);
    copyFileSync(packedRoot, join(temporary, archiveName));

    type LockedPackage = {
      readonly [key: string]: unknown;
      readonly version?: string;
      readonly dev?: boolean;
      readonly optional?: boolean;
      readonly os?: readonly string[];
      readonly cpu?: readonly string[];
    };
    const { packages: locked }: { packages: Record<string, LockedPackage> } =
      JSON.parse(readFileSync(join(repositoryRoot, "package-lock.json"), "utf8"));
    const consumer = { name: "livemap-portable-consumer", private: true, type: "module",
      dependencies: { "hson-live": dependency } };
    const packageMetadata = JSON.parse(readFileSync(join(repositoryRoot, "package.json"), "utf8"));
    const packages: Record<string, LockedPackage> = {
      "": consumer,
      "node_modules/hson-live": {
        version: packageMetadata.version, resolved: dependency,
        integrity: "sha512-" + createHash("sha512").update(archive).digest("base64"),
        dependencies: packageMetadata.dependencies, peerDependencies: packageMetadata.peerDependencies, bin: packageMetadata.bin,
      },
    };
    for (const [name, metadata] of Object.entries(locked)) {
      if (name && (!metadata.dev || name === "node_modules/typescript")) {
        const { dev, ...entry } = metadata;
        packages[name] = entry;
      }
    }
    writeFileSync(join(temporary, "package.json"), JSON.stringify(consumer));
    writeFileSync(join(temporary, "package-lock.json"), JSON.stringify({
      name: consumer.name, lockfileVersion: 3, packages,
    }));

    const npm = process.env.npm_execpath;
    const install = spawnSync(npm ? process.execPath : "npm", [
      ...(npm ? [npm] : []), "ci", "--ignore-scripts", "--no-audit", "--no-fund", "--logs-max=0", "--install-strategy=nested",
    ], {
      cwd: temporary, encoding: "utf8", timeout: 120_000,
      shell: !npm && process.platform === "win32",
      env: {
        ...process.env, NODE_OPTIONS: undefined, NODE_PATH: undefined, npm_config_local_prefix: undefined,
        npm_config_userconfig: join(temporary, "user.npmrc"), npm_config_globalconfig: join(temporary, "global.npmrc"),
      },
    });
    if (install.error !== undefined) throw install.error;
    assert.equal(install.status, 0, install.stderr);
    const installed = join(temporary, "node_modules/hson-live");
    for (const [name, metadata] of Object.entries(packages)) {
      if (name === "") continue;
      if (metadata.optional && (metadata.os && !metadata.os.includes(process.platform)
        || metadata.cpu && !metadata.cpu.includes(process.arch))) continue;
      const packageRoot = join(temporary, name);
      assert.ok(lstatSync(packageRoot).isDirectory(), name + " was not independently installed");
      assert.equal(realpathSync(packageRoot), packageRoot);
      assert.equal(JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8")).version, metadata.version, name);
    }
    for (const file of ["dist/api/livemap/index.d.ts", "dist/api/echo/echo.http.d.ts", "dist/internal/ordinary-hosted-locus.d.ts"]) {
      assert.ok(readFileSync(join(installed, file)).equals(readFileSync(join(repositoryRoot, file))),
        file + " differs between the reviewed build and the installed archive");
    }
    const requireInstalled = createRequire(join(temporary, "package.json"));
    const installedTs: typeof ts = requireInstalled("typescript");
    assert.ok(requireInstalled.resolve("typescript").startsWith(join(temporary, "node_modules/typescript") + sep));
    assert.equal(installedTs.version, locked["node_modules/typescript"]?.version);

    const publicEntry = join(installed, "dist/api/livemap/index.d.ts");
    const bare = ["lib.es2022.d.ts", "lib.esnext.disposable.d.ts"];
    const compile = (label: string, body: string, platform?: "lib.dom.d.ts" | "lib.webworker.d.ts") => {
      const entry = join(temporary, label + ".mts");
      writeFileSync(entry, body);
      const consumerProgram = installedTs.createProgram([entry], {
        target: installedTs.ScriptTarget.ES2022, module: installedTs.ModuleKind.NodeNext,
        lib: platform === undefined ? bare : [...bare, platform],
        types: [], strict: true, skipLibCheck: false, noEmit: true,
      });
      assert.ok(consumerProgram.getSourceFile(publicEntry), label + " did not resolve the installed entrypoint");
      const sourceFiles = consumerProgram.getSourceFiles().map(file => file.fileName.split(sep).join("/"));
      assert.equal(sourceFiles.some(file => /\/lib\.dom(?:\.|$)/.test(file)), platform === "lib.dom.d.ts");
      assert.equal(sourceFiles.some(file => /\/lib\.webworker(?:\.|$)/.test(file)), platform === "lib.webworker.d.ts");
      assert.equal(sourceFiles.some(file => file.includes("/node_modules/@types/")), false);
      const diagnostics = installedTs.getPreEmitDiagnostics(consumerProgram);
      assert.equal(diagnostics.length, 0, installedTs.formatDiagnostics(diagnostics, {
        getCanonicalFileName: path => path, getCurrentDirectory: () => temporary, getNewLine: () => "\n",
      }));
    };

    compile("minimal", 'import { hsonLiveMap } from "hson-live/livemap"; export const map = hsonLiveMap.create();');
    compile("bare", `
      import { hsonLiveMap, type LiveMap, type LocalBehaviorResult } from "hson-live/livemap";
      type PlatformGlobals = Extract<keyof typeof globalThis, "Event" | "AbortSignal" | "fetch">;
      const hasPlatformGlobals: PlatformGlobals extends never ? false : true = false;
      const map = hsonLiveMap.create();
      // @ts-expect-error The pre-release behaviors receiver was removed.
      map.behaviors;
      map.actions.define("compute", (ctx, args) => {
        ctx.map satisfies LiveMap;
        // @ts-expect-error No platform Event declaration is in scope.
        ctx.event?.preventDefault();
        // @ts-expect-error The LiveTree entrypoint is outside this declaration boundary.
        ctx.subject?.dom.el();
        return args;
      });
      map.actions.trigger("compute", { value: -0 }) satisfies Promise<LocalBehaviorResult>;
      const page = hsonLiveMap.create({ page: { document: "<main/>" } }).doc.must("page");
      const listener = page.at([1, 0]).asElement()!.listen;
      listener.local.onClick("compute", null) satisfies string;
      listener.onClick(event => {
        // @ts-expect-error No platform MouseEvent declaration is in scope.
        event.preventDefault();
      }).off();
    `);
    const withFetch = `
      import { hsonLiveMap } from "hson-live/livemap";
      import { type EchoHttpTransportOptions } from "hson-live/echo";
      const native: NonNullable<EchoHttpTransportOptions["fetch"]> = fetch;
      const sameSignature: typeof fetch = native;
      const options: EchoHttpTransportOptions = {
        endpoint: "/session",
        credentials: "same-origin",
        fetch: (input, init) => sameSignature(input, init),
      };
      const signal: AbortSignal = new AbortController().signal;
      void sameSignature(new Request("/session", { signal }));
      hsonLiveMap.echo.transport.http(options).dispose();
    `;
    compile("dom", withFetch + "const host: Document = document;", "lib.dom.d.ts");
    compile("worker", withFetch + "const host: WorkerGlobalScope = self;", "lib.webworker.d.ts");
  } finally { rmSync(temporary, { recursive: true, force: true }); }
});

await check("internal CSS identity declarations emit and consume without private re-export leaks", () => {
  const temporary = mkdtempSync(join(tmpdir(), "hson-css-identity-declarations-"));
  const diagnosticsText = (diagnostics: readonly ts.Diagnostic[]) => ts.formatDiagnostics(diagnostics, {
    getCanonicalFileName: path => path, getCurrentDirectory: () => repositoryRoot, getNewLine: () => "\n",
  });
  try {
    const config = ts.readConfigFile(join(repositoryRoot, "tsconfig.json"), ts.sys.readFile);
    assert.equal(config.error, undefined);
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, repositoryRoot);
    assert.deepEqual(parsed.errors, []); assert.equal(parsed.options.stripInternal, true);
    assert.equal(parsed.options.skipLibCheck, false);
    const modules = ["api/livemap/livemap.document.quad", "internal/document-quad-name", "internal/css/css-identity-translation"];
    const producer = ts.createProgram(modules.map(module => join(repositoryRoot, "src", `${module}.ts`)), {
      ...parsed.options, noEmit: false, emitDeclarationOnly: true, declarationMap: false, sourceMap: false,
      outDir: temporary, incremental: false,
    });
    const diagnostics = ts.getPreEmitDiagnostics(producer);
    assert.equal(diagnostics.length, 0, diagnosticsText(diagnostics));
    const emitted = producer.emit();
    assert.equal(emitted.emitSkipped, false); assert.equal(emitted.diagnostics.length, 0, diagnosticsText(emitted.diagnostics));
    const consumerPath = join(temporary, "consumer.mts");
    writeFileSync(consumerPath, modules.map((module, index) => `import * as module${index} from "./${module}.js";\nexport type Module${index} = typeof module${index};\n`).join(""));
    const consumer = ts.createProgram([consumerPath], {
      ...parsed.options, rootDir: temporary, outDir: temporary, noEmit: true, types: [],
    });
    const consumerDiagnostics = ts.getPreEmitDiagnostics(consumer);
    assert.equal(consumerDiagnostics.length, 0, diagnosticsText(consumerDiagnostics));
    for (const module of modules) {
      const declaration = readFileSync(join(temporary, `${module}.d.ts`), "utf8");
      assert.doesNotMatch(declaration, /\bis_document_quad_name\b|\btranslate_document_css_identities\b/);
    }
  } finally { rmSync(temporary, { recursive: true, force: true }); }
});

await check("Parts declarations enforce inferred key absence in public and Worker consumers in both optional modes", () => {
  const temporary = mkdtempSync(join(tmpdir(), "hson-parts-declarations-"));
  const diagnosticsText = (diagnostics: readonly ts.Diagnostic[]) => ts.formatDiagnostics(diagnostics, {
    getCanonicalFileName: path => path, getCurrentDirectory: () => repositoryRoot, getNewLine: () => "\n",
  });
  try {
    // Derive current declarations without rebuilding or replacing the installed distribution.
    const config = ts.readConfigFile(join(repositoryRoot, "tsconfig.json"), ts.sys.readFile);
    assert.equal(config.error, undefined);
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, repositoryRoot);
    const output = join(temporary, "dist");
    const producer = ts.createProgram(parsed.fileNames, { ...parsed.options,
      noEmit: false, emitDeclarationOnly: true, declarationMap: false, sourceMap: false, outDir: output,
    });
    const diagnostics = ts.getPreEmitDiagnostics(producer);
    assert.equal(diagnostics.length, 0, diagnosticsText(diagnostics));
    const emitted = producer.emit();
    assert.equal(emitted.emitSkipped, false); assert.equal(emitted.diagnostics.length, 0, diagnosticsText(emitted.diagnostics));
    // TypeScript does not emit authored declarations. Keep the typed contracts for their paired JavaScript modules.
    const sourceRoot = join(repositoryRoot, "src");
    for (const declaration of parsed.fileNames.filter(file => file.startsWith(sourceRoot + sep) && file.endsWith(".d.ts"))) {
      const target = join(output, relative(sourceRoot, declaration));
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(declaration, target);
    }
    symlinkSync(join(repositoryRoot, "node_modules"), join(temporary, "node_modules"), "dir");
    const manifest = JSON.parse(readFileSync(join(repositoryRoot, "package.json"), "utf8")) as {
      exports: Record<string, { types: string }>;
    };
    const paths = Object.fromEntries(Object.entries(manifest.exports).map(([name, entry]) =>
      [name === "." ? "hson-live" : `hson-live${name.slice(1)}`, [join(temporary, entry.types)]]));
    const consume = (family: "public" | "worker", exactOptionalPropertyTypes: boolean) => {
      const directory = join(repositoryRoot, "tests/entrypoints", family);
      const config = ts.readConfigFile(join(directory, "tsconfig.json"), ts.sys.readFile);
      assert.equal(config.error, undefined);
      const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, directory);
      const consumer = ts.createProgram(parsed.fileNames, { ...parsed.options,
        baseUrl: repositoryRoot, paths, exactOptionalPropertyTypes,
      });
      return ts.getPreEmitDiagnostics(consumer);
    };
    for (const family of ["public", "worker"] as const) for (const exact of [false, true]) {
      const diagnostics = consume(family, exact);
      assert.equal(diagnostics.length, 0, `${family}, exactOptionalPropertyTypes=${exact}\n${diagnosticsText(diagnostics)}`);
    }
    // Challenge the negative expectations against removal of the shared key-presence guard.
    const typesPath = join(output, "types/livemap.types.d.ts"), original = readFileSync(typesPath, "utf8");
    const source = ts.createSourceFile(typesPath, original, ts.ScriptTarget.Latest, true);
    const guard = source.statements.find(statement => ts.isTypeAliasDeclaration(statement) && statement.name.text === "LiveMapPartSchemaCheck");
    assert.ok(guard !== undefined);
    const weakened = original.slice(0, guard.getStart(source)) + "type LiveMapPartSchemaCheck<TInput> = unknown;" + original.slice(guard.end);
    writeFileSync(typesPath, weakened);
    for (const family of ["public", "worker"] as const) {
      const diagnostics = consume(family, false);
      const unused = diagnostics.filter(item => item.code === 2578 && item.file?.fileName.endsWith("parts-collection.ts"));
      assert.ok(unused.length >= 20, `${family}: removing the guard must invalidate admission and write negatives\n${diagnosticsText(diagnostics)}`);
      assert.equal(diagnostics.length, unused.length, diagnosticsText(diagnostics));
    }
  } finally { rmSync(temporary, { recursive: true, force: true }); }
});

await check("root declaration exports match the reviewed allowlist", () => {
  assert.deepEqual(declaration_exports("dist/index.d.ts"), ROOT_EXPORTS);
});

await check("diagnostics declaration exports match the reviewed allowlist", () => {
  assert.deepEqual(declaration_exports("dist/diagnostics/index.d.ts"), DIAGNOSTICS_EXPORTS);
});

await check("hosted browser bootstrap exposes no application API", () => {
  assert.deepEqual(declaration_exports("dist/api/continuation/hosted-bootstrap.d.ts"), []);
});

await check("package exports match the reviewed allowlist", () => {
  const manifest = JSON.parse(readFileSync(resolve(repositoryRoot, "package.json"), "utf8")) as {
    exports: Readonly<Record<string, unknown>>;
  };
  assert.deepEqual(Object.keys(manifest.exports).sort(), PACKAGE_EXPORTS);
});

await check("LiveTree declarations expose styling capabilities without runtime machinery", () => {
  const cssManager = readFileSync(resolve(repositoryRoot, "dist/api/livetree/managers/css-manager.d.ts"), "utf8");
  const cssHandles = readFileSync(resolve(repositoryRoot, "dist/types/css.types.d.ts"), "utf8");
  const keyframes = readFileSync(resolve(repositoryRoot, "dist/types/keyframes.types.d.ts"), "utf8");
  const properties = readFileSync(resolve(repositoryRoot, "dist/types/at-property.types.d.ts"), "utf8");
  const content = readFileSync(resolve(repositoryRoot, "dist/api/livetree/managers/content-manager.d.ts"), "utf8");
  const livetree = readFileSync(resolve(repositoryRoot, "dist/api/livetree/index.d.ts"), "utf8");

  assert.equal(cssManager.includes("class CssManager"), false, "retired public manager remains declared");
  for (const retained of ["global: CssGlobalHandle", "snapshot: () => string"]) {
    assert.equal(cssHandles.includes(retained), true, `${retained} missing from tree CSS`);
  }
  assert.equal(cssHandles.includes("devSnapshot"), false, "tree CSS diagnostics leaked through CssTreeHandle");
  for (const hidden of ["setOwned", "releaseOwner", "listOwned", "renderOne", "renderAll", "KeyframesOwner", "KeyframesSource"]) {
    assert.equal(keyframes.includes(hidden), false, `${hidden} leaked through keyframes declarations`);
  }
  for (const hidden of ["renderOne", "renderAll", "PropertyRegistry"]) {
    assert.equal(properties.includes(hidden), false, `${hidden} leaked through property declarations`);
  }
  assert.equal(content.includes("export interface ContentManager"), true);
  assert.equal(content.includes("constructor("), false, "tree.content exposes an independent constructor");
  assert.equal(livetree.includes("export { ContentManager"), false, "ContentManager leaked as a runtime value");
  assert.equal(livetree.includes("export type { ContentManager"), true, "tree.content capability type is missing");
  assert.equal(livetree.includes("CssRuntimeManager"), false, "runtime CSS implementation leaked from owning subpath");
  assert.equal(livetree.includes("CssManager"), false, "retired CSS manager leaked from owning subpath");
});

const ownerProofs = Object.freeze({
  "dist/index.d.ts": ["ReadonlyHsonNode"],
  "dist/hson-authoring.d.ts": ["HsonAuthored", "HsonDocument", "HsonNode", "ReadonlyHsonNode", "HsonAttrs", "HsonMeta", "NodeContent", "JsonValue", "Primitive"],
  "dist/api/livetree/index.d.ts": ["CssMap", "ReadonlyHsonNode", "make_tree_selector", "LiveTreeAttributeErrorCode", "LIVETREE_DISPOSED_ERROR_CODE",
    "LiveTreeActionContext", "LiveTreeActionHandler", "LiveTreeActions", "LocalActionResult"],
  "dist/api/livemap/index.d.ts": ["CssMap", "LiveMapGraphCommit", "LiveMapRegistryCommitObserverApi", "LiveMapSnapshot", "snap_live_path"],
  "dist/api/echo/index.d.ts": ["EchoSync", "EchoSyncStatus", "EchoSyncFailure"],
  "dist/api/locus/index.d.ts": ["LocusDefinitionOptions"],
  "dist/api/locus/node/index.d.ts": ["bind_node_locus_websocket", "NodeLocusWebSocketOptions"],
  "dist/api/ssr/index.d.ts": ["BrowserRealizationHtml", "DocumentSsrError"],
  "dist/api/livehost/index.d.ts": ["create_livehost_locus_registry", "LiveHost", "LiveHostRuntime", "hsonLiveHost"],
  "dist/api/livehost/node/index.d.ts": ["start_node_application_host", "NodeApplicationHostOptions"],
  "dist/diagnostics/index.d.ts": ["begin_livetree_materialization_profile", "create_live_trace_collector", "create_live_trace_console_sink"],
});

await check("specialist contracts remain available from owning entrypoints", () => {
  const root = new Set(ROOT_EXPORTS);
  for (const [file, expected] of Object.entries(ownerProofs)) {
    const actual = new Set(declaration_exports(file));
    for (const name of expected) {
      assert.equal(actual.has(name), true, `${name} must remain exported by ${file}`);
      if (!["ReadonlyHsonNode", "HsonAuthored", "HsonDocument", "BrowserRealizationHtml", "DocumentSsrError", "create_livehost_locus_registry", "LiveHost", "LiveHostRuntime", "hsonLiveHost", "LocusDefinitionOptions"].includes(name)) {
        assert.equal(root.has(name), false, `${name} must not leak back into the root`);
      }
    }
  }
});

await check("retired journal declarations are absent from the public surface", () => {
  for (const file of ["dist/index.d.ts", "dist/api/locus/index.d.ts"]) {
    const exports = declaration_exports(file);
    for (const journalExport of ["LocusResumeOptions", "LocusPersistenceAdapter", "LocusPersistenceError",
      "LocusPersistenceErrorCode", "LocusPersistenceAppendUncertainError"]) {
      assert.equal(exports.includes(journalExport), false, file + ": " + journalExport);
    }
  }
});

await check("Echo exposes readiness and failure without a historical synchronization strategy", () => {
  const exports = declaration_exports("dist/api/echo/index.d.ts");
  assert.equal(exports.includes("EchoSyncStrategy"), false);
});

await check("retired local Action message types are absent from public declarations", () => {
  for (const file of ["dist/index.d.ts", "dist/api/livetree/index.d.ts", "dist/api/livemap/index.d.ts"]) {
    const exports = declaration_exports(file);
    assert.equal(exports.includes("LocalActionMessage"), false, file);
    assert.equal(exports.includes("LocalBehaviorMessage"), false, file);
  }
});

await check("Mirror is absent from production declarations and diagnostics", () => {
  for (const file of declarationFiles) {
    const exports = declaration_exports(file);
    assert.deepEqual(exports.filter(name => /^(?:Mirror|DocumentMirror.*|DOCUMENT_MIRROR_.*|hsonMirror|reflect_document|reflect_collection|continue_document)$/.test(name)), [], file);
  }
  assert.equal(existsSync(resolve(repositoryRoot, "dist/api/mirror")), false);
  const profile = readFileSync(resolve(repositoryRoot, "dist/api/livetree/debug/materialization-profile.d.ts"), "utf8");
  assert.doesNotMatch(profile, /reflectSourceReadMs|reflectRendererCreateMs|reflectSurvivorUpdateMs|reflectAttachmentMs/);
});

await check("retired entrypoints fail package resolution", () => {
  for (const specifier of ["hson-live/reflect", "hson-live/mirror", "hson-live/types", "hson-live/diagnostics/test-exports",
    "hson-live/scout", "hson-live/scout/auto"]) {
    const child = spawnSync(process.execPath, ["--input-type=module", "--eval", `await import(${JSON.stringify(specifier)})`], {
      cwd: repositoryRoot,
      encoding: "utf8",
    });
    assert.notEqual(child.status, 0, `${specifier} unexpectedly resolved`);
    assert.match(child.stderr, /ERR_PACKAGE_PATH_NOT_EXPORTED/);
  }
  assert.equal(existsSync(resolve(repositoryRoot, "dist/types/index.d.ts")), false);
  assert.equal(existsSync(resolve(repositoryRoot, "dist/_tests/test-exports.d.ts")), false);
});

await check("packed consumer resolves only curated package entrypoints", () => {
  const consumerRoot = mkdtempSync(join(tmpdir(), "public-entrypoint-consumer-"));
  try {
    const packageRoot = unpackHson(consumerRoot);
    linkPackedDependencies(repositoryRoot, packageRoot);
    assert.ok(readFileSync(join(packageRoot, "dist/hosted-document.js"), "utf8") === readFileSync(resolve(repositoryRoot, "dist/hosted-document.js"), "utf8"), "Packed hosted module differs from published output");
    writeFileSync(join(consumerRoot, "package.json"), JSON.stringify({ private: true, type: "module" }));

    const accepted = spawnSync(process.execPath, ["--input-type=module", "--eval", `
      const entrypoints = ${JSON.stringify(PACKAGE_EXPORTS.map((entrypoint) => entrypoint === "." ? "hson-live" : `hson-live/${entrypoint.slice(2)}`))};
      for (const entrypoint of entrypoints) {
        if (!import.meta.resolve(entrypoint).startsWith(new URL("./node_modules/hson-live/", import.meta.url).href)) {
          throw new Error("package resolved outside the consumer: " + entrypoint);
        }
        await import(entrypoint);
      }
      const { default: assert } = await import("node:assert/strict");
      const { hsonTransform, hsonLiveMap } = await import("hson-live");
      const inline = [
        ['<p style=""/>', true],
        ['<p style=<>/>', false],
        ['<p style=' + JSON.stringify(' color:red; color:blue; --content:"A & B" ') + '/>', true],
        ['<p style=<backgroundColor "red" width <value -0 unit "px"> empty "">/>', false],
      ];
      function styleOf(transform) {
        const node = transform.toNode().$_content[0];
        return (node.$_tag === "_hson_elem" ? node.$_content[0] : node).$_attrs.style;
      }
      for (const [source, opaque] of inline) {
        const transform = hsonTransform.fromHson(source);
        const style = styleOf(transform);
        assert.equal(typeof style === "string", opaque);
        assert.deepEqual(styleOf(hsonTransform.fromHson(transform.toHson().serialize())), style);
        assert.deepEqual(styleOf(hsonTransform.fromBinary(transform.toBinary().serialize())), style);
        const htmlStyle = styleOf(hsonTransform.fromTrustedHtml(transform.toHtml().serialize()));
        assert.equal(typeof htmlStyle, "string");
        if (opaque) assert.equal(htmlStyle, style);
      }
      const structured = hsonTransform.fromHson('<p style=<color "red" width <value 2 unit "px">>/>');
      assert.equal(styleOf(hsonTransform.fromTrustedHtml(structured.toHtml().serialize())), "color: red; width: 2px");
      const page = hsonLiveMap.create({ page: { document: "<nav/>" } }).doc.must("page");
      page.css.sel("nav").setProp("background-color", "red");
      page.css.sel("nav").set.backgroundColor("blue");
      assert.ok(page.css.snapshot().includes("nav{background-color:blue;}"));
      const { locus } = await import("hson-live/livemap");
      if (typeof locus.create !== "function" || "resume" in locus || "checkpoint" in locus) {
        throw new Error("Packed Locus namespace has the wrong construction operations");
      }
    `], { cwd: consumerRoot, encoding: "utf8" });
    assert.equal(accepted.status, 0, accepted.stderr);

    // Bundle the installed tarball, so the proof exercises published exports
    // and side-effect metadata rather than a source-relative import.
    for (const [name, call] of [
      ["empty", "hsonLiveMap.create()"],
      ["data", "hsonLiveMap.create({ state: { json: { value: 1 } } }).admit({ next: { json: 2 } })"],
      ["echo", "echo.create({ transport: { operations: { async submit() { return { kind: 'not-submitted' }; } }, attachment: { observe() { return () => {}; } } } })"],
      ["locus", "locus.create({ state: { json: { value: 1 }, access: 'shared' } })"],
    ] as const) {
      const fixture = join(consumerRoot, `${name}.mjs`);
      const imports = name === "echo" || name === "locus" ? `{ ${name} } from "hson-live/livemap"`
        : '{ hsonLiveMap } from "hson-live/livemap/data"';
      writeFileSync(fixture, `import ${imports}; globalThis.result = ${call};`);
      const bundle = spawnSync(resolve(repositoryRoot, "node_modules/.bin/esbuild"), [
        fixture, "--bundle", "--splitting", "--format=esm", "--platform=browser", "--minify",
        `--outdir=${join(consumerRoot, `${name}-out`)}`, `--metafile=${join(consumerRoot, `${name}-meta.json`)}`,
      ], { cwd: consumerRoot, encoding: "utf8" });
      assert.equal(bundle.status, 0, bundle.stderr);
      const metadata = JSON.parse(readFileSync(join(consumerRoot, `${name}-meta.json`), "utf8")) as {
        outputs: Record<string, { entryPoint?: string; imports: { path: string; kind: string }[]; inputs: Record<string, { bytesInOutput: number }> }>;
      };
      const entry = Object.entries(metadata.outputs).find(([, output]) => output.entryPoint?.endsWith(`${name}.mjs`));
      assert.ok(entry !== undefined, `${name} packed consumer entry output is missing`);
      const staticOutputs = new Set<string>();
      const visit = (path: string): void => {
        if (staticOutputs.has(path)) return;
        staticOutputs.add(path);
        for (const imported of metadata.outputs[path]?.imports ?? []) {
          if (imported.kind !== "dynamic-import" && metadata.outputs[imported.path] !== undefined) visit(imported.path);
        }
      };
      visit(entry[0]);
      const inputs = [...staticOutputs].flatMap((path) => Object.entries(metadata.outputs[path]?.inputs ?? {}))
        .filter(([, contribution]) => contribution.bytesInOutput > 0).map(([input]) => input);
      const subsystem = (part: "livemap" | "echo" | "locus") => inputs.filter((input) => input.includes(`/api/${part}/`));
      if (name === "empty" || name === "data") {
        assert.ok(subsystem("livemap").length > 8, `${name} packed consumer omitted LiveMap construction`);
        assert.deepEqual(subsystem("echo"), [], `${name} packed consumer retained Echo`);
        assert.deepEqual(subsystem("locus"), [], `${name} packed consumer retained Locus`);
        assert.deepEqual(inputs.filter(input => /livemap[.]document[.](authoring|composition)[.]js$/.test(input)), [],
          `${name} packed consumer retained Document realization from source`);
      } else if (name === "echo") {
        assert.ok(subsystem("echo").length > 0, "packed Echo endpoint is missing");
        assert.ok(subsystem("livemap").length <= 8, "packed Echo retained full LiveMap construction");
        assert.ok(subsystem("locus").length <= 4, "packed Echo retained Locus authority/session/persistence");
        assert.deepEqual(subsystem("locus").filter((input) =>
          /(?:authority|session|persist|registry|projection|stage|action|activity)/i.test(input)), [],
          "packed Echo retained a Locus authority/session/persistence family");
      } else {
        assert.ok(subsystem("locus").length > 8, "packed Locus authority is missing");
        // The authority uses the closed recovery protocol helpers shared with Echo.
        const echoClientInputs = subsystem("echo").filter(input => !input.endsWith("/api/echo/closed/closed-recovery.js"));
        assert.deepEqual(echoClientInputs, [], "packed Locus retained Echo client/transports");
      }
      const allInputs = Object.values(metadata.outputs).flatMap((output) => Object.keys(output.inputs));
      assert.deepEqual(allInputs.filter((input) => /api\/(?:locus|livehost)\/node\//i.test(input)), [],
        `${name} packed browser graph retained Node adapters`);
    }

    for (const specifier of ["hson-live/reflect", "hson-live/mirror", "hson-live/types", "hson-live/diagnostics/test-exports"]) {
      const rejected = spawnSync(process.execPath, ["--input-type=module", "--eval", `await import(${JSON.stringify(specifier)})`], {
        cwd: consumerRoot,
        encoding: "utf8",
      });
      assert.notEqual(rejected.status, 0, `${specifier} unexpectedly resolved from packed consumer`);
      assert.match(rejected.stderr, /ERR_PACKAGE_PATH_NOT_EXPORTED/);
    }
  } finally {
    rmSync(consumerRoot, { recursive: true, force: true });
  }
});

await check("all retained overlapping runtime values preserve strict identity", async () => {
  const root = await import("hson-live");
  const owners = {
    hson: await import("hson-live/hson"),
    transform: await import("hson-live/transform"),
    number: await import("hson-live/number"),
    livetree: await import("hson-live/livetree"),
    livemap: await import("hson-live/livemap"),
    echo: await import("hson-live/echo"),
    locus: await import("hson-live/locus"),
    ssr: await import("hson-live/ssr"),
    livehost: await import("hson-live/livehost"),
  } as const;
  const overlap = {
    hson: ["ANY_DATA", "ANY_DOCUMENT", "Hson", "TransformError", "is_transform_error", "read_transform_error_details"],
    transform: ["hsonTransform", "TransformError", "is_transform_error", "read_transform_error_details"],
    number: ["hsonCalc"],
    livetree: ["hsonLiveTree", "LiveTree", "TreeSelector", "LiveTreeAlreadyAttachedError", "LiveTreeAttributeError", "LiveTreeBatchError", "LiveTreeDisposedError", "LiveTreeProtectedRootError", "LiveTreeQuidReuseError", "LiveTreeLinkedIdentityRequiredError"],
    livemap: ["hsonLiveMap", "LiveMapDocumentAttributeNotFoundError", "LiveMapDocumentIdentityProvenanceError", "LiveMapDocumentIdentityRegistrationError", "LiveMapDocumentInstallError", "LiveMapDocumentMutationError", "LiveMapDocumentStagingError"],
    echo: ["EchoSyncError", "EchoSessionError"],
    locus: ["LocusDisconnectedError", "LocusDuplicateActionIdError", "LocusAuthorityError"],
    ssr: ["decode_ssr_bootstrap", "DocumentSsrError", "encode_ssr_bootstrap", "SsrBootstrapCodecError"],
    livehost: ["create_livehost_locus_registry", "hsonLiveHost"],
  } as const;
  for (const [owner, names] of Object.entries(overlap)) {
    for (const name of names) {
      assert.equal(Reflect.get(root, name), Reflect.get(owners[owner as keyof typeof owners], name), `${name} identity diverged`);
    }
  }
  assert.equal(root.hson.liveMap, root.hsonLiveMap);
  assert.equal(root.hson.liveHost, root.hsonLiveHost);
  assert.equal(root.hsonLiveMap, owners.livemap.hsonLiveMap);
  assert.equal(root.hsonLiveMap.locus.create, root.hson.liveMap.locus.create);
  assert.equal(root.hsonLiveMap.echo.create, root.hson.liveMap.echo.create);
  assert.equal("create_echo" in root, false);
  assert.equal("create_echo" in owners.echo, false);
  assert.equal(Object.isFrozen(root.hsonLiveMap.locus), true);
  assert.equal(Object.isFrozen(root.hsonLiveMap.echo), true);
  assert.equal(Object.isFrozen(root.hsonLiveHost), true);
  for (const name of ["hsonLocus", "hsonEcho", "liveHost"]) {
    assert.equal(name in root, false);
    assert.equal(name in owners.locus, false);
    assert.equal(name in owners.echo, false);
  }
  for (const module of [root, owners.hson, owners.transform]) {
    assert.equal(Object.hasOwn(module, "HsonData"), false);
    assert.equal(Object.hasOwn(module, "HsonDocument"), false);
  }
});

process.stdout.write("# curated public entrypoint surface checks passed\n");
testEvents.terminal("pass");

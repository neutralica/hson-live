import { test } from "node:test";
import { runEditorWorkbench, verifyEditorExecutable, withEditorRun } from "./workbench.mjs";
import { fixtureLoopbackPort } from "./binding-colors.mjs";
import { assertEditorCompletion, assertSchemaAndPartsCompletion } from "./completion.mjs";
import { mkdtemp, mkdir, readFile, realpath, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

await test("VS Code development extension", () => withEditorRun(async cleanup => {
  const here = dirname(fileURLToPath(import.meta.url));
  // Keep the private macOS Unix-domain socket path below the platform limit.
  const testRoot = await realpath(await mkdtemp(process.env.HSON_VSCODE_TEST_ROOT
    ? join(process.env.HSON_VSCODE_TEST_ROOT, "vscode-") : join(process.platform === "darwin" ? "/tmp" : tmpdir(), "hson-vscode-")));
  cleanup(() => rm(testRoot, { recursive: true, force: true }));
  const userDataDir = join(testRoot, "user");
  const extensionsDir = join(testRoot, "extensions");
  const restrictedUserDataDir = join(testRoot, "restricted-user");
  const restrictedExtensionsDir = join(testRoot, "restricted-extensions");
  const workspaceDir = join(testRoot, "workspace");
  const requestedMode = process.argv[2];
  const modes = { event: "HSON_EVENT_TEST_ONLY", editing: "HSON_EDITING_TEST_ONLY", typing: "HSON_TYPING_TEST_ONLY",
    parts: "HSON_PART_COMPLETION_TEST_ONLY", "local-host": "HSON_LOCAL_HOST_TEST_ONLY", schema: "HSON_SCHEMA_MVP_TEST_ONLY",
    "schema-parts": "HSON_SCHEMA_PARTS_TEST" };
  if (requestedMode && !Object.hasOwn(modes, requestedMode) && requestedMode !== "full") {
    throw new Error("Unknown VS Code integration mode: " + requestedMode);
  }
  const flags = Object.fromEntries(Object.entries(modes).map(([mode, flag]) =>
    [flag, (requestedMode ? mode === requestedMode : process.env[flag] === "1") ? "1" : "0"]));
  const enabled = Object.entries(modes).filter(([, flag]) => flags[flag] === "1");
  if (enabled.length > 1) throw new Error("Select exactly one VS Code integration mode");
  const mode = enabled[0]?.[0] ?? "full";
  const [eventOnly, editingOnly, typingOnly] = ["event", "editing", "typing"].map(value => value === mode);
  const schemaColors = mode === "schema" || mode === "schema-parts";
  const full = mode === "full" || mode === "local-host";
  const rendererColors = schemaColors || eventOnly;
  const rendererInput = full || eventOnly || editingOnly || typingOnly;
  const { executable, appRoot } = await verifyEditorExecutable();
  const localAppPort = full ? await fixtureLoopbackPort() : undefined;
  const sdkMode = process.argv[3];
  if (sdkMode && !["bundled", "locked"].includes(sdkMode)) throw new Error("Unknown VS Code SDK mode: " + sdkMode);
  const locked = resolve(here, "../../node_modules/typescript");
  let sdk;
  let expectedSdk;
  if (sdkMode) {
    let sdkRoot = locked;
    if (sdkMode === "locked") {
      sdk = join(locked, "lib");
    } else {
      sdkRoot = join(appRoot, "extensions/node_modules/typescript");
    }
    const metadata = join(sdkRoot, "package.json");
    expectedSdk = JSON.parse(await readFile(metadata, "utf8")).version;
    if (typeof expectedSdk !== "string" || !expectedSdk) throw new Error("Missing TypeScript SDK version in " + metadata);
  } else {
    sdk = process.env.HSON_EVENT_TYPESCRIPT_SDK;
    expectedSdk = process.env.HSON_EVENT_EXPECT_TYPESCRIPT;
  }
  const extension = resolve(here, "../..");
  const trustedResult = join(testRoot, "trusted-result.json");
  const restrictedResult = join(testRoot, "restricted-result.json");
  const sdkSettings = sdk ? { "typescript.tsdk": sdk, "js/ts.tsdk.path": sdk } : {};
  const checkSdk = sdkMode !== undefined || sdk !== undefined || expectedSdk !== undefined;
  const logSettings = checkSdk ? { "typescript.tsserver.log": "terse" } : {};
  async function reportSdk(profile, verify, label = "VS Code") {
    const logs = join(profile, "logs");
    const serverLogs = (await readdir(logs, { recursive: true }).catch(() => []))
      .filter(file => /tsserver[^/]*\.log$/.test(file));
    const versions = new Set((await Promise.all(serverLogs.map(file => readFile(join(logs, file), "utf8"))))
      .flatMap(log => [...log.matchAll(/Version: (\d+\.\d+\.\d+)/g)].map(match => match[1])));
    console.log(label + " tsserver versions:", [...versions].join(", ") || "(no log)");
    if (verify && expectedSdk && (versions.size !== 1 || !versions.has(expectedSdk))) {
      throw new Error(`Expected tsserver ${expectedSdk}, observed ${[...versions]}`);
    }
  }
  // Keep the startup Chat editor from receiving native typing commands.
  await mkdir(join(userDataDir, "User"), { recursive: true });
  await writeFile(join(userDataDir, "User", "settings.json"), JSON.stringify({ "chat.disableAIFeatures": true,
    ...sdkSettings,
    ...logSettings,
    ...(schemaColors || eventOnly ? { "workbench.startupEditor": "none", "workbench.colorTheme": "Hson House Dark", "editor.semanticHighlighting.enabled": true, "editor.minimap.enabled": false,
      "editor.wordWrap": "off", "editor.fontSize": 13, "editor.snippetSuggestions": "bottom" } : {}),
    ...(editingOnly ? { "workbench.startupEditor": "none", "editor.quickSuggestions": false,
      "editor.suggestOnTriggerCharacters": false, "editor.detectIndentation": false, "editor.trimAutoWhitespace": false,
      "editor.insertSpaces": true, "editor.tabSize": 2 } : {}),
  }));
  await mkdir(extensionsDir);
  await mkdir(restrictedUserDataDir);
  await mkdir(join(restrictedUserDataDir, "User"));
  await writeFile(join(restrictedUserDataDir, "User", "settings.json"), JSON.stringify({ ...sdkSettings, ...logSettings }));
  await mkdir(restrictedExtensionsDir);
  await mkdir(workspaceDir);
  await mkdir(join(workspaceDir, "dist"));
  await mkdir(join(workspaceDir, "node_modules"));
  await symlink(resolve(here, "../../../.."), join(workspaceDir, "node_modules", "hson-live"), "dir");
  const localHostLifecycle = join(workspaceDir, "local-host-lifecycle.txt");
  await writeFile(join(workspaceDir, "dist", "local-app.mjs"), `
import { appendFileSync } from "node:fs";
const lifecycle = ${JSON.stringify(localHostLifecycle)};
export function application() {
  appendFileSync(lifecycle, "start\\n");
  return { name: "vscode-integration", dispose() { appendFileSync(lifecycle, "stop\\n"); } };
}
`);
  await mkdir(join(workspaceDir, "app-src"));
  await writeFile(join(workspaceDir, "app-src", "value.txt"), "zero\n");
  await writeFile(join(workspaceDir, "build-local-app.mjs"), `
import { appendFile, readFile, writeFile } from "node:fs/promises";
const root = ${JSON.stringify(workspaceDir)};
const log = ${JSON.stringify(join(workspaceDir, "local-app-build.txt"))};
const value = (await readFile(root + "/app-src/value.txt", "utf8")).trim();
await appendFile(log, "build-start:" + value + "\\n");
await new Promise(resolve => setTimeout(resolve, 200));
if (value.includes("FAIL")) { await appendFile(log, "build-fail\\n"); process.exit(1); }
const app = "import { appendFileSync } from 'node:fs';\\n"
  + "const log = " + JSON.stringify(${JSON.stringify(localHostLifecycle)}) + ";\\n"
  + "export function application() { appendFileSync(log, " + JSON.stringify("start:" + value + "\\n") + "); return { name: " + JSON.stringify(value) + ", requests: [{ method: 'GET', path: '/revision', handle() { return new Response(" + JSON.stringify(value) + "); } }], dispose() { appendFileSync(log, 'stop\\\\n'); } }; }\\n";
await writeFile(root + "/dist/local-app.mjs", app);
await appendFile(log, "build-end:" + value + "\\n");
`);
  await mkdir(join(workspaceDir, "static-project"));
  await writeFile(join(workspaceDir, "static-project", "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022", module: "ESNext" }, include: ["**/*.ts", "**/*.mts", "**/*.cts"] }));
  await writeFile(join(workspaceDir, "static-project", "unopened-invalid.ts"), 'import { Hson } from "hson-live";\nexport const unopened = Hson.canonical`+1`;\n');
  await writeFile(join(workspaceDir, "unopened-invalid.hson"), "+1\n");
  await writeFile(join(workspaceDir, "pragma-invalid.hson"), "// @hson-diagnostics-ignore-file\n+1\n");
  await writeFile(join(workspaceDir, "static-syntax.ts"), 'import { hsonTransform } from "hson-live/transform";\nhsonTransform.fromHson("\\x2b1").toNode();\n');
  await writeFile(join(workspaceDir, "schema-symbols.ts"), 'import { Hson } from "hson-live";\nexport const SymbolSchema = Hson.schema`<hson:schema:data <defs <\'Age\' <number int min="0"> \'User\' <object <\'age\' <ref "Age">>>>> <ref "User">>`;\nconst ordinary = "Age";\n');
  await writeFile(join(workspaceDir, "schema-symbols.SymbolSchema.hson-schema.generated.ts"), "export {};\n");
  await writeFile(join(workspaceDir, "schema-symbols.SymbolSchema.hson-schema.generated.json"), "{}\n");
  // Keep opened fixtures inside the isolated workspace: parent projects in the
  // developer checkout must not enter the server when the suite restarts it.
  for (const name of ["diagnostics-alias.ts", "diagnostics-smoke.ts"]) {
    await writeFile(join(workspaceDir, name), await readFile(resolve(here, "../fixtures", name)));
  }
  const declarativeFixture = resolve(here, "../fixtures/declarative-schema");
  const declarativeWorkspace = join(workspaceDir, "declarative-schema");
  await mkdir(declarativeWorkspace);
  for (const name of ["schema.ts", "candidate.ts"]) {
    await writeFile(join(declarativeWorkspace, name), await readFile(join(declarativeFixture, name)));
  }
  await writeFile(join(declarativeWorkspace, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      target: "ES2022",
      module: "NodeNext",
      moduleResolution: "NodeNext",
      strict: true,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
      noPropertyAccessFromIndexSignature: true,
      noEmit: true,
      baseUrl: ".",
      paths: {
        "hson-live": [resolve(here, "../../../../dist/index.d.ts")],
        "hson-live/hson": [resolve(here, "../../../../dist/hson-authoring.d.ts")],
      },
    },
    include: ["./*.ts"],
  }));
  const tests = resolve(here, "../../.test-dist/integration.cjs");
  const testEnvironment = { ...flags, HSON_TEST_WORKSPACE: workspaceDir, HSON_TEST_NODE_EXECUTABLE: process.execPath,
    HSON_TEST_LOCAL_APP_PORT: String(localAppPort ?? "") };
  await runEditorWorkbench({ executable, root: testRoot, workspace: workspaceDir, user: userDataDir, extensions: extensionsDir,
    development: extension, tests, ui: rendererInput, colors: rendererColors,
    env: { ...testEnvironment, HSON_VSCODE_TEST_RESULT: trustedResult },
  }).catch(async error => {
    if (checkSdk) await reportSdk(userDataDir, false);
    throw error;
  });
  if (mode === "schema-parts") await assertSchemaAndPartsCompletion(trustedResult, extension);
  else await assertEditorCompletion(trustedResult, { mode, extension });
  if (checkSdk) await reportSdk(userDataDir, true);
  if (schemaColors || eventOnly) console.log(await readFile(join(workspaceDir, "binding-color-report.json"), "utf8"));
  if (full) {
    const lifecycleAfterDeactivation = (await readFile(localHostLifecycle, "utf8")).trim().split("\n").filter(Boolean);
    if (lifecycleAfterDeactivation.at(-2) !== "start" || lifecycleAfterDeactivation.at(-1) !== "stop") {
      throw new Error(`VS Code extension deactivation did not dispose its live local host: ${JSON.stringify(lifecycleAfterDeactivation)}`);
    }
    process.stdout.write("ok - real VS Code extension deactivation disposed its live local host\n");
    await runEditorWorkbench({
      executable, root: testRoot, workspace: workspaceDir, user: restrictedUserDataDir, extensions: restrictedExtensionsDir,
      development: extension, tests, trusted: false,
      env: { ...testEnvironment, HSON_RESTRICTED_TEST: "1", HSON_VSCODE_TEST_RESULT: restrictedResult },
    });
    await assertEditorCompletion(restrictedResult, { mode, extension, trusted: false });
    if (checkSdk) await reportSdk(restrictedUserDataDir, false, "Restricted VS Code");
  }

}));

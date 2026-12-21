import { appearanceSource, generateThemes } from "../scripts/generate-themes.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

await test("Built VS Code extension and manifest", async () => {
    await generateThemes({ check: true });
    const { HSON_APPEARANCE: appearance } = await appearanceSource();
  const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));

  const manifest = await readJson("../package.json");
  const languageConfiguration = await readJson("../language-configuration.json");
  const coreGrammar = await readJson("../syntaxes/hson.tmLanguage.json");
  const typescriptEventGrammar = await readJson("../syntaxes/typescript-hson-event.tmLanguage.json");
  const typescriptReactEventGrammar = await readJson("../syntaxes/typescriptreact-hson-event.tmLanguage.json");
  const markdownGrammar = await readJson("../syntaxes/markdown-hson-codeblock.tmLanguage.json");
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const extensionBundle = await readFile(new URL("../dist/extension.js", import.meta.url), "utf8");
  const localHostRunner = await readFile(new URL("../dist/local-host-runner.cjs", import.meta.url), "utf8");
  const localHostRunnerMap = await readFile(new URL("../dist/local-host-runner.cjs.map", import.meta.url), "utf8");

  assert.equal(manifest.main, "./dist/extension.js");
  assert.equal(manifest.icon, "images/hson-icon.png");
  const icon = await readFile(new URL(`../${manifest.icon}`, import.meta.url));
  assert.equal(icon.toString("ascii", 1, 4), "PNG");
  const width = icon.readUInt32BE(16);
  const height = icon.readUInt32BE(20);

  assert.ok(width >= 128);
  assert.ok(height >= 128);
  assert.equal(width, height);
  assert.deepEqual(manifest.activationEvents, [
    "onStartupFinished", "onFileSystem:hson-scratchpad",
    "onLanguage:typescript",
    "onLanguage:typescriptreact",
    "onLanguage:javascript",
    "onLanguage:javascriptreact",
    "onLanguage:markdown",
  ]);
  assert.deepEqual(manifest.contributes.languages[0].extensions, [".hson"]);
  assert.deepEqual(manifest.contributes.configurationDefaults, {
    "[hson]": { "editor.tabSize": 2, "editor.insertSpaces": true },
  });
  assert.equal(coreGrammar.scopeName, "source.hson");
  assert.deepEqual(manifest.contributes.grammars, [
    {
      language: "hson",
      scopeName: "source.hson",
      path: "./syntaxes/hson.tmLanguage.json",
    },
    {
      scopeName: "hson.event.injection",
      path: "./syntaxes/typescript-hson-event.tmLanguage.json",
      injectTo: ["source.ts"],
    },
    {
      scopeName: "hson.event.injection.tsx",
      path: "./syntaxes/typescriptreact-hson-event.tmLanguage.json",
      injectTo: ["source.tsx"],
    },
    {
      scopeName: "markdown.hson.codeblock",
      path: "./syntaxes/markdown-hson-codeblock.tmLanguage.json",
      injectTo: ["text.html.markdown"],
      embeddedLanguages: { "meta.embedded.block.hson": "hson" },
    },
  ]);
  assert.equal(typescriptEventGrammar.scopeName, "hson.event.injection");
  assert.equal(typescriptReactEventGrammar.scopeName, "hson.event.injection.tsx");
  assert.equal(markdownGrammar.scopeName, "markdown.hson.codeblock");
  assert.equal(markdownGrammar.injectionSelector, "L:markup.fenced_code.block.markdown");
  assert.deepEqual(markdownGrammar.patterns, [
    { include: "#hson-backtick-code-block" },
    { include: "#hson-tilde-code-block" },
  ]);
  assert.deepEqual(markdownGrammar.repository["hson-backtick-code-block"].patterns, [{ include: "source.hson" }]);
  assert.deepEqual(markdownGrammar.repository["hson-tilde-code-block"].patterns, [{ include: "source.hson" }]);
  assert.doesNotMatch(extensionBundle, /HSON_SCHEMA_GENERATED_EVIDENCE_|publishSchemaEvidence|refreshSchemaEvidence|hson-schema-evidence/);
  for (const command of ["hson.generateSchemaTypes", "hson.checkSchemas", "hson.startSchemaWatch", "hson.stopSchemaWatch"]) {
    assert.ok(manifest.contributes.commands.some(entry => entry.command === command));
    assert.ok(extensionBundle.includes(command));
  }
  assert.match(extensionBundle, /markdown_hson_fence_marker_parts/);
  assert.match(extensionBundle, /function discover_static_from_hson_sources/);
  assert.match(extensionBundle, /function map_static_hson_range/);
  assert.match(extensionBundle, /LocalHostController = class/);
  assert.equal((extensionBundle.match(/createStatusBarItem\(/g) ?? []).length, 1);
  assert.match(extensionBundle, /Hson Extension\s+Schema:/);
  assert.doesNotMatch(extensionBundle, /hson\.schemaToolActions|hson\.localHostActions/);
  assert.match(localHostRunner, /parse_local_host_stop_request/);
  assert.ok(/const options = \{ host: "127\.0\.0\.1", port: config\.port, applications, signal: startup\.signal \}/.test(localHostRunner),
    "Local App must construct fixed loopback hosting options");
  assert.ok(/await provision_local_app_browser_actions\(options, config\.applicationEntry, config\.workspaceFolder\);[\s\S]*?host = await liveHostNode\.start_node_application_host\(options\);/.test(localHostRunner),
    "Local App must finish browser linking before handing the same options to the ordinary host");
  assert.ok(JSON.parse(localHostRunnerMap).sources.some(source => source.endsWith("/local-host-runner.ts")));
  assert.ok(manifest.contributes.semanticTokenTypes.some(type => type.id === "hsonType"));
  assert.deepEqual(manifest.contributes.colors.map(color => color.id), [
    "hson.libraryMarker.h", "hson.libraryMarker.s", "hson.libraryMarker.o", "hson.libraryMarker.n",
    "hson.authoringMarker.h", "hson.authoringMarker.s", "hson.authoringMarker.o", "hson.authoringMarker.n",
    "hson.libraryMarker.separator",
  ]);
  assert.ok((await readFile(new URL("../dist/onig.wasm", import.meta.url))).length > 0);
  assert.deepEqual(languageConfiguration.comments, { lineComment: "//" });
  assert.deepEqual(languageConfiguration.brackets, [["[", "]"], ["«", "»"], ["<", ">"]]);
  assert.deepEqual(languageConfiguration.colorizedBracketPairs, []);
  assert.equal(coreGrammar.repository["structural-punctuation"].patterns[1].captures[1].name, "punctuation.definition.tag.self-closing.hson");
  assert.deepEqual(manifest.contributes.commands.map(command => command.command), [
    "hson.showLocalAppLaunch", "hson.openScratchpad", "hson.openRetainedScratchpad", "hson.moveRetainedScratchpads", "hson.retryScratchpadSave",
    "hson.checkScratchpadSelectionAsData", "hson.checkScratchpadSelectionAsDocument",
    "hson.openAppearance",
    "hson.openSettings",
    "hson.formatDocument", "hson.formatSelection",
    "hson.generateSchemaTypes", "hson.startSchemaWatch", "hson.stopSchemaWatch", "hson.checkSchemas", "hson.showSchemaOutput",
    "hson.updateToolkit", "hson.runAll", "hson.stopAll", "hson.startLocalHost", "hson.runAndOpenLocalApp", "hson.stopLocalHost", "hson.restartLocalHost", "hson.openLocalApp", "hson.copyLocalAppUrl", "hson.showLocalHostOutput",
  ]);
  assert.equal(manifest.contributes.commands.find(({ command }) => command === "hson.runAndOpenLocalApp")?.title, "Run & Open Local App");
  assert.equal(manifest.contributes.commands.find(({ command }) => command === "hson.copyLocalAppUrl")?.title, "Copy Local App URL");
  for (const command of ["hson.formatDocument", "hson.formatSelection"]) {
    assert.match(manifest.contributes.commands.find(entry => entry.command === command).enablement, /editorLangId == hson/);
  }
  assert.match(readme, /development infrastructure, not an authentication boundary/);
  assert.match(readme, /responsible for its own authentication, authorization, and security policy/);
  assert.match(readme, /additional processes created by application code remain application-owned and are not generically supervised/);
  const configuration = Object.assign({}, ...manifest.contributes.configuration.map(group => group.properties));
  assert.equal(Object.keys(configuration).some(key => key.startsWith("hson.trustedSchemaDiagnostics.")), false);
  assert.equal(configuration["hson.appearance.libraryMarkerStrength"].default, appearance.branding.library.opacity);
  assert.equal(configuration["hson.appearance.authoringMarkerStrength"].default, appearance.branding.authoring.opacity);
  assert.equal(configuration["hson.appearance.libraryMarkerStrength"].multipleOf, undefined);
  assert.equal(configuration["hson.appearance.authoringMarkerStrength"].multipleOf, undefined);
  assert.deepEqual({
    entry: configuration["hson.localHost.entry"].default,
    applicationExport: configuration["hson.localHost.applicationExport"].default,
    nodeExecutable: configuration["hson.localHost.nodeExecutable"].default,
    port: configuration["hson.localHost.port"].default,
  }, { entry: "", applicationExport: "application", nodeExecutable: "node", port: 8787 });
  assert.deepEqual(configuration["hson.formatting.formatOnSave"], {
    type: "boolean",
    default: true,
    scope: "resource",
    order: 10,
    title: "Format Hson on Save",
    markdownDescription: "Format recognized Hson authoring regions on explicit Save or Save All. Auto-save does not format.",
  });
  const appearanceDefaults = appearance.branding.palette;
  assert.deepEqual(Object.keys(appearanceDefaults).map(key => ({
    key: `hson.appearance.${key}`,
    default: configuration[`hson.appearance.${key}`].default,
    scope: configuration[`hson.appearance.${key}`].scope,
  })), Object.entries(appearanceDefaults).map(([key, value]) => ({ key: `hson.appearance.${key}`, default: value, scope: "window" })));
  assert.equal(configuration["hson.appearance.orange"], undefined);
  assert.equal(configuration["hson.appearance.state"].scope, "window");
  assert.deepEqual(configuration["hson.appearance.state"].default, { version: 3, active: "native", palettes: [] });
  for (const command of ["hson.showLocalAppLaunch", "hson.openScratchpad", "hson.openRetainedScratchpad", "hson.moveRetainedScratchpads", "hson.retryScratchpadSave", "hson.checkScratchpadSelectionAsData", "hson.checkScratchpadSelectionAsDocument"]) {
    assert.ok(extensionBundle.includes(command));
  }
  assert.deepEqual({
    enabled: configuration["hson.appearance.colorLibraryMarker"].default,
    separator: configuration["hson.appearance.librarySeparatorColor"].default,
  }, { enabled: appearance.branding.library.enabled, separator: appearance.branding.library.separator.color });
  assert.equal(manifest.capabilities.untrustedWorkspaces.supported, "limited");
  assert.equal(manifest.capabilities.untrustedWorkspaces.restrictedConfigurations, undefined);
  assert.ok(manifest.devDependencies.esbuild);
  assert.ok(manifest.devDependencies.typescript);
  assert.deepEqual(manifest.contributes.typescriptServerPlugins, [{
    name: "hson-schema-typescript-plugin",
    enableForWorkspaceTypeScriptVersions: true,
  }]);
  const pluginRequire = createRequire(new URL("../node_modules/__hson_plugin_probe.cjs", import.meta.url));
  assert.equal(typeof pluginRequire(manifest.contributes.typescriptServerPlugins[0].name), "function");

  process.stdout.write("ok - active extension manifest, language configuration, and grammar JSON are valid\n");
});

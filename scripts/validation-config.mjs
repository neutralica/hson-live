import { readFileSync } from "node:fs";

// Native stages share a file convention and only declare preparation inputs here.
export const nativeTestFamilies = Object.freeze({
  "node:standalone": { standalone: true },
  "node:source": {},
  "node:staged-source": {},
  "node:staged-dist": { dependsOn: ["build"] },
  "node:dist": { dependsOn: ["build"] },
  "node:packed": { dependsOn: ["pack:validation"] },
  "node:fixtures": { dependsOn: ["build:schema-fixtures"] },
  "node:editor": { editor: true },
  "node:editor-dist": { editor: true, dependsOn: ["build"] },
  "node:full": {},
  "node:fixtures-full": { dependsOn: ["build:schema-fixtures"] },
  "node:dist-full": { dependsOn: ["build"] },
  "node:dist-slow": { dependsOn: ["build"], timeout: 240_000 },
  "node:packed-full": { dependsOn: ["pack:validation"] },
  "node:editor-dist-full": { editor: true, dependsOn: ["build"] },
});

export function acceptanceCommand(scripts, name) {
  return Object.hasOwn(nativeTestFamilies, name) ? "node scripts/run-node-tests.mjs " + name.slice(5) : scripts[name];
}

// Legacy host and tooling stages retain their existing drivers until cutover.
export const commit = Object.freeze([
  "build",
  "check:source",
  "build:schema-fixtures",
  "check:tests",
  "check:tooling",
  "check:editor",
  "check:entrypoints",
  "node:staged-source",
  "node:staged-dist",
]);

// Run independent Node work while respecting the prepared-output dependencies.
export const ordinary = Object.freeze([
  "node:standalone",
  "node:source",
  "node:staged-source",
  "build",
  "pack:validation",
  "build:schema-fixtures",
  "check:tests",
  "check:tooling",
  "check:editor",
  "check:entrypoints",
  "check:hson-diagnostics",
  "test:document-css-reconciliation-browser",
  "test:livetree-form-properties-browser",
  "check:schema-consumers",
  "check:typescript-observability",
  "build:editor",
  "test:schema-editor-tsserver",
  "test:locus-scoped-ssr",
  "node:staged-dist",
  "node:dist",
  "node:packed",
  "node:fixtures",
  "node:editor",
  "node:editor-dist",
]);

// These root commands use editor-local packages or type projects.
export const editorPreparationConsumers = Object.freeze([
  "check:hson-diagnostics",
  "check:typescript-observability",
  "measure:echo-browser-packaging",
]);

// These commands read the root distribution even without inventory.
export const rootBuildConsumers = Object.freeze([
  "pack:validation",
  "build:schema-fixtures",
  "check:editor",
  "check:entrypoints",
  "check:hson-diagnostics",
  "check:typescript-observability",
  "hson-schema:check",
  "measure:echo-browser-packaging",
  "test:livehost-node-hosting",
  "test:livehost-node-http2",
  "test:schema-editor-tsserver",
  "test:locus-scoped-ssr",
  "test:scout-browser",
  "test:canonical-interactions-browser",
  "test:browser-realization-parser-closure",
  "test:document-ssr-browser",
  "test:echo-http-browser",
]);

export const artifactDependencies = Object.freeze({
  "check:tests": ["build:schema-fixtures"],
  "check:schema-consumers": ["build:schema-fixtures"],
  "check:hson-diagnostics": ["build:schema-fixtures"],
  "check:typescript-observability": ["build:schema-fixtures"],
  "test:schema-editor-tsserver": ["build:editor"],
  "vscode:package:built": ["build:editor"],
});

export const artifactOutputs = Object.freeze({
  build: ["dist/index.js", "dist/index.d.ts", "dist/hson-schema.mjs",
    ".hson/compiler-input/tsconfig.json/manifest.json"],
  "pack:validation": ["tmp/validation-artifacts/hson-live.tgz"],
  "build:schema-fixtures": ["tests/fixtures/hson-schema-mvp/out/producer.d.ts",
    "tests/fixtures/hson-schema-document/out/producer.d.ts"],
  "build:editor": ["editors/vscode-hson/dist/extension.js", "editors/vscode-hson/dist/onig.wasm",
    "editors/vscode-hson/dist/local-host-runner.cjs",
    "editors/vscode-hson/node_modules/hson-schema-typescript-plugin/dist/index.cjs"],
  "vscode:package:built": ["editors/vscode-hson/hson-language.vsix"],
});

export function assertInventory(inventory) {
  if (inventory.errors.length) throw new Error(`Validation inventory preflight failed:\n${inventory.errors.map(error => `- ${error}`).join("\n")}`);
  return inventory;
}

// Environment requirements do not determine ordinary membership. Its nested Chrome,
// TLS and Worker coverage stays mandatory. This list selects optional extended work.
export const extended = Object.freeze([
  "test:scout-browser",
  "test:inline-style-browser",
  "test:transform-trust-ingress-browser",
  "test:canonical-interactions-browser",
  "test:browser-realization-parser-closure",
  "test:document-ssr-browser",
  "test:document-ssr-subjects-browser",
  "test:livemap-document-css-browser",
  "test:stylesheet-ingress-browser",
  "test:echo-http-browser",
  "test:echo-receiving-handoff-browser",
  "test:hosted-continuation-browser",
  "test:livehost-node-http2", "test:livehost-node-hosting",
  "test:echo-http", "test:echo-http2", "test:echo-http-completion", "test:echo-http-redirect",
]);

// These are deliberately manual, read-only maintenance destinations, not hook policy.
export const maintenance = Object.freeze([
  "tests/certified-corpus/validate-authored-source-verdicts.mts",
  "tests/certified-corpus/validate-authored-source-verdict-ledger.mts",
]);

export function gateCommands(scripts, mode) {
  const additional = Object.keys(scripts).filter(name => name.startsWith("test:")
    && !ordinary.includes(name) && !extended.includes(name));
  if (mode === "check") return [...ordinary];
  if (mode === "commit") return [...commit];
  if (mode === "full") return ["check:source", ...ordinary,
    "hson-schema:check", "measure:echo-browser-packaging", "build:editor-tests", "vscode:package:built", ...extended,
    "node:full", "node:fixtures-full", "node:dist-full", "node:dist-slow", "node:packed-full", "node:editor-dist-full", ...additional];
  if (mode === "extended") return ["build", ...extended];
  throw new Error(`Unknown validation gate: ${mode}`);
}

// Remaining legacy host routes do not repeat a suite within one gate.
export const existingRepeatedBodies = Object.freeze({});

export const requiredCapabilities = Object.freeze({
  "test:livetree-form-properties-browser": ["chrome", "loopback-listener", "subprocess"],
  "test:locus-scoped-ssr": ["worker", "tls", "loopback-listener", "subprocess"],
  "test:scout-browser": ["chrome", "loopback-listener", "hosted-network"],
  "test:schema-editor-tsserver": ["subprocess", "typescript-tooling"],
});

// Exceptional execution routes reviewed against the complete pinned launch source.
// These are reviewed evidence, NOT independent static reachability proofs. Do not
// refresh a digest mechanically: review the entry invocation, helper/callback,
// target load, and awaited result together. Any source change fails preflight.
// Whole-source pins replace control-flow/URL/binding inference and also catch an
// intact launcher moved into an uncalled function. HTML and shared launch helpers
// are pinned where they form part of the route; test target existence alone is not evidence.
const workerRoute = "Module-level test body launches the target through repository_typescript_worker (directly or in an awaited Promise executor) and awaits its result.";
const browserRoute = "Module-level setup bundles/serves the target, launches Chrome, navigates to the test page and awaits browser results.";
const editorRoute = "Module-level VS Code launch selects the built extensionTestsPath and awaits completion; build-tests maps it to the declared source.";
const workerSources = [["tests/helpers/repository-typescript-worker.mts","fef383acc2f4b8a5cd123a79e62782d3b68f407f8a76589777aec6155878795d"],["tests/helpers/repository-typescript-worker-register.mjs","840268da795e23debeed315c1120364efeab15922d7862713cde38cb2ca0c82b"]];
const hostIsolation = ["scripts/validation-host-flags.mjs", "51375b7fdc8367920329c219d812c884c1993de8cf140e215214c60aa87a0657"];
const editorSources = [["editors/vscode-hson/scripts/build-tests.mjs","6718a6a550f3cd8f44dc5ef5449e0586a249bfed50769a57df82ab124b74189a"]];
const appearanceLauncher = ["editors/vscode-hson/tests/integration/run-appearance.mjs", "d49f6b74164201965c612225938ef92df136e351a9e19a6ac4e0280cda7fc293"];
const appearanceDriver = ["editors/vscode-hson/tests/integration/appearance-driver.mjs", "830e6b3b1e4a498e8e53afb5c788ecc06ffb7919b6ea5ceb54cfff20bf90e222"];
const appearanceTransitions = "editors/vscode-hson/tests/appearance-transitions.test.ts";

export const declaredExecution = Object.freeze({
  [appearanceLauncher[0]]: { sha256: appearanceLauncher[1], route: "Two awaited isolated VS Code launches execute the build-tests appearance.ts bundle. Default uses extensionTestsPath; --scratchpads selects the startup driver, passes real workspace Memento, awaits run() across native restarts and requires both result files to report success. The second process reuses the temporary profile without hot-exit backups.",
    targets: [["editors/vscode-hson/tests/integration/appearance.ts","editor-runner"]], sources: [hostIsolation, ...editorSources, ["editors/vscode-hson/tests/integration/binding-colors.mjs","0636907a888add172a41d4f5b06ea0fedb3827fcc2c8a007f08f58729157a59d"], appearanceDriver] },
  "editors/vscode-hson/tests/integration/appearance.ts": {
    sha256: "f52f256695402a41e185d0755471589bb17ed9cd7543c69900c56598aae78d0a",
    route: "The initial default VS Code launch awaits checkAppearanceTransitions. Scratchpad and reload phases return through their own branches before that call.",
    targets: [[appearanceTransitions, "suite-call"]], sources: [appearanceLauncher, ...editorSources],
    withLaunch: [appearanceLauncher[0], ""],
  },
  "editors/vscode-hson/tests/appearance.test.ts": {
    sha256: "b5ad5d52c3f2457336763ee3f62bb7c771aeef7cc9eb725f828aa1993eec86b4",
    route: "The Node appearance bundle installs a vscode module stub, then imports and awaits checkAppearanceTransitions before restoring the module loader.",
    targets: [[appearanceTransitions, "dynamic-import"]], sources: [...editorSources],
    providedRequirement: "vscode",
  },
  "scripts/run-document-css-reconciliation-browser.mjs": { sha256: "03f3fbed66e4cde3c5dd94e5dd809af4a1dddffb3552ccb5792d057c2705c990", route: browserRoute,
    targets: [["tests/fixtures/css-selector-browser-cases.mts", "browser-runner"], ["tests/fixtures/universal-css-map-browser-cases.mts", "browser-runner"], ["tests/fixtures/document-css-reconciliation-browser-cases.mts", "browser-runner"]], sources: [hostIsolation] },
  "editors/vscode-hson/tests/integration/run-baseline.mjs": { sha256: "48d7b9c5fa22903ae354240780db3a6123b937dd883acab46ad83788ffe97479", route: "Both awaited VS Code profiles launch the build-tests baseline.ts bundle through the default extensionTestsPath. The development run loads the compiled extension in isolated profiles. The installed variant first installs the VSIX and uses a separate development driver. Explicit test-path overrides select an alternate run.",
    targets: [["editors/vscode-hson/tests/integration/baseline.ts","editor-runner"]], sources: [hostIsolation, ...editorSources] },
  "editors/vscode-hson/tests/integration/run-consumer.mjs": { sha256: "1725e53e74f72192a1c6999de63621103a9ae7501330b226649fa110542b19d8", route: editorRoute,
    targets: [["editors/vscode-hson/tests/integration/suite.ts","editor-runner"]], sources: [hostIsolation, ...editorSources] },
  "editors/vscode-hson/tests/integration/run-house.mjs": { sha256: "4b9524e59aed6d2a2eb73bd09f5224c045faa061789b2b62b62aa7825bcc5711", route: editorRoute,
    targets: [["editors/vscode-hson/tests/integration/house.ts","editor-runner"]], sources: [hostIsolation, ...editorSources] },
  "editors/vscode-hson/tests/integration/run-legibility.mjs": { sha256: "038ed7e82fd23e1fb246451f77449870a4fefe098992167aafd1d6021982fe09", route: editorRoute,
    targets: [["editors/vscode-hson/tests/integration/legibility.ts","editor-runner"]], sources: [hostIsolation, ...editorSources] },
  "editors/vscode-hson/tests/integration/run.mjs": { sha256: "35465b2cbefaedf2756765879ea4f441fcb3a5f0ef49a3c17c812d3b0502104e",
    route: "The launcher awaits the built suite.ts bundle in an isolated VS Code profile. The broad, Event and structural keyboard runs await the editor driver, and assert the logged SDK when specified. The broad run also awaits the restricted-mode control.",
    targets: [["editors/vscode-hson/tests/integration/suite.ts","editor-runner"]], sources: [hostIsolation, ...editorSources, ["editors/vscode-hson/tests/integration/binding-colors.mjs","0636907a888add172a41d4f5b06ea0fedb3827fcc2c8a007f08f58729157a59d"], appearanceDriver] },
  "scripts/run-browser-realization-parser-closure.mjs": { sha256: "16ef4874e1ff4136d14fc15327cfe9d3d2ca1499bd59c6a0bc3743026528df8a", route: browserRoute,
    targets: [["tests/browser/browser-realization-parser-closure.acceptance.html","browser-runner"],["tests/browser/browser-realization-parser-closure.entry.mjs","browser-runner"]], sources: [hostIsolation, ["tests/browser/browser-realization-parser-closure.acceptance.html","7b132a9dcba2ad80e3e5daad48a44b01d20afcc1e9f456df1bf2cc19c8a56472"]] },
  "scripts/run-canonical-interactions-browser.mjs": { sha256: "d20abcf63b3a86a1daae91756c51ea16c3468278ac69422a90a8c8653d767c70", route: browserRoute,
    targets: [["tests/browser/canonical-interactions.acceptance.html","browser-runner"],["tests/browser/canonical-interactions.entry.mjs","browser-runner"]], sources: [hostIsolation, ["tests/browser/canonical-interactions.acceptance.html","03a819cc9ff000027d6f8b2824a0a0c252922de1a2f888fffceb3d69636ddab9"],["tests/browser/canonical-interactions.entry.mjs","94a151b1426e9678ecbf248dbbf3ac5c74e5b8265b44685b73fc13c21f05812a"]] },
  "scripts/run-document-ssr-browser.mjs": { sha256: "ce159a589b1357dfbe77974159e89b8eb7f83345c81f2e73c05be71f790ddcfc", route: browserRoute,
    targets: [["tests/browser/document-ssr.acceptance.html","browser-runner"],["tests/browser/document-ssr.entry.mjs","browser-runner"]], sources: [hostIsolation, ["tests/browser/document-ssr.acceptance.html","82c39d0c4a820c694ee84e01408e416c81ef68a2e3fc790f8b8d7ec51d23544c"]] },
  "scripts/run-document-ssr-subjects-browser.mjs": { sha256: "0fd3daf19d963d14a527989a9d26377c72cdbe3f77a7871bdf73fc0c36afd876", route: browserRoute,
    targets: [["tests/browser/document-portable-graft.entry.mjs","browser-runner"]], sources: [hostIsolation] },
  "scripts/run-echo-http-browser.mjs": { sha256: "f215f765b4d55818cd81c5132acf9f0d0c01cadd92b6d873a526fa3e6d2d4f5a", route: browserRoute,
    targets: [["tests/browser/echo-http.entry.mjs","browser-runner"],["tests/browser/echo-http.acceptance.html","browser-runner"]], sources: [hostIsolation, ["tests/browser/echo-http.acceptance.html","647c2b7c6493723fb4ff1586efd0b6dee96cf7f5a291607f5e8c656672ef78e3"]] },
  "scripts/run-echo-receiving-handoff-browser.mjs": { sha256: "a155b3dd3417c4bfb7f30a5082639d2c80eec448a817022da2273b47118490e8", route: browserRoute,
    targets: [["tests/browser/echo-receiving-handoff.entry.mjs","browser-runner"]], sources: [hostIsolation] },
  "scripts/run-hosted-continuation-browser.mjs": { sha256: "fec4f1cbf46e12a8c8c72030406ee1aff2f4729f7e2ac90f8258898a47443606", route: browserRoute,
    targets: [["tests/browser/hosted-continuation.entry.mjs","browser-runner"]], sources: [hostIsolation] },
  "scripts/run-inline-style-browser.mjs": { sha256: "1efe63f34ea13813781f55738ae7abde4f13d0508d243042d41c0b82e62b28ba", route: "Top-level HTML module extraction and bundle; HTTP /probe.js; Chrome Page.navigate and awaited browser results.",
    targets: [["tests/browser/inline-style.acceptance.html","browser-runner"]], sources: [hostIsolation, ["tests/browser/inline-style.acceptance.html","747c994a3f7bd2e1839c638ab08a762f2be327bcc193b8514f80332c9e0011f5"]] },
  "scripts/run-livetree-form-properties-browser.mjs": { sha256: "96a55e027f4dee005d9670ffd188b37ff40442fed91491d73ebcb8e84e12b966", route: browserRoute,
    targets: [["tests/browser/livetree-form-properties.acceptance.html","browser-runner"],["tests/browser/livetree-form-properties.entry.mjs","browser-runner"]], sources: [hostIsolation, ["tests/browser/livetree-form-properties.acceptance.html","feca672cfdef89765a66a7fb4f8c1230478c31cde998c1fd3ee30a69a2af2b24"]] },
  "scripts/run-scout-browser.mjs": { sha256: "2a212abbd062bbd47ca2079b3ca40be3caee4a1b1db83eb86b1fcb4b4ac33c8f", route: "Top-level try bundles advanced entries and awaits browser results; then awaits the automatic browser runner, which serves the published bootstrap and relative runtime companion unchanged.",
    targets: [["tests/browser/scout.entry.mjs","browser-runner"],["tests/browser/scout-registration.entry.mjs","browser-runner"],["scripts/run-scout-auto-browser.mjs","dynamic-import"]], sources: [hostIsolation, ["scripts/run-scout-auto-browser.mjs", "74c1d560e5c48ed318484c8516cd9ea8d6bed4384d466935f0c008fd4dcd8e7d"]] },
  "scripts/run-transform-trust-ingress-browser.mjs": { sha256: "4a0cd61410977f355a262770965f3316b98480ea24b9a751933cee00fa944206", route: browserRoute,
    targets: [["tests/browser/transform-trust-ingress.acceptance.html","browser-runner"],["tests/browser/transform-trust-ingress.entry.mjs","browser-runner"]], sources: [hostIsolation, ["tests/browser/transform-trust-ingress.acceptance.html","eb5f5a8760064631b529575ced6a377007bf985796c648d9accb2a25c88f6763"]] },
  "tests/fixtures/schema-2.0/object-wildcards.mts": { sha256: "96c1b52d3fa9a891287d3dd4afcd4e3cfbb0852802b68ee51b8664b4457d8565", route: "The imported node:test suite registers an awaited Worker transport check, launches the real reconstruction target and awaits its results.",
    targets: [["tests/fixtures/schema-2.0/object-transport.worker.mts","worker-launch"]], sources: [...workerSources] },
  "tests/locus-scoped-ssr.acceptance.mts": { sha256: "1feca5c6203b643bf5c831979379dc5d332423b089826b93d6ca4f5b5f3fc488", route: "Module-level test body launches the target through repository_typescript_worker (directly or in an awaited Promise executor) and awaits its result. Module-level Node restart uses the target as its entry argument and checks exit/output.",
    targets: [["tests/fixtures/locus-scoped-ssr.worker.mts","worker-launch"],["tests/fixtures/locus-scoped-ssr.restart.mts","subprocess-launch"]], sources: [...workerSources] },
});

export function projectTest(name, command) {
  if (!["check:source", "check:tests", "check:tooling", "check:entrypoints",
    "check:editor", "check:schema-consumers", "hson-schema:check"].includes(name)) return;
  const editor = name === "check:editor";
  const schema = name === "check:schema-consumers" || name === "hson-schema:check";
  const editorRoot = "editors/vscode-hson";
  const selected = editor
    ? JSON.parse(readFileSync(new URL("../" + editorRoot + "/package.json", import.meta.url), "utf8")).scripts["check:source"]
    : command;
  const pattern = schema
    ? /^node --import=tsx scripts\/hson-schema\.mts check --project ([./\w-]+\.json)$/
    : /^tsc -p ([./\w-]+\.json)(?: --noEmit)?$/;
  const projects = selected.split(/\s+&&\s+/).map(leg => {
    const match = pattern.exec(leg);
    if (!match) throw new Error("Unrecognized configured project command: " + leg);
    return editor ? editorRoot + "/" + match[1] : match[1];
  });
  return { file: "scripts/check-validation-projects.mjs", argv: [editor ? "editor-typescript" : schema ? "schema" : "typescript", ...projects],
    editorInstall: editor, requirements: [] };
}

// The existing package commands own the host drivers. Legacy aliases continue
// to work while the precise host modes are also selectable in the full plan.
export function hostTest(name, command) {
  if (name === "build:editor-tests") {
    return { editorInstall: true, file: "editors/vscode-hson/scripts/build-tests.mjs", argv: [], requirements: [] };
  }
  const group = /^node scripts\/run-node-tests\.mjs --editor (standalone|source|built|dist|local-host)$/.exec(command)?.[1];
  if (group) {
    const dependsOn = group === "standalone" ? [] : ["build:editor-tests"];
    if (group === "built" || group === "local-host") dependsOn.push("build:editor");
    if (group === "dist" || group === "local-host") dependsOn.push("build");
    return { editor: true, argv: ["--editor", group], dependsOn, requirements: group === "local-host" ? ["loopback-listener"] : [] };
  }
  const editor = name.startsWith("test:editor-");
  const browser = name.endsWith("-browser") || name === "test:browser-realization-parser-closure";
  const network = !browser && (extended.includes(name) || name === "test:locus-scoped-ssr");
  if (!editor && !browser && !network && !["check:hson-diagnostics", "check:typescript-observability", "test:schema-editor-tsserver", "measure:echo-browser-packaging"].includes(name)) return;
  const invocation = /^node (--import=tsx )?([./\w-]+\.m?[jt]s)((?: [./\w=:-]+)*)$/.exec(command);
  if (!invocation) throw new Error("Unsupported host test command for " + name);
  const file = invocation[2];
  const argv = invocation[3].trim().split(" ").filter(Boolean);
  const requirements = browser ? ["chrome"] : editor ? ["vscode"] : [];
  const editorNetwork = editor && /\/run(?:-appearance|-house)?\.mjs$/.test(file) && argv[0] !== "parts";
  if (browser || network || editorNetwork) requirements.push("loopback-listener");
  const dependsOn = [];
  let requireNativeTyping = false;
  if (editor) {
    const integration = file.endsWith("/run.mjs");
    dependsOn.push("build:editor-tests", argv.includes("--installed") ? "vscode:package:built" : "build:editor");
    if (integration) dependsOn.push("build");
    if (file.endsWith("/run-consumer.mjs")) dependsOn.push("pack:validation");
    requireNativeTyping = integration && ["full", "typing"].includes(argv[0]);
  }
  return { editor, file, argv, typescript: Boolean(invocation[1]), requirements, dependsOn, requireNativeTyping };
}

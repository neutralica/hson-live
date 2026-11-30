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
  "build:editor": ["editors/vscode-hson/dist/extension.js", "editors/vscode-hson/dist/local-host-runner.cjs",
    "editors/vscode-hson/node_modules/hson-schema-typescript-plugin/dist/index.cjs"],
  "build:editor-tests": ["editors/vscode-hson/.test-dist/baseline-integration.cjs",
    "editors/vscode-hson/.test-dist/integration.cjs"],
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
    "hson-schema:check", "measure:echo-browser-packaging", "vscode:package:built",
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
const editorSources = [["editors/vscode-hson/scripts/build-tests.mjs","19f54d27280827f58ddafd6c70d276d54e9af54aa6fdb309f61746ee37f3fd27"]];
const appearanceLauncher = ["editors/vscode-hson/tests/integration/run-appearance.mjs", "8d9b41fb67dfbd4b33968b9e0a19fb53e7419dc78de34e69804246f1b51f9882"];
const appearanceDriver = ["editors/vscode-hson/tests/integration/appearance-driver.mjs", "830e6b3b1e4a498e8e53afb5c788ecc06ffb7919b6ea5ceb54cfff20bf90e222"];
const appearanceTransitions = "editors/vscode-hson/tests/appearance-transitions.test.ts";

export const declaredExecution = Object.freeze({
  [appearanceLauncher[0]]: { sha256: appearanceLauncher[1], route: "Two awaited isolated VS Code launches execute the build-tests appearance.ts bundle. Default uses extensionTestsPath; --scratchpads selects the startup driver, passes real workspace Memento, awaits run() across native restarts and requires both result files to report success. The second process reuses the temporary profile without hot-exit backups.",
    targets: [["editors/vscode-hson/tests/integration/appearance.ts","editor-runner"]], sources: [...editorSources, ["editors/vscode-hson/tests/integration/binding-colors.mjs","0636907a888add172a41d4f5b06ea0fedb3827fcc2c8a007f08f58729157a59d"], appearanceDriver] },
  "editors/vscode-hson/tests/integration/appearance.ts": {
    sha256: "9ba70acd20996f43542aed77b64f78e42988c53be4a79df8888f5ed49429d8fd",
    route: "The initial default VS Code launch awaits checkAppearanceTransitions. Scratchpad and reload phases return through their own branches before that call.",
    targets: [[appearanceTransitions, "suite-call"]], sources: [appearanceLauncher, ...editorSources],
    withLaunch: [appearanceLauncher[0], ""],
  },
  "editors/vscode-hson/tests/appearance.test.ts": {
    sha256: "afe77a7eb009580f5aa9888747b4790177a4191a4b3f89a8d50fd2acbddd7f2c",
    route: "The Node appearance bundle installs a vscode module stub, then imports and awaits checkAppearanceTransitions before restoring the module loader.",
    targets: [[appearanceTransitions, "dynamic-import"]], sources: [...editorSources],
    providedRequirement: "vscode",
  },
  "scripts/run-document-css-reconciliation-browser.mjs": { sha256: "d2f13b8403334bd2af3f8ee86f741992a2305221c6090258a95410be48eef3d0", route: browserRoute,
    targets: [["tests/fixtures/css-selector-browser-cases.mts", "browser-runner"], ["tests/fixtures/universal-css-map-browser-cases.mts", "browser-runner"], ["tests/fixtures/document-css-reconciliation-browser-cases.mts", "browser-runner"]], sources: [] },
  "editors/vscode-hson/tests/integration/run-baseline.mjs": { sha256: "acaeb7f3ebd1eb5a7f4cc94791e6ec8862d2fae45eef016b7f91e8d08305b6e5", route: "Both awaited VS Code profiles launch the build-tests baseline.ts bundle through the default extensionTestsPath. The development run loads the compiled extension in isolated profiles. The installed variant first installs the VSIX and uses a separate development driver. Explicit test-path overrides select an alternate run.",
    targets: [["editors/vscode-hson/tests/integration/baseline.ts","editor-runner"]], sources: [...editorSources] },
  "editors/vscode-hson/tests/integration/run-consumer.mjs": { sha256: "6d248e56b4eace111382a8a4211c0c2a96693760f9d2039d6c59570e54c36a84", route: editorRoute,
    targets: [["editors/vscode-hson/tests/integration/suite.ts","editor-runner"]], sources: [...editorSources] },
  "editors/vscode-hson/tests/integration/run-house.mjs": { sha256: "a1b9b66af2894ff2c48c442a0d9256c99a87f8c44902bdb743d81c8ed083eda2", route: editorRoute,
    targets: [["editors/vscode-hson/tests/integration/house.ts","editor-runner"]], sources: [...editorSources] },
  "editors/vscode-hson/tests/integration/run-legibility.mjs": { sha256: "8b1e8b8492d0c996e932e31955ec7afd3606b4c186c69bb486607a0318b8c568", route: editorRoute,
    targets: [["editors/vscode-hson/tests/integration/legibility.ts","editor-runner"]], sources: [...editorSources] },
  "editors/vscode-hson/tests/integration/run.mjs": { sha256: "7085a765dc25837cbb3f9f99d3fc3ed14f65d88283ae4c71df5eb953f73b07c6",
    route: "The launcher awaits the built suite.ts bundle in an isolated VS Code profile. The broad, Event and structural keyboard runs await the editor driver, and assert the logged SDK when specified. The broad run also awaits the restricted-mode control.",
    targets: [["editors/vscode-hson/tests/integration/suite.ts","editor-runner"]], sources: [...editorSources, ["editors/vscode-hson/tests/integration/binding-colors.mjs","0636907a888add172a41d4f5b06ea0fedb3827fcc2c8a007f08f58729157a59d"], appearanceDriver] },
  "scripts/run-browser-realization-parser-closure.mjs": { sha256: "12ffbeca67bde08203a878a926165099761c75b48a139e2d50b2a4b674e3c041", route: browserRoute,
    targets: [["tests/browser/browser-realization-parser-closure.acceptance.html","browser-runner"],["tests/browser/browser-realization-parser-closure.entry.mjs","browser-runner"]], sources: [["tests/browser/browser-realization-parser-closure.acceptance.html","7b132a9dcba2ad80e3e5daad48a44b01d20afcc1e9f456df1bf2cc19c8a56472"]] },
  "scripts/run-canonical-interactions-browser.mjs": { sha256: "5e79806992c0480d14807f76b068f398e859f79854322d0d0950269f84acc12a", route: browserRoute,
    targets: [["tests/browser/canonical-interactions.acceptance.html","browser-runner"],["tests/browser/canonical-interactions.entry.mjs","browser-runner"]], sources: [["tests/browser/canonical-interactions.acceptance.html","03a819cc9ff000027d6f8b2824a0a0c252922de1a2f888fffceb3d69636ddab9"],["tests/browser/canonical-interactions.entry.mjs","94a151b1426e9678ecbf248dbbf3ac5c74e5b8265b44685b73fc13c21f05812a"]] },
  "scripts/run-document-ssr-browser.mjs": { sha256: "93a7e5c991b8f5117acc908f4944753b48c3d1c37524e5819287809d8bea6fc2", route: browserRoute,
    targets: [["tests/browser/document-ssr.acceptance.html","browser-runner"],["tests/browser/document-ssr.entry.mjs","browser-runner"]], sources: [["tests/browser/document-ssr.acceptance.html","82c39d0c4a820c694ee84e01408e416c81ef68a2e3fc790f8b8d7ec51d23544c"]] },
  "scripts/run-document-ssr-subjects-browser.mjs": { sha256: "bda8a15d914571ce865eb407ece2dd09e60242e946390f761c3fbddbbd90ae50", route: browserRoute,
    targets: [["tests/browser/document-portable-graft.entry.mjs","browser-runner"]], sources: [] },
  "scripts/run-echo-http-browser.mjs": { sha256: "74da74b167b674f0243a06bdac0f659530e8f2102fa3a33cd02c8afde2e41934", route: browserRoute,
    targets: [["tests/browser/echo-http.entry.mjs","browser-runner"],["tests/browser/echo-http.acceptance.html","browser-runner"]], sources: [["tests/browser/echo-http.acceptance.html","647c2b7c6493723fb4ff1586efd0b6dee96cf7f5a291607f5e8c656672ef78e3"]] },
  "scripts/run-echo-receiving-handoff-browser.mjs": { sha256: "ea91c190b9f2cd68b60943ad0a1cee967cf69e1d41d34e67c92b7a2bceb16a5b", route: browserRoute,
    targets: [["tests/browser/echo-receiving-handoff.entry.mjs","browser-runner"]], sources: [] },
  "scripts/run-hosted-continuation-browser.mjs": { sha256: "5593f0fdfb8c020f94c9c6fa3f838e7730534732aa02de6310c370313e6adb6e", route: browserRoute,
    targets: [["tests/browser/hosted-continuation.entry.mjs","browser-runner"]], sources: [] },
  "scripts/run-inline-style-browser.mjs": { sha256: "3a728cf57397d1ed8d58f9e82ab2f2fee55e5f1a8c982f37a4a7b4bfbd153473", route: "Top-level HTML module extraction and bundle; HTTP /probe.js; Chrome Page.navigate and awaited browser results.",
    targets: [["tests/browser/inline-style.acceptance.html","browser-runner"]], sources: [["tests/browser/inline-style.acceptance.html","747c994a3f7bd2e1839c638ab08a762f2be327bcc193b8514f80332c9e0011f5"]] },
  "scripts/run-livetree-form-properties-browser.mjs": { sha256: "e047509bdaaaf94923979dd95f28d2a66ce5acc1f38bc98a59f3bba359cd0229", route: browserRoute,
    targets: [["tests/browser/livetree-form-properties.acceptance.html","browser-runner"],["tests/browser/livetree-form-properties.entry.mjs","browser-runner"]], sources: [["tests/browser/livetree-form-properties.acceptance.html","feca672cfdef89765a66a7fb4f8c1230478c31cde998c1fd3ee30a69a2af2b24"]] },
  "scripts/run-scout-browser.mjs": { sha256: "a75d50b840489dce4cf3e665a1a78e43b661ed5f10ae3f1205ae67963bda3362", route: "Top-level try bundles advanced entries and awaits browser results; then awaits the automatic browser runner, which serves the published bootstrap and relative runtime companion unchanged.",
    targets: [["tests/browser/scout.entry.mjs","browser-runner"],["tests/browser/scout-registration.entry.mjs","browser-runner"],["scripts/run-scout-auto-browser.mjs","dynamic-import"]], sources: [["scripts/run-scout-auto-browser.mjs", "8199ae9f9d9723f1d0238a081d1819a0c2ea8077079d3673b28f05363d89554f"]] },
  "scripts/run-transform-trust-ingress-browser.mjs": { sha256: "ceeaa787d47b88365d667ce9dada7bc3c9e2014dcf3fd05e547e1dab35525a9d", route: browserRoute,
    targets: [["tests/browser/transform-trust-ingress.acceptance.html","browser-runner"],["tests/browser/transform-trust-ingress.entry.mjs","browser-runner"]], sources: [["tests/browser/transform-trust-ingress.acceptance.html","eb5f5a8760064631b529575ced6a377007bf985796c648d9accb2a25c88f6763"]] },
  "tests/fixtures/schema-2.0/object-wildcards.mts": { sha256: "96c1b52d3fa9a891287d3dd4afcd4e3cfbb0852802b68ee51b8664b4457d8565", route: "The imported node:test suite registers an awaited Worker transport check, launches the real reconstruction target and awaits its results.",
    targets: [["tests/fixtures/schema-2.0/object-transport.worker.mts","worker-launch"]], sources: [...workerSources] },
  "tests/locus-scoped-ssr.acceptance.mts": { sha256: "95fabba6d03870a02c35eff8e2f5c3cd369b612a28e6610a5b02bfac7d13b6ee", route: "Module-level test body launches the target through repository_typescript_worker (directly or in an awaited Promise executor) and awaits its result. Module-level Node restart uses the target as its entry argument and checks exit/output.",
    targets: [["tests/fixtures/locus-scoped-ssr.worker.mts","worker-launch"],["tests/fixtures/locus-scoped-ssr.restart.mts","subprocess-launch"]], sources: [...workerSources] },
});

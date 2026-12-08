import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validationJob } from "./validation-job.mjs";
import { certificationTools } from "./validation-certification.mjs";
import { discoverNodeTests } from "./run-node-tests.mjs";
import editorBaseline from "../tests/fixtures/hson-editor-introspection-baseline.json" with { type: "json" };
import { editorNodeFiles } from "../editors/vscode-hson/scripts/build-tests.mjs";

const editor = "editors/vscode-hson";
const runner = "scripts/run-node-tests.mjs";
const distributionInputs = ["node_modules", "dist"];
// These readers import editor source which resolves the editor's locked SDK.
const editorSourceInputs = [...distributionInputs, editor + "/node_modules/typescript"];
const projectCheck = "scripts/check-validation-projects.mjs";
const integration = editor + "/tests/integration/run";

// Concrete commands own their preparation dependencies here. Ordinary test
// files opt into an existing family by filename, without a registration row.
export async function validate({ root, job, npm, full = false, probeHosts, entrypointNames }) {
  const script = (name, needs, outputs) => job.run(name, process.execPath, [npm, "run", name], { needs, outputs, timeout: 900_000 });
  const install = (name, path) => job.run(name, process.execPath, [npm, "ci", "--prefix", resolve(root, path)], {
    outputs: [path + "/node_modules/.package-lock.json"], timeout: 900_000,
  });
  const installed = (name, path) => ({
    name, status: existsSync(resolve(root, path, "node_modules/typescript/package.json")) ? "passed" : "failed",
  });
  const native = (name, args, needs = [], options = {}) => job.run(name, process.execPath, [runner, ...args], {
    ...options, native: true, needs,
  });
  const family = (name, needs, options) => native("node:" + name, [name], needs, options);
  const host = (name, file, needs, { typescript = false, args = [], env, retain, timeout = 180_000 } = {}) =>
    native(name, ["--host-file", typescript ? "typescript" : "javascript", file, ...args], needs, { env, retain, timeout });
  const projects = (name, mode, paths, needs, retain) =>
    host(name, projectCheck, needs, { args: [mode, ...paths], retain });
  const hosts = await probeHosts(new Set(["chrome", "loopback-listener", ...(full ? ["vscode"] : [])]));
  const capability = name => ({ name, status: hosts[name]?.status === "available" ? "passed" : "unavailable",
    reason: hosts[name]?.reason ?? name + " is unavailable" });
  const chrome = capability("chrome"), loopback = capability("loopback-listener"), vscode = capability("vscode");

  const rootInstall = full ? await install("install-root", ".") : installed("install-root", ".");
  const editorInstall = full ? await install("install-editor", editor) : installed("install-editor", editor);
  await family("standalone", []);
  await projects("check:source", "typescript", ["tsconfig.json"], [rootInstall], ["node_modules"]);
  await projects("check:tooling", "typescript", ["scripts/tsconfig.json"], [rootInstall]);

  const dist = await script("build", [rootInstall], ["dist/index.js", "dist/index.d.ts", "dist/hson-schema.mjs",
    ".hson/compiler-input/tsconfig.json/manifest.json"]);
  const sourceTests = async () => {
    await family("source", [rootInstall, editorInstall, dist, loopback], { retain: editorSourceInputs });
    await family("resource", [rootInstall, dist]);
  };
  if (!full) await sourceTests();
  const tarball = await script("pack:validation", [dist], ["tmp/validation-artifacts/hson-live.tgz"]);
  const schemaProjects = ["tests/fixtures/hson-schema-mvp/tsconfig.json", "tests/fixtures/hson-schema-document/tsconfig.json"];
  const fixtures = await script("build:schema-fixtures", [dist], schemaProjects.map(path => path.replace("tsconfig.json", "out/producer.d.ts")));
  const extension = await script("build:editor", [rootInstall, editorInstall], [editor + "/dist/extension.js", editor + "/dist/onig.wasm",
    editor + "/dist/local-host-runner.cjs", editor + "/node_modules/hson-schema-typescript-plugin/dist/index.cjs"]);

  // Exercise the owned graphical host early using the existing strict typing
  // phase and its native completion receipt, before the longer full schedule.
  let editorTests;
  if (full) {
    editorTests = await host("build:editor-tests", editor + "/scripts/build-tests.mjs", [rootInstall, editorInstall]);
    await host("Editor keyboard typing", integration + ".mjs", [vscode, editorTests, dist, extension, loopback],
      { args: ["typing"], env: { HSON_REQUIRE_NATIVE_TYPING: "1" }, timeout: 240_000 });
    await sourceTests();
  }

  await projects("check:tests", "typescript", ["tests/tsconfig.json"], [fixtures]);
  await projects("check:editor", "editor-typescript", [editor + "/tsconfig.json", editor + "/tsconfig.plugin.json"], [dist, editorInstall]);
  const entrypoints = (entrypointNames ?? readdirSync(resolve(root, "tests/entrypoints"))).filter(file => /^tsconfig\..+\.json$/.test(file)).sort();
  await projects("check:entrypoints", "typescript", entrypoints.map(file => "tests/entrypoints/" + file), [dist]);
  await projects("check:schema-consumers", "schema", schemaProjects, [fixtures]);
  await host("check:hson-diagnostics", "scripts/check-hson-diagnostics.mts", [fixtures, editorInstall], { typescript: true });
  await host("test:schema-editor-tsserver", "tests/schema-editor-tsserver.acceptance.mjs", [dist, extension]);
  await host("test:locus-scoped-ssr", "tests/locus-scoped-ssr.acceptance.mts", [dist, loopback], { typescript: true });
  await host("test:document-css-reconciliation-browser", "scripts/run-document-css-reconciliation-browser.mjs", [rootInstall, chrome, loopback]);
  await host("test:livetree-form-properties-browser", "scripts/run-livetree-form-properties-browser.mjs", [rootInstall, chrome, loopback]);
  await family("dist", [dist, rootInstall, editorInstall], { retain: editorSourceInputs });
  await family("packed", [tarball, dist, rootInstall], { retain: distributionInputs });
  await family("fixtures", [fixtures]);
  await family("editor-dist", [dist, editorInstall]);
  if (!full) return hosts;

  await projects("hson-schema:check", "schema", ["tsconfig.json"], [dist]);
  await family("full", [rootInstall, editorInstall, dist], {
    retain: editorSourceInputs,
    gitInputs: [editorBaseline.tokenizer, editorBaseline.placement].map(path => editorBaseline.commit + ":" + path),
  });
  await family("resource-full", [rootInstall, dist]);
  await family("fixtures-full", [fixtures]);
  await family("dist-full", [dist, rootInstall, editorInstall], { retain: editorSourceInputs });
  await family("dist-slow", [dist, rootInstall], { retain: distributionInputs, timeout: 240_000 });
  await family("packed-full", [tarball]);
  await family("editor-dist-full", [dist, editorInstall]);

  // Network/browser contexts exercise actual transports, rendering and delivery.
  for (const name of ["echo-http", "echo-http2", "echo-http-completion", "echo-http-redirect"]) {
    await host("HTTP " + name, "tests/" + name + ".acceptance.mts", [rootInstall, loopback], { typescript: true });
  }
  for (const name of ["livehost-node-hosting", "livehost-node-http2"]) {
    await host("HTTP " + name, "tests/" + name + ".acceptance.mts", [dist, loopback], { typescript: true });
  }
  await host("Stylesheet ingress", "scripts/run-stylesheet-ingress-browser.mjs", [rootInstall, chrome], { typescript: true });
  await host("Chrome transform trust ingress", "scripts/run-transform-trust-ingress-browser.mjs", [dist, chrome, loopback]);
  for (const name of ["inline-style", "document-ssr-subjects", "document-css", "echo-receiving-handoff", "hosted-continuation"]) {
    await host("Chrome " + name, "scripts/run-" + name + "-browser.mjs", [rootInstall, chrome, loopback], { typescript: true });
  }
  const delivery = [dist, chrome, loopback];
  await host("Chrome parser closure", "scripts/run-browser-realization-parser-closure.mjs", delivery);
  for (const name of ["hosted-bootstrap", "canonical-interactions", "document-ssr", "echo-http"]) {
    await host("Chrome " + name, "scripts/run-" + name + "-browser.mjs", delivery);
  }
  await host("measure:echo-browser-packaging", "scripts/measure-echo-browser-packaging.mjs", [dist, editorInstall]);

  const vsix = await script("vscode:package:built", [extension], [editor + "/hson-language.vsix"]);
  await native("editor grammar and local packaging authority", ["--editor", "standalone"], [editorInstall]);
  await native("editor source bundles", ["--editor", "source"], [editorTests]);
  await native("editor built bundles", ["--editor", "built"], [editorTests, extension]);
  await native("editor distribution bundles", ["--editor", "dist"], [editorTests, dist]);
  await native("editor local-host process", ["--editor", "local-host"], [editorTests, dist, extension, loopback]);

  const runEditor = (name, driver, needs, args = [], env) =>
    host("Editor " + name, integration + driver + ".mjs", [vscode, editorTests, ...needs], { args, env, timeout: 240_000 });
  const strictTyping = { HSON_REQUIRE_NATIVE_TYPING: "1" };
  const live = [dist, extension, loopback];
  await runEditor("full and Restricted", "", live, ["full"], strictTyping);
  for (const mode of ["schema", "editing", "local-host"]) await runEditor(mode, "", live, [mode]);
  for (const sdk of ["bundled", "locked"]) await runEditor("Event " + sdk + " SDK", "", live, ["event", sdk]);
  await runEditor("Part completion", "", [dist, extension], ["parts"]);
  await runEditor("packed Schema consumer", "-consumer", [extension, tarball]);
  await runEditor("baseline and Restricted", "-baseline", [extension]);
  await runEditor("installed baseline and Restricted", "-baseline", [vsix], ["--installed"]);
  await runEditor("House", "-house", [extension, loopback]);
  await runEditor("installed House", "-house", [vsix, loopback], ["--installed"]);
  await runEditor("legibility", "-legibility", [extension]);
  await runEditor("Appearance", "-appearance", [extension, loopback]);
  await runEditor("scratchpad restart", "-appearance", [extension, loopback], ["--scratchpads"]);
  return hosts;
}

// Visit the same full schedule without starting commands or probing hosts.
export async function requiredPhases({ root, trackedPaths }) {
  const phases = [];
  const entrypointNames = trackedPaths?.flatMap(path => /^tests\/entrypoints\/([^/]+)$/.exec(path)?.[1] ?? []);
  const editorPaths = trackedPaths?.filter(path => path.startsWith(editor + "/")).map(path => path.slice(editor.length + 1));
  await validate({ root, entrypointNames, full: true, npm: "npm", probeHosts: async () => ({}),
    job: { async run(name, _command, [, option, group], { native = false, outputs = [], needs = [], retain, gitInputs }) {
      const files = !native ? undefined : option === "--host-file" ? 1
        : option === "--editor" ? editorNodeFiles(group, resolve(root, editor), editorPaths).length
        : discoverNodeTests(option, root, trackedPaths).length;
      phases.push({ name, native, files, outputs, needs: needs.map(need => need.name), retain, gitInputs });
      return { name, status: "passed" };
    } },
  });
  return phases;
}

async function workingTree() {
  if (process.argv.length !== 2) throw Error("Usage: npm run check");
  const root = resolve(import.meta.dirname, "..");
  const tools = certificationTools(root);
  const job = validationJob({ root, environment: () => ({ ...process.env, ...tools.hostEnvironment }) });
  try {
    await validate({ root, job, npm: tools.npmScript, probeHosts: tools.probeHosts });
    process.exitCode = job.exitCode;
  } finally { job.close(); }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await workingTree();
}

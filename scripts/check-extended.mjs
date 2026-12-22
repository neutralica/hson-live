import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { certificationTools } from "./validation-certification.mjs";
import { runChild } from "./validation-job.mjs";
import { editorNodeFiles } from "../editors/vscode-hson/scripts/build-tests.mjs";

const libraryFiles = [
  "tests/certified-authored-hson-corpus.full.test.mts",
  "tests/binary-hson.full.test.mts",
  "tests/binary-hson-rejection.full.test.mts",
  "tests/hson-node-quid-ingress.full.test.mts",
  "tests/livemap-scoped-composition.test.mts",
  "tests/livemap-query-obligations.test.mts",
  "tests/livemap-executable-queries.test.mts",
  "tests/hson-authored-queries.test.mts",
  "tests/livemap-maintained-part-text.test.mts",
  "tests/livemap-selective-composition.test.mts",
  "tests/livemap-maintained-data.test.mjs",
  "tests/livemap-occurrence-data.test.mjs",
  "tests/livemap-query-data.test.mjs",
  "tests/livemap-maintained-deck.test.mts",
  "tests/hson-queries-deck-restore.test.mts",
  "tests/livemap-document-operation-identity-effects.full.test.mts",
  "tests/livemap-passive-observation.test.mts",
  "tests/livemap-complete-iterator.test.mts",
  "tests/livemap-receiving-data.test.mts",
  "tests/locus-action-receipts.test.mts",
  "tests/locus-action-clock-failure.test.mts",
  "tests/locus-hosted-multi-library-recovery-fencing.test.mts",
  "tests/echo-scoped-replay.test.mts",
  "tests/livehost-document-delivery.test.mts",
  "tests/hson-schema-compiler-watch.dist.test.mts",
];

export async function checkExtended(root, { temporary, offlineCache, verify = () => {} } = {}) {
  const { npmScript, environment, toolchain } = certificationTools(root, temporary);
  if (offlineCache) environment.npm_config_cache = resolve(offlineCache);
  console.log("Extended toolchain", JSON.stringify(toolchain));

  const npm = (name, ...args) => [name, [npmScript, ...args]];
  const script = name => npm(name, "run", name);
  const tests = (name, count, ...args) => [name, ["scripts/run-node-tests.mjs", ...args], count];
  const host = (file, language = "javascript") => tests(file, 1, "--host-file", language, file);
  const editor = (name, family) => tests(name,
    editorNodeFiles(family, resolve(root, "editors/vscode-hson")).length, "--editor", family);
  const ci = ["ci", "--no-audit", "--no-fund", ...(offlineCache ? ["--offline"] : [])];
  const commands = [
    ...(temporary ? [npm("root locked install", ...ci), npm("editor locked install", "--prefix", "editors/vscode-hson", ...ci)] : []),
    script("build"),
    script("build:editor"),
    script("build:editor-tests"),
    script("check:entrypoints"),
    tests("library representation, identity, authority and compiler watch", libraryFiles.length, "--files", ...libraryFiles),
    host("scripts/run-browser-realization-parser-closure.mjs"),
    host("scripts/run-livemap-occurrence-data-browser.mjs"),
    host("scripts/run-document-css-reconciliation-browser.mjs"),
    host("scripts/run-livetree-form-properties-browser.mjs"),
    host("scripts/run-hosted-continuation-browser.mjs", "typescript"),
    host("scripts/run-queries-deck-browser.mjs", "typescript"),
    host("tests/browser-local-hosted-release.dist.test.mjs"),
    host("tests/bl05-observation.dist.test.mjs"),
    host("tests/bl06-authored-writing.dist.test.mjs"),
    host("tests/bl07-maintained-execution.dist.test.mjs"),
    host("tests/bl08-part-results.dist.test.mjs"),
    host("tests/bl-part-standing.dist.test.mjs"),
    host("tests/ordinary-part-execution.dist.test.mjs"),
    host("tests/bl-visitor-regions.dist.test.mjs"),
    host("scripts/run-native-placement-browser.mjs", "typescript"),
    host("tests/echo-http-completion.acceptance.mts", "typescript"),
    host("tests/echo-http2.acceptance.mts", "typescript"),
    host("tests/schema-editor-tsserver.acceptance.mjs"),
    editor("editor Node source", "source"),
    editor("editor local host", "local-host"),
  ];

  let signal, stop;
  const handlers = ["SIGINT", "SIGTERM"].map(name => {
    const handle = () => { signal ??= name; stop?.(); };
    process.on(name, handle);
    return [name, handle];
  });
  try {
    for (const [name, args, count] of commands) {
      if (signal) throw Error("Extended verification interrupted by " + signal);
      verify();
      const start = performance.now();
      console.log("Extended:", name);
      const result = await runChild(process.execPath, args, {
        cwd: root, env: environment, log: "inherit", native: count !== undefined, timeout: 240_000,
        supervise(callback) { stop = callback; if (signal) stop?.(); },
      });
      const problem = signal ?? result.launchError ?? result.cleanupError ??
        (result.timedOut ? "timeout" : result.leftover ? "owned descendants remained" : result.signal);
      if (problem || result.code !== 0) throw Error(name + " failed: " + (problem ?? "exit " + result.code));
      if (count !== undefined) {
        const [message] = result.messages;
        if (count < 1 || result.messages.length !== 1 || message?.status !== "passed" || message.files !== count || message.passed !== count) {
          throw Error(name + " did not report all " + count + " required results");
        }
      }
      console.log("Extended passed:", name, Math.round(performance.now() - start) + " ms");
    }
    verify();
    if (signal) throw Error("Extended verification interrupted by " + signal);
    return true;
  } finally {
    for (const [name, handle] of handlers) process.removeListener(name, handle);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    if (process.argv.length !== 2) throw Error("Usage: npm run check:extended");
    await checkExtended(process.cwd());
    console.log("Extended verification passed");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

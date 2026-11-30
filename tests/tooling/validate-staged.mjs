import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promotionEligibility, validateCommitted, validateStaged } from "../../scripts/validate-staged.mjs";
import { runStages, validationEnvironment } from "../../scripts/validation-execution.mjs";
import { runAcceptance } from "../../scripts/run-current-acceptance.mjs";
import { acceptanceCommand, ordinary, gateCommands } from "../../scripts/validation-config.mjs";

// Deliberately outside the application inventory: run this orchestration probe
// directly. Every real child is a short synthetic program in a disposable repo.
const rootIndependentCommands = { "test:test-events": "node tests/test-events.acceptance.mjs" };
const sourceRoot = resolve(import.meta.dirname, "../..");
const temporary = mkdtempSync(resolve(tmpdir(), "hson-hook-checks-"));
let checks = 0;
const pause = ms => new Promise(done => setTimeout(done, ms));
async function waitFor(predicate) {
  const until = Date.now() + 10_000;
  while (!predicate()) { assert(Date.now() < until, "probe did not become ready"); await pause(15); }
}
async function check(name, run) { await run(); console.log(`ok ${++checks} - ${name}`); }
function git(root, args, extra = {}) {
  const result = spawnSync("git", args, { cwd: root, env: { ...validationEnvironment(), ...extra }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}
function fixture() {
  const root = mkdtempSync(resolve(temporary, "repo-"));
  git(root, ["-c", "init.templateDir=", "init", "-q"]);
  git(root, ["config", "user.name", "Hook checks"]);
  git(root, ["config", "user.email", "hook-checks@example.invalid"]);
  git(root, ["config", "commit.gpgSign", "false"]);
  git(root, ["config", "core.hooksPath", resolve(root, "no-hooks")]);
  writeFileSync(resolve(root, "input"), "committed\n");
  writeFileSync(resolve(root, ".gitignore"), "dist/\n.hson/\nnode_modules/\n");
  git(root, ["add", "input", ".gitignore"]);
  git(root, ["commit", "-qm", "fixture"]);
  return root;
}
function stage(name, source, extra = {}) {
  return { name, command: `synthetic ${name}`, executable: process.execPath, args: ["--input-type=module", "-e", source], ...extra };
}
function run(root, reports, stages, extra = {}) {
  return runStages({ root, reportRoot: reports, mode: "synthetic", collectAll: true, captureOutput: true,
    identity: { synthetic: true }, preflight() {}, configuration: {}, stages, ...extra });
}
const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { if (error.code === "ESRCH") return false; throw error; } };
function cliFixture({ brokenRootInstall = false, brokenEditorInstall = false } = {}) {
  const root = fixture();
  mkdirSync(resolve(root, "scripts"));
  for (const file of ["validate-staged.mjs", "validation-execution.mjs", "validation-observer.mjs"]) {
    copyFileSync(resolve(sourceRoot, "scripts", file), resolve(root, "scripts", file));
  }
  for (const prefix of ["", "editors/vscode-hson/"]) {
    mkdirSync(resolve(root, prefix), { recursive: true });
    const pkg = { name: prefix ? "fixture-editor" : "fixture-root", version: "1.0.0", private: true, type: "module",
      scripts: { "check:commit": "sh .githooks/pre-commit",
        first: "node -e \"console.log('first completed')\"", last: "node -e \"console.log('last completed')\"" } };
    writeFileSync(resolve(root, prefix, "package.json"), JSON.stringify(pkg));
    if (!(prefix ? brokenEditorInstall : brokenRootInstall)) writeFileSync(resolve(root, prefix, "package-lock.json"), JSON.stringify({
      name: pkg.name, version: pkg.version, lockfileVersion: 3, requires: true, packages: { "": { name: pkg.name, version: pkg.version } },
    }));
  }
  writeFileSync(resolve(root, "scripts/validation-config.mjs"), "export const gateCommands=()=>['first','last'];");
  writeFileSync(resolve(root, "scripts/run-current-acceptance.mjs"), `import {runStages} from './validation-execution.mjs';
export function runAcceptance(mode,options){return runStages({root:new URL('../',import.meta.url).pathname,mode,
identity:{fixture:true},configuration:{},preflight(){},stages:[{name:'first'},{name:'last'}],...options});}`);
  if (brokenEditorInstall) {
    const pkgPath = resolve(root, "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    pkg.scripts["check:editor"] = "node -e \"throw Error('blocked editor stage executed')\"";
    writeFileSync(pkgPath, JSON.stringify(pkg));
    writeFileSync(resolve(root, "scripts/validation-config.mjs"),
      "export const gateCommands=()=>['first','check:editor','last'];");
    writeFileSync(resolve(root, "scripts/run-current-acceptance.mjs"), `import {runStages} from './validation-execution.mjs';
export function runAcceptance(mode,options){return runStages({root:new URL('../',import.meta.url).pathname,mode,
identity:{fixture:true},configuration:{},preflight(){},
stages:['first','check:editor','last'].map(name=>({name})),...options});}`);
  }
  git(root, ["add", "scripts", "package.json", "editors"]);
  if (!brokenRootInstall) git(root, ["add", "package-lock.json"]);
  return root;
}

function installHook(root) {
  mkdirSync(resolve(root, ".githooks"));
  copyFileSync(resolve(sourceRoot, ".githooks/pre-commit"), resolve(root, ".githooks/pre-commit"));
  git(root, ["config", "core.hooksPath", ".githooks"]);
  git(root, ["add", ".githooks"]);
}

function sweepFixture({ failures = false, failBuild = false, failInstall = false, drift, testError, setupDrift = false } = {}) {
  const root = cliFixture({ brokenRootInstall: failInstall });
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const names = ["build", "test:first", "test:later", "test:last"];
  const tools = "import {mkdirSync,writeFileSync} from 'node:fs'; for (const name of ['typescript','tsx','esbuild']) { const dir='node_modules/'+name; mkdirSync(dir,{recursive:true}); writeFileSync(dir+'/package.json',JSON.stringify({version:'0.0.0'})); }";
  pkg.scripts = {
    "check:sweep": ledger(resolve(sourceRoot, "package.json")).scripts["check:sweep"],
    postinstall: `node --input-type=module -e "${tools}${setupDrift ? " writeFileSync('tests/first.acceptance.mjs', '');" : ""}"`,
    build: failBuild ? 'node -e "process.exit(1)"'
      : 'node -e "const fs = require(\'node:fs\'); fs.mkdirSync(\'dist\'); fs.writeFileSync(\'dist/build\', \'private\')"',
  };
  copyFileSync(resolve(sourceRoot, "scripts/run-current-acceptance.mjs"), resolve(root, "scripts/run-current-acceptance.mjs"));
  mkdirSync(resolve(root, "tests"));
  copyFileSync(resolve(sourceRoot, "tests/test-events.mjs"), resolve(root, "tests/test-events.mjs"));
  for (const test of ["first", "later", "last"]) {
    const path = `tests/${test}.acceptance.mjs`;
    pkg.scripts[`test:${test}`] = `node ${path}`;
    writeFileSync(resolve(root, path), [
      "import assert from 'node:assert/strict';",
      "import {readFileSync, writeFileSync} from 'node:fs';",
      "assert.equal(readFileSync('dist/build', 'utf8'), 'private');",
      test === "later" ? "writeFileSync('dist/test-output', 'private');" : "",
      drift === "source" && test === "first" ? "writeFileSync('tests/later.acceptance.mjs', 'console.log(\"rewritten test\");');" : "",
      drift === "dependencies" && test === "first" ? "writeFileSync('node_modules/partial', 'incomplete');" : "",
      testError === "setup" && test === "first" ? "await import('./missing-fixture.mjs');" : "",
      testError === "mixed" && test === "first" ? `
import { create_test_event_emitter as create } from './test-events.mjs';
const events = create('checks', ['load', 'check']);
events.case_begin('load', 'Load fixture');
try { await import('./missing-fixture.mjs'); }
catch (error) {
  events.diagnostic('load', 'error', error.message);
  events.case_end('load', 'error');
}
events.terminal('error');
const checks = create('assertions', ['check']);
checks.case_begin('check', 'Check value');
try { assert.fail('failed assertion'); }
catch (error) {
  checks.diagnostic('check', 'fail', error.message);
  checks.case_end('check', 'fail');
}
checks.terminal('fail');` : "",
      testError === "child" && test === "first" ? `
import { spawnSync } from 'node:child_process';
process.exitCode = spawnSync(process.execPath, ['-e', 'require("node:assert/strict").fail()']).status;` : "",
      failures && test === "first" ? "assert.fail('uncaught assertion');" : "",
      failures && test === "last" ? `
import { create_test_event_emitter as create } from './test-events.mjs';
const checks = create('last', ['check']);
checks.case_begin('check', 'Check value');
try { assert.fail('reported assertion'); }
catch { checks.case_end('check', 'fail'); }
checks.terminal('fail');` : `console.log("passed ${test}");`,
    ].join("\n"));
  }
  writeFileSync(resolve(root, "package.json"), JSON.stringify(pkg));
  writeFileSync(resolve(root, "scripts/validation-config.mjs"), `
export const ordinary=${JSON.stringify(names)}, rootBuildConsumers=[];
export const gateCommands=(_scripts, gate)=>gate==='full'?ordinary:[];
export const assertInventory=inventory=>inventory;`);
  const commands = Object.fromEntries(names.slice(1).map(name => [name, {
    suites: [`tests/${name.slice(5)}.acceptance.mjs`], requirements: ["node"],
    caseReporting: name === "test:last" && failures || name === "test:first" && testError === "mixed",
  }]));
  writeFileSync(resolve(root, "scripts/validation-inventory.mjs"), `export const createInventory=()=>({suites:[], commands:${JSON.stringify(commands)}});`);
  git(root, ["add", "package.json", "scripts", "tests"]);
  git(root, ["commit", "-qm", "diagnostic fixture"]);
  return root;
}

function certificationFixture({ lostInstall, missingManifest, malformedEditor, setupDrift,
  witness = "pass", native, sibling, opaqueTool } = {}) {
  const root = fixture();
  for (const path of ["scripts", "editors/vscode-hson", "tests"]) mkdirSync(resolve(root, path), { recursive: true });
  for (const file of ["run-current-acceptance", "validate-staged", "validation-certification",
    "validation-execution", "validation-observer"]) {
    copyFileSync(resolve(sourceRoot, "scripts", file + ".mjs"), resolve(root, "scripts", file + ".mjs"));
  }
  for (const file of ["test-events.mjs", "test-events.acceptance.mjs", "command-test-case.mjs"]) {
    const source = file === "test-events.acceptance.mjs" ? "test-events.standalone.test.mjs" : file;
    copyFileSync(resolve(sourceRoot, "tests", source), resolve(root, "tests", file));
  }
  const names = ["check:source", "check:editor-preparation",
    ...(lostInstall === "editor" || missingManifest === "editor" || malformedEditor ? ["check:editor-transitive"] : []),
    "test:witness", "test:test-events", ...(native ? ["test:native"] : []),
    ...(opaqueTool ? ["check:hson-diagnostics"] : []), "check:independent"];
  const siblingFile = sibling === "browser" ? "scripts/run-browser.mjs" : "tests/sibling.acceptance.mjs";
  if (sibling) writeFileSync(resolve(root, siblingFile), sibling === "reported" ? [
    "import {create_test_event_emitter as create} from './test-events.mjs';",
    "const result = create('sibling', ['completion']);",
    "result.case_begin('completion', 'Witnessed sibling');",
    "result.case_end('completion', 'pass'); result.terminal('pass');",
  ].join("\n") : "process.exit(0);");
  writeFileSync(resolve(root, "scripts/validation-config.mjs"), [
    "export const ordinary=" + JSON.stringify(names) + ", rootBuildConsumers=[];",
    "export const gateCommands=(_scripts, mode)=>mode==='full'?ordinary:[];",
    "export const assertInventory=inventory=>inventory;",
    "export const rootIndependentCommands=" + JSON.stringify(rootIndependentCommands) + ";",
    "export const editorPreparationConsumers=['check:editor-preparation'];",
  ].join("\n"));
  const tools = {
    "check:source": "scripts/probe-source.mjs",
    "check:editor-preparation": "editors/vscode-hson/check.mjs",
    "check:independent": "scripts/probe-independent.mjs",
  };
  const commands = {
    ...Object.fromEntries(Object.entries(tools).map(([name, path]) => [name, { suites: [path], caseReporting: true }])),
    "check:hson-diagnostics": { suites: [], caseReporting: false },
    "test:witness": { suites: ["tests/witness.acceptance.mjs", ...(sibling ? [siblingFile] : [])], caseReporting: true },
    "test:native": { suites: ["tests/native.acceptance.mjs"], usesNativeTests: true, caseReporting: native === "with-legacy" },
    "check:editor-transitive": { nestedCommands: ["editor:alias", "editors/vscode-hson:check"] },
  };
  writeFileSync(resolve(root, "scripts/validation-inventory.mjs"),
    "export const createInventory=()=>({suites:[], commands:" + JSON.stringify(commands) + "});");
  const installProbe = [
    "import assert from 'node:assert/strict';",
    "import {mkdirSync, writeFileSync} from 'node:fs';",
    "import {resolve} from 'node:path';",
    "const {npm_config_cache, npm_config_logs_dir, TMPDIR, HOME} = process.env;",
    "assert(npm_config_cache.startsWith(resolve(TMPDIR, '..', 'npm') + '/'));",
    "assert(npm_config_logs_dir.endsWith('/logs'));",
    "assert.equal(process.env.HSON_SCOUT_SCENARIO, undefined);",
    "assert.equal(process.env.TSX_TSCONFIG_PATH, undefined);",
    "assert.equal(process.env.GIT_WORK_TREE, undefined);",
    "assert.doesNotMatch(process.env.NODE_OPTIONS, /test-name-pattern/);",
    "writeFileSync('installed.json', JSON.stringify({npm_config_cache,npm_config_logs_dir,TMPDIR,HOME}));",
    "console.log('locked preparation completed', process.cwd());",
  ].join("\n");
  for (const [scope, ps] of Object.entries({
    root: {
      "check:certify": "env -u NODE_OPTIONS -u NODE_PATH node scripts/run-current-acceptance.mjs certify",
      "check:full": "env -u NODE_OPTIONS -u NODE_PATH node scripts/run-current-acceptance.mjs full",
      ...Object.fromEntries(Object.entries(tools).map(([name, path]) => [name, "node " + path])),
      "check:editor-transitive": "npm run editor:alias",
      "editor:alias": "npm --prefix editors/vscode-hson run check",
      "test:witness": "node tests/witness.acceptance.mjs" + (sibling ? " && node " + siblingFile : ""),
      ...rootIndependentCommands,
      "test:native": "node tests/native.acceptance.mjs",
      ...(witness === "drift" ? { "check:independent": "node scripts/restore-source.mjs" } : {}),
      "check:hson-diagnostics": "node scripts/check-hson-diagnostics.mjs",
    },
    editor: { check: "node check.mjs" },
  })) {
    const at = scope === "root" ? root : resolve(root, "editors/vscode-hson");
    const fixtureTail = [];
    if (setupDrift) fixtureTail.push(scope === "root"
      ? "writeFileSync('input', 'changed by root setup');"
      : "writeFileSync('../../input', 'committed\\n');");
    if (scope === "editor" && malformedEditor) {
      fixtureTail.push("mkdirSync('node_modules/esbuild', {recursive:true}); writeFileSync('node_modules/esbuild/package.json', '{broken');");
      if (malformedEditor === "failed-install") fixtureTail.push("process.exit(7);");
    }
    writeFileSync(resolve(at, "install-probe.mjs"), [installProbe, ...fixtureTail].join("\n"));
    const name = scope + "-fixture", version = "1.0.0";
    if (scope !== missingManifest) writeFileSync(resolve(at, "package.json"), JSON.stringify({ name, version, type: "module", private: true,
      scripts: { ...ps, postinstall: "node install-probe.mjs" } }));
    if (lostInstall !== scope) writeFileSync(resolve(at, "package-lock.json"), JSON.stringify({
      name, version, lockfileVersion: 3, requires: true, packages: { "": { name, version } },
    }));
  }
  const emitToolResult = (prefix, name) => [
    "import {create_test_event_emitter as create} from '" + prefix + "tests/test-events.mjs';",
    "const report = create(" + JSON.stringify(name) + ");",
    "report.case_begin('completed', 'Checked fixture requirements');",
    "report.case_end('completed', 'pass'); report.terminal('pass');",
  ].join("\n");
  writeFileSync(resolve(root, "scripts/probe-source.mjs"), [
    "import assert from 'node:assert/strict';",
    "import {existsSync, readFileSync} from 'node:fs';",
    "assert.equal(readFileSync('input', 'utf8'), 'committed\\n');",
    "assert.equal(readFileSync('caller-note', 'utf8'), 'committed note\\n');",
    "assert.equal(existsSync('developer-output'), false);",
    "const install = JSON.parse(readFileSync('installed.json'));",
    "assert(install.npm_config_cache.endsWith('/npm/install-root/cache'));",
    "assert(install.npm_config_logs_dir.endsWith('/npm/install-root/logs'));",
    "console.log('committed source witnessed');",
    emitToolResult("../", "fixture.source"),
  ].join("\n"));
  writeFileSync(resolve(root, "editors/vscode-hson/check.mjs"), [
    "import assert from 'node:assert/strict';",
    "import {readFileSync} from 'node:fs';",
    "const install = JSON.parse(readFileSync(new URL('./installed.json', import.meta.url)));",
    "assert(install.npm_config_cache.endsWith('/npm/install-editor/cache'));",
    "assert(install.npm_config_logs_dir.endsWith('/npm/install-editor/logs'));",
    "console.log('editor preparation witnessed');",
    emitToolResult("../../", "fixture.editor"),
  ].join("\n"));
  writeFileSync(resolve(root, "scripts/probe-independent.mjs"), [
    "import assert from 'node:assert/strict';",
    "import {readFileSync} from 'node:fs';",
    "assert.equal(readFileSync('caller-note', 'utf8'), 'committed note\\n');",
    emitToolResult("../", "fixture.independent"),
  ].join("\n"));
  writeFileSync(resolve(root, "scripts/check-hson-diagnostics.mjs"), "process.exit(0);");
  const terminalStatus = { pass: "pass", drift: "pass", attributes: "pass", skip: "skip", unavailable: "unsupported" }[witness];
  writeFileSync(resolve(root, "tests/witness.acceptance.mjs"), [
    "import {create_test_event_emitter as create} from './test-events.mjs';",
    witness === "missing" ? "process.exit(0);" : "const result = create('committed-acceptance', ['source']); result.case_begin('source', 'Committed source');",
    terminalStatus ? "result.case_end('source', " + JSON.stringify(terminalStatus) + "); result.terminal(" + JSON.stringify(terminalStatus) + ");" : "",
    witness === "drift" ? "const {writeFileSync} = await import('node:fs'); writeFileSync('input', 'changed by a test');" : "",
    witness === "attributes" ? "const {writeFileSync} = await import('node:fs'); executeAttributes();" + [
      "function executeAttributes(){",
      "writeFileSync('input', 'committed\\r\\n');",
      "writeFileSync('.git/info/attributes', 'input text eol=crlf\\n');}",
    ].join("\n") : "",
    witness === "wait" ? "console.log('waiting for interruption'); setInterval(()=>{}, 1000);" : "",
  ].join("\n"));
  const nativeProgram = "import {test} from 'node:test'; test('native test', () => {});";
  writeFileSync(resolve(root, "tests/native-child.mjs"), nativeProgram);
  writeFileSync(resolve(root, "tests/native.acceptance.mjs"), native === "child-tap" ? [
    "import {test} from 'node:test';",
    "import {spawnSync} from 'node:child_process';",
    "void test; spawnSync(process.execPath, ['tests/native-child.mjs'], {stdio:'inherit'}); process.exit(0);",
  ].join("\n") : [
    nativeProgram,
    native === "with-legacy" ? [
      "import {create_test_event_emitter as create} from './test-events.mjs';",
      "const result = create('legacy-leg'); result.case_begin('done', 'Completed legacy work');",
      "result.case_end('done', 'pass'); result.terminal('pass');",
    ].join("\n") : "",
    "process.exit(0);",
  ].join("\n"));
  writeFileSync(resolve(root, "scripts/restore-source.mjs"),
    "import {writeFileSync} from 'node:fs'; writeFileSync('input', 'committed\\n');");
  writeFileSync(resolve(root, "caller-note"), "committed note\n");
  writeFileSync(resolve(root, ".gitattributes"), "input text eol=crlf export-ignore\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-qm", "exact-commit fixture"]);
  return root;
}

function certificationReport(root) {
  const parent = resolve(root, ".git/validation-reports");
  const [folder] = readdirSync(parent);
  return ledger(resolve(parent, folder, "certification.json"));
}

const ledger = path => JSON.parse(readFileSync(path, "utf8"));

try {
  for (const [name, options, expected] of [
    ["continues after two clean assertions", { failures: true }, ["passed", "failed", "passed", "failed"]],
    ["stops after a failed build", { failBuild: true }, ["failed", "skipped", "skipped", "skipped"]],
    ["stops after a failed install", { failInstall: true }, ["skipped", "skipped", "skipped", "skipped"]],
    ["stops after a failing test changes installed dependencies", { failures: true, drift: "dependencies" }, ["passed", "failed", "skipped", "skipped"]],
    ["stops after a passing test changes tracked source", { drift: "source" }, ["passed", "failed", "skipped", "skipped"]],
    ["stops after a failing test changes tracked source", { failures: true, drift: "source" }, ["passed", "failed", "skipped", "skipped"]],
    ["stops setup after an install changes tracked source", { setupDrift: true }, ["skipped", "skipped", "skipped", "skipped"]],
    ["stops on mixed assertion and setup errors", { testError: "mixed" }, ["passed", "failed", "skipped", "skipped"]],
    ["stops on a module-load error alone", { testError: "setup" }, ["passed", "failed", "skipped", "skipped"]],
    ["stops on an incidental child assertion", { testError: "child" }, ["passed", "failed", "skipped", "skipped"]],
    ["keeps passing diagnostics separate from certification", {}, ["passed", "passed", "passed", "passed"]],
  ]) await check(`sweep ${name}`, () => {
    const root = sweepFixture(options);
    writeFileSync(resolve(root, "tests/later.acceptance.mjs"), "throw new Error('owner working tree');");
    const invocation = spawnSync("npm", ["run", "check:sweep"], {
      cwd: root, env: { ...validationEnvironment(), npm_config_offline: "true" }, encoding: "utf8", timeout: 30_000,
    });
    const success = expected.every(status => status === "passed");
    assert.equal(invocation.status, success ? 0 : 1, invocation.error?.message ?? invocation.stdout + invocation.stderr);
    const reports = resolve(root, ".git/diagnostic-reports");
    const [folder] = readdirSync(reports);
    const report = ledger(resolve(reports, folder, "diagnostic.json"));
    const gate = ledger(report.gateReport);
    const setup = ledger(report.setupReport);
    const stages = gate.stages.slice(1);
    assert.deepEqual(stages.map(row => row.status), expected);
    assert.deepEqual(gate.stageCounts, Object.fromEntries(["passed", "failed", "skipped", "blocked", "cancelled"]
      .map(status => [status, [gate.stages[0].status, ...expected].filter(item => item === status).length])));
    assert(stages.filter(row => row.status === "skipped").every(row => !row.log && (row.skippedBecause || row.blockedBecause?.length)));
    assert.equal(report.label, "DIAGNOSTIC — NOT CERTIFICATION");
    assert.equal(gate.label, report.label);
    assert.equal(setup.label, report.label);
    assert.equal(report.status, success ? "passed" : "failed");
    assert.equal(report.exitStatus, invocation.status);
    assert.equal(gate.status, report.status);
    assert([report, setup, gate].every(row => row.endedAt));
    assert.equal(report.checkoutRemoved, true);
    assert.equal(existsSync(report.checkout), false);
    assert.equal(existsSync(resolve(root, ".git/validation-reports")), false);
    if (options.failInstall || options.setupDrift) assert.deepEqual(setup.stages.slice(1).map(row => row.status), ["failed", "skipped"]);
    if (options.setupDrift) assert.match(setup.stages[1].diagnosticStopReason, /tracked source.*tests\/first\.acceptance\.mjs/s);
    if (options.drift === "source") assert.match(stages[1].diagnosticStopReason, /tracked source.*tests\/later\.acceptance\.mjs/s);
    if (options.drift === "dependencies") assert.match(stages[1].diagnosticStopReason, /checkout changed/);
    if (options.testError) {
      assert.equal(stages[1].diagnosticContinuation, undefined);
      assert.equal(stages[1].failureKind, options.testError === "child" ? "unclassified-process" : "environment-or-setup");
      if (options.testError === "mixed") assert.deepEqual(stages[1].caseCompletion.suites.map(suite => suite.status), ["error", "fail"]);
    }
    if (options.failures && !options.drift) {
      assert.deepEqual(stages.filter(row => row.failureKind === "assertion").map(row => row.name), ["test:first", "test:last"]);
      assert(stages.filter(row => row.status === "failed").every(row => row.diagnosticContinuation === "verified-assertion"));
      assert.match(readFileSync(resolve(report.gateReport, "..", stages[2].log), "utf8"), /passed later/);
    }
  });

  await check("sweep stops on incomplete cleanup", async () => {
    const root = fixture();
    const result = await run(root, resolve(temporary, "sweep-cleanup"), [{ name: "test:first" }, { name: "test:later" }], {
      mode: "sweep", execute: () => ({ status: 1, cleanup: { status: "incomplete", error: "owned group remains" } }),
    });
    const [, failed, unreached] = ledger(result.reportPath).stages;
    assert.equal(result.exitStatus, 1);
    assert.equal(failed.status, "failed");
    assert.equal(failed.cleanup.status, "incomplete");
    assert.equal(unreached.status, "skipped");
    assert.equal(unreached.skippedBecause, failed.name);
  });

  await check("installed hook rejects staged conflict markers before using any project scripts", () => {
    const root = cliFixture();
    installHook(root);
    const head = git(root, ["rev-parse", "HEAD"]);
    writeFileSync(resolve(root, "input"), "<<<<<<< HEAD\nleft\n=======\nright\n>>>>>>> other\n");
    git(root, ["add", "input"]);
    writeFileSync(resolve(root, "input"), "clean worktree\n");
    const pkgPath = resolve(root, "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    pkg.scripts["check:commit"] = "exit 0";
    writeFileSync(pkgPath, JSON.stringify(pkg));
    const hook = spawnSync("git", ["hook", "run", "pre-commit"], { cwd: root, env: validationEnvironment(), encoding: "utf8" });
    assert.notEqual(hook.status, 0);
    assert.match(hook.stderr + hook.stdout, /leftover conflict marker/);
    assert.equal(git(root, ["rev-parse", "HEAD"]), head);
    assert.equal(existsSync(resolve(root, ".git/validation-reports")), false);
  });

  await check("installed hook uses the default CLI, private dependency installs and staged commit tree", () => {
    const root = cliFixture();
    installHook(root);
    const candidate = git(root, ["write-tree"]);
    writeFileSync(resolve(root, "input"), "unstaged owner work\n");
    for (const script of ["validate-staged.mjs", "validation-execution.mjs", "run-current-acceptance.mjs"]) {
      writeFileSync(resolve(root, "scripts", script), "throw new Error('unstaged validator ran');\n");
    }
    const commit = spawnSync("git", ["commit", "-qm", "candidate"], {
      cwd: root, env: { ...validationEnvironment(), npm_config_offline: "true" }, encoding: "utf8", timeout: 30_000,
    });
    assert.equal(commit.status, 0, commit.stdout + commit.stderr);
    const [folder] = readdirSync(resolve(root, ".git/validation-reports"));
    const report = JSON.parse(readFileSync(resolve(root, ".git/validation-reports", folder, "candidate.json"), "utf8"));
    assert.equal(report.status, "passed"); assert.equal(report.candidateTree, candidate);
    assert.equal(git(root, ["rev-parse", "HEAD^{tree}"]), candidate);
    assert.equal(readFileSync(resolve(root, "input"), "utf8"), "unstaged owner work\n");
    assert.equal(existsSync(resolve(root, "node_modules")), false);
    assert.equal(existsSync(resolve(root, "editors/vscode-hson/node_modules")), false);
    const setup = JSON.parse(readFileSync(report.setupReport, "utf8"));
    assert.deepEqual(setup.stages.map(row => row.status), ["skipped", "passed", "passed"]);
    assert.equal(JSON.parse(readFileSync(report.gateReport, "utf8")).mode, "commit");
    assert.equal(existsSync(report.checkout), false);
    assert(existsSync(report.gateReport));
  });

  await check("failed root install still attempts editor installation and accounts for blocked stages", () => {
    const root = cliFixture({ brokenRootInstall: true });
    const child = spawnSync(process.execPath, ["scripts/validate-staged.mjs"], {
      cwd: root, env: { ...validationEnvironment(), npm_config_offline: "true" }, encoding: "utf8", timeout: 30_000,
    });
    assert.equal(child.status, 1, child.stdout + child.stderr);
    const [folder] = readdirSync(resolve(root, ".git/validation-reports"));
    const report = JSON.parse(readFileSync(resolve(root, ".git/validation-reports", folder, "candidate.json"), "utf8"));
    const setup = JSON.parse(readFileSync(report.setupReport, "utf8"));
    const gate = JSON.parse(readFileSync(report.gateReport, "utf8"));
    assert.deepEqual(setup.stages.slice(1).map(row => row.status), ["failed", "passed"]);
    assert.deepEqual(gate.stages.map(row => row.status), ["skipped", "blocked", "blocked"]);
    assert.equal(existsSync(report.checkout), false);
  });

  for (const brokenRootInstall of [false, true]) await check(
    `${brokenRootInstall ? "root and editor" : "editor-only"} installation failure blocks editor stages and preserves complete reporting`, () => {
    const root = cliFixture({ brokenRootInstall, brokenEditorInstall: true });
    const child = spawnSync(process.execPath, ["scripts/validate-staged.mjs"], {
      cwd: root, env: { ...validationEnvironment(), npm_config_offline: "true" }, encoding: "utf8", timeout: 30_000,
    });
    assert.equal(child.status, 1, child.stdout + child.stderr);
    const [folder] = readdirSync(resolve(root, ".git/validation-reports"));
    const report = JSON.parse(readFileSync(resolve(root, ".git/validation-reports", folder, "candidate.json"), "utf8"));
    const setup = JSON.parse(readFileSync(report.setupReport, "utf8"));
    const gate = JSON.parse(readFileSync(report.gateReport, "utf8"));
    assert.equal(report.status, "failed"); assert.equal(report.exitStatus, 1);
    assert.equal(report.candidateUnchanged, true); assert.equal(report.checkoutRemoved, true);
    assert.equal(existsSync(report.checkout), false);
    assert.deepEqual(setup.stages.map(row => [row.name, row.status]), [
      ["inventory-preflight", "skipped"], ["install-root", brokenRootInstall ? "failed" : "passed"], ["install-editor", "failed"],
    ]);
    assert.deepEqual(gate.stages.map(row => row.status), brokenRootInstall
      ? ["skipped", "blocked", "blocked", "blocked"]
      : ["passed", "passed", "blocked", "passed"]);
    assert.deepEqual(gate.stages.find(row => row.name === "check:editor").blockedBecause,
      brokenRootInstall ? ["install-root", "install-editor"] : ["install-editor"]);
    for (const [ledger, path] of [[setup, report.setupReport], [gate, report.gateReport]]) {
      assert.equal(ledger.status, "failed"); assert.notEqual(ledger.exitStatus, 0); assert(ledger.endedAt);
      assert(ledger.stages.every(row => ["passed", "failed", "blocked", "skipped"].includes(row.status)));
      for (const row of ledger.stages.slice(1).filter(row => row.status !== "blocked")) {
        assert(row.startedAt); assert(row.endedAt); assert(row.log);
        const log = readFileSync(resolve(path, "..", row.log), "utf8");
        if (row.status === "failed") assert(log.length > 0, `${row.name} failure log missing`);
        if (row.name === "last") assert.match(log, /last completed/);
        assert.doesNotMatch(log, /blocked editor stage executed/);
      }
    }
  });

  await check("certification freezes the committed tree and ignores staged and unstaged files", async () => {
    const root = fixture(), commit = git(root, ["rev-parse", "HEAD"]);
    writeFileSync(resolve(root, "input"), "staged\n"); git(root, ["add", "input"]);
    writeFileSync(resolve(root, "input"), "unstaged\n");
    const result = await validateCommitted({ cwd: root, validateSnapshot(snapshot, _reports, _cancelled, mode) {
      assert.equal(mode, "full");
      assert.equal(git(snapshot, ["rev-parse", "HEAD"]), commit);
      assert.equal(readFileSync(resolve(snapshot, "input"), "utf8"), "committed\n");
      return { exitStatus: 0 };
    } });
    assert.equal(result.exitStatus, 1);
    assert.equal(result.report.head, commit);
    assert.equal(result.report.scope.type, "focused");
    assert.equal(result.report.completion.status, "incomplete");
    assert.equal(result.report.committedTree, git(root, ["rev-parse", "HEAD^{tree}"]));
    assert.equal(git(root, ["show", ":input"]), "staged");
    assert.equal(readFileSync(resolve(root, "input"), "utf8"), "unstaged\n");
  });

  await check("public exact-commit entry uses two locked installs and records committed bytes after its ref moves", async () => {
    const root = certificationFixture({ sibling: "reported" }), commit = git(root, ["rev-parse", "HEAD"]);
    git(root, ["branch", "promotion-candidate", commit]);
    writeFileSync(resolve(root, "input"), "later revision\n");
    git(root, ["add", "input"]);
    git(root, ["commit", "-qm", "later target"]);
    const later = git(root, ["rev-parse", "HEAD"]);
    writeFileSync(resolve(root, "caller-note"), "developer's dirty tracked change\n");
    writeFileSync(resolve(root, "developer-output"), "developer output\n");
    const wrongGit = fixture();
    const child = spawn("npm", ["run", "check:certify", "--", "promotion-candidate"], {
      cwd: root, stdio: ["ignore", "pipe", "pipe"],
      env: { ...validationEnvironment(), GIT_DIR: resolve(wrongGit, ".git"), GIT_WORK_TREE: wrongGit,
        GIT_INDEX_FILE: resolve(wrongGit, ".git/index"), NODE_OPTIONS: "--test-name-pattern=excluded",
        HSON_SCOUT_SCENARIO: "excluded", TSX_TSCONFIG_PATH: resolve(wrongGit, "absent.json"),
        npm_config_ignore_scripts: "true", npm_config_cache: resolve(wrongGit, "cache"),
        npm_config_logs_dir: resolve(wrongGit, "logs") },
    });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", data => { output += data; });
    const closed = once(child, "close");
    try {
      await waitFor(() => output.includes("Certifying commit") || child.exitCode !== null);
      assert.match(output, new RegExp("Certifying commit " + commit));
      git(root, ["update-ref", "refs/heads/promotion-candidate", later, commit]);
      const [status] = await closed;
      assert.equal(status, 0, output);
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      await closed;
    }
    const report = certificationReport(root), setup = ledger(report.setupReport), gate = ledger(report.gateReport);
    assert.equal(report.requestedRevision, "promotion-candidate");
    assert.equal(report.head, commit);
    assert.equal(report.committedTree, git(root, ["rev-parse", commit + "^{tree}"]));
    assert.equal(report.scope.type, "full");
    assert.deepEqual(report.scope.stages, gate.stages.slice(1).map(row => row.name));
    assert.equal(report.toolchain.node, process.version);
    assert.equal(report.toolchain.platform, process.platform);
    assert.match(report.toolchain.git, /^git version /);
    assert.match(report.toolchain.npm, /^\d+\./);
    assert(report.checkoutVerified && report.checkoutRemoved);
    assert.equal(existsSync(report.checkout), false);
    assert.equal(existsSync(resolve(root, "installed.json")), false);
    assert.equal(existsSync(resolve(root, "editors/vscode-hson/installed.json")), false);
    assert.equal(readFileSync(resolve(root, "caller-note"), "utf8"), "developer's dirty tracked change\n");
    assert.deepEqual(setup.stages.slice(1).map(row => row.status), ["passed", "passed"]);
    for (const row of setup.stages.slice(1)) assert.match(readFileSync(resolve(report.setupReport, "..", row.log), "utf8"), /locked preparation completed/);
    assert.deepEqual(gate.stages.map(row => row.completion.witness), [
      "validated-inventory", "suite-terminal", "suite-terminal", "suite-terminal", "suite-terminal", "suite-terminal",
    ]);
    const completion = gate.stages.find(row => row.name === "test:witness").caseCompletion;
    assert.equal(completion.suitesCompleted, 2);
    assert(completion.suites.every(suite => suite.casesCompleted === 1));
    assert.equal(report.completion.status, "passed");
    assert.deepEqual(await promotionEligibility(report, { cwd: root, target: "promotion-candidate" }),
      { eligible: false, reason: "target-moved", testedCommit: commit, targetCommit: later });
    assert.deepEqual(await promotionEligibility(report, { cwd: root, target: commit }), { eligible: true, targetCommit: commit });
  });

  for (const lostInstall of ["root", "editor"]) await check("exact certification collects independent work after " + lostInstall + " preparation fails", async () => {
    const root = certificationFixture({ lostInstall });
    const issue = spawnSync(process.execPath, ["scripts/run-current-acceptance.mjs", "full"], {
      cwd: root, env: validationEnvironment(), encoding: "utf8", timeout: 30_000,
    });
    assert.equal(issue.status, 1, issue.stdout + issue.stderr);
    const report = certificationReport(root), setup = ledger(report.setupReport), gate = ledger(report.gateReport);
    assert.equal(report.completion.status, "incomplete");
    assert.deepEqual(setup.stages.slice(1).map(row => row.status), lostInstall === "root" ? ["failed", "passed"] : ["passed", "failed"]);
    assert(gate.stages.find(row => row.name === "check:editor-preparation").blockedBecause.includes("install-" + lostInstall));
    if (lostInstall === "editor") {
      assert.deepEqual(gate.stages.find(row => row.name === "check:editor-transitive").blockedBecause, ["install-editor"]);
      assert.equal(gate.stages.find(row => row.name === "check:source").status, "passed");
      assert.equal(gate.stages.find(row => row.name === "check:independent").status, "passed");
    } else {
      assert.equal(gate.stages[0].status, "blocked");
      const builtIn = gate.stages.find(row => row.name === "test:test-events");
      assert.equal(builtIn.status, "passed");
      assert.equal(builtIn.completion.witness, "suite-terminal");
      assert.match(readFileSync(resolve(report.gateReport, "..", builtIn.log), "utf8"), /test event emitter acceptance passed/);
      assert(gate.stages.slice(1).filter(row => row !== builtIn).every(row => row.status === "blocked"));
    }
    assert.equal((await promotionEligibility(report, { cwd: root, target: "HEAD" })).eligible, false);
  });

  for (const [options, name, state] of [
    [{ witness: "missing" }, "test:witness", "incomplete"],
    [{ witness: "unfinished" }, "test:witness", "incomplete"],
    [{ witness: "skip" }, "test:witness", "skipped"],
    [{ witness: "unavailable" }, "test:witness", "unavailable"],
    [{ sibling: "browser" }, "test:witness", "unknown"],
    [{ sibling: "acceptance" }, "test:witness", "unknown"],
    [{ native: "child-tap" }, "test:native", "unknown"],
    [{ native: "early" }, "test:native", "unknown"],
    [{ native: "with-legacy" }, "test:native", "unknown"],
    [{ opaqueTool: true }, "check:hson-diagnostics", "unknown"],
  ]) await check("exact certification rejects " + state + " evidence from " + name + " " + JSON.stringify(options), async () => {
    const root = certificationFixture(options);
    const result = await validateCommitted({ cwd: root });
    assert.equal(result.exitStatus, 1);
    assert.equal(result.report.status, "failed");
    const gate = ledger(result.report.gateReport);
    const row = gate.stages.find(row => row.name === name);
    assert.equal(row.completion.status, state);
    if (options.opaqueTool) assert.equal(row.exitStatus, 0);
    if (options.sibling || options.native === "with-legacy") assert.equal(row.caseCompletion.suitesCompleted, 1);
    if (options.native === "child-tap") assert.match(readFileSync(resolve(result.report.gateReport, "..", row.log), "utf8"), /# pass 1/);
    assert.equal(gate.stages.find(row => row.name === "check:independent").status, "passed");
    assert.equal((await promotionEligibility(result.report, { cwd: root, target: "HEAD" })).eligible, false);
  });

  for (const [options, expectedSetup] of [
    [{ missingManifest: "editor" }, /Missing committed editor preparation files: package\.json/],
    [{ malformedEditor: "failed-install" }, null],
    [{ malformedEditor: "passed-install" }, /Cannot identify the installed esbuild version/],
  ]) await check("editor preparation preserves its failure and independent work " + JSON.stringify(options), async () => {
    const root = certificationFixture(options);
    const result = await validateCommitted({ cwd: root });
    const [, rootInstall, editorInstall] = ledger(result.report.setupReport).stages;
    assert.equal(rootInstall.status, "passed");
    assert.equal(editorInstall.status, "failed");
    assert.equal(result.exitStatus, expectedSetup ? 1 : 7);
    if (expectedSetup) assert.match(editorInstall.error, expectedSetup);
    else {
      assert.equal(editorInstall.exitStatus, 7);
      assert.equal(editorInstall.error, undefined);
    }
    if (options.missingManifest) assert.equal(editorInstall.log, undefined);
    assert.equal(result.report.toolchain.packages.editor, undefined);
    const gate = ledger(result.report.gateReport);
    assert.deepEqual(gate.stages.find(row => row.name === "check:editor-transitive").blockedBecause, ["install-editor"]);
    assert.equal(gate.stages.find(row => row.name === "check:independent").status, "passed");
  });

  await check("a missing root manifest still allows independent editor preparation", async () => {
    const result = await validateCommitted({ cwd: certificationFixture({ missingManifest: "root" }) });
    const [, rootInstall, editorInstall] = ledger(result.report.setupReport).stages;
    assert.equal(rootInstall.status, "failed");
    assert.match(rootInstall.error, /Missing committed root preparation files: package\.json/);
    assert.equal(editorInstall.status, "passed");
    assert.equal(result.report.gateReport, undefined);
    assert.equal(result.report.completion.status, "incomplete");
  });

  for (const witness of ["drift", "attributes"]) await check("exact certification stops further gate work after " + witness, async () => {
    const root = certificationFixture({ witness });
    const result = await validateCommitted({ cwd: root });
    const gate = ledger(result.report.gateReport);
    assert.equal(gate.stages.find(row => row.name === "test:witness").failureKind, "checkout-integrity");
    assert.equal(gate.stages.find(row => row.name === "check:independent").skippedBecause, "test:witness");
    assert.equal(result.report.status, "failed");
    assert.equal(result.report.checkoutVerified, undefined);
    assert.equal(existsSync(result.report.checkout), false);
    assert.equal(readFileSync(resolve(root, "input"), "utf8"), "committed\n");
    assert.equal((await promotionEligibility(result.report, { cwd: root, target: "HEAD" })).eligible, false);
    if (witness === "attributes") assert.match(result.report.error, /checkout attributes changed/);
  });

  await check("exact certification stops after preparation changes tracked source", async () => {
    const result = await validateCommitted({ cwd: certificationFixture({ setupDrift: true }) });
    const [, rootInstall, editorInstall] = ledger(result.report.setupReport).stages;
    assert.equal(rootInstall.failureKind, "checkout-integrity");
    assert.equal(editorInstall.skippedBecause, "install-root");
    assert.equal(result.report.gateReport, undefined);
    assert.equal(result.report.status, "failed");
  });

  await check("invalid inventory still records scoped host availability before ready work runs", async () => {
    const root = realpathSync(certificationFixture());
    const required = "loopback-listener";
    const builtin = "test:test-events";
    const result = await runStages({
      mode: "full", root, configuration: {}, identity: { fixture: true },
      reportRoot: resolve(root, ".git/reports"), collectAll: true, captureOutput: true,
      stages: [
        stage("test:loopback", "throw Error('unavailable host stage launched')"),
        { name: builtin, command: rootIndependentCommands[builtin], executable: process.execPath, args: ["tests/test-events.acceptance.mjs"] },
      ],
      preflight: () => ({ suites: [], commands: {
        "test:loopback": { requirements: [required] },
        [builtin]: { suites: ["tests/test-events.acceptance.mjs"], caseReporting: true },
      } }),
      checkInventory() { throw Error("Editor manifest missing"); },
      certification: {
        rootReady: true, editorReady: false, environment: validationEnvironment,
        async probeHosts(requirements) {
          assert.deepEqual([...requirements], [required]);
          return { [required]: { status: "unavailable", reason: "Fixture denied IPv4 bind" } };
        },
      },
    });
    const [preflight, host, ready] = result.report.stages;
    assert.equal(result.exitStatus, 1);
    assert.match(preflight.error, /Editor manifest missing/);
    assert.equal(host.status, "unavailable");
    assert.equal(host.unavailableBecause[required], "Fixture denied IPv4 bind");
    assert.equal(host.log, undefined);
    assert.equal(ready.status, "passed", JSON.stringify(ready));
    assert.equal(ready.completion.witness, "suite-terminal");
  });

  await check("exact certification interruption leaves no successful certificate or owned checkout", async () => {
    const root = certificationFixture({ witness: "wait" });
    const child = spawn(process.execPath, ["scripts/run-current-acceptance.mjs", "certify", "HEAD"], {
      cwd: root, env: validationEnvironment(), stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", data => { output += data; });
    const closed = once(child, "close");
    try {
      await waitFor(() => output.includes("test:witness") || child.exitCode !== null);
      assert.equal(child.exitCode, null, output);
      child.kill("SIGTERM");
      assert.equal((await closed)[0], 143, output);
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      await closed;
    }
    const report = certificationReport(root);
    assert.equal(report.status, "cancelled");
    assert.equal(report.completion.status, "incomplete");
    assert.equal(existsSync(report.checkout), false);
    assert.equal((await promotionEligibility(report, { cwd: root, target: "HEAD" })).eligible, false);
  });

  await check("exact staged snapshot, concurrent edits, private generated output and durable logs", async () => {
    const root = fixture();
    writeFileSync(resolve(root, ".gitattributes"), "input text eol=crlf export-ignore\n");
    git(root, ["add", ".gitattributes"]);
    writeFileSync(resolve(root, "input"), "staged\n"); git(root, ["add", "input"]);
    const tree = git(root, ["write-tree"]);
    writeFileSync(resolve(root, "input"), "unstaged\n");
    writeFileSync(resolve(root, "untracked"), "owner file");
    mkdirSync(resolve(root, "dist")); writeFileSync(resolve(root, "dist/owner"), "owner output");
    let checkout;
    const result = await validateStaged({ cwd: root, validateSnapshot: async (snapshot, reports) => {
      checkout = snapshot;
      assert.equal(readFileSync(resolve(snapshot, "input"), "utf8"), "staged\n");
      assert.equal(existsSync(resolve(snapshot, "untracked")), false);
      assert.equal(existsSync(resolve(snapshot, "dist")), false);
      assert.equal(git(snapshot, ["write-tree"]), tree);
      const running = run(snapshot, reports, [stage("output", `import {mkdirSync,writeFileSync} from 'node:fs';
        mkdirSync('dist'); mkdirSync('.hson'); mkdirSync('node_modules');
        writeFileSync('dist/generated','private'); writeFileSync('.hson/generated','private');
        writeFileSync('ready','ready'); console.log('complete stdout'); console.error('complete stderr');
        setTimeout(()=>{},150);`)]);
      await waitFor(() => existsSync(resolve(snapshot, "ready")));
      writeFileSync(resolve(root, "input"), "concurrent owner edit\n");
      const gate = await running;
      return { exitStatus: gate.exitStatus, gateReport: gate.reportPath };
    } });
    assert.equal(result.exitStatus, 0);
    assert.equal(result.report.candidateTree, tree);
    assert.equal(existsSync(checkout), false);
    assert.equal(readFileSync(resolve(root, "input"), "utf8"), "concurrent owner edit\n");
    assert.equal(readFileSync(resolve(root, "dist/owner"), "utf8"), "owner output");
    assert.equal(existsSync(resolve(root, "dist/generated")), false);
    assert.equal(existsSync(resolve(root, ".hson")), false);
    assert.equal(existsSync(resolve(root, "node_modules")), false);
    const ledger = JSON.parse(readFileSync(result.report.gateReport, "utf8"));
    const log = readFileSync(resolve(result.report.gateReport, "..", ledger.stages[1].log), "utf8");
    assert.match(log, /complete stdout/); assert.match(log, /complete stderr/);
    assert(ledger.endedAt); assert(ledger.stages.every(row => row.status === "passed"));
    assert.equal(git(root, ["write-tree"]), tree);
  });

  await check("independent failures collected; dependencies blocked; later work runs", async () => {
    const root = fixture(), reports = resolve(root, ".git/reports");
    const result = await run(root, reports, [
      stage("build", "process.exit(7)"), stage("independent", "process.exit(9)"),
      stage("dependent", "throw Error('must never run')", { dependsOn: ["build"] }),
      stage("last", "console.log('last ran')"),
    ]);
    assert.notEqual(result.exitStatus, 0);
    assert.deepEqual(result.report.stages.slice(1).map(row => row.status), ["failed", "failed", "blocked", "passed"]);
    assert.deepEqual(result.report.stages[3].blockedBecause, ["build"]);
    const preflight = await run(root, reports, [stage("independent", "process.exit(0)")], {
      preflight() { throw Error("inventory broken"); },
    });
    assert.equal(preflight.report.stages[0].status, "failed");
    assert.equal(preflight.report.stages[1].status, "passed"); assert.notEqual(preflight.exitStatus, 0);
  });

  await check("discovered root-build dependency survives failed inventory validation", async () => {
    const root = fixture();
    const result = await run(root, resolve(root, ".git/reports"), [stage("build", "process.exit(7)"),
      stage("consumer", "throw Error('must never run')"), stage("independent", "process.exit(0)")], {
      preflight: () => ({ commands: { consumer: { prerequisites: ["root build output"] } } }),
      checkInventory() { throw Error("inventory rejected"); },
    });
    assert.equal(result.report.stages[0].status, "failed");
    assert.deepEqual(result.report.stages.slice(1).map(row => row.status), ["failed", "blocked", "passed"]);
  });

  for (const inventoryFails of [false, true]) await check(
    `build-dependent commit stages are blocked when build fails${inventoryFails ? " and inventory cannot load" : ""}`, async () => {
      const calls = [];
      const result = await runAcceptance("commit", { collectAll: true, reportRoot: resolve(temporary, "commit-dependencies"),
        identity: { fixture: true }, preflight() {
          if (inventoryFails) throw Error("inventory could not load");
          return { errors: [] };
        },
        execute(_command, [entry, name]) {
          if (entry === "scripts/run-node-tests.mjs") {
            calls.push("node:" + name);
            return { status: 0, nativeResult: { status: "passed", files: 2, passed: 2 } };
          }
          calls.push(name);
          return { status: name === "build" ? 7 : 0 };
        },
      });
      const blocked = ["build:schema-fixtures", "check:tests", "check:editor", "check:entrypoints", "node:staged-dist"];
      assert.notEqual(result.exitStatus, 0);
      assert.equal(result.report.stages[0].status, inventoryFails ? "failed" : "passed");
      assert.equal(result.report.stages[1].status, "failed");
      assert.deepEqual(result.report.stages.filter(row => row.status === "blocked").map(row => row.name), blocked);
      for (const row of result.report.stages.filter(row => blocked.includes(row.name))) {
        assert.deepEqual(row.blockedBecause, [row.name === "check:tests" ? "build:schema-fixtures" : "build"]);
        assert.equal(row.startedAt, undefined);
      }
      assert.deepEqual(calls, ["build", "check:source", "check:tooling", "node:staged-source"]);
    });

  for (const change of ["index", "HEAD", "branch"]) await check(`${change} changes reject success for the captured candidate`, async () => {
    const root = fixture();
    const result = await validateStaged({ cwd: root, validateSnapshot: async () => {
      if (change === "branch") git(root, ["checkout", "-qb", "other"]);
      else {
        writeFileSync(resolve(root, "input"), "changed\n"); git(root, ["add", "input"]);
        if (change === "HEAD") git(root, ["commit", "-qm", "changed"]);
      }
      return { exitStatus: 0 };
    } });
    assert.equal(result.exitStatus, 1); assert.equal(result.report.candidateUnchanged, false);
    assert.equal(existsSync(result.report.checkout), false);
    assert.match(result.report.error, /candidate or HEAD changed/);
  });

  await check("alternate hook index is captured and children cannot inherit it", async () => {
    const root = fixture(), index = resolve(root, ".git/alternate-index");
    git(root, ["read-tree", "HEAD"], { GIT_INDEX_FILE: index });
    writeFileSync(resolve(root, "input"), "alternate\n");
    git(root, ["add", "input"], { GIT_INDEX_FILE: index });
    const previous = process.env.GIT_INDEX_FILE;
    process.env.GIT_INDEX_FILE = index;
    try {
      const result = await validateStaged({ cwd: root, validateSnapshot: async (snapshot, reports) => {
        assert.equal(readFileSync(resolve(snapshot, "input"), "utf8"), "alternate\n");
        return run(snapshot, reports, [stage("clean-environment", `
          import {realpathSync} from 'node:fs';
          if(Object.keys(process.env).some(n=>n.startsWith('GIT_'))) process.exit(5);
          if(realpathSync(process.env.PWD)!==process.cwd() || realpathSync(process.env.INIT_CWD)!==process.cwd()) process.exit(6);`)]);
      } });
      assert.equal(result.exitStatus, 0);
      assert.equal(git(root, ["show", ":input"]), "committed");
    } finally {
      if (previous === undefined) delete process.env.GIT_INDEX_FILE; else process.env.GIT_INDEX_FILE = previous;
    }
  });

  await check("concurrent invocations own separate checkouts and persistent reports", async () => {
    const root = fixture(), runner = resolve(temporary, "concurrent.mjs");
    writeFileSync(runner, `import {validateStaged} from ${JSON.stringify(pathToFileURL(resolve(sourceRoot, "scripts/validate-staged.mjs")).href)};
import {runStages} from ${JSON.stringify(pathToFileURL(resolve(sourceRoot, "scripts/validation-execution.mjs")).href)};
const result=await validateStaged({cwd:${JSON.stringify(root)},validateSnapshot:(snapshot,reports)=>runStages({
root:snapshot,reportRoot:reports,mode:'overlap',identity:{fixture:true},configuration:{},preflight(){},
stages:[${JSON.stringify(stage("overlap", "setTimeout(()=>{},250)"))}]})});process.exitCode=result.exitStatus;`);
    const outputs = ["", ""];
    const children = [0, 1].map(index => {
      const child = spawn(process.execPath, [runner], { env: validationEnvironment(), stdio: ["ignore", "pipe", "pipe"] });
      for (const stream of [child.stdout, child.stderr]) stream.on("data", data => { outputs[index] += data; });
      return child;
    });
    const exits = children.map(child => once(child, "exit"));
    try {
      await waitFor(() => children.every(child => child.exitCode !== null || child.signalCode !== null));
      for (const [index, result] of (await Promise.all(exits)).entries()) assert.equal(result[0], 0, outputs[index]);
    } finally {
      for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
      await Promise.all(exits);
    }
    const parent = resolve(root, ".git/validation-reports"), folders = readdirSync(parent);
    assert.equal(folders.length, 2);
    const checkouts = new Set();
    for (const folder of folders) {
      const report = JSON.parse(readFileSync(resolve(parent, folder, "candidate.json"), "utf8"));
      checkouts.add(report.checkout);
      assert.equal(report.status, "passed"); assert(existsSync(report.gateReport));
      assert.equal(existsSync(report.checkout), false);
    }
    assert.equal(checkouts.size, 2);
  });

  await check("exceptions fail closed, persist diagnostics and remove checkout", async () => {
    const result = await validateStaged({ cwd: fixture(), validateSnapshot() { throw Error("synthetic exception"); } });
    assert.equal(result.exitStatus, 1); assert.match(result.report.error, /synthetic exception/);
    assert.equal(existsSync(result.report.checkout), false); assert(existsSync(result.reportPath));
  });

  await check("tracked symlinks are rejected before executing candidate commands", async () => {
    const root = fixture();
    const { symlinkSync } = await import("node:fs");
    symlinkSync("/tmp", resolve(root, "escape")); git(root, ["add", "escape"]);
    const result = await validateStaged({ cwd: root, validateSnapshot() { assert.fail("unsafe candidate executed"); } });
    assert.equal(result.exitStatus, 1); assert.match(result.report.error, /symlinks or submodules/);
    assert.equal(existsSync(result.report.checkout), false);
  });

  await check("successful stages reap background descendants before running independent work", async () => {
    if (process.platform === "win32") return;
    const root = fixture(), pidFile = resolve(root, "background.pid");
    let pid;
    try {
      const result = await run(root, resolve(root, ".git/reports"), [stage("background", `
        import {spawn} from 'node:child_process'; import {writeFileSync} from 'node:fs';
        const child=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"],{stdio:'ignore'});
        setTimeout(()=>{writeFileSync('background.pid',String(child.pid));process.exit(0)},150);`),
        stage("after-cleanup", "process.exit(0)")]);
      pid = Number(readFileSync(pidFile, "utf8"));
      assert.equal(result.exitStatus, 0);
      assert.equal(result.report.stages[1].cleanup.status, "complete");
      assert.equal(result.report.stages[2].status, "passed");
      assert.equal(alive(pid), false);
    } finally {
      if (!pid && existsSync(pidFile)) pid = Number(readFileSync(pidFile, "utf8"));
      if (pid) { try { process.kill(pid, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") throw error; } }
    }
  });

  for (const signal of ["SIGINT", "SIGTERM"]) await check(`${signal} interrupts owned descendants, preserves reports and cleans checkout`, async () => {
    if (process.platform === "win32") return;
    const root = fixture(), ready = resolve(root, "ready.json"), script = resolve(temporary, `cancel-${signal}.mjs`);
    writeFileSync(script, `import {validateStaged} from ${JSON.stringify(pathToFileURL(resolve(sourceRoot, "scripts/validate-staged.mjs")).href)};
import {runStages} from ${JSON.stringify(pathToFileURL(resolve(sourceRoot, "scripts/validation-execution.mjs")).href)};
const result=await validateStaged({cwd:${JSON.stringify(root)},validateSnapshot:async(snapshot,reports)=>{
return runStages({root:snapshot,reportRoot:reports,mode:'cancel',identity:{fixture:true},configuration:{},preflight(){},collectAll:true,captureOutput:true,stages:[
${JSON.stringify(stage("wait", `import {spawn} from 'node:child_process'; import {writeFileSync} from 'node:fs';
const leaf=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"],{stdio:'ignore'});
setTimeout(()=>writeFileSync(${JSON.stringify(ready)},JSON.stringify({leader:process.pid,leaf:leaf.pid})),100);
setInterval(()=>{},1000);`))},${JSON.stringify(stage("never", "process.exit(0)"))}]});}});
process.exitCode=result.exitStatus;`);
    const child = spawn(process.execPath, [script], { env: validationEnvironment(), stdio: "ignore" });
    const exited = once(child, "exit");
    let pids;
    try {
      await waitFor(() => existsSync(ready)); pids = JSON.parse(readFileSync(ready, "utf8"));
      child.kill(signal);
      await waitFor(() => child.exitCode !== null || child.signalCode !== null);
      const [status] = await exited; assert.equal(status, signal === "SIGINT" ? 130 : 143);
      await waitFor(() => !alive(pids.leader) && !alive(pids.leaf));
      const parent = resolve(root, ".git/validation-reports"), [folder] = readdirSync(parent);
      const report = JSON.parse(readFileSync(resolve(parent, folder, "candidate.json"), "utf8"));
      assert.equal(report.status, "cancelled"); assert.equal(existsSync(report.checkout), false);
      const ledger = JSON.parse(readFileSync(report.gateReport, "utf8"));
      assert.deepEqual(ledger.stages.slice(1).map(row => row.status), ["cancelled", "skipped"]);
      assert(!ledger.stages.some(row => ["running", "pending"].includes(row.status)));
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      if (pids) for (const pid of Object.values(pids)) { try { process.kill(pid, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") throw error; } }
      await exited;
    }
  });

  await check("required gate stages preserve package commands and require their prepared outputs", async () => {
    const root = fixture();
    const manifest = readFileSync(resolve(sourceRoot, "package.json"), "utf8");
    writeFileSync(resolve(root, "package.json"), manifest);
    const { scripts } = JSON.parse(manifest);
    const names = gateCommands(scripts, "check");
    assert.deepEqual(names, [...ordinary]);
    const calls = [];
    const result = await runAcceptance("check", { root, collectAll: true, reportRoot: resolve(temporary, "inventory"),
      identity: { fixture: true }, preflight: () => ({ errors: [] }),
      execute: async (executable, args) => { calls.push([executable, args]); return { status: args[1] === "build" ? 0 : 17 }; } });
    const rows = result.report.stages.slice(1);
    assert.deepEqual(rows.map(row => row.name), names);
    assert.deepEqual(rows.map(row => row.command), names.map(name => acceptanceCommand(scripts, name)));
    assert.deepEqual(calls, rows.filter(row => row.startedAt).map(({ name }) => name.startsWith("node:")
      ? [process.execPath, ["scripts/run-node-tests.mjs", name.slice(5)]] : ["npm", ["run", name]]));
    const build = rows.find(row => row.name === "build");
    assert.equal(build.status, "failed");
    assert.match(build.error, /Build did not produce dist\/index\.js/);
    assert.deepEqual(rows.find(row => row.name === "pack:validation").blockedBecause, ["build"]);
    assert.deepEqual(rows.find(row => row.name === "node:packed").blockedBecause, ["pack:validation"]);
    assert(calls.some(([, args]) => args[1] === "standalone"));
  });
  console.log(JSON.stringify({ validationOrchestration: "passed", checks }));
} finally { rmSync(temporary, { recursive: true, force: true }); }

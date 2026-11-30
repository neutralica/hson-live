import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as config from "./validation-config.mjs";
import { runStages } from "./validation-execution.mjs";
import { validateCommitted, validateSweep } from "./validate-staged.mjs";

const repositoryRoot = resolve(import.meta.dirname, "..");


export function commandTimeout(mode, index, name, ordinaryCount) {
  const timedGateStage = mode === "extended" || ["full", "sweep"].includes(mode) && index >= ordinaryCount;
  if (!timedGateStage) return 0;
  // The sweep can still compare commits that registered the analyzer directly.
  return name === "test:hson-schema-analyzer" ? 240_000 : 180_000;
}

export function acceptanceStages(names, scripts, mode, settings, certification) {
  const { ordinary, rootBuildConsumers = [], editorPreparationConsumers = [], rootIndependentCommands = {},
    artifactDependencies = {}, artifactOutputs = {} } = settings;
  const ordinaryCount = ordinary.length + Number(mode === "full" && names.includes("check:source"));
  return names.map((name, index) => {
    const command = settings.acceptanceCommand?.(scripts, name) ?? scripts[name];
    const family = settings.nativeTestFamilies?.[name];
    if (family) {
      return { name, command, executable: process.execPath,
        args: ["scripts/run-node-tests.mjs", name.slice(5)], nativeTests: true,
        dependsOn: family.dependsOn, timeout: family.timeout,
        preparation: family.standalone ? [] : family.editor ? ["install-root", "install-editor"] : ["install-root"] };
    }
    const host = ["sweep", "commit"].includes(mode) ? undefined
      : settings.hostTest?.(name, command) ?? settings.projectTest?.(name, command);
    if (host) {
      const dependsOn = [...(artifactDependencies[name] ?? []), ...(host.dependsOn ?? [])];
      if (rootBuildConsumers.includes(name)) dependsOn.unshift("build");
      const preparation = host.editor && !host.file ? ["install-editor"]
        : host.editor || host.editorInstall || editorPreparationConsumers.includes(name) || name === "test:schema-editor-tsserver"
          ? ["install-root", "install-editor"] : ["install-root"];
      const args = host.file
        ? ["--host-file", host.typescript ? "typescript" : "javascript", host.file, ...host.argv] : host.argv;
      return { name, command, executable: process.execPath, nativeTests: true, args: ["scripts/run-node-tests.mjs", ...args],
        dependsOn, preparation, requirements: host.requirements,
        hostEnvironment: host.requireNativeTyping ? { HSON_REQUIRE_NATIVE_TYPING: "1" } : undefined,
        continueOnFailure: true, timeout: host.editor ? 240_000 : 180_000 };
    }
    const editorCommand = command?.startsWith("npm --prefix editors/vscode-hson ");
    const editorNeeded = editorCommand || editorPreparationConsumers.includes(name);
    const hasLifecycle = Boolean(scripts["pre" + name] || scripts["post" + name]);
    const rootIndependent = !hasLifecycle && command && Object.hasOwn(rootIndependentCommands, name) && rootIndependentCommands[name] === command;
    const dependsOn = [...(artifactDependencies[name] ?? [])];
    if (rootBuildConsumers.includes(name)) dependsOn.unshift("build");
    return { name, command, dependsOn, artifacts: artifactOutputs[name],
      ...(certification && !rootIndependent ? { preparation: editorNeeded ? ["install-root", "install-editor"] : ["install-root"] } : {}),
      ...(certification && rootIndependent ? { fallbackRegistration: { suites: [command.split(" ")[1]], caseReporting: true } } : {}),
      ...(certification && hasLifecycle ? { hasLifecycle } : {}),
      continueOnFailure: mode === "extended" || mode === "full" && index >= ordinaryCount,
      timeout: commandTimeout(mode, index, name, ordinaryCount) };
  });
}

export async function runAcceptance(mode, options = {}) {
  const root = options.root ?? repositoryRoot;
  const fromCheckout = name => pathToFileURL(resolve(root, "scripts", name)).href;
  const settings = mode === "sweep" ? await import(fromCheckout("validation-config.mjs")) : config;
  const scripts = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).scripts;
  const gates = Object.fromEntries(["check", "full", "extended", "commit"].map(gate => [gate, settings.gateCommands(scripts, gate)]));
  // The invoking sweep policy keeps the comparison selection on older commits,
  // whose configuration only has a "full" gate.
  const names = mode === "sweep" ? gates.full.filter(name => name !== "check:source") : gates[mode];
  const certification = options.certification;
  const stages = acceptanceStages(names, scripts, mode, settings, certification);
  return runStages({ root, mode, stages,
    preflight: certification && !certification.rootReady ? undefined
      : async () => (await import(fromCheckout("validation-inventory.mjs"))).createInventory(), checkInventory: settings.assertInventory,
    ...(certification && !certification.rootReady ? { identity: { ...certification.toolchain, packages: certification.packages } } : {}),
    collectAll: mode === "check",
    configuration: { gates, commands: Object.fromEntries(stages.map(({ name, command }) => [name, command])) },
    ...options });
}

async function main() {
  const mode = process.argv[2];
  if (mode === "--preflight") {
    try {
      const { createInventory } = await import("./validation-inventory.mjs");
      const inventory = config.assertInventory(createInventory());
      const gate = process.argv.find(arg => arg.startsWith("--gate="))?.slice(7);
      if (gate && !inventory.gates[gate]) throw new Error(`Unknown preflight gate: ${gate}`);
      if (process.argv.includes("--json")) console.log(JSON.stringify(inventory, null, 2));
      else console.log(JSON.stringify({ inventory: "passed", suites: inventory.suites.length,
        commands: Object.fromEntries(Object.entries(inventory.gates).map(([name, commands]) => [name, commands.length])),
        gateRequirements: inventory.gateRequirements, missingLegacyMetadata: inventory.metadataMissing.length,
        metadataPolicy: inventory.metadataPolicy, existingRepeatedBodies: inventory.duplicates }));
    } catch (error) { console.error(error.message); process.exitCode = 1; }
  } else if ((mode === "full" && process.argv.length === 3) || (mode === "certify" && process.argv.length === 4)) {
    process.exitCode = (await validateCommitted({ revision: process.argv[3] })).exitStatus;
  } else if (mode === "sweep") {
    process.exitCode = (await validateSweep(runAcceptance)).exitStatus;
  } else if (["check", "extended"].includes(mode)) {
    const result = await runAcceptance(mode);
    process.exitCode = result.exitStatus;
  } else {
    console.error("Usage: run-current-acceptance.mjs check|full|certify <commit>|sweep|extended|--preflight [--gate=full|extended|check|commit] [--json]");
    process.exitCode = 1;
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();

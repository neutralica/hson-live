import { isDeepStrictEqual } from "node:util";

export function integrationPlan(npmScript, { install = true, offline = false } = {}) {
  const npm = (...args) => [npmScript, ...args];
  const build = script => npm("run", script);
  const node = (...args) => ["--unhandled-rejections=strict", ...args];
  const ci = ["ci", "--no-audit", "--no-fund", ...(offline ? ["--offline"] : [])];
  return [
    ["prepare", [
      ...(install ? [
        ["root locked install", npm(...ci)],
        ["editor locked install", npm("--prefix", "editors/vscode-hson", ...ci)],
      ] : []),
      ["root build", build("build")],
      ["editor and plugin typecheck", build("check:editor")],
      ["editor and plugin build", build("build:editor")],
      ["adapter fixture build", build("build:editor-tests")],
    ]],
    ["public", [
      ["construction-and-interchange", node("tests/pilot/public.mjs"), "ipc"],
      ["downstream-types", node("tests/pilot/types.mjs")],
    ]],
    ["state", [
      ["authority-and-recovery", node("tests/pilot/state.mjs"), "ipc"],
    ]],
    ["web", [
      ["native-livehost", node("tests/pilot/web.mjs"), "host"],
      ["window-and-worker", node("scripts/run-transform-trust-ingress-browser.mjs", "--ordinary"), "host"],
    ]],
    ["editor", [
      ["stock-tsserver", node("tests/pilot/tsserver.mjs"), "host"],
      ["restricted-adapter", node("editors/vscode-hson/.test-dist/local-host-extension.local-host.test.cjs", "--ordinary"), "ipc"],
    ]],
  ];
}

export function completedWitness(name, requirement, result) {
  return !requirement || (result?.witness === name &&
    (requirement !== "host" || (Number.isSafeInteger(result.pid) && result.pid > 0)));
}

export class VerificationError extends Error {
  constructor(code, detail) {
    super(detail);
    this.code = code;
  }
}

export function requireCompletedIntegration(plan, groups) {
  if (!Array.isArray(groups) || plan.length !== groups.length) {
    throw new VerificationError("incomplete certification", "Required verification groups are missing or unexpected");
  }
  for (const [[name, commands], group] of plan.map((entry, index) => [entry, groups[index]])) {
    if (group?.name !== name || !Array.isArray(group.results) || group.results.length !== commands.length) {
      throw new VerificationError("incomplete certification", `Required results for ${name} are missing or unexpected`);
    }
    for (const [[witness, args, requirement], result] of commands.map((entry, index) => [entry, group.results[index]])) {
      if (result?.name !== witness || !isDeepStrictEqual(result.command, args)) {
        throw new VerificationError("incomplete certification", `Recorded witness or command differs for ${witness}`);
      }
      if (result.cleaned !== true) {
        throw new VerificationError("incomplete process cleanup", `${witness} has no clean process-group completion`);
      }
      if (result.status !== "passed" || result.exit !== 0 || result.signal !== null) {
        throw new VerificationError("failed certification", `${witness} did not pass (exit ${result.exit}, signal ${result.signal})`);
      }
      if (!completedWitness(witness, requirement, result.completion)) {
        throw new VerificationError("missing completion evidence", `${witness} lacks its required positive completion`);
      }
    }
  }
}

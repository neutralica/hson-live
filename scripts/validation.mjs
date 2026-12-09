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

export function completedIntegration(plan, groups) {
  return Array.isArray(groups) && plan.length === groups.length && plan.every(([name, commands], index) => {
    const group = groups[index];
    return group?.name === name && Array.isArray(group.results) && group.results.length === commands.length &&
      commands.every(([name, args, requirement], index) => {
        const result = group.results[index];
        return result?.name === name && isDeepStrictEqual(result.command, args) && result.status === "passed" &&
          result.exit === 0 && result.signal === null && result.cleaned === true &&
          completedWitness(name, requirement, result.completion);
      });
  });
}

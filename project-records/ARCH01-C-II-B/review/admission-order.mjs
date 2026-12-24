import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const repo = resolve(process.argv[2]);
const load = path => import(pathToFileURL(resolve(repo, "dist", path)).href);
const { read_executable_application } = await load("internal/executable-application.js");
const { executable_receiving } = await load("internal/executable-receiving.js");
const marker = "baseline".endsWith(repo.split("/").at(-1));
const { bind_authored_executable } = marker ? {} : await load("internal/executable-authored-binding.js");
const { browserQueryResults } = await load("api/continuation/closed/browser-query-results.js");
const { browserExecutableGraph } = await load("api/continuation/closed/browser-executable-graph.js");
const { readBrowserQueryLayout } = await load("internal/browser-query-plan.js");

function firstError(attempt) {
  try { attempt(); }
  catch (cause) { assert.ok(cause instanceof TypeError); return cause.message; }
  assert.fail("Invalid invocations must fail admission");
}

const signature = {parameters: [{name: "sample", type: "num"}, {name: "second", type: "num"}], result: "str", successive: false};
const forbidden = () => assert.fail("Admission failure permits neither invocation nor publication");
const resolver = () => { throw new TypeError("input resolution"); };
const definition = {signature, invoke: forbidden};
const owner = {publish: forbidden, report: forbidden};
const authored = [
  '?{local:CHECK("wrong" ?{missing} 2) OR 7}',
  '?{local:CHECK("wrong") OR 7}',
  '?{local:CHECK(?{missing}) OR 7}',
  '?{local:CHECK(?{missing} 2) OR 7}',
  '?{local:CHECK(?{missing} 2) OR "fallback"}',
];
const traces = authored.map(text => firstError(() => {
  const application = read_executable_application(text);
  const site = {library: "this", key: "out", application};
  if (marker) executable_receiving([site], () => definition, {...owner, resolve: resolver});
  else executable_receiving([site], {...owner, admit: () => bind_authored_executable(application, definition, resolver)});
}));
for (const [index, expected] of ["Extra argument", "Invalid argument sample", "Missing argument second", "OR fallback", "input resolution"].entries()) {
  assert.ok(traces[index].includes(expected), traces[index]);
}
const wired = [
  ['"wrong"', '1', '2'],
  ['"wrong"'],
  [['input', 0]],
  [['input', 0], '"wrong"'],
];
const proofs = wired.map(operands => firstError(() => {
  const digest = "a".repeat(64);
  const plan = readBrowserQueryLayout(JSON.stringify({
    inputs: [{kind: "data", name: "input", path: [], libraries: ["input"], owner: digest}],
    events: [], outputs: [], parts: [[], []],
    sites: [{library: "answer", key: "value", name: "CHECK", owner: digest, signature, operands}],
  }));
  const attachment = browserQueryResults(plan, {CHECK: forbidden}, owner, browserExecutableGraph);
  attachment.display(["1"], [], true);
  attachment.schedule();
}));
for (const [index, expected] of ["Extra argument", "Invalid argument sample", "argument second", "Invalid argument second"].entries()) {
  assert.ok(proofs[index].includes(expected), proofs[index]);
}
console.log(JSON.stringify({authored: traces, wire: proofs}, null, 2));

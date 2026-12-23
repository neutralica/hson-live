import assert from "node:assert/strict";
import { test } from "node:test";
import ts from "typescript";
import { read_executable_application, executable_application_reads } from "../src/internal/executable-application.js";
import { bind_authored_executable } from "../src/internal/executable-authored-binding.js";
import { qualify_executable_application } from "../src/internal/executable-signature.js";
import { infer_executable_signature } from "../src/internal/hson-schema/executable-signature.js";

test("applications reuse Hson Data constructions and retain operand order and source spans", () => {
  const application = read_executable_application(`?{
    local:SEARCH(
      ?{ requests «"a:b"» }
      <criteria <limit -0 order ["new", "old"] phrase ^{phrase?}> ok false>
      [1, null, ""]
    ) OR 0
  }`);
  assert.equal(application.key, "SEARCH");
  assert.deepEqual(executable_application_reads(application).map(operand => operand.reference.start),
    executable_application_reads(application).map(operand => operand.reference.start).sort((a, b) => a - b));
  assert.equal(application.fallback, 0);
  const signature = { parameters: [
    { name: "query", type: "str" }, { name: "options", type: "data" },
    { name: "vector", type: { array: "data" } },
  ], result: "num", successive: false } as const;
  const invocation = bind_authored_executable(application, {signature, invoke() {}},
    () => ({read: () => undefined, producers: []}));
  assert.equal(invocation.arguments([undefined, undefined]), undefined);
  assert.deepEqual(invocation.arguments(["Deck", undefined]), [
    "Deck", { criteria: { limit: -0, order: ["new", "old"] }, ok: false }, [1, null, ""],
  ]);
});

test("application grammar refuses ambiguous and effectful value positions", () => {
  for (const source of [
    "?{local:CALL}", "?{local:CALL (1)}", "?{local:CALL(1, 2)}", "?{local:CALL( falsetrue)}",
    '?{local:CALL("abc"1)}', "?{local:CALL(?{local:OTHER()})}", "?{local:CALL() OR ?{draft}}",
    "?{local:CALL() OR 0 OR 1}", "?{local:CALL(<a />)}", "?{local:CALL([^{item?}])}",
    "?{local:CALL(1)} extra", "?{local:CALL() OR}",
  ]) assert.throws(() => read_executable_application(source), source);
  const call = read_executable_application("?{local:CALL()}");
  assert.deepEqual(call.operands, []);
});

test("TypeScript inference resolves the checked static export and fixed JavaScript slots", () => {
  const filename = "/bl06-contract.mts";
  const content = `
    const count = (text: string, options: { prefix?: string } = {}) => (options.prefix ?? "").length + text.length;
    export { count as COUNT };
    export async function* STREAM(v: readonly [number, string?]) { yield v[0]; yield v[1] ?? ""; }
    export const INVALID = (value: any) => value;
    export const REST = (...values: number[]) => values;
  `;
  const compiler = { strict: true, target: ts.ScriptTarget.ES2022 };
  const host = ts.createCompilerHost(compiler);
  const source = ts.createSourceFile(filename, content, compiler.target, true);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (path, ...args) => path === filename ? source : getSourceFile(path, ...args);
  const program = ts.createProgram([filename], compiler, host);
  assert.deepEqual(program.getSemanticDiagnostics(source), []);
  const count = infer_executable_signature(ts, program, source, "COUNT");
  assert.equal(count.result, "num");
  assert.deepEqual(count.parameters.map(({ name, optional }) => [name, optional]), [["text", undefined], ["options", true]]);
  const stream = infer_executable_signature(ts, program, source, "STREAM");
  assert.equal(stream.successive, true);
  assert.deepEqual(stream.result, { union: ["str", "num"] });
  assert.throws(() => infer_executable_signature(ts, program, source, "REST"), /fixed declaration/);
  assert.throws(() => infer_executable_signature(ts, program, source, "INVALID"), /Data proof/);
  assert.throws(() => qualify_executable_application(read_executable_application("?{local:COUNT(2)}"), count), /Invalid argument text/);
  assert.throws(() => qualify_executable_application(read_executable_application('?{local:COUNT("Deck") OR null}'), count), /fallback/);
});

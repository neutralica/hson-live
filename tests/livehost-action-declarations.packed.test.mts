import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import type ts from "typescript";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { linkPackedDependencies, unpackHson } from "./packed-hson.mjs";

await test("packed LiveHost Action declarations preserve generated Schema types through modular composition", (context) => {
  const root = resolve(import.meta.dirname, "..");
  const fixture = mkdtempSync(join(tmpdir(), "hson-livehost-types-"));
  context.after(() => rmSync(fixture, { recursive: true, force: true }));
  const installed = unpackHson(fixture);
  linkPackedDependencies(root, installed);
  symlinkSync(join(root, "node_modules/typescript"), join(fixture, "node_modules/typescript"), "junction");
  const config = {
    target: "ESNext", module: "NodeNext", moduleResolution: "NodeNext", strict: true,
    exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true, lib: ["ESNext", "DOM", "DOM.Iterable"],
  };
  function write(file: string, contents: string) { writeFileSync(join(fixture, file), contents); }
  function run(entry: string, ...args: string[]) {
    const result = spawnSync(process.execPath, [entry, ...args], { cwd: fixture, encoding: "utf8", timeout: 120_000 });
    assert.equal(result.status, 0, result.stdout + result.stderr + (result.error?.message ?? ""));
  }
  mkdirSync(join(fixture, "authoring"));
  write("package.json", '{"type":"module"}');
  write("tsconfig.json", JSON.stringify({
    compilerOptions: { ...config, declaration: true, rootDir: "authoring", outDir: "out" }, include: ["authoring/*.ts"],
  }));
  write("authoring/forms.ts", `
import { Hson } from "hson-live/hson";
import type { LiveHostGovernedActionDefinition } from "hson-live/livehost";
export const Form = Hson.schema\`<hson:schema:data <object <'label' <string>>>>\`;
export const save: LiveHostGovernedActionDefinition<typeof Form, true> = {
  target: "host", authority: "locus", args: { schema: Form, required: true },
  authorize(context, args) { return context.connection?.principalId === args.materialize().label; },
  handler(context, args) {
    void context.stage;
    // @ts-expect-error An unrelated field must not acquire Schema evidence.
    void args.materialize().count;
    return args;
  },
};
`);
  write("authoring/status.ts", `
import { Hson } from "hson-live/hson";
import type { LiveHostActionDefinition } from "hson-live/livehost";
export const Status = Hson.schema\`<hson:schema:data <object <'count' <number>>>>\`;
export const status: LiveHostActionDefinition<typeof Status, "host", false, Promise<number | undefined>> = {
  target: "host", args: { schema: Status },
  async handler(context, args) {
    const name: string = context.applicationName;
    void name;
    // @ts-expect-error A host-only Action has no writer.
    void context.stage;
    return args?.materialize().count;
  },
};
`);
  write("authoring/app.ts", `
import { hsonLiveHost, type LiveHost } from "hson-live/livehost";
import { save } from "./forms.js";
import { status } from "./status.js";
const forms: Readonly<{ save: typeof save }> = { save };
const local: Readonly<{ status: typeof status }> = { status };
type Catalog = typeof forms & typeof local;
const actions: Catalog = { ...forms, ...local };
export const app: LiveHost<Catalog> = hsonLiveHost.create({ name: "types", actions });
`);
  const cli = join(installed, "dist/hson-schema.mjs");
  run(cli, "generate", "--project", "tsconfig.json");
  run(cli, "build", "--project", "tsconfig.json");
  assert.doesNotMatch(readFileSync(join(fixture, "out/app.d.ts"), "utf8"), /\.hson[\\/]/);
  write("consumer.json", JSON.stringify({ compilerOptions: { ...config, noEmit: true }, files: ["consumer.ts"] }));
  write("consumer.ts", `
import type { Locus, LocusActionTerminalOutcome } from "hson-live/locus";
import type { HsonDataValue } from "hson-live/hson";
import { app } from "./out/app.js";
import { save, type Form } from "./out/forms.js";
import type { Status } from "./out/status.js";
declare const locus: Locus;
declare const form: HsonDataValue<typeof Form>;
declare const wrong: HsonDataValue<typeof Status>;
declare const stageContext: Parameters<typeof save.handler>[0];
const forwarded: Parameters<typeof save.handler>[1] = form;
const outcome: Promise<LocusActionTerminalOutcome> = app.actions.invokeOn(locus, "save", forwarded);
const result: Promise<number | undefined> = app.actions.invoke("status");
void [outcome, result];
// @ts-expect-error A different Schema cannot stand in for the exact form carrier.
save.handler(stageContext, wrong);
// @ts-expect-error A known required Locus Action needs arguments.
app.actions.invokeOn(locus, "save");
// @ts-expect-error Write and host names are different.
app.actions.invoke("save", { label: "Ada" });
// @ts-expect-error Key survives composition.
app.actions.invoke("missing");
`);
  run(join(root, "node_modules/typescript/bin/tsc"), "--project", "consumer.json", "--pretty", "false");

  const inline = `
import { hsonLiveHost } from "hson-live/livehost";
import { Form } from "./out/forms.js";
import { Status } from "./out/status.js";
import type { HsonDataValue } from "hson-live/hson";
import type { LiveHost, LiveHostActionCatalog, LiveHostCreateInput } from "hson-live/livehost";
function wrap<A extends LiveHostActionCatalog>(options: LiveHostCreateInput<A>): LiveHost<A> {
  return hsonLiveHost.create(options);
}
function forward<A extends LiveHostActionCatalog>(actions: A): LiveHost<A> {
  return hsonLiveHost.create({ name: "forward", actions });
}
type Closed = { ping: { target: "host"; handler: () => number } };
declare const options: LiveHostCreateInput<Closed>, closed: Closed, enabled: boolean, key: string;
const pretyped: Promise<number> = hsonLiveHost.create(options).actions.invoke("ping");
const conditional = hsonLiveHost.create({ name: "conditional", ...(enabled ? { actions: closed } : {}) });
const conditionalResult: Promise<number> = conditional.actions.invoke("ping");
// @ts-expect-error A computed name still binds the handler to the exact schema.
hsonLiveHost.create({ name: "computed", actions: { [key]: { target: "host", args: { schema: Form, required: true }, handler(_ctx: unknown, p: HsonDataValue<typeof Status>) { return p; } } } });
// @ts-expect-error A computed name cannot turn an optional payload into a required argument.
hsonLiveHost.create({ name: "computed", actions: { [key]: { target: "host", args: { schema: Form }, handler(_ctx: unknown, p: HsonDataValue<typeof Form>) { return p; } } } });
// @ts-expect-error The computed Locus Action's authorization uses the same exact payload.
hsonLiveHost.create({ name: "computed", actions: { [key]: { target: "host", authority: "locus", args: { schema: Form }, handler() {}, authorize(_ctx: unknown, p: HsonDataValue<typeof Status>) { return !!p; } } } });
const computed = hsonLiveHost.create({ name: "computed", actions: { [key]: { target: "host",
  args: { schema: Status, required: true }, handler(ctx, p) { return p.materialize().count + ctx.applicationName.length; },
} } });
const computedResult: Promise<number> = computed.actions.invoke(key, { count: 1 });
// @ts-expect-error A misspelled configuration property is an error.
hsonLiveHost.create({ name: "typo", actons: {} });
// @ts-expect-error Catalogs are keyed records.
hsonLiveHost.create({ name: "array", actions: [] });
// @ts-expect-error A callable catalog cannot be captured.
hsonLiveHost.create({ name: "function", actions: () => 123 });
declare const possible: { required?: true; schema?: typeof Form };
declare const spread: { args?: { required: true; schema: typeof Form } };
declare const broadSchema: import("hson-live/hson").HsonSchema;
hsonLiveHost.create({ name: "partial", actions: {
  go: { target: "host", args: possible, handler(_ctx, payload) {
    // @ts-expect-error The required flag can be absent.
    payload.materialize();
    // @ts-expect-error The schema can be absent.
    payload?.materialize().label;
  } },
  exact: { target: "host", args: { schema: Form, required: true }, handler(_ctx, payload) {
    const label: string = payload.materialize().label;
    return label;
  } },
  forwarded: { ...spread, target: "host", handler(_ctx, payload) {
    // @ts-expect-error The args record can be absent.
    return payload.materialize().label;
  } },
  wide: { target: "host", args: { schema: broadSchema }, handler(_ctx, payload) {
    return payload?.materialize();
  } },
} });
declare const broad: LiveHostActionCatalog;
const opaque: LiveHost = hsonLiveHost.create({ name: "pretyped", actions: broad });
const explicit = hsonLiveHost.create<{ status: { target: "host"; handler: () => number } }>({
  name: "explicit", actions: { status: { target: "host", handler() { return 1; } } },
});
const explicitResult: Promise<number> = explicit.actions.invoke("status");
const empty = hsonLiveHost.create({ name: "empty" });
// @ts-expect-error No names are available on an empty catalog.
empty.actions.invoke("unknown");
// @ts-expect-error An annotated handler cannot substitute another schema for Form.
hsonLiveHost.create({ name: "bad", actions: { save: { target: "host", authority: "locus", args: { schema: Form, required: true }, handler(_ctx: unknown, value: HsonDataValue<typeof Status>) { return value; } } } });
// @ts-expect-error An optional contract cannot call a handler that requires a payload.
hsonLiveHost.create({ name: "bad", actions: { save: { target: "host", args: { schema: Form }, handler(_ctx: unknown, value: HsonDataValue<typeof Form>) { return value; } } } });
export const app = hsonLiveHost.create({ name: "inline", actions: {
  save: { target: "host", authority: "locus", args: { schema: Form, required: true },
    handler(writer, input) {
      void writer.stage;
      const label: string = input.materialize().label;
      // @ts-expect-error Only the Form schema supplies fields here.
      void input.materialize().count;
      return label;
    },
    authorize(policy, form) {
      return policy.connection?.principalId === form.materialize().label;
    },
  },
  status: { target: "host", args: { schema: Status },
    async handler(host, optional) {
      // @ts-expect-error Optional payload needs narrowing.
      void optional.materialize();
      // @ts-expect-error A host handler has no writer.
      void host.stage;
      void host.applicationName;
      return optional?.materialize().count;
    },
  },
}});
`;
  write("inline.ts", inline);
  const sdk: typeof ts = createRequire(import.meta.url)(process.env.HSON_TEST_HOST_TYPESCRIPT ?? "typescript");
  const file = join(fixture, "inline.ts");
  const options: ts.CompilerOptions = { target: sdk.ScriptTarget.ESNext, module: sdk.ModuleKind.NodeNext,
    declaration: true, emitDeclarationOnly: true, strict: true, exactOptionalPropertyTypes: true, types: [] };
  const service = sdk.createLanguageService({
    ...sdk.sys, useCaseSensitiveFileNames: () => sdk.sys.useCaseSensitiveFileNames, getCompilationSettings: () => options, getScriptFileNames: () => [file],
    getScriptVersion: () => "1", getScriptSnapshot: path => {
      const source = sdk.sys.readFile(path);
      return source === undefined ? undefined : sdk.ScriptSnapshot.fromString(source);
    }, getCurrentDirectory: () => fixture, getDefaultLibFileName: sdk.getDefaultLibFilePath,
  });
  try {
    const diagnostics = service.getSemanticDiagnostics(file);
    assert.deepEqual(diagnostics.map(d => [d.code, sdk.flattenDiagnosticMessageText(d.messageText, " ")]), []);
    for (const [prefix, member] of [["writer.", "stage"], ["input.", "materialize"], ["input.materialize().", "label"],
      ["policy.", "connection"], ["form.", "materialize"], ["host.", "applicationName"], ["optional?.materialize().", "count"]]) {
      const offset = inline.indexOf(prefix!) + prefix!.length;
      assert.ok(service.getCompletionsAtPosition(file, offset, {})?.entries.some(entry => entry.name === member), prefix + member);
    }
    const emit = service.getEmitOutput(file, true);
    assert.equal(emit.emitSkipped, false);
    const declaration = emit.outputFiles.find(output => output.name.endsWith("inline.d.ts"));
    assert.ok(declaration);
    write("inline-api.d.ts", declaration.text);
    write("inline-consumer.ts", `
import { app } from "./inline-api.js";
import type { Locus } from "hson-live/locus";
declare const locus: Locus;
const result: Promise<number | undefined> = app.actions.invoke("status");
// @ts-expect-error Host result must retain its inferred type.
const wrong: Promise<string> = app.actions.invoke("status");
// @ts-expect-error Save belongs to a Locus.
app.actions.invoke("save");
// @ts-expect-error Required payload survives declaration emit.
app.actions.invokeOn(locus, "save");
// @ts-expect-error Catalog keys remain exact.
app.actions.invoke("unknown");
`);
    const consumer = sdk.createProgram([join(fixture, "inline-consumer.ts")], options);
    assert.deepEqual(sdk.getPreEmitDiagnostics(consumer).map(d => sdk.flattenDiagnosticMessageText(d.messageText, " ")), []);
    console.log("Inline Action declarations and seven member completions passed on TypeScript " + sdk.version);
  } finally { service.dispose(); }
});

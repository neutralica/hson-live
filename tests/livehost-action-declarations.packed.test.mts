import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
import type { LiveHostActionDefinition } from "hson-live/livehost";
export const Form = Hson.schema\`<hson:schema:data <object <'label' <string>>>>\`;
export const save: LiveHostActionDefinition<typeof Form, "locus", true> = {
  target: "locus", args: { schema: Form, required: true },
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
});

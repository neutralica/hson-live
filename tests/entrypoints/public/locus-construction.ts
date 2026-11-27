import { Hson, type HsonDataValue } from "hson-live/hson";
import * as hsonLiveMap from "hson-live/livemap";

import type { LocusActionContext, LocusActionDefinitionOptions, LocusClientActionResult, LocusPersistenceAdapter, LocusTriggerResult } from "hson-live/locus";
import type { HsonSchema } from "hson-live";

const Count = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
const Page = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "main" content "empty">` as Parameters<typeof Hson.schema.fromHson>[0]);
const sheet: string = "main { display: block; }";
const definitions = {
  count: { json: { value: 1 }, schema: Count },
  page: { document: "<main/>", schema: Page },
} as const;
const direct = hsonLiveMap.fromLibraries(definitions);
const locus = hsonLiveMap.locus.create({ "count": { ...definitions.count, access: "shared" }, "page": { ...definitions.page, stylesheet: sheet, access: "private" } }, { local: [{ name: "ui", initializer: { json: { selected: false } } }] });
const knownName = locus.data.must("count");
const documentName = locus.doc.must("page");
const noPublicMap: "map" extends keyof typeof locus ? true : false = false;
const page = locus.doc.must("page");
if (page.mode !== "document") throw new Error("Library family inference failed.");
void [knownName, documentName, page, noPublicMap];
declare const ctx: LocusActionContext<typeof direct>;
const actionPage = ctx.doc.must("page");
const actionPageMode: "document" = actionPage.mode;
const actionPageSchema: typeof Page = actionPage.schema.get();
void [actionPageMode, actionPageSchema, actionPage.render(), actionPage.css.snapshot()];
// @ts-expect-error Action-context document reads cannot mutate CSS.
actionPage.css.stylesheet(sheet);
// @ts-expect-error Action-context document reads cannot attach a Schema.
actionPage.schema.use(Page);
const actionCount = ctx.data.must("count");
const actionCountSchema: typeof Count = actionCount.schema.get();
void [actionCountSchema, actionCount.snap(["value"])];
// @ts-expect-error Known data reads have no document render capability.
actionCount.render();
// @ts-expect-error Action-context data reads cannot mutate data.
actionCount.at(["value"]).set(2);
declare const dynamicName: string;
const dynamicRead = ctx.data.must(dynamicName);
// @ts-expect-error Dynamic names require mode narrowing for document reads.
dynamicRead.render();
ctx.doc.must(dynamicName).render();
declare const RefinedPage: HsonSchema<{ readonly title: string }, "document">;
const refinedMap = hsonLiveMap.fromLibraries({ page: { document: "<main/>", schema: RefinedPage } });
declare const refinedCtx: LocusActionContext<typeof refinedMap>;
const refinedRead = refinedCtx.doc.must("page");
const refinedSchema: HsonSchema<{ readonly title: string }, "document"> = refinedRead.schema.get();
void refinedSchema;
void locus.data.must("count").at(["value"]).set(2);
void locus.doc.must("page").css.stylesheet(sheet);
void locus.doc.must("page").css({ domain: "css", kind: "clear-all" });
void locus.admit({ "laterPage": { ...definitions.page, stylesheet: sheet, access: "shared" } });
// @ts-expect-error Data Libraries have no CSS handle.
void locus.data.must("count").css;
// @ts-expect-error Data Library construction cannot carry CSS.
void hsonLiveMap.locus.create({ "bad": { ...definitions.count, stylesheet: sheet, access: "shared" } });
// @ts-expect-error Data Library stage admission cannot carry CSS.
void locus.admit({ "bad": { ...definitions.count, stylesheet: sheet, access: "shared" } });
void locus.stage((loc) => { loc.data.must("count").at(["value"]).set(3); });
const noStageLib: "lib" extends keyof typeof locus.stage ? true : false = false;
const noStageAdmission: "admit" extends keyof typeof locus.stage ? true : false = false;
void [noStageLib, noStageAdmission];
// @ts-expect-error Synchronous stage callbacks cannot add topology.
void locus.stage((loc) => { loc.admit({ added: { json: 1 } }); });
// @ts-expect-error LiveMap batches cannot add topology.
direct.batch((map) => { map.addLibraries({ added: { json: 1 } }); });
// @ts-expect-error Runtime Locus addition excludes local initializers.
void locus.admit({ local: { json: 1, access: "local" } });
// @ts-expect-error A fresh Locus cannot accept persistence.
void hsonLiveMap.locus.create({ "count": { ...definitions.count, access: "shared" } }, { persistence: {} });
// @ts-expect-error Literal duplicate names are rejected.
void hsonLiveMap.locus.create({ "count": { ...definitions.count, access: "shared" } }, { local: [{ name: "count", initializer: { json: 1 } }] });

declare const provider: LocusPersistenceAdapter;
// @ts-expect-error Durable resume requires a stable logicalMapId.
void hsonLiveMap.locus.resume({ "count": { ...definitions.count, access: "shared" } }, { persistence: provider });
const resumed = await hsonLiveMap.locus.resume({ "count": { ...definitions.count, access: "shared" }, "page": { ...definitions.page, stylesheet: sheet, access: "private" } }, { logicalMapId: "locus-construction-entrypoint", persistence: provider });
const resumedName = resumed.doc.must("page");
void [resumedName, hsonLiveMap.locus.checkpoint(resumed)];
// @ts-expect-error Checkpointing is a Locus namespace operation.
void resumed.checkpoint;

const actionOptions: LocusActionDefinitionOptions = { args: { schema: Count, required: true } };
locus.actions.define("count.advance", (context, args) => {
  const exact: HsonDataValue | undefined = args;
  const schema: typeof Count = context.data.must("count").schema.get();
  context.stage.data.must("count").at(["value"]).set(2);
  void schema;
  return exact;
}, actionOptions);
resumed.actions.define("ready", () => true);
// @ts-expect-error Registered handlers receive two parameters.
locus.actions.define("three", (_context: unknown, _args: unknown, _message: unknown) => {});
// @ts-expect-error The registry options key is args.
locus.actions.define("legacy", () => {}, { input: { required: true } });
const execution: LocusTriggerResult = await locus.actions.trigger("count.advance", { value: 2 });
const wireResult: LocusClientActionResult = execution;
const id: string = execution.id;
const ok: boolean = execution.ok;
const completion: number = execution.completionRev;
void [wireResult, id, ok, completion];
if (execution.type === "ack") {
  const result: HsonDataValue | undefined = execution.result;
  void result;
}
void resumed.actions.trigger("ready");
void locus.actions.trigger("count.advance", Hson.data.from({ value: 3 }));
// @ts-expect-error Trigger accepts Data input.
void locus.actions.trigger("count.advance", new Date());
// @ts-expect-error Dynamic definitions require an HSON Schema handle.
locus.actions.define("decoder", () => {}, { args: { schema: () => true } });

const typed = hsonLiveMap.locus.create<typeof definitions, { startup: { readonly value: number } }>(definitions, {
  actions: {
    startup: {
      args: { schema: Count, required: true },
      handler(context, args) {
        const exact: HsonDataValue | undefined = args;
        const schema: typeof Count = context.data.must("count").schema.get();
        void schema;
        return exact;
      },
    },
  },
  authorizeAction: ({ action }) => action === "startup" || action === "added.later",
});
typed.actions.define("added.later", () => null);
// @ts-expect-error Action args belong in the action definition.
void hsonLiveMap.locus.create(definitions, { schema: { actions: {} } });
// @ts-expect-error Startup action Schemas must be handles.
void hsonLiveMap.locus.create(definitions, { actions: { probe: { handler: () => {}, args: { schema: () => true } } } });

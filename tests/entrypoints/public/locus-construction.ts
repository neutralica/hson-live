import { Hson, type HsonDataValue } from "hson-live/hson";
import * as hsonLiveMap from "hson-live/livemap";

import type { LocusActionContext, LocusActionTerminalOutcome, LocusPersistenceAdapter } from "hson-live/locus";
import type { HsonSchema } from "hson-live";
import { hsonLiveHost, type LiveHostActionDefinition } from "hson-live/livehost";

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

declare const ActionArgs: HsonSchema<{ readonly value: number }, "data">;
const advance: LiveHostActionDefinition<typeof ActionArgs, "locus", true> = {
  target: "locus", args: { schema: ActionArgs, required: true },
  authorize(context, args) { return context.action === "count.advance" && args.materialize().value > 0; },
  handler(context, args) {
    const exact: HsonDataValue<typeof ActionArgs> = args;
    context.stage.data.must("count").at(["value"]).set(args.materialize().value);
    return exact;
  },
};
const hostStatus: LiveHostActionDefinition<undefined, "host", false, Promise<string>> = {
  target: "host", async handler({ applicationName }) { return applicationName; },
};
const actions: Readonly<{ "count.advance": typeof advance; status: typeof hostStatus }> = {
  "count.advance": advance, status: hostStatus,
};
const application = hsonLiveHost.create({ name: "construction", actions });
application.bind(locus);
application.bind(resumed);
const execution: LocusActionTerminalOutcome = await application.actions.invokeOn(locus, "count.advance", { value: 2 });
const hostResult: string = await application.actions.invoke("status");
const completion: number = execution.completionRev;
void [hostResult, completion];
if (execution.state === "succeeded") {
  const result: HsonDataValue | undefined = execution.result;
  void result;
}
void application.actions.invokeOn(resumed, "count.advance", Hson.data.from({ value: 3 }));
// @ts-expect-error Input is required by the selected definition.
void application.actions.invokeOn(locus, "count.advance");
// @ts-expect-error Invocation accepts Data input.
void application.actions.invokeOn(locus, "count.advance", new Date());
// @ts-expect-error Host-only Actions have separate direct invocation.
void application.actions.invokeOn(locus, "status");
// @ts-expect-error Catalog keys are known at the Application boundary.
void application.actions.invoke("unknown");
// @ts-expect-error The standalone Locus owns no custom Action registry.
void locus.actions;
// @ts-expect-error The standalone Locus does not dispatch custom application Actions.
void locus.dispatchAction({ type: "action", id: "custom", name: "count.advance", payload: { value: 1 } });
// @ts-expect-error Custom application Actions are no longer Locus startup options.
void hsonLiveMap.locus.create(definitions, { actions });
// @ts-expect-error Durable recovery restores graph authority without executable configuration.
void hsonLiveMap.locus.resume(definitions, { logicalMapId: "recovery", persistence: provider, actions });

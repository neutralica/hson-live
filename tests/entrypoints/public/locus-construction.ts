import { Hson, type HsonDataValue } from "hson-live/hson";
import { hsonLiveMap } from "hson-live/livemap";

import type { LocusActionContext, LocusActionTerminalOutcome } from "hson-live/locus";
import type { HsonSchema } from "hson-live";
// @ts-expect-error The journal adapter is no longer exported.
import type { LocusPersistenceAdapter } from "hson-live/locus";
// @ts-expect-error Journal resume options are no longer exported.
import type { LocusResumeOptions } from "hson-live";
import { hsonLiveHost, type LiveHostActionDefinition, type LiveHostGovernedActionDefinition } from "hson-live/livehost";

const Count = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
const Page = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "main" content "empty">` as Parameters<typeof Hson.schema.fromHson>[0]);
const sheet: string = "main { display: block; }";
const definitions = {
  count: { json: { value: 1 }, schema: Count },
  page: { document: "<main/>", schema: Page },
} as const;
const direct = hsonLiveMap.create(definitions);
const authorityDefinitions = {
  count: { ...definitions.count, access: "shared" },
  page: { ...definitions.page, stylesheet: sheet, access: "private" },
} as const;
const configuration = { local: [{ name: "ui", initializer: { json: { selected: false } } }] } as const;
const locus = hsonLiveMap.locus.create(authorityDefinitions, configuration);
const cut = locus.cut({ data: ["count"], documents: ["page"] });
const restored = hsonLiveMap.locus.create(authorityDefinitions, { ...configuration, restore: cut });
const savedCountSchema: typeof Count = restored.data.must("count").schema.get();
const htmlCut = locus.cut({ documents: ["page"], html: "page" });
const restoredHtml = hsonLiveMap.locus.create(authorityDefinitions, { ...configuration, restore: htmlCut });
const savedPageSchema: typeof Page = restoredHtml.doc.must("page").schema.get();
void [savedCountSchema, savedPageSchema];
// @ts-expect-error Restoration uses the whole Locus cut.
void hsonLiveMap.locus.create(authorityDefinitions, { restore: cut.libs });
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
const refinedMap = hsonLiveMap.create({ page: { document: "<main/>", schema: RefinedPage } });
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
direct.batch((map) => { map.admit({ added: { json: 1 } }); });
// @ts-expect-error Runtime Locus addition excludes local initializers.
void locus.admit({ local: { json: 1, access: "local" } });
// @ts-expect-error Locus construction cannot accept journal configuration.
void hsonLiveMap.locus.create({ "count": { ...definitions.count, access: "shared" } }, { persistence: {} });
// @ts-expect-error Literal duplicate names are rejected.
void hsonLiveMap.locus.create({ "count": { ...definitions.count, access: "shared" } }, { local: [{ name: "count", initializer: { json: 1 } }] });

// @ts-expect-error Journal-based resume is no longer supported.
void hsonLiveMap.locus.resume;
// @ts-expect-error Journal checkpointing is no longer supported.
void hsonLiveMap.locus.checkpoint;
// @ts-expect-error Activity no longer exposes journal storage work.
void locus.activity.snapshot().persistenceCount;

declare const ActionArgs: HsonSchema<{ readonly value: number }, "data">;
const advance: LiveHostGovernedActionDefinition<typeof ActionArgs, true> = {
  target: "host", authority: "locus", args: { schema: ActionArgs, required: true },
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
const execution: LocusActionTerminalOutcome = await application.actions.invokeOn(locus, "count.advance", { value: 2 });
const hostResult: string = await application.actions.invoke("status");
const completion: number = execution.completionRev;
void [hostResult, completion];
if (execution.state === "succeeded") {
  const result: HsonDataValue | undefined = execution.result;
  void result;
}
void application.actions.invokeOn(locus, "count.advance", Hson.data.from({ value: 3 }));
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

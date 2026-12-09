import { Hson, type HsonDataValue } from "hson-live/hson";
import { hsonLiveHost, type LiveHostActionDefinition } from "hson-live/livehost";
import type { Locus, LocusActionTerminalOutcome } from "hson-live/locus";

const Form = Hson.schema`<hson:schema:data <object <'label' <string>>>>`;
const Status = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
const save: LiveHostActionDefinition<typeof Form, "locus", true> = {
  target: "locus",
  args: { schema: Form, required: true },
  authorize(context, payload) { return context.connection?.principalId === payload.materialize().label; },
  handler({ stage }, payload) {
    void stage;
    // @ts-expect-error A Form payload has no count member.
    void payload.materialize().count;
    return payload;
  },
};
const app = hsonLiveHost.create({ name: "consumer", actions: { save } });
declare const locus: Locus, form: HsonDataValue<typeof Form>, status: HsonDataValue<typeof Status>;
declare const stageContext: Parameters<typeof save.handler>[0];
const outcome: Promise<LocusActionTerminalOutcome> = app.actions.invokeOn(locus, "save", form);
void outcome;
// @ts-expect-error A different Schema cannot supply this Action payload.
save.handler(stageContext, status);
// @ts-expect-error The payload is required.
app.actions.invokeOn(locus, "save");
// @ts-expect-error Catalog keys survive inference.
app.actions.invokeOn(locus, "missing", form);

import { Hson, type HsonDataValue } from "hson-live/hson";
import { hsonLiveMap } from "hson-live";
import { hsonLiveHost, type LiveHostGovernedActionDefinition } from "hson-live/livehost";
import type { Locus, LocusActionTerminalOutcome } from "hson-live/locus";

const Form = Hson.schema`<hson:schema:data <object <'label' <string>>>>`;
const Status = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
const save: LiveHostGovernedActionDefinition<typeof Form, true> = {
  target: "host", authority: "locus",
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

const first = Hson.query`<hson:query ?{source «value»}>`;
const second = Hson.query`<hson:query ?{presentation/first}>`;
const map = hsonLiveMap.create({ source: { json: { value: 2 } }, presentation: { queries: { first } } });
const admitted = map.admit({ presentation: { queries: { second } } });
const result: HsonDataValue | undefined = map.queries.read("presentation/second");
void result;
// @ts-expect-error Query collections do not supply a Library handle.
void admitted.libraries.presentation;
// @ts-expect-error Query snapshots do not supply writable handles.
map.queries.read("presentation/first")?.set(3);

// @ts-expect-error A private Query collection has no recipient access setting.
hsonLiveMap.locus.create({ q: { queries: { first }, access: "shared" } });
// @ts-expect-error A client-local initializer is an ordinary Library definition.
hsonLiveMap.locus.create({}, { local: [{ name: "q", initializer: { queries: { first } } }] });

import { hsonLiveMap, type HsonSchema, type LocusActionContext, type LocusDefinitions } from "../src/index.js";
import type { DataValueRead } from "../src/core/data-value.types.js";
declare const schema: HsonSchema<{ rows: readonly { title: string }[]; optional?: number }, "data">;
const definitions = { deck: { json: { rows: [] }, schema }, page: { document: "<main/>", stylesheet: "main{color:red}", access: "shared" },
  components: { parts: { button: { kind: "document", document: "<button hson:part/>", stylesheet: "button{color:red}" } } } } as const satisfies LocusDefinitions;
const loc = hsonLiveMap.locus.create(definitions);
loc.data.deck.schema.get() satisfies typeof schema;
loc.data.deck.at(["rows", 0, "title"]).snap() satisfies string | undefined;
loc.doc.page.render();
loc.parts.components.at(["button", "document"]).snap() satisfies string | undefined;
// @ts-expect-error Schema path precision remains exact.
loc.data.deck.at(["wrong"]);
// @ts-expect-error Contradictory families cannot depend on insertion order.
hsonLiveMap.locus.create({ broken: { json: 1, document: "<p/>" } });
// @ts-expect-error Explicit undefined family claims are contradictory in both optional modes.
hsonLiveMap.locus.create({ broken: { json: undefined, document: "<p/>" } });
// @ts-expect-error Missing family.
hsonLiveMap.locus.create({ broken: { access: "shared" } });
// @ts-expect-error No arbitrary Parts Schema.
hsonLiveMap.locus.create({ broken: { parts: {}, schema: undefined } });
// @ts-expect-error Data cannot carry document CSS.
loc.admit({ broken: { json: [], stylesheet: "p{}" } });
// @ts-expect-error Parts cannot carry Library CSS.
loc.admit({ broken: { parts: {}, stylesheet: "p{}" } });
// @ts-expect-error Unknown metadata is unsupported.
loc.admit({ broken: { document: "<p/>", ownership: "shared" } });
// @ts-expect-error Local LiveMap has no hosted access semantics.
hsonLiveMap.fromLibraries({ page: { document: "<p/>", access: "shared" } });
hsonLiveMap.fromLibraries({ page: { document: "<p/>", stylesheet: "p{color:red}" } });
// @ts-expect-error Configuration fields are separate from Library definitions.
hsonLiveMap.locus.create({ shared: [{ name: "x", definition: { json: 1 } }] });
// @ts-expect-error Construction configuration cannot claim an authority group.
hsonLiveMap.locus.create({}, { shared: [] });
// @ts-expect-error New access modes are unsupported.
loc.admit({ bad: { json: 1, access: "local" } });
const promise: Promise<void> = loc.admit({ incoming: { json: { rows: [] }, schema } });
const result: void = await promise;
// @ts-expect-error No public receipt.
result.libraries;
// @ts-expect-error Async admission leaves the original static inventory unchanged.
loc.data.incoming;
loc.data.must("incoming", schema).at(["rows", 0, "title"]).snap() satisfies string | undefined;
// @ts-expect-error Checked Schema rejects impossible paths after admission.
loc.data.must("incoming", schema).at(["missing"]);
// @ts-expect-error Obsolete admission method removed.
loc.addLibraries({ incoming: { json: 1 } });
// @ts-expect-error Admission is a single callable operation.
loc.admit.batch({ incoming: { json: 1 } });
declare const optional: { page: { document: string }; deck?: typeof definitions.deck };
const maybe = hsonLiveMap.locus.create(optional);
maybe.doc.page.render();
// @ts-expect-error Optional keys do not certify membership.
maybe.data.deck.schema.get();
declare const widened: LocusDefinitions;
const wide = hsonLiveMap.locus.create(widened);
// @ts-expect-error Widening cannot invent literal inventory.
wide.doc.page.render();
declare const either: { a: { json: [] } } | { b: { document: string } };
const union = hsonLiveMap.locus.create(either);
// @ts-expect-error A union cannot establish both alternatives.
union.data.a.snap();
const roots = hsonLiveMap.locus.create({ array: { json: [1] }, object: { json: { first: 1 } } });
roots.data.array.at([]).array.push("next");
roots.data.object.at([]).object.setKey("other", true);
roots.data.array.snap() satisfies readonly DataValueRead[];
// @ts-expect-error Initial contents are not persistent field evidence.
roots.data.object.at(["first"]).snap() satisfies number;
const actionMap = hsonLiveMap.fromLibraries({ deck: definitions.deck });
declare const actionContext: LocusActionContext<typeof actionMap>;
actionContext.data.deck.at(["rows"]).array.map(row => row.title);
// @ts-expect-error The action context remains read-only.
actionContext.data.deck.at(["rows"]).array.push({ title: "forbidden" });
// @ts-expect-error Client-local initializer collision is rejected statically too.
hsonLiveMap.locus.create(definitions, { local: [{ name: "page", initializer: { json: 1 } }] });

// @ts-expect-error Local initializer definitions cannot carry hosted access metadata.
hsonLiveMap.locus.create({}, { local: [{ name: "ui", initializer: { json: 1, access: "shared" } }] });
// @ts-expect-error The initializer contract has the same exact family discrimination.
hsonLiveMap.locus.create({}, { local: [{ name: "ui", initializer: { json: undefined, document: "<main/>" } }] });
// @ts-expect-error Local records retain their existing fields.
hsonLiveMap.locus.create({}, { local: [{ name: "ui", initializer: { json: 1 }, access: "private" }] });
// @ts-expect-error An explicit undefined access value is not an omitted field in either compiler mode.
loc.admit({ bad: { json: 1, access: undefined } });
declare const uncertainAccess: { json: number; access: "private" | undefined };
// @ts-expect-error Required access evidence may not include unsupported values.
loc.admit({ bad: uncertainAccess });
declare const uncertainShape: { document: string } | { document: string; json: undefined };
// @ts-expect-error A possible contradictory definition must not be hidden by a valid union branch.
loc.admit({ bad: uncertainShape });
// @ts-expect-error Parts member Schema claims remain forbidden under either optional mode.
loc.admit({ bad: { parts: { button: { kind: "document", document: "<button hson:part/>", schema: undefined } } } });

const structured = { color: "red", "--tone": "blue", width: { value: 2, unit: "em" },
  "& > body": { marginTop: undefined }, "@:heading": { _hover: { color: "pink" } },
  $media: { screen: { "@:heading": { fontSize: 12 } } } } as const;
hsonLiveMap.fromLibraries({ page: { document: "<main @:heading/>", stylesheet: structured } });
loc.admit({ page: { document: "<main @:heading/>", stylesheet: structured } });
hsonLiveMap.locus.create({}, { local: [{ name: "ui", initializer: { document: "<main @:heading/>" }, stylesheet: structured }] });
// @ts-expect-error Generic Document admission retains declaration-key diagnostics.
hsonLiveMap.fromLibraries({ page: { document: "<main/>", stylesheet: { notAProperty: "red" } } });
// @ts-expect-error Relative blocks retain unknown-key diagnostics too.
loc.admit({ page: { document: "<main/>", stylesheet: { "& > p": { colour: "red" } } } });
// @ts-expect-error Media blocks retain nested declaration checks.
loc.admit({ page: { document: "<main/>", stylesheet: { $media: { screen: { colour: "red" } } } } });
// @ts-expect-error Local override stylesheets have the same exact CssMap grammar.
hsonLiveMap.locus.create({}, { local: [{ name: "ui", initializer: { document: "<main/>" }, stylesheet: { colour: "red" } }] });
// @ts-expect-error Structured CSS cannot weaken the Library envelope.
loc.admit({ page: { document: "<main/>", stylesheet: structured, extra: true } });

// Interfaces use the same recursive Data check as object literals.
import { hsonLiveMap as DedicatedMap } from "hson-live/livemap";
interface RecordData { readonly count: number; label?: string; }
declare const recordData: RecordData;
declare const interfaceUnion: RecordData | readonly RecordData[] | string | null;
{ const factory = hsonLiveMap;
  const admitted = factory.fromLibraries({ state: { json: recordData } });
  admitted.addLibraries({ other: { json: interfaceUnion } });
  const authority = factory.locus.create({ state: { json: interfaceUnion } });
  authority.admit({ other: { json: recordData } });
  const opaque: object = new Date();
  // @ts-expect-error Opaque objects supply no structural evidence.
  factory.fromLibraries({ state: { json: opaque } });
  // @ts-expect-error Dynamic admission uses the same check.
  admitted.addLibraries({ bad: { json: opaque } });
  // @ts-expect-error Hosted admission uses the same check.
  authority.admit({ bad: { json: opaque } });
  // @ts-expect-error Identifiable unsupported instances remain invalid.
  factory.fromLibraries({ bad: { json: new Date() } });
  // @ts-expect-error Functions remain invalid.
  factory.fromLibraries({ bad: { json: () => 1 } });
}

{ const factory = DedicatedMap;
  const admitted = factory.fromLibraries({ state: { json: recordData } });
  admitted.addLibraries({ other: { json: interfaceUnion } });
  const authority = factory.locus.create({ state: { json: interfaceUnion } });
  authority.admit({ other: { json: recordData } });
  const opaque: object = new Date();
  // @ts-expect-error Opaque objects supply no structural evidence.
  factory.fromLibraries({ state: { json: opaque } });
  // @ts-expect-error Dynamic admission uses the same check.
  admitted.addLibraries({ bad: { json: opaque } });
  // @ts-expect-error Hosted admission uses the same check.
  authority.admit({ bad: { json: opaque } });
  // @ts-expect-error Identifiable unsupported instances remain invalid.
  factory.fromLibraries({ bad: { json: new Date() } });
  // @ts-expect-error Functions remain invalid.
  factory.fromLibraries({ bad: { json: () => 1 } });
}

import { AnyDataSchema, BlockSchema, InteractionFieldsSchema, RelationalUniqueSchema, TreeSchema, UserSchema } from "./producer.js";
import { type JsonFromSchema, HsonData, HsonDataValue, Hson, hsonCalc, hsonLiveHost, hsonLiveMap, hsonTransform, type HsonNumber, type LocusActionContext } from "hson-live";
import type { HsonCanonical } from "hson-live/hson";

const anyDataValue: JsonFromSchema<typeof AnyDataSchema> = { nested: ["text", 3, true, null] };
const anyDataCertified: HsonDataValue<typeof AnyDataSchema> = AnyDataSchema.certify(Hson.data.parse`["text", 3, true, null]`);
void anyDataValue;
void anyDataCertified;

const authored: HsonData<typeof UserSchema> = Hson.data`
  <name "Ada" score 37 age 37 percent 80 code "ID-7" key "abc" status "ready" phase "lobby" turn "player1" zero 0 negativeZero -0 signedZeroChoice -0 flags [true, false] pair ["x", 2] account <kind "user" handle "ada">>
`;

const dynamic: HsonCanonical = hsonTransform.fromJson({ name: "Ada", score: 37, age: 37, percent: 80, code: "ID-7", key: "abc", status: "ready", phase: "finished", turn: null, zero: 0, negativeZero: -0, signedZeroChoice: 0, flags: [true], pair: ["x", 2], account: { kind: "admin", level: 3 } }).toHson().serialize();
const certified: HsonDataValue<typeof UserSchema> = UserSchema.certify(Hson.data.fromSource(dynamic));
const numberEvidence: HsonNumber = hsonCalc(37);
const recursiveAuthored: HsonData<typeof TreeSchema> = Hson.data`<value "root" age 2 children [<value "leaf" age 0 children []>]>`;
const recursiveDynamic: HsonCanonical = hsonTransform.fromJson({ value: "root", age: 3, children: [{ value: "leaf", age: 1, children: [] }] }).toHson().serialize();
const recursiveCertified: HsonDataValue<typeof TreeSchema> = TreeSchema.certify(Hson.data.fromSource(recursiveDynamic));
const interactionFields: HsonData<typeof InteractionFieldsSchema> = Hson.data`<args <target "browser" options [null, true, -0, <nested []>]> payload <action "rename" values ["Ada", "Grace"]>>`;
const dynamicInteractionFields: HsonCanonical = hsonTransform.fromJson({ args: [], payload: { arbitrary: { nested: [1, false, null] } } }).toHson().serialize();
const certifiedInteractionFields: HsonDataValue<typeof InteractionFieldsSchema> = InteractionFieldsSchema.certify(Hson.data.fromSource(dynamicInteractionFields));
const relationalUnique: HsonData<typeof RelationalUniqueSchema> = Hson.data`<cells [<position "top-right" body "a">, <position "top-left" body "b">]>`;
const blocks: HsonData<typeof BlockSchema> = Hson.data`<blocks [<kind "paragraph" text "body">, <kind "heading" text "title">, <kind "code" source "const x = 1">, <kind "list" items ["a"]>]>`;
type Block = JsonFromSchema<typeof BlockSchema>["blocks"][number];
function block_content(block: Block): string {
  if (block.kind === "paragraph" || block.kind === "heading") return block.text;
  if (block.kind === "code") return block.source;
  return block.items.join(", ");
}
// @ts-expect-error A discriminated branch cannot claim another branch's fields.
const wrongBlock: Block = { kind: "code", text: "body" };

const definitions = {
  user: {
    json: { name: "Ada", score: 37, age: 37, percent: 80, code: "ID-7", key: "abc", status: "ready", phase: "playing", turn: "player2", zero: 0, negativeZero: -0, signedZeroChoice: -0, flags: [true], pair: ["x", 2], account: { kind: "admin", level: 3 } },
    schema: UserSchema,
  },
  tree: {
    json: { value: "root", age: 2, children: [] },
    schema: TreeSchema,
  },
};
const libraries = hsonLiveMap.create(definitions);
const libraryName: string = libraries.data.must("user").at(["name"]).snap();
const librarySchema: typeof UserSchema = libraries.data.must("user").schema.get();
libraries.data.must("user").at(["name"]).set("Grace");
// @ts-expect-error Generated Schema-derived handle rejects a wrong value.
libraries.data.must("user").at(["name"]).set(37);
// Dynamic names are type-safe unions and checked against the live registry at runtime.
const dynamicLibraryName: string = "users";
void dynamicLibraryName;
function checkActionContext(context: LocusActionContext<typeof libraries>) {
  const currentName: string = context.data.must("user").at(["name"]).snap();
  const noRawMap: "map" extends keyof typeof context ? true : false = false;
  void [currentName, noRawMap];
  context.stage.data.must("user").at(["name"]).set("Lin");
  // @ts-expect-error A Schema-specific context retains generated write types.
  context.stage.data.must("user").at(["name"]).set(37);
}
void checkActionContext;
const hostedLibraries = hsonLiveMap.locus.create({
  user: { ...definitions.user, access: "shared" },
  tree: { ...definitions.tree, access: "shared" },
});
const owned = hsonLiveMap.locus.create({
  user: { ...definitions.user, access: "shared" },
  tree: { ...definitions.tree, access: "private" },
});
const app = hsonLiveHost.create({ name: "fixture-libraries", actions: {
  rename: {
    target: "host", authority: "locus",
    handler(context: LocusActionContext) {
      context.stage.data.must("user").at(["name"]).set("Lin");
    },
  },
} });
app.bind(hostedLibraries);
app.bind(owned);
const hostedLibraryName: string = hostedLibraries.data.must("user").at(["name"]).snap();
owned.data.must("user").at(["name"]).set("Mira");
owned.stage((loc) => { loc.data.must("user").at(["name"]).set("Mira"); });
// @ts-expect-error Owned construction preserves generated Schema write types.
owned.data.must("user").at(["name"]).set(37);

void authored;
void certified;
void numberEvidence;
void recursiveAuthored;
void recursiveCertified;
void interactionFields;
void certifiedInteractionFields;
void relationalUnique;
void blocks;
void block_content;
void wrongBlock;
void libraryName;
void librarySchema;
void hostedLibraryName;

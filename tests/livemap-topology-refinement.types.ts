import { Hson, hsonLiveMap, type HsonSchema } from "../src/index.js";

const mainShell = Hson.document`<main/>`;
const initialState = { count: 0 };
const schema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;

const map = hsonLiveMap.create();
const commit = map.admit({ home: { document: mainShell } }).commit;
void commit.operations;
map.doc.must("home").css.stylesheet("body { margin: 0; }");
map.admit({ state: { json: initialState, schema } });
// Required family lookup recovers dynamically admitted Libraries.
map.data.must("state").snap();
// @ts-expect-error Admission is an operation on LiveMap, not its selector.
map.admit({ private: [{ name: "next", definition: { json: 1 } }] });
// @ts-expect-error The factory does not admit libraries on an existing map.
hsonLiveMap.admit(map, { next: { json: 1 } });

const known = hsonLiveMap.create({
  home: { document: mainShell },
  state: { json: initialState, schema },
});
known.doc.must("home").css;
const preciseSchema: HsonSchema = known.data.must("state").schema.get();
void preciseSchema;
known.data.must("state").snap();
// @ts-expect-error Known data roots do not expose document CSS.
known.data.must("state").css;
// @ts-expect-error A document location is not the document-library root.
known.doc.must("home").at([0]).css;
// @ts-expect-error A statically known name cannot be admitted twice.
known.admit({ home: { json: initialState } });
known.admit({ extra: { json: initialState } });

declare const dynamicName: string;
const constructedDynamic = hsonLiveMap.create({ [dynamicName]: { document: mainShell } });
constructedDynamic.doc.must("unrelated").css;
// @ts-expect-error A computed string name cannot make every library a document.
constructedDynamic.doc.unrelated.document;

declare const typedSchema: HsonSchema<Readonly<{ count: number }>, "data">;
const typedMap = hsonLiveMap.create({ exact: { json: { count: 1 }, schema: typedSchema } });
typedMap.data.must("exact").at(["count"]).replace(2);
// @ts-expect-error The construction Schema preserves the numeric data path.
typedMap.data.must("exact").at(["count"]).replace("wrong");

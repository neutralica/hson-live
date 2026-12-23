import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";

const document = '<hson-part lib:at=ui/parent :specs:arr={«<name "one">»}/>';
const parent = (argument: string) => Hson.part(Object.freeze(Object.assign([
  `<hson:part:section arr:allSpecs=%{specs} <hson-part lib:at=child ${argument}/>/>
`], {raw: Object.freeze([`<hson:part:section arr:allSpecs=%{specs} <hson-part lib:at=child ${argument}/>/>
`])})));
const child = (kind: "arr" | "data" | "obj") => Hson.part(Object.freeze(Object.assign([
  `<hson:part:p ${kind}:recipes=%{allRecipes} "ready"/>`],
  {raw: Object.freeze([`<hson:part:p ${kind}:recipes=%{allRecipes} "ready"/>`])})));

test("an outgoing name can infer a typed lexical binding's narrower kind", () => {
  for (const kind of ["arr", "data"] as const) {
    const map = hsonLiveMap.create({ui: {parts: {parent: parent(':allRecipes=^{allSpecs}'), child: child(kind)}}, page: {document}});
    assert.match(map.doc.must("page").render(), /ready/);
  }
  assert.throws(() => hsonLiveMap.create({ui: {parts: {parent: parent(':allRecipes=^{allSpecs}'), child: child("obj")}}, page: {document}}));
});

test("inference is based on the binding, not the outgoing name", () => {
  const parent = Hson.part`<hson:part:section num:distance=%distance <hson-part lib:at=child :radius=^distance/>/>`;
  const child = Hson.part`<hson:part:p num:r=%radius "^{r}"/>`;
  const map = hsonLiveMap.create({ui: {parts: {parent, child}},
    page: {document: '<hson-part lib:at=ui/parent :distance:num=42/>'}});
  assert.match(map.doc.must("page").render(), /<p>42<\/p>/);
});

test("an explicit broad qualifier cannot erase a narrower established kind", () => {
  assert.throws(() => parent(':allRecipes:data=^{allSpecs}'), /widen|kind|representation/i);
});

test("a member of broad Data does not establish its outgoing kind", () => {
  const source = '<hson:part:section data:slide=%{slide} <hson-part lib:at=child :title=^{slide.title}/>/>';
  const strings = Object.freeze(Object.assign([source], {raw: Object.freeze([source])}));
  const make = () => hsonLiveMap.create({ui: {parts: {parent: Hson.part(strings),
    child: Hson.part`<hson:part:p str:title=%{title} "^{title}"/>`}},
  page: {document: '<hson-part lib:at=ui/parent :slide:data={<title "x">}/>'}});
  assert.throws(make, /kind|infer|evidence/i);
});

test("unqualified literal and composed-text sends require established lexical kind evidence", () => {
  for (const argument of [':value="literal"', ':value="Hello, ^{name}"']) {
    const source = `<hson:part:section str:name=%name <hson-part lib:at=child ${argument}/>/>`;
    const strings = Object.freeze(Object.assign([source], {raw: Object.freeze([source])}));
    assert.throws(() => Hson.part(strings), /kind|infer|evidence/i, argument);
  }
  const explicit = Hson.part`<hson:part:section str:name=%name <hson-part lib:at=child :value:str="Hello, ^{name}"/>/>`;
  const child = Hson.part`<hson:part:p str:value=%value "^{value}"/>`;
  const map = hsonLiveMap.create({ui: {parts: {parent: explicit, child}},
    page: {document: '<hson-part lib:at=ui/parent :name:str="Ada"/>'}});
  assert.match(map.doc.must("page").render(), /Hello, Ada/);
});

test("inferred scalar forwarding preserves absence, maintained transitions and incompatible-value rollback", () => {
  const optional = Hson.part`<hson:part:span part:optional str:value=%value? "^{value}"/>`;
  const required = Hson.part`<hson:part:span str:value=%value "^{value}"/>`;
  const sender = Hson.part`<hson:part:section data:spec=?{source «spec»} str:expiry=^spec.expiry?
    <hson-part lib:at=child :value=^expiry/>/>`;
  const create = (childPart: typeof optional) => hsonLiveMap.create({source: {json: {spec: {}}},
    ui: {parts: {sender, child: childPart}}, page: {document: '<hson-part lib:at=ui/sender/>'}});
  const map = create(optional), render = () => map.doc.must("page").render();
  assert.doesNotMatch(render(), /<span>/);
  map.data.must("source").at(["spec"]).replace({expiry: "soon"});
  assert.match(render(), /<span>soon<\/span>/);
  assert.throws(() => map.data.must("source").at(["spec"]).replace({expiry: 7}), /str/);
  assert.match(render(), /<span>soon<\/span>/);
  map.data.must("source").at(["spec"]).replace({});
  assert.doesNotMatch(render(), /<span>/);
  assert.throws(() => create(required), /missing|required/i);
});

test("a compatible explicit lexical fallback establishes presence without changing kind", () => {
  const child = Hson.part`<hson:part:span str:value=%value "^{value}"/>`;
  const sender = Hson.part`<hson:part:section data:spec=%spec str:expiry=^{spec.expiry OR ""}
    <hson-part lib:at=child :value=^expiry/>/>`;
  const map = hsonLiveMap.create({ui: {parts: {sender, child}},
    page: {document: '<hson-part lib:at=ui/sender :spec:data={<>}/>'}});
  assert.match(map.doc.must("page").render().replace(/<!--.*?-->/g, ""), /<span><\/span>/);
});


test("dynamic selection admits typed lexical sends and requires a fixed receiver for receiver-derived inference", () => {
  const child = Hson.part`<hson:part:p str:caption=%caption "^{caption}"/>`;
  const explicit = Hson.part`<hson:part:section str:target=%target
    <hson-part lib:at=^target :caption:str=?{source «value»}/> />`;
  const inferredLexical = Hson.part`<hson:part:section str:target=%target str:value=?{source «value»}
    <hson-part lib:at=^target :caption=^value/> />`;
  const inferredMaintained = Hson.part`<hson:part:section str:target=%target
    <hson-part lib:at=^target :caption=?{source «value»}/> />`;
  const map = hsonLiveMap.create({source: {json: {value: "Ready"}},
    ui: {parts: {child, explicit, inferredLexical, inferredMaintained}}});
  let publications = 0;
  map.commits.observe(() => { publications++; });
  const values = {target: "child"};
  assert.throws(() => map.admit({
    unrelated: {document: "<aside/>"},
    rejected: {document: map.parts.ui.inferredMaintained.write(values)},
  }), /statically selected/i);
  assert.equal(map.rev, 0);
  assert.equal(publications, 0);
  assert.equal(map.doc("unrelated"), undefined);
  map.admit({
    explicit: {document: map.parts.ui.explicit.write(values)},
    inferred: {document: map.parts.ui.inferredLexical.write(values)},
  });
  assert.match(map.doc.must("explicit").render(), /<p>Ready<\/p>/);
  assert.equal(map.doc.must("inferred").render(), map.doc.must("explicit").render());
  assert.equal(publications, 1);
});

import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";

const document = '<hson-part at=ui/parent :specs:arr={«<name "one">»}/>';
const parent = (argument: string) => Hson.part(Object.freeze(Object.assign([
  `<section hson:part arr:allSpecs=%{specs} <hson-part at=child ${argument}/>/>
`], {raw: Object.freeze([`<section hson:part arr:allSpecs=%{specs} <hson-part at=child ${argument}/>/>
`])})));
const child = (kind: "arr" | "data" | "obj") => Hson.part(Object.freeze(Object.assign([
  `<p hson:part ${kind}:recipes=%{allRecipes} "ready"/>`],
  {raw: Object.freeze([`<p hson:part ${kind}:recipes=%{allRecipes} "ready"/>`])})));

test("an outgoing name can infer a typed lexical binding's narrower kind", () => {
  for (const kind of ["arr", "data"] as const) {
    const map = hsonLiveMap.create({ui: {parts: {parent: parent(':allRecipes=^{allSpecs}'), child: child(kind)}}, page: {document}});
    assert.match(map.doc.must("page").render(), /ready/);
  }
  assert.throws(() => hsonLiveMap.create({ui: {parts: {parent: parent(':allRecipes=^{allSpecs}'), child: child("obj")}}, page: {document}}));
});

test("an explicit broad qualifier cannot erase a narrower established kind", () => {
  assert.throws(() => parent(':allRecipes:data=^{allSpecs}'), /widen|kind|representation/i);
});

test("a member of broad Data does not establish its outgoing kind", () => {
  const source = '<section hson:part data:slide=%{slide} <hson-part at=child :title=^{slide.title}/>/>';
  const strings = Object.freeze(Object.assign([source], {raw: Object.freeze([source])}));
  const make = () => hsonLiveMap.create({ui: {parts: {parent: Hson.part(strings),
    child: Hson.part`<p hson:part str:title=%{title} "^{title}"/>`}},
  page: {document: '<hson-part at=ui/parent :slide:data={<title "x">}/>'}});
  assert.throws(make, /kind|infer|evidence/i);
});

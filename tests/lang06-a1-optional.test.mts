import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";

test("optional lexical initialization forwards absence and validates present values", () => {
  const parent = Hson.part`<section hson:part data:spec=%{spec} str:expiry=^{spec.expiry?} <hson-part lib:at=child :value:str=^{expiry}/>/>`;
  const child = Hson.part`<span hson:part part:optional str:value=%{value?} "^{value}"/>`;
  const parts = {parent, child};
  const absent = hsonLiveMap.create({ui: {parts}, page: {document: '<hson-part lib:at=ui/parent :spec:data={<>}/>'}});
  assert.doesNotMatch(absent.doc.must("page").render(), /<span>/);
  const present = hsonLiveMap.create({ui: {parts}, page: {document: '<hson-part lib:at=ui/parent :spec:data={<expiry "soon">}/>'}});
  assert.match(present.doc.must("page").render(), /<span>soon<\/span>/);
  assert.throws(() => hsonLiveMap.create({ui: {parts}, page: {document: '<hson-part lib:at=ui/parent :spec:data={<expiry 3>}/>'}}), /satisfy str/);
  assert.throws(() => hsonLiveMap.create({ui: {parts}, page: {document: '<hson-part lib:at=ui/parent :spec:data="bad"/>'}}), /Invalid Part path/);
  const required = Hson.part`<span hson:part str:value=%{value} "^{value}"/>`;
  assert.throws(() => hsonLiveMap.create({ui: {parts: {parent, child: required}}, page: {document: '<hson-part lib:at=ui/parent :spec:data={<>}/>'}}));
});

test("maintained optional locals track presence transitions atomically", () => {
  const parent = Hson.part`<section hson:part data:spec=?{source «spec»} str:expiry=^{spec.expiry?} <hson-part lib:at=child :value:str=^{expiry}/>/>`;
  const child = Hson.part`<span hson:part part:optional str:value=%{value?} "^{value}"/>`;
  const map = hsonLiveMap.create({source: {json: {spec: {}}}, ui: {parts: {parent, child}}, page: {document: '<hson-part lib:at=ui/parent/>'}});
  const render = () => map.doc.must("page").render();
  assert.doesNotMatch(render(), /<span>/);
  map.data.must("source").at(["spec"]).replace({expiry: "soon"});
  assert.match(render(), /<span>soon<\/span>/);
  assert.throws(() => map.data.must("source").at(["spec"]).replace({expiry: 3}), /str/);
  assert.match(render(), /<span>soon<\/span>/);
  map.data.must("source").at(["spec"]).replace({});
  assert.doesNotMatch(render(), /<span>/);
});

test("a maintained local retains an initially absent selected member", () => {
  const parent = Hson.part`<section hson:part str:expiry=?{source «spec.expiry»} <hson-part lib:at=child :value:str=^{expiry}/>/>`;
  const child = Hson.part`<span hson:part part:optional str:value=%{value?} "^{value}"/>`;
  const map = hsonLiveMap.create({source: {json: {spec: {}}}, ui: {parts: {parent, child}}, page: {document: '<hson-part lib:at=ui/parent/>'}});
  const render = () => map.doc.must("page").render();
  assert.doesNotMatch(render(), /<span>/);
  map.data.must("source").at(["spec"]).replace({expiry: "later"});
  assert.match(render(), /<span>later<\/span>/);
  assert.throws(() => map.data.must("source").at(["spec"]).replace({expiry: false}), /str/);
  assert.match(render(), /<span>later<\/span>/);
  map.data.must("source").at(["spec"]).replace({});
  assert.doesNotMatch(render(), /<span>/);
});

test("an optional ancestor never excuses a required missing child of a present value", () => {
  const missing = Hson.part`<p hson:part data:d=?{source «data»} str:x=^{d.missing} "^{x}"/>`;
  assert.throws(() => hsonLiveMap.create({source: {json: {data: {}}}, ui: {parts: {missing}}, page: {document: '<hson-part lib:at=ui/missing/>'}}), /Missing Part path/);
  const alias = Hson.part`<p hson:part data:d=?{source «data»} data:alias=^{d.present?} str:x=^{alias.missing} "^{x}"/>`;
  assert.throws(() => hsonLiveMap.create({source: {json: {data: {present: {}}}}, ui: {parts: {alias}}, page: {document: '<hson-part lib:at=ui/alias/>'}}), /Missing Part path/);
});

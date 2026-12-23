import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";

function part(source: string) {
  const raw = Object.freeze([source]);
  return Hson.part(Object.freeze(Object.assign([source], {raw})));
}

test("lexical OR falls back only for absence and retains scalar kinds", () => {
  const definition = part('<p hson:part data:spec=%{spec} str:expiry=^{spec.expiry OR ""} num:n=^{spec.n OR 9} bool:b=^{spec.b OR true} "^{expiry}|^{n}|^{b}"/>');
  const show = (data: string) => hsonLiveMap.create({ui: {parts: {p: definition}}, page: {document: `<hson-part lib:at=ui/p :spec:data={${data}}/>`}}).doc.must("page").render();
  assert.match(show('<>'), /<p>\|9\|true<\/p>/);
  assert.match(show('<expiry "soon" n 0 b false>'), /<p>soon\|0\|false<\/p>/);
  assert.match(show('<expiry "" n -0 b false>'), /<p>\|-0\|false<\/p>/);
  assert.throws(() => show('<expiry 3>'), /satisfy str/);
  assert.throws(() => part('<p hson:part data:spec=%{spec} num:n=^{spec.n OR "0"} "^{n}"/>'), /compatible fallback/);
  const nested = part('<p hson:part data:spec=%{spec} str:x=^{spec.inner.title? OR "missing"} "^{x}"/>');
  const invoke = (data: string) => hsonLiveMap.create({ui: {parts: {p: nested}}, page: {document: `<hson-part lib:at=ui/p :spec:data={${data}}/>`}}).doc.must("page").render();
  assert.match(invoke('<>'), /missing/);
  assert.match(invoke('<inner <title "ready">>'), /ready/);
  assert.throws(() => invoke('<inner false>'), /Invalid Part path/);
  const quotedKey = part('<p hson:part data:spec=%{spec} str:x=^{spec."a OR b" OR "missing"} "^{x}"/>');
  const exact = hsonLiveMap.create({ui: {parts: {p: quotedKey}}, page: {document: '<hson-part lib:at=ui/p :spec:data={<\'a OR b\' "exact">}/>'}});
  assert.match(exact.doc.must("page").render(), /exact/);
  for (const expression of ['^{spec.expiry OR// comment\n "none"}', '^{spec.expiry // comment\n OR "none"}']) {
    const withComment = part(`<p hson:part data:spec=%{spec} str:x=${expression} "^{x}"/>`);
    const page = hsonLiveMap.create({ui: {parts: {p: withComment}}, page: {document: '<hson-part lib:at=ui/p :spec:data={<>}/>'}});
    assert.match(page.doc.must("page").render(), /none/);
  }
});

test("lexical fallback follows maintained changes without hiding incompatible values", () => {
  const definition = part('<p hson:part data:spec=?{source «spec»} str:expiry=^{spec.expiry OR "none"} "^{expiry}"/>');
  const map = hsonLiveMap.create({source: {json: {spec: {}}}, ui: {parts: {p: definition}}, page: {document: '<hson-part lib:at=ui/p/>'}});
  const render = () => map.doc.must("page").render();
  assert.match(render(), /<p>none<\/p>/);
  map.data.must("source").at(["spec"]).replace({expiry: ""});
  assert.doesNotMatch(render(), /none/);
  map.data.must("source").at(["spec"]).replace({expiry: "soon"});
  assert.match(render(), /<p>soon<\/p>/);
  assert.throws(() => map.data.must("source").at(["spec"]).replace({expiry: false}), /str/);
  assert.match(render(), /<p>soon<\/p>/);
  map.data.must("source").at(["spec"]).replace({});
  assert.match(render(), /<p>none<\/p>/);
});

test("fallback cannot enter ordinary attributes or connector coordinates", () => {
  for (const source of ['<p title=^{x OR "foo"}/>', '<hson-part lib:at=^{x OR "ui/p"}/>', '<hson-part lib:at=ui/p :x:str=^{x OR "foo"}/>', '<p data:d=^{x OR "foo"} hson:part/>']) {
    const raw = Object.freeze([source]);
    assert.throws(() => Hson.document(Object.freeze(Object.assign([source], {raw}))), /typed Part local initializer/);
  }
});

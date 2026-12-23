import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";

function part(source: string) {
  const raw = Object.freeze([source]);
  return Hson.part(Object.freeze(Object.assign([source], {raw})));
}

test("typed Part literal locals preserve scalar kinds and signed zero", () => {
  const definition = part('<p hson:part str:a="foo" str:empty="" str:digits="123" num:n=16 num:z=-0 bool:b=false "^{a}|^{empty}|^{digits}|^{n}|^{z}|^{b}"/>');
  const map = hsonLiveMap.create({ui: {parts: {p: definition}}, page: {document: '<hson-part lib:at=ui/p/>'}});
  assert.match(map.doc.must("page").render(), /foo\|\|123\|16\|-0\|false/);
  const protectedSigil = Hson.part`<p hson:part str:s="\u0025{literal}" "^{s}"/>`;
  const escaped = hsonLiveMap.create({ui: {parts: {p: protectedSigil}}, page: {document: '<hson-part lib:at=ui/p/>'}});
  assert.match(escaped.doc.must("page").render(), /%\{literal\}/);
  for (const declaration of ['str:x=123', 'num:x="16"', 'bool:x="false"', 'num:x=1e999']) {
    assert.throws(() => part(`<p hson:part ${declaration} "^{x}"/>`), declaration);
  }
  const unused = part('<p hson:part str:unused="ok" num:n=-0/>');
  assert.doesNotThrow(() => hsonLiveMap.create({ui: {parts: {p: unused}}, page: {document: '<hson-part lib:at=ui/p/>'}}));
  assert.throws(() => Hson.document`<span num:n=16/>`, /quotes/);
  assert.equal(Hson.document`<span num:n="16"/>`, '<span num:n="16"/>');
});

test("whole and interpolated string locals use their authored operand roles", () => {
  const definition = part('<p hson:part data:blocks=%{blocks} str:whole=^{blocks.title} str:quoted="^{blocks.title}" str:label="Title: ^{blocks.title}" "^{whole}|^{quoted}|^{label}"/>');
  const map = hsonLiveMap.create({ui: {parts: {p: definition}}, page: {document: '<hson-part lib:at=ui/p :blocks:data={<title "Deck">}/>'}});
  assert.match(map.doc.must("page").render(), /Deck\|Deck\|Title: Deck/);
  const numeric = part('<p hson:part data:blocks=%{blocks} str:title="^{blocks.title}" "^{title}"/>');
  const converted = hsonLiveMap.create({ui: {parts: {p: numeric}}, page: {document: '<hson-part lib:at=ui/p :blocks:data={<title -0>}/>'}});
  assert.match(converted.doc.must("page").render(), /<p>-0<\/p>/);
  assert.throws(() => hsonLiveMap.create({ui: {parts: {p: definition}}, page: {document: '<hson-part lib:at=ui/p :blocks:data={<title 2>}/>'}}), /satisfy str/);
});

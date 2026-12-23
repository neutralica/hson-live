import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";

test("quoted Data operands remain strings and braced construction stays structured", () => {
  const show = Hson.part`<hson:part:p data:d=%{incoming} "^{d}"/>`;
  const structured = Hson.part`<hson:part:p obj:d=%{incoming} "^{d.label}:^{d.count}:^{d.nested.0}"/>`;
  const quoted = '<hson-part lib:at=ui/show :incoming:data="{\\"label\\":\\"ready\\",\\"count\\":-0}"/>';
  const source = '<hson-part lib:at=ui/structured :incoming:obj={<label "ready" count -0 nested «false»>}/>';
  const map = hsonLiveMap.create({ui: {parts: {show, structured}}, quoted: {document: quoted}, constructed: {document: source}});
  assert.match(map.doc.must("quoted").render(), /\{"label":"ready","count":-0\}/);
  assert.match(map.doc.must("constructed").render(), /ready:-0:false/);
  assert.throws(() => hsonLiveMap.create({ui: {parts: {structured}}, page: {document: '<hson-part lib:at=ui/structured :incoming:obj="{}"/>'}}));
  const produced = map.parts.ui.structured.write({incoming: {label: "ready", count: -0, nested: [false]}});
  map.admit({produced: {document: produced}});
  assert.equal(map.doc.must("produced").render(), map.doc.must("constructed").render());
  const parent = Hson.part`<hson:part:section data:d=%{input} <hson-part lib:at=structured :incoming:obj=^{d}/>/>`;
  const forwarding = hsonLiveMap.create({ui: {parts: {parent, structured}}, page: {document:
    '<hson-part lib:at=ui/parent :input:data={<label "ready" count -0 nested «false» empty <> items «»>}/>'}});
  assert.match(forwarding.doc.must("page").render(), /ready:-0:false/);
});

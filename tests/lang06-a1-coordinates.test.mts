import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";

test("qualified Part coordinates retain their authored form through producers", () => {
  const definition = Hson.part`<p hson:part str:title=%{title} "^{title}"/>`;
  const map = hsonLiveMap.create({ components: { parts: { subtitle: definition } } });
  const source = map.parts.components.subtitle.write({ title: "Ready" });
  assert.match(source, /at=subtitle lib=components/);
  assert.equal(Hson.document`<hson-part at=components/subtitle/>`, '<hson-part at=components/subtitle/>');
  assert.equal(Hson.document`${source}`, source);
  map.admit({ page: { document: source } });
  assert.match(map.doc.must("page").render(), /<p>Ready<\/p>/);
  assert.throws(() => hsonLiveMap.create({ components: { parts: { subtitle: definition } },
    page: { document: '<hson-part at="components/subtitle" :title:str="Ready"/>' } }), /qualified Part coordinate/);
  const separate = hsonLiveMap.create({ components: { parts: { subtitle: definition } },
    page: { document: '<hson-part lib="components" at="subtitle" :title:str="Ready"/>' } });
  assert.match(separate.doc.must("page").render(), /<p>Ready<\/p>/);
  assert.equal(Hson.document`<span at="components/subtitle"/>`, '<span at="components/subtitle"/>');
  const coordinate = "components/subtitle", library = "components", member = "subtitle";
  assert.throws(() => Hson.document`<hson-part at="${coordinate}"/>`, /qualified Part coordinate/);
  assert.throws(() => Hson.document`<hson-part at="${library}/${member}"/>`, /qualified Part coordinate/);
  assert.doesNotThrow(() => Hson.document`<hson-part lib="${library}" at="${member}"/>`);
});

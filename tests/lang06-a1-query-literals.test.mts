import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";

function query(source: string) {
  const raw = Object.freeze([source]);
  return Hson.query(Object.freeze(Object.assign([source], {raw})));
}

test("Query locals retain the same typed scalar literal kinds", () => {
  for (const [declaration, expected] of [['str:x="foo"', 'foo'], ['str:x=""', ''], ['str:x="123"', '123'],
    ['num:x=16', '16'], ['num:x=-0', '-0'], ['bool:x=false', 'false']]) {
    const selected = query(`<hson:query ${declaration} ^{x}>`);
    const map = hsonLiveMap.create({view: {queries: {selected}}, ui: {parts: {
      p: {document: '<hson:part:p "?{view/selected}"/>'},
    }}, page: {document: '<hson-part lib:at=ui/p/>'}});
    const content = map.doc.must("page").render().match(/<p>(.*?)<\/p>/)?.[1]?.replace(/<!--.*?-->/g, "");
    assert.equal(content, expected);
  }
  for (const declaration of ['str:x=123', 'num:x="16"', 'bool:x="false"', 'num:x=1e999']) {
    assert.throws(() => query(`<hson:query ${declaration} ^{x}>`));
  }
});

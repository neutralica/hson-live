import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap, hsonTransform } from "../src/index.js";

test("canonical coordinates select qualified, separate and contextual destinations", () => {
  const subtitle = Hson.part`<hson:part:p str:title=%title "^{title}"/>`;
  const parent = Hson.part`<hson:part:section <hson-part lib:at=subtitle :title:str="Context"/>/>`;
  const map = hsonLiveMap.create({components: {parts: {subtitle, parent}},
    qualified: {document: '<hson-part lib:at=components/subtitle :title:str="Ready"/>'},
    separate: {document: '<hson-part lib=components lib:at=subtitle :title:str="Ready"/>'},
    contextual: {document: '<hson-part lib:at=components/parent/>'}});
  assert.equal(map.doc.must("qualified").render(), map.doc.must("separate").render());
  assert.match(map.doc.must("contextual").render(), /Context/);
  const written = map.parts.components.subtitle.write({title: "Written"});
  assert.match(written, /lib:at=components\/subtitle/);
  map.admit({written: {document: Hson.document`${written}`}});
  assert.match(map.doc.must("written").render(), /Written/);
});

test("dynamic selection retains whole and composed authored coordinates", () => {
  const subtitle = Hson.part`<hson:part:p "Selected"/>`;
  for (const selector of ['lib:at=^target', 'lib:at=components/^{member}', 'lib=components lib:at=^member']) {
    const source = `<hson:part:section str:target="components/subtitle" str:member="subtitle" <hson-part ${selector}/>/>`;
    const strings = Object.freeze(Object.assign([source], {raw: Object.freeze([source])}));
    const map = hsonLiveMap.create({components: {parts: {subtitle, parent: Hson.part(strings)}},
      page: {document: '<hson-part lib:at=components/parent/>'}});
    assert.match(map.doc.must("page").render(), /Selected/, selector);
  }
});

test("template substitutions are qualified as coordinates before source is emitted", () => {
  const library = "components", member = "subtitle", coordinate = "components/subtitle";
  assert.equal(Hson.document`<hson-part lib:at=${coordinate}/>`, '<hson-part lib:at=components/subtitle/>');
  assert.equal(Hson.document`<hson-part lib:at=${library}/${member}/>`, '<hson-part lib:at=components/subtitle/>');
  assert.equal(Hson.document`<hson-part lib=${library} lib:at=${member}/>`, '<hson-part lib:at=subtitle lib=components/>');
  for (const bad of ['missing/', '../member', 'components/other/extra', '^{target}', 'subtitle :bad:str="x"']) {
    assert.throws(() => Hson.document`<hson-part lib:at=${bad}/>`, /coordinate|identifier/i, bad);
  }
});

test("source spelling preserves the existing canonical connector graph", () => {
  const transform = hsonTransform.fromHson('<hson-part lib:at=components/subtitle/>');
  const node = transform.toNode().$_content[0];
  assert.ok(typeof node === "object" && node !== null && "$_attrs" in node);
  assert.deepEqual({...node.$_attrs}, {at: "components/subtitle"});
  const source = transform.toHson().noBreak().serialize();
  assert.equal(source, '<hson-part lib:at=components/subtitle/>');
  assert.deepEqual(hsonTransform.fromHson(source).toNode(), transform.toNode());
});

test("dynamic coordinates survive node and portable JSON reconstruction", () => {
  const subtitle = Hson.part`<hson:part:p "Selected"/>`;
  for (const selector of ['lib:at=^target', 'lib:at=components/^{member}', 'lib=components lib:at=^member']) {
    const authored = `<hson:part:section str:target="components/subtitle" str:member="subtitle" <hson-part ${selector}/>/>`;
    const original = hsonTransform.fromHson(authored);
    for (const reconstructed of [hsonTransform.fromNode(original.toNode()), hsonTransform.fromJson(original.toJson().serialize())]) {
      const source = reconstructed.toHson().noBreak().serialize();
      assert.match(source, /lib:at=(?:\^(?:target|\{target\}|member|\{member\})|components\/\^\{member\})/, source);
      const strings = Object.freeze(Object.assign([source], {raw: Object.freeze([source])}));
      const map = hsonLiveMap.create({components: {parts: {subtitle, parent: Hson.part(strings)}},
        page: {document: '<hson-part lib:at=components/parent/>'}});
      assert.match(map.doc.must("page").render(), /Selected/, selector);
    }
  }
});

test("quoted and retired governed selectors fail while native at remains ordinary", () => {
  const coordinate = "components/subtitle";
  for (const source of ['<hson-part at=components/subtitle/>', '<hson-part at="subtitle"/>',
    '<hson-part lib:at="components/subtitle"/>', '<hson-part lib="components" lib:at=subtitle/>',
    '<hson-part lib:at/>', '<hson-part lib lib:at=subtitle/>']) {
    const strings = Object.freeze(Object.assign([source], {raw: Object.freeze([source])}));
    assert.throws(() => Hson.document(strings), /bare|retired|lib:at|unquoted/i, source);
    assert.throws(() => hsonTransform.fromHson(source).toNode(), /bare|retired|lib:at|unquoted/i, source);
  }
  assert.throws(() => hsonTransform.fromHson('<hson-part lib:at=components//>').toNode(),
    /use a member or Library\/member\./);
  assert.throws(() => Hson.document`<hson-part lib:at="${coordinate}"/>`, /bare/i);
  assert.equal(Hson.document`<span at="components/subtitle"/>`, '<span at="components/subtitle"/>');
});

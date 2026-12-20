import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap, hsonTransform } from "../src/index.ts";
import { read_transform_error_details } from "../src/core/errors.ts";

const html = (source: string) => hsonTransform.fromHson(source).toHtml().serialize();

test("GFX02 B lowers literal ID and ordered class tokens into ordinary attributes", () => {
  const source = '<div #meter .panel .Interactive .panel title="meter"/>';
  const explicit = '<div id="meter" class="panel Interactive panel" title="meter"/>';
  assert.deepEqual(hsonTransform.fromHson(source).toNode(), hsonTransform.fromHson(explicit).toNode());
  assert.equal(html(source), html(explicit));
  assert.equal(html('<div #id .class/>'), '<div class="class" id="id"></div>');
  assert.equal(Hson.document`<div #id .class/>`, '<div class="class" id="id"/>');
  assert.equal(Hson.document`<div #meter .panel .interactive/>`, '<div class="panel interactive" id="meter"/>');
  for (const invalid of ['#one #two', '#one id="other"', 'ID="other" #one',
    '.one class="other"', 'CLASS="other" .one']) {
    assert.throws(() => html('<div ' + invalid + '/>'),
      error => read_transform_error_details(error)?.code === "HSON_ELEMENT_SHORTHAND_CONFLICT");
  }
  for (const invalid of ['#', '.123', '.one.two', '#one:hover', '.one="two"', '.^{member}']) {
    assert.throws(() => html('<div ' + invalid + '/>'),
      error => read_transform_error_details(error)?.code === "HSON_ELEMENT_SHORTHAND_INVALID");
  }
  assert.throws(() => html('<div "content" .late/>'), /must precede element content/);
  assert.throws(() => html('<div #{old}/>'), /Local Part references use/);
});

test("GFX02 A static custom property associations preserve case and share native inline style", () => {
  assert.equal(html('<div --Shade="red" --shade="var(--theme, blue)" --empty=""/>'),
    '<div style="--Shade: red; --empty: ; --shade: var(--theme, blue)"></div>');
  assert.equal(html('<div class="explicit" style="color: red; --shade: blue" --Shade="green"/>'),
    '<div class="explicit" style="color: red;--Shade:green; --shade: blue"></div>');
  assert.equal(html(`<div style=<color "red" '--shade' "blue"> --Shade="green"/>`),
    '<div style="--Shade: green; --shade: blue; color: red"></div>');
  for (const invalid of [
    '<div --x="1" --x="2"/>',
    '<div style="color: red; --x: 2 !important" --x="1"/>',
    String.raw`<div --x="1" style="color: red; --\\78 : 2"/>`,
    `<div --x="1" style=<'--x' "2">/>`,
    '<div --x/>',
    '<div --="1"/>',
    '<div --x="1; color: red"/>',
    '<div --x=?{public «width» OR 2}/>',
    '<div "content" --x="2"/>',
  ]) assert.throws(() => html(invalid), invalid);
  assert.throws(() => Hson.part`<div hson:part --x=^{unknown}/>`, /Missing Part local declaration/);
});

test("GFX02 A maintains independent properties across absence and atomic failure", () => {
  const part = Hson.part`<section hson:part obj:info=?{data}
    <div @:control #panel .interactive .meter style="color: red"
      --Width="calc(^{info.width} * 1px)" --width=^{info.optional?} --enabled=^{info.active}
      --label="^{info.first} ^{info.last}"/>
  />`;
  const source = Hson.document`<main <hson-part @:left at=ui/part/> <hson-part @:right at=ui/part/>/>`;
  const map = hsonLiveMap.create({data: {json: {width: 2, active: false, first: "one", last: "two"}},
    ui: {parts: {part}}, page: {document: source}});
  const page = map.doc.must("page"), data = map.data.must("data");
  const handle = page.q("left")!.q("control")!;
  const path = handle.path()!;
  const attrs = page.at(path).asElement()!.attrs;
  const baseline = attrs.get("style");
  assert.equal(typeof baseline, "string");
  assert.equal(baseline, "color: red;--Width:calc(2 * 1px);--enabled:false;--label:one two");
  assert.throws(() => attrs.set("style", String(baseline) + ";--width:11px"), /cannot replace a maintained CSS custom property/);
  assert.throws(() => attrs.set("STYLE", String(baseline)), /cannot replace a maintained CSS custom property/);
  attrs.set("style", String(baseline).replace("color: red", "color: blue"));
  map.batch(writer => {
    const data = writer.data.must("data");
    data.at(["width"]).set(12);
    data.at([]).asObject()!.object.setKey("optional", "3px");
    data.at(["active"]).set(true);
  });
  assert.match(page.hson(), /color: blue;--Width:calc\(12 \* 1px\);--enabled:true;--label:one two;--width:3px/);
  assert.match(page.hson(), /color: red;--Width:calc\(12 \* 1px\);--enabled:true;--label:one two;--width:3px/);
  data.at(["optional"]).delete();
  assert.doesNotMatch(page.hson(), /--width/);
  assert.deepEqual(handle.path(), path);
  const before = page.hson(), revision = map.rev;
  assert.throws(() => map.batch(writer => {
    writer.data.must("data").at(["width"]).set(19);
    writer.data.must("data").at([]).asObject()!.object.setKey("optional", "2px; color: white");
  }), /CSS value must remain inside one declaration/);
  assert.equal(map.rev, revision);
  assert.equal(page.hson(), before);
  assert.equal(data.at(["width"]).snap(), 12);
});

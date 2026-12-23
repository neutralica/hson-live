import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap, hsonLiveTree, hsonTransform } from "../src/index.ts";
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
    '<div style="--Shade: red; --empty: /**/; --shade: var(--theme, blue)"></div>');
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
  assert.throws(() => Hson.part`<hson:part:div --x=^{unknown}/>`, /Missing Part local declaration/);
});

test("GFX02 A maintains independent properties across absence and atomic failure", () => {
  const part = Hson.part`<hson:part:section obj:info=?{data}
    <div @:control #panel .interactive .meter style="color: red"
      --Width="calc(^{info.width} * 1px)" --width=^{info.optional?} --enabled=^{info.active}
      --label="^{info.first} ^{info.last}"/>
  />`;
  const source = Hson.document`<main <hson-part @:left lib:at=ui/part/> <hson-part @:right lib:at=ui/part/>/>`;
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
  attrs.set("style", String(baseline).replace("color: red", "color: blue;background-image:url(/icons/[blue.png)"));
  map.batch(writer => {
    const data = writer.data.must("data");
    data.at(["width"]).set(12);
    data.at([]).asObject()!.object.setKey("optional", "3px");
    data.at(["active"]).set(true);
  });
  assert.match(page.hson(), /color: blue;background-image:url\(\/icons\/\[blue\.png\);--Width:calc\(12 \* 1px\);--enabled:true;--label:one two;--width:3px/);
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

test("GFX02 R1 rejects competing style attribute spellings in either order", () => {
  for (const alias of ["STYLE", "Style", "sTyLe"]) {
    for (const pair of [
      `style="color:red" ${alias}="--x:blue"`,
      `${alias}="--x:blue" style="color:red"`,
      `style=<color "red"> ${alias}="color:blue"`,
    ]) {
      for (const tag of ["div", "svg"]) {
        assert.throws(() => html(`<${tag} ${pair} --x="green"/>`),
          error => read_transform_error_details(error)?.code === "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID");
      }
    }
  }
});

test("GFX02 R2 recognizes native URL tokens in opaque sibling declarations", () => {
  for (const url of [
    'url(/icons/[blue.png)', 'URL(/a}b;c)', 'url(/a/*b)',
    String.raw`u\72l(/a\)[b)`, 'url("/icons/[blue.png")',
    'image-set(url(/icons/[blue.png) 1x)',
  ]) {
    const style = `background-image:${url};color:red`;
    assert.equal(html(`<div style=${JSON.stringify(style)} --x="green"/>`),
      `<div style="${style.replace(/"/g, "&quot;")};--x:green"></div>`, url);
    assert.throws(() => html(`<div style=${JSON.stringify(style + ";--x:blue")} --x="green"/>`),
      /Competing inline custom property/);
  }
  for (const style of ['background-image:url(/icons/[blue.png', 'color:rgb(1, 2, 3', 'color:red/*']) {
    assert.throws(() => html(`<div style=${JSON.stringify(style)} --x="green"/>`), /declaration boundary/);
  }
});

test("GFX02 R3 preserves structured style and legacy empty declarations", () => {
  for (const style of ["style", "style=<>"]) {
    const tree = hsonLiveTree.fromHson(`<div ${style} --x="red"/>`, { isolated: true });
    try {
      const element = tree.find.must.byTag("div");
      assert.deepEqual(element.attrs.get("style"), {"--x": "red"});
      element.style.set.color("green");
      assert.deepEqual(element.attrs.get("style"), {"--x": "red", color: "green"});
    } finally {
      tree.remove();
    }
  }
  assert.equal(html(`<div style=<'--x' "" '--blank' "  " color "red">/>`), '<div style="color: red"></div>');

  const part = Hson.part`<hson:part:div @:meter style=<> obj:settings=?{settings} --x=^{settings.x?}/>`;
  const map = hsonLiveMap.create({ settings: { json: {} }, ui: { parts: { part } },
    page: { document: Hson.document`<hson-part lib:at=ui/part/>` } });
  const page = map.doc.must("page");
  const attrs = page.at(page.q("meter")!.path()!).asElement()!.attrs;
  assert.deepEqual(attrs.get("style"), {});
  attrs.set("style", {color: "green"});
  const settings = map.data.must("settings");
  settings.at([]).asObject()!.object.setKey("x", "red");
  assert.deepEqual(attrs.get("style"), {"--x": "red", color: "green"});
  settings.at(["x"]).delete();
  assert.deepEqual(attrs.get("style"), {color: "green"});
});

test("GFX02 R6 distinguishes authored and synthesized style through repeated withdrawal", () => {
  const styles = [
    [Hson.part`<hson:part:div @:meter style obj:settings=?{settings} --x=^{settings.x?}/>`, {}],
    [Hson.part`<hson:part:div @:meter style=<> obj:settings=?{settings} --x=^{settings.x?}/>`, {}],
    [Hson.part`<hson:part:div @:meter style="" obj:settings=?{settings} --x=^{settings.x?}/>`, ""],
    [Hson.part`<hson:part:div @:meter obj:settings=?{settings} --x=^{settings.x?}/>`, undefined],
  ] as const;
  for (const [part, absent] of styles) {
    const map = hsonLiveMap.create({settings: {json: {}}, ui: {parts: {part}},
      page: {document: Hson.document`<hson-part lib:at=ui/part/>`}});
    const page = map.doc.must("page"), settings = map.data.must("settings");
    const handle = page.q("meter")!, path = handle.path()!;
    const attrs = page.at(path).asElement()!.attrs;
    assert.deepEqual(attrs.get("style"), absent);
    for (const value of ["", " \t", "red", "blue"]) {
      settings.at([]).asObject()!.object.setKey("x", value);
      assert.equal(typeof attrs.get("style"), typeof absent === "string" ? "string" : "object");
      assert.match(html(page.hson()), /--x:/);
      assert.throws(() => attrs.drop("style"), /cannot replace a maintained CSS custom property/);
      if (value.trim() === "") {
        assert.throws(() => attrs.set("style", {"--x": value}), /cannot replace a maintained CSS custom property/);
      }
      settings.at(["x"]).delete();
      assert.deepEqual(attrs.get("style"), absent);
      assert.deepEqual(handle.path(), path);
    }
  }
});

test("GFX02 R8 applies the attribute scalar contract before lowering any style form", () => {
  const escape = String.raw`\u000c`;
  assert.throws(() => html(`<div title="${escape}"/>`), /Illegal XML control char U\+000c/);
  for (const style of ["", "style", "style=<>", 'style="color:red"', 'style=<color "red">']) {
    for (const value of [escape, " " + escape + " ", "red" + escape, escape + "red"]) {
      assert.throws(() => hsonTransform.fromHson(`<div ${style} --x="${value}"/>`).toNode(),
        error => read_transform_error_details(error)?.code === "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID"
          && /Illegal XML control char U\+000c/.test(String(error)), [style, value].join(" "));
    }
  }
  assert.equal(html(String.raw`<div style=<'--empty' "" '--blank' "\u000c" color "red">/>`),
    '<div style="color: red"></div>');

  const parts = [
    Hson.part`<hson:part:div obj:settings=?{settings} --x=^{settings.x}/>`,
    Hson.part`<hson:part:div style=<> obj:settings=?{settings} --x=^{settings.x}/>`,
    Hson.part`<hson:part:div style="color:red" obj:settings=?{settings} --x=^{settings.x}/>`,
  ];
  for (const part of parts) {
    const map = hsonLiveMap.create({settings: {json: {x: "red"}}, ui: {parts: {part}},
      page: {document: Hson.document`<hson-part lib:at=ui/part/>`}});
    const settings = map.data.must("settings"), page = map.doc.must("page");
    const before = page.hson(), revision = map.rev;
    assert.throws(() => settings.at(["x"]).set("\f"), /Illegal XML control char U\+000c/);
    assert.equal(settings.at(["x"]).snap(), "red");
    assert.equal(page.hson(), before);
    assert.equal(map.rev, revision);
    settings.at(["x"]).set(" \t\r\n");
    assert.match(html(page.hson()), /--x:/);
  }
});

test("GFX02 R9 retains authored presence across style rewrites and independently owned declarations", () => {
  const origins = [
    [Hson.part`<hson:part:div @:meter style obj:settings=?{settings} --literal="pink" --x=^{settings.x?} --z=^{settings.z?}/>`, true],
    [Hson.part`<hson:part:div @:meter style=<> obj:settings=?{settings} --literal="pink" --x=^{settings.x?} --z=^{settings.z?}/>`, true],
    [Hson.part`<hson:part:div @:meter style="" obj:settings=?{settings} --literal="pink" --x=^{settings.x?} --z=^{settings.z?}/>`, true],
    [Hson.part`<hson:part:div @:meter obj:settings=?{settings} --literal="pink" --x=^{settings.x?} --z=^{settings.z?}/>`, false],
  ] as const;
  for (const [part, authored] of origins) {
    for (const opaque of [false, true]) {
      const map = hsonLiveMap.create({settings: {json: {x: "red", z: "blue"}}, ui: {parts: {part}},
        page: {document: Hson.document`<hson-part lib:at=ui/part/>`}});
      const page = map.doc.must("page"), settings = map.data.must("settings");
      const handle = page.q("meter")!, path = handle.path()!;
      const attrs = page.at(path).asElement()!.attrs;
      assert.match(html(page.hson()), /--literal:\s*pink/);
      attrs.set("style", opaque ? "color:green;--x:red;--z:blue" : {color: "green", "--x": "red", "--z": "blue"});
      settings.at(["x"]).delete();
      assert.deepEqual(attrs.get("style"), opaque ? "color:green;--z:blue" : {color: "green", "--z": "blue"});
      attrs.set("style", opaque ? "--z:blue; \t;" : {"--z": "blue"});
      settings.at(["z"]).delete();
      assert.deepEqual(attrs.get("style"), authored ? (opaque ? " \t;" : {}) : undefined);

      settings.at([]).asObject()!.object.setKey("x", "");
      const rewritten = opaque ? {"--x": {value: "", unit: "/**/"}} : "--x:";
      attrs.set("style", rewritten);
      assert.deepEqual(attrs.get("style"), rewritten);
      settings.at(["x"]).delete();
      assert.deepEqual(attrs.get("style"), authored ? opaque ? {} : "" : undefined);
      assert.deepEqual(handle.path(), path);
    }
  }
});

test("GFX02 R10 composes nested bare choices among assignment and header comments", () => {
  const part = Hson.part`<hson:part:div
    --first // before
    = // after

    ?{settings «"x}y"» OR // next
      ?{settings «color» OR "blue"}}// trailing
    #meter .panel --next="green" title="caption"
  />`;
  const map = hsonLiveMap.create({settings: {json: {color: "red"}}, ui: {parts: {part}},
    page: {document: Hson.document`<hson-part lib:at=ui/part/>`}});
  const page = map.doc.must("page");
  assert.match(html(page.hson()), /<div class="panel" id="meter" style="--first: red; --next: green" title="caption"><\/div>/);
  map.data.must("settings").at(["color"]).delete();
  assert.match(html(page.hson()), /--first: blue; --next: green/);
});

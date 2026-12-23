import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.ts";

const meter = Hson.part`<hson:part:section obj:info=?{settings} num:n=^{info.n}
  <button disabled=?{settings «enabled»} data-flag=^{info.enabled} aria-pressed="^{info.enabled}"
    title="N: ^{n} / ?{settings «caption»}" data-optional=^{info.note?} "Inspect"/>
  <svg viewBox="0 0 80 40" <circle cx=^{n} xml:lang=^{info.lang?} r="3"/>/>
/>`;

test("maintained attributes retain exact scalar and presence semantics in the authoritative Document", () => {
  const map = hsonLiveMap.create({
    settings: {json: {n: -0, enabled: false, caption: "initial", note: "", lang: "en"}},
    ui: {parts: {meter}},
    page: {document: Hson.document`<main <hson-part @:left lib:at=ui/meter/> <hson-part @:right lib:at=ui/meter/>/>`},
  });
  const page = map.doc.must("page");
  const left = page.q("left");
  const data = map.data.must("settings");
  assert.ok(left);
  const first = left.path();
  assert.match(page.hson(), /aria-pressed="false"/);
  assert.match(page.hson(), /data-optional=""/);
  assert.match(page.hson(), /title="N: -0 \/ initial"/);
  assert.match(page.hson(), /cx="-0"/);
  assert.doesNotMatch(page.hson(), /disabled|data-flag/);
  const commit = map.batch(writer => {
    const data = writer.data.must("settings");
    data.at(["n"]).set(12);
    data.at(["enabled"]).set(true);
    data.at(["note"]).delete();
    data.at(["lang"]).delete();
  });
  assert.equal(left.path()?.join(), first?.join());
  assert.equal(page.hson().match(/ disabled\b/g)?.length, 2);
  assert.equal(page.hson().match(/cx="12"/g)?.length, 2);
  assert.equal(page.hson().match(/ data-flag\b/g)?.length, 2);
  assert.doesNotMatch(page.hson(), /data-optional|xml:lang/);
  assert.equal(commit.operations.some(entry => entry.library === "page" && "op" in entry.operation
    && entry.operation.op === "replace-content"), false);
  const before = page.hson();
  assert.throws(() => data.at(["n"]).replace("bad"), /does not satisfy num/);
  assert.equal(page.hson(), before);
  assert.equal(map.rev, commit.rev);
});

test("bare maintained attribute operands require Part custody", () => {
  assert.throws(() => Hson.document`<main <p title=?{settings «caption»}/> />`, /governed Part position/);
});

test("maintained destinations reserve their browser names across absence and independent writes", () => {
  const part = Hson.part`<hson:part:section obj:info=?{settings}
    <button @:control disabled=^{info.flag} data-note=^{info.note?}/>
    <svg @:graphic viewBox=^{info.box?} data-Case=^{info.label?}
      <use @:use xlink:href=^{info.link?} xml:lang=^{info.lang?}/>
      <foreignObject <div @:foreign data-note=^{info.note?}/> />
    />
  />`;
  const map = hsonLiveMap.create({
    settings: {json: {flag: false}}, ui: {parts: {part}},
    page: {document: Hson.document`<main <hson-part @:panel lib:at=ui/part/>/>`},
  });
  const page = map.doc.must("page"), panel = page.q("panel")!;
  const controlPath = panel.q("control")!.path()!;
  const button = page.at(controlPath).asElement()!;
  const control = button.attrs;
  const graphic = page.at(panel.q("graphic")!.path()!).asElement()!.attrs;
  const use = page.at(panel.q("use")!.path()!).asElement()!.attrs;
  const foreign = page.at(panel.q("foreign")!.path()!).asElement()!.attrs;
  const predecessor = page.hson(), revision = map.rev;
  const owned = /independent write cannot replace a maintained Part attribute/;

  assert.throws(() => control.set("DISABLED", "alias"), owned);
  assert.throws(() => button.flags.set("DISABLED"), owned);
  assert.throws(() => control.replace({"DATA-NOTE": "alias", title: "unrelated"}), owned);
  assert.throws(() => foreign.set("DATA-NOTE", "alias"), owned);
  assert.throws(() => graphic.set("viewbox", "0 0 2 2"), owned);
  assert.throws(() => use.replace({"xlink:href": "#independent"}), owned);
  assert.throws(() => use.set("XML:LANG", "fr"), owned);
  assert.throws(() => map.batch(writer => {
    writer.data.must("settings").at(["flag"]).set(true);
    writer.doc.must("page").at(controlPath).asElement()!.attrs.set("DATA-NOTE", "alias");
  }), owned);
  assert.equal(page.hson(), predecessor);
  assert.equal(map.rev, revision);
  assert.equal(map.data.must("settings").at(["flag"]).snap(), false);

  graphic.set("data-case", "distinct");
  use.replace({href: "#plain", lang: "en"});
  map.batch(writer => writer.data.must("settings").at([]).asObject()!.object.setMany({
    flag: true, note: "", box: "0 0 4 4", label: "maintained", link: "#qualified", lang: "de",
  }));
  assert.equal(control.get("disabled"), "disabled");
  assert.equal(control.get("data-note"), "");
  assert.equal(graphic.get("viewBox"), "0 0 4 4");
  assert.equal(graphic.get("data-Case"), "maintained");
  assert.equal(graphic.get("data-case"), "distinct");
  assert.equal(use.get("href"), "#plain");
  assert.equal(use.get("xlink:href"), "#qualified");
  assert.equal(use.get("lang"), "en");
  assert.equal(use.get("xml:lang"), "de");
  assert.throws(() => control.replace({disabled: "disabled", "DATA-NOTE": ""}), owned);
  assert.throws(() => graphic.set("VIEWBOX", "0 0 5 5"), owned);
  control.replace({disabled: "disabled", "data-note": "", title: "independent"});
  assert.equal(control.get("title"), "independent");

  map.batch(writer => {
    const settings = writer.data.must("settings");
    settings.at(["flag"]).set(false);
    settings.at(["note"]).delete();
    settings.at(["link"]).delete();
  });
  assert.equal(control.get("disabled"), undefined);
  assert.equal(control.get("data-note"), undefined);
  assert.equal(use.get("xlink:href"), undefined);
  assert.equal(use.get("href"), "#plain");
  assert.throws(() => control.replace({"DATA-NOTE": "alias"}), owned);
  assert.throws(() => use.set("XLINK:HREF", "#alias"), owned);
});

test("an absent maintained destination cannot share an authored native alias", () => {
  const part = Hson.part`<hson:part:button obj:info=?{settings} data-note=^{info.note?} DATA-NOTE="alias"/>`;
  assert.throws(() => hsonLiveMap.create({
    settings: {json: {}}, ui: {parts: {part}},
    page: {document: Hson.document`<main <hson-part lib:at=ui/part/>/>`},
  }), /distinct native destinations/);
});

test("a restored Locus reestablishes each maintained attribute from its authored Part", async () => {
  const definitions = {
    settings: {json: {n: 5, enabled: false, caption: "saved", lang: "en"}},
    ui: {parts: {meter}},
    page: {document: Hson.document`<main <hson-part @:meter lib:at=ui/meter/>/>`},
  };
  const source = hsonLiveMap.locus.create(definitions);
  try {
    await source.data.must("settings").at(["n"]).set(7);
    const cut = source.cut();
    for (const restore of [cut, JSON.parse(JSON.stringify(cut))]) {
      const opened = hsonLiveMap.locus.create(definitions, {restore});
      try {
        assert.notEqual(opened.incarnationId, source.incarnationId);
        assert.match(opened.doc.must("page").hson(), /cx="7"/);
        await opened.data.must("settings").at(["n"]).set(9);
        assert.match(opened.doc.must("page").hson(), /cx="9"/);
        assert.match(opened.doc.must("page").hson(), /title="N: 9 \/ saved"/);
      } finally { opened.dispose(); }
    }
  } finally { source.dispose(); }
});

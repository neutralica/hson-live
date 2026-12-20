import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.ts";

const meter = Hson.part`<section hson:part obj:info=?{settings} num:n=^{info.n}
  <button disabled=?{settings «enabled»} data-flag=^{info.enabled} aria-pressed="^{info.enabled}"
    title="N: ^{n} / ?{settings «caption»}" data-optional=^{info.note?} "Inspect"/>
  <svg viewBox="0 0 80 40" <circle cx=^{n} xml:lang=^{info.lang?} r="3"/>/>
/>`;

test("maintained attributes retain exact scalar and presence semantics in the authoritative Document", () => {
  const map = hsonLiveMap.create({
    settings: {json: {n: -0, enabled: false, caption: "initial", note: "", lang: "en"}},
    ui: {parts: {meter}},
    page: {document: Hson.document`<main <hson-part @:left at=ui/meter/> <hson-part @:right at=ui/meter/>/>`},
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

test("a restored Locus reestablishes each maintained attribute from its authored Part", async () => {
  const definitions = {
    settings: {json: {n: 5, enabled: false, caption: "saved", lang: "en"}},
    ui: {parts: {meter}},
    page: {document: Hson.document`<main <hson-part @:meter at=ui/meter/>/>`},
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

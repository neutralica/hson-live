import assert from "node:assert/strict";
import { Hson } from "hson-live/hson";
import { hsonLiveMap } from "hson-live/livemap";
import { hsonTransform } from "hson-live/transform";
import { hsonLiveTree } from "hson-live/livetree";
import { test } from "node:test";

await test("Public LiveMap and LiveTree authoring use their respective graph owners", async () => {
  const canonical = hsonTransform.fromTrustedHtml("<main><p>Ready</p></main>").toHson().serialize();
  assert.match(hsonTransform.fromHson(canonical).toHtml().serialize(), /<main>/);

  const map = hsonLiveMap.create({ state: { json: { count: 0 }, schema: Hson.schema`<hson:schema:data <object <'count' <number>>>>` } });
  const state = map.data.must("state");
  state.at(["count"]).set(1);
  assert.equal(state.snap(["count"]), 1);
  const data = state.at(["count"]).hson();
  assert.equal(typeof data, "string");
  assert.equal(data === undefined ? undefined : Hson.data.fromSource((data)).materialize(), 1);

  const documents = hsonLiveMap.create({ page: { document: '<main "Ready"/>' } });
  const page = documents.doc.must("page");
  page.at([]).asElement()?.attrs.set("title", "canonical");
  assert.match(page.render(), /title="canonical"/);
  const standalone = hsonLiveTree.fromHson('<main "Draft"/>');
  standalone.attrs.set("title", "independent");
  assert.equal(standalone.attrs.get("title"), "independent");
  assert.equal(standalone.realization, undefined);
  assert.match(page.render(), /title="canonical"/);
});

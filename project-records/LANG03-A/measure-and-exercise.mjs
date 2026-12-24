import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const [base, candidate, specimens] = process.argv.slice(2);
const folders = [base, candidate];
const counter = [0, 0];
globalThis.lang03ConsumeCount = counter;
const countMode = process.env.LANG03_COUNT === "1";
if (countMode) registerHooks({
  load(url, context, next) {
    const result = next(url, context);
    const cut = folders.findIndex(root => url === "file://" + root + "/dist/api/transform/parsers/tokenize-hson.js");
    if (cut === -1) return result;
    const text = String(result.source);
    assert.match(text, /^    consume\(\) \{/m);
    return {...result, source: text.replace(/^    consume\(\) \{/m, "$& globalThis.lang03ConsumeCount[" + cut + "]++;")};
  },
});
const imports = await Promise.all(folders.map(async root => ({
  ...await import(root + "/dist/index.js"),
  ...await import(root + "/dist/api/transform/parsers/tokenize-hson.js"),
  ...await import(root + "/dist/internal/authored-queries.js"),
})));
const raw = file => readFileSync(join(specimens, file), "utf8");
const template = (file, name) => {
  const text = raw(file);
  const entry = new RegExp("const " + name + "(?:[^=]*)= Hson\\.[a-z]+`").exec(text);
  assert.ok(entry, name);
  const start = entry.index + entry[0].length;
  const end = text.indexOf("`", start);
  const body = text.slice(start, end);
  assert.ok(!body.includes("${"));
  return body;
};
const tag = (author, body) => author(Object.freeze(Object.assign([body], {raw: Object.freeze([body])})));
const deck = template("app-old.ts", "activeSlide");
const migrated = deck.replace("where={ix IS current}", "where={^{ix} IS ^{current}}");
assert.notEqual(deck, migrated);
const deckResults = [];
for (const [cut, {Hson, hsonLiveMap}] of imports.entries()) {
  const slides = tag(Hson.data, template("hson-slides.ts", "deck_slides"));
  const schema = tag(Hson.schema, template("schema.ts", "DeckSchema"));
  const activeSlide = tag(Hson.query, cut === 0 ? deck : migrated);
  const activeId = tag(Hson.query, template("app-old.ts", "activeId"));
  const map = hsonLiveMap.create({deckData: {hson: slides, schema}, deckState: {json: {currentSlide: 0}},
    presentation: {queries: {activeSlide, activeId}}});
  const id = () => map.queries.read("presentation/activeId").scalar();
  const first = id();
  map.data.must("deckState").at(["currentSlide"]).set(1);
  const rev = map.rev;
  assert.throws(() => map.data.must("deckState").at(["currentSlide"]).set(-0), /no matching array member/);
  assert.equal(map.rev, rev);
  const second = id();
  assert.equal(first, "title");
  assert.equal(second, "intro");
  deckResults.push({slideCount: map.data.must("deckData").snap(["slides"]).length, first, second, rev});
}
const {Hson, hsonLiveMap} = imports[1];
const byRID = tag(Hson.query, '<hson:query arr:rows=?{recipes} str:wanted=?{selection «RID»} <pick for:r=^{rows} where={^{r.RID} IS ^{wanted}}>>');
const byCategory = tag(Hson.query, '<hson:query arr:rows=?{recipes} <pick for:r=^{rows} where={^{r.category} IS "prep"}>>');
const canon = hsonLiveMap.create({recipes: {hson: tag(Hson.data, raw("all-recipes.data.hson"))},
  selection: {json: {RID: "200001"}}, presentation: {queries: {byRID, byCategory}}});
const selected = name => canon.queries.read("presentation/" + name, ["RID"]).scalar();
assert.equal(selected("byRID"), "200001");
assert.equal(selected("byCategory"), "200000");
canon.data.must("selection").at(["RID"]).set("200002");
assert.equal(selected("byRID"), "200002");
assert.throws(() => canon.data.must("selection").at(["RID"]).set("missing"), /no matching array member/);
assert.equal(canon.data.must("selection").snap(["RID"]), "200002");
const assets = ["dist/hosted-document-closed.js", "dist/hosted-document-ordinary.js", "dist/hosted-document.js",
  "editors/vscode-hson/dist/extension.js", "editors/vscode-hson/node_modules/hson-schema-typescript-plugin/dist/index.cjs"];
const sizes = Object.fromEntries(assets.map(asset => [asset, folders.map(root => {
  const data = readFileSync(join(root, asset));
  return {raw: data.length, gzip: gzipSync(data, {level: 9}).length};
})]));
const guarded = '<hson:event on:key:down when={^{key.shiftKey} IS true} when={"KeyK" IS "KeyK"} preventDefault>';
const longstanding = guarded.replace(' when={"KeyK" IS "KeyK"}', '');
const snippets = [[deck, longstanding], [migrated, longstanding]];
const workload = (cut, loops) => {
  const language = imports[cut];
  const [query, event] = snippets[cut];
  const before = counter[cut];
  let querySpans = 0, eventSpans = 0;
  const reading = performance.now();
  for (let index = 0; index < loops; index++) {
    tag(language.Hson.query, query);
    tag(language.Hson.event, event);
    querySpans += language.observe_authored_query(query, "construct").length;
    eventSpans += language.observe_authored_event(event).spans.length;
  }
  return {elapsedMs: +(performance.now() - reading).toFixed(2), querySpans, eventSpans,
    ...(countMode ? {consume: counter[cut] - before} : {})};
};
const loops = 1000;
for (const cut of [0, 1, 1, 0]) workload(cut, 200);
const samples = [[], []];
for (const cut of [0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]) samples[cut].push(workload(cut, loops));
const medianMs = samples.map(group => group.map(sample => sample.elapsedMs).sort((a, b) => a - b)[3]);
console.log(JSON.stringify({deckResults, recipeRecords: canon.data.must("recipes").snap().length,
  recipeResults: {byRID: selected("byRID"), firstPrep: selected("byCategory")}, sizes, loops, medianMs, snippets: snippets.map(sources => sources.map(source => source.length)), samples}, null, 2));

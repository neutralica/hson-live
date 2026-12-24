import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const [baseline, candidate, deckPath] = process.argv.slice(2);
assert.ok(baseline && candidate && deckPath, "Supply baseline build, candidate build and Deck parts2.ts paths.");
const roots = [baseline, candidate];
const sizes = {};
const repo = await Promise.all(roots.map(async root => {
  const { Hson, hsonLiveMap } = await import(root + "/dist/index.js");
  const { observe_authored_event, observe_element_header } = await import(root + "/dist/api/transform/parsers/tokenize-hson.js");
  const { observe_hson_schema_source } = await import(root + "/dist/internal/hson-schema/authored/editor-source.js");
  const files = ["dist/hosted-document-closed.js", "dist/hosted-document-ordinary.js", "dist/hosted-document.js",
    "editors/vscode-hson/dist/extension.js", "editors/vscode-hson/node_modules/hson-schema-typescript-plugin/dist/index.cjs"];
  const assets = files.map(name => {
    const bytes = readFileSync(join(root, name));
    return [name, { raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }];
  });
  sizes[root] = Object.fromEntries(assets);
  return { Hson, hsonLiveMap, observe_authored_event, observe_element_header, observe_hson_schema_source };
}));
const literal = (tag, source) => tag(Object.freeze(Object.assign([source], { raw: Object.freeze([source]) })));
const deck = readFileSync(deckPath, "utf8");
const extracts = name => {
  const prefix = "const " + name + " = Hson.part`";
  const start = deck.indexOf(prefix);
  assert.ok(start >= 0, name);
  const source = deck.slice(start + prefix.length, deck.indexOf("`;", start + prefix.length));
  assert.ok(!source.includes("${"), name);
  return source;
};
// Migrate only the three timing assignments in these actual read-only specimens.
const migrate = source => source.replace(/\b(throttle|debounce)="(16|250)"/g, "$1=$2");
const deckReport = {};
for (const name of ["pointer", "livePreview", "colorMixer", "graphics"]) {
  const legacy = extracts(name), current = migrate(legacy);
  const p = [literal(repo[0].Hson.part, legacy), literal(repo[1].Hson.part, current)];
  assert.deepEqual(Object.keys(p[0].events), Object.keys(p[1].events));
  assert.equal(p[0].document, p[1].document);
  for (const event of Object.keys(p[0].events)) assert.equal(migrate(p[0].events[event]), p[1].events[event]);
  const result = repo.map(({hsonLiveMap}, index) => {
    try {
      const map = hsonLiveMap.create({ ui:{ parts: { p: p[index] } }, page:{ document: "<hson-part at=ui/p/>" } });
      return map.doc.must("page").render();
    } catch (cause) { return { error: cause.message }; }
  });
  assert.deepEqual(result[0], result[1]);
  if (name === "colorMixer") {
    assert.match(result[1], /rgb\(128, 128, 128\)/);
    assert.match(result[1], /min="0"/);
  }
  deckReport[name] = { authoredUnits: [legacy.length, current.length], events: Object.keys(p[1].events),
    result: typeof result[1] === "string" ? "equal native markup" : result[1] };
}
const snippets = [
  ['<hson:schema:data <object <\'count\' <number min="-0" under="360"> \'label\' <string minlen="2">>>>',
   '<hson:schema:data <object <\'count\' <number min=-0 under=360> \'label\' <string minlen=2>>>>'],
  ['<hson:event on:click throttle="16" num:x="-0" :x:num=^{x} :enabled:bool="false" :v:str="">',
   '<hson:event on:click throttle=16 num:x=-0 :x:num=^{x} :enabled:bool=false :v:str="">'],
  ['<hson-part at=ui/card :n:num="-0" :label:str="A" :visible:bool="false" :detail:obj={<v 0>}/>',
   '<hson-part at=ui/card :n:num=-0 :label:str="A" :visible:bool=false :detail:obj={<v 0>}/>'],
  ['<hson:query ?{local:READ(-0 false "" null) OR -0}>', '<hson:query ?{local:READ(-0 false "" null) OR -0}>'],
  [extracts("colorMixer"), extracts("colorMixer")],
];
const read = (cut, index, loops) => {
  const { Hson, observe_authored_event, observe_element_header, observe_hson_schema_source } = cut;
  const [schema, event, connector, query, part] = snippets.map(pair => pair[index]);
  const tags = [Hson.schema, Hson.event, Hson.document, Hson.query, Hson.part];
  const template = [schema, event, connector, query, part].map(source => Object.freeze(Object.assign([source], { raw: Object.freeze([source]) })));
  let count = 0;
  for (let i = 0; i < loops; i++) {
    for (const [j, tag] of tags.entries()) {
      const value = tag(template[j]);
      count += typeof value === "string" ? value.length : "document" in value ? value.document.length : value.toHson().length;
    }
    count += observe_hson_schema_source(schema).spans.length
      + observe_authored_event(event).spans.length + observe_element_header(connector).items.length;
  }
  return count;
};
for (const i of [0, 1, 1, 0]) read(repo[i], i, 100);
const samples = [[], []];
for (const i of [0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1]) {
  const t = performance.now();
  const count = read(repo[i], i, 200);
  samples[i].push({ elapsedMs: +(performance.now() - t).toFixed(2), count });
}
const median = sample => [...sample].sort((a,b) => a.elapsedMs - b.elapsedMs)[3].elapsedMs;
console.log(JSON.stringify({ sizes, deck: deckReport, work: { specimens: snippets.length, iterations: 200,
  authoredUnits: [0,1].map(i => snippets.reduce((n, pair) => n + pair[i].length, 0)), samples, medianMs: samples.map(median) } }, null, 2));

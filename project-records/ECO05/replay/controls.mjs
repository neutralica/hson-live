import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { trace } from "./trace.mjs";

const { Hson, hsonLiveMap } = await import(pathToFileURL(resolve(process.argv[2], "dist/index.js")));
const resolutions = {};
function exercise(name, map, writes, read) {
  const events = [];
  const report = [];
  const stop = map.commits.observe(commit => events.push({rev: commit.rev, current: read(map),
    operations: commit.operations.map(({library, operation}) => [library, operation.kind ?? operation.op])}));
  try {
    for (const [episode, write] of writes) {
      trace.begin();
      const started = performance.now();
      let error, result;
      try { result = write(map); } catch (cause) { error = String(cause); }
      const elapsed = performance.now() - started;
      const counts = trace.end();
      report.push({episode, changed: result?.changed, error, elapsed, counts, observed: read(map)});
    }
  } finally { stop(); }
  resolutions[name] = {report, events};
}

{
  const payload = { p: Object.fromEntries(Array.from({length: 128}, (_, index) => ["m" + index, index])) };
  const queries = {hot: Hson.query`<hson:query ?{source «hot»}>`,
    ...Object.fromEntries(Array.from({length: 192}, (_, index) => ["q" + index, index % 2
      ? '<hson:query ?{calc/q0 «m127»}>'
      : '<hson:query ?{source «bulk.p»}>']))};
  const map = hsonLiveMap.create({source: {json: {hot: 0, spare: 0, bulk: payload}}, calc: {queries}});
  exercise("many-readers", map, [
    ["prime", m => m.data.source.at(["hot"]).set(1)],
    ["independent", m => m.data.source.at(["spare"]).set(1)],
    ["selective", m => m.data.source.at(["hot"]).set(2)],
    ["same", m => m.data.source.at(["hot"]).set(2)],
    ["whole-dependent", m => m.data.source.at(["bulk", "p", "m127"]).set(901)],
  ], m => [m.queries.read("calc/hot").scalar(), m.queries.read("calc/q191").scalar()]);
  assert.deepEqual(resolutions["many-readers"].events.map(e => e.current), [[1,127],[1,127],[2,127],[2,901]]);
}

{
  const path = Array.from({length: 24}, (_, index) => "d" + index);
  const chain = path.reduceRight((child, key) => ({[key]: child}), {value: 1, adjacent: 0});
  const reference = "source «" + ["tree", ...path, "value"].join(".") + "»";
  const map = hsonLiveMap.create({source: {json:{tree: chain, spare: 0}}, calc: {queries: {
    leaf: '<hson:query ?{' + reference + '}>',
    copied: Hson.query`<hson:query ?{calc/leaf}>`,
    whole: Hson.query`<hson:query ?{source «tree»}>`,
  }}});
  exercise("deep-nesting", map, [
    ["prime", m => m.data.source.at(["tree", ...path, "value"]).set(2)],
    ["sibling", m => m.data.source.at(["tree", ...path, "adjacent"]).set(4)],
    ["unchanged-whole", m => m.data.source.at(["spare"]).set(1)],
    ["required-missing", m => m.data.source.at(["tree", ...path, "value"]).delete()],
  ], m => [m.queries.read("calc/copied").scalar(), m.queries.read("calc/whole", [...path, "adjacent"]).scalar()]);
  assert.deepEqual(resolutions["deep-nesting"].events.map(e => e.current), [[2,0],[2,4],[2,4]]);
  assert.match(resolutions["deep-nesting"].report.at(-1).error, /required source or path/);
}

{
  const row = v => ({value: v});
  const map = hsonLiveMap.create({
    model: {json: {one: [row("red")], two: [row("blue")], spare: 0}},
    ui: {parts: {
      one: {...Hson.part`<article hson:part data:rows=?{model «one»}
        <li for:item=^{rows} "^{item.value}"/>/>`, css: {color: "red"}},
      two: {...Hson.part`<article hson:part data:rows=?{model «two»}
        <li for:item=^{rows} "^{item.value}"/>/>`, css: {color: "blue"}},
    }},
    page: {document: Hson.document`<main <hson-part @:one at=ui/one/> <hson-part @:two at=ui/two/>/>`},
  });
  const one = map.doc.page.q("one"), two = map.doc.page.q("two");
  exercise("independent-regions", map, [
    ["right", m => m.data.model.at(["two", 0, "value"]).set("navy")],
    ["left", m => m.data.model.at(["one", 0, "value"]).set("coral")],
    ["spare", m => m.data.model.at(["spare"]).set(1)],
    ["unchanged", m => m.data.model.at(["spare"]).set(1)],
  ], m => [m.doc.page.hson(), one.active, two.active, m.doc.page.q("one")?.path(), m.doc.page.q("two")?.path()]);
  assert.match(map.doc.page.hson(), /coral/);
  assert.match(map.doc.page.hson(), /navy/);
}
console.log(JSON.stringify(resolutions));

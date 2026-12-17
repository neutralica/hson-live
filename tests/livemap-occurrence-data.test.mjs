import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap, hsonTransform } from "hson-live";
import { internal_livemap_aggregate_authority as authority } from "../dist/api/livemap/livemap.internal.js";
import { install_libraries_snapshot } from "../dist/api/livemap/livemap.install.js";
import { decode_livemap_replay_payload, encode_livemap_replay_transport } from "../dist/api/livemap/livemap.transport.js";

const event = '<hson:event on:pointer:move window :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>';
const page = {document:"<main/>",events:{move:event}};
const pos = {hson:'<name "Pointer" x ?{page/move «x»} y ?{page/move «y»} visible <flag true>>'};
const query = {queries:{move:Hson.query`<hson:query ?{src}>`}};
const src = {hson:"<x 7>"};

const sourceIdentity = map => authority(map).libraryBindings().find(binding => binding.name === "page").identity;
const transfer = map => authority(map).resolveDocumentOccurrence(sourceIdentity(map), "document-event/page/move");

test("trusted admission reserves unavailable fields while preserving current Query names", () => {
  const map = hsonLiveMap.create({pos, page});
  assert.deepEqual(map.data.pos.snap(), {name:"Pointer",visible:{flag:true}});
  assert.equal(map.data.pos.at(["x"]).kind(), "missing");
  assert.throws(() => map.data.pos.at([]).asObject().object.deleteKey("x"), /maintained Data/);
  assert.equal(hsonLiveMap.create({page}).queries.read("page/move"), undefined);
  const combined = { ...page, events: { move: event.slice(0, -1) + " {local:TRACK()}>" } };
  assert.ok(hsonLiveMap.create({ pos, page: combined }).data.pos);
  assert.throws(() => hsonTransform.fromHson(pos.hson).toNode());
  assert.throws(() => map.admit({src,page:query}), /Ambiguous maintained source/);
  const priorQuery = hsonLiveMap.create({src,page:query});
  assert.throws(() => priorQuery.admit({pos,page}), /Ambiguous maintained source/);
  assert.equal(priorQuery.queries.read("page/move",["x"]).scalar(),7);
  assert.equal(priorQuery.doc("page"),undefined);
  const executable = {...page,events:{move:"<hson:event on:pointer:move window {local:TRACK()}>"}};
  const compatible = hsonLiveMap.create({src,page:query});
  compatible.admit({page:executable});
  assert.equal(compatible.queries.read("page/move",["x"]).scalar(),7);
});

test("a tagged informational Event is admitted by the same named receivers", () => {
  const move = Hson.event`<hson:event on:pointer:move window :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>`;
  assert.equal(move, event);
  const tagged = { ...page, events: { move } };
  const local = hsonLiveMap.create({ pos, page: tagged });
  transfer(local)(Hson.data.fromSource("<x 3 y 4>"));
  assert.equal(local.data.pos.snap().x, 3);
  assert.equal(hsonLiveMap.create({page: tagged}).queries.read("page/move"), undefined);
  assert.ok(hsonLiveMap.create({ui:{parts:{card:{document:"<button hson:part event:move/>", events:{move}}}}}));
  assert.throws(() => Hson.event`<hson:event on:pointer:move>`, /requires outgoing information/);
});

test("ordered accepted child effects replay exactly into ordinary material", () => {
  const map = hsonLiveMap.create({pos, page});
  const imported = install_libraries_snapshot(map.capture()).map;
  let operations;
  const stop = authority(map).observe(commit => { operations = commit.operations; });
  try { transfer(map)(Hson.data.fromSource("<x -0 y 0>")); } finally { stop(); }
  assert.equal(map.rev,1);
  const receiver = authority(map).libraryBindings().find(binding => binding.name === "pos").identity;
  const effects = operations.filter(({ target }) => target.library === receiver).map(operation => operation.projected);
  assert.deepEqual(effects.map(effect => effect.before),["visible","visible"]);
  const replay = decode_livemap_replay_payload(encode_livemap_replay_transport(effects).payload);
  const target = authority(imported).target(authority(imported).libraryBindings().find(b=>b.name==="pos").identity,[]);
  authority(imported).commit(replay.map(operation => ({kind:"replay-data", target:{...target,path:operation.path}, operation})));
  assert.equal(imported.data.must("pos").hson(),map.data.pos.hson());
  assert.equal(Object.is(imported.data.must("pos").snap(["x"]),-0),true);
  assert.equal(authority(imported).resolveDocumentOccurrence(sourceIdentity(imported),"document-event/page/move"),undefined);
  transfer(map)(Hson.data.fromSource("<x -0 y 0>"));
  assert.equal(map.rev,1);
});

test("receiver retirement fences stale transfers and source retirement releases the maintained name", () => {
  const map = hsonLiveMap.create({pos, page, src});
  const engine = authority(map);
  const stale = transfer(map);
  const retired = engine.libraryBindings().find(binding => binding.name === "pos");
  engine.accept(engine.prepareRetirement({libraries:[retired],queries:[]}));
  assert.notEqual(transfer(map), stale);
  assert.throws(() => map.admit({page:query}), /Ambiguous maintained source/);
  const source = engine.libraryBindings().find(binding => binding.name === "page");
  engine.accept(engine.prepareRetirement({ libraries: [source], queries: [] }));
  assert.equal(engine.resolveDocumentOccurrence(source.identity, "document-event/page/move"), undefined);
  map.admit({page:query});
  const revision = map.rev;
  stale(Hson.data.fromSource("<x 1 y 2>"));
  assert.equal(map.rev,revision);
  assert.equal(map.queries.read("page/move",["x"]).scalar(),7);
});

test("configured restore preserves relative order across both kinds of maintained field", () => {
  const input = { hson:"<p 9>" };
  const mixed = { hson:"<p ?{input «p»} x ?{page/move «x»} visible true>" };
  const map = hsonLiveMap.create({input,pos:mixed,page});
  transfer(map)(Hson.data.fromSource("<x 3 y 4>"));
  const good = map.capture();
  const reordered = hsonLiveMap.create({pos:{hson:"<x 3 p 9 visible true>"}}).capture();
  const forged = structuredClone(good);
  forged.libraries.find(library=>library.name==="pos").root = reordered.libraries.find(library=>library.name==="pos").root;
  assert.throws(()=>map.restore(forged),/out of authored order/);
  assert.deepEqual(map.data.pos.at([]).asObject().object.keys(),["p","x","visible"]);
  map.restore(structuredClone(good));
});

test("informational projections qualify exact structure across restoration", () => {
  const page = { document: "<main/>", events: {
    move: '<hson:event on:pointer:move window :position:obj={<x ^{pointer.clientX} y ^{pointer.clientY} units "css-px">}>',
  } };
  const pos = { hson: '<x ?{page/move «position.x»} point ?{page/move «position»}>' };
  assert.throws(() => hsonLiveMap.create({ page, pos: { hson: '<z ?{page/move «position.z»}>' } }), /cannot supply|unknown|unsupported/i);
  const map = hsonLiveMap.create({ pos, page });
  transfer(map)(Hson.data.fromSource('<position <x 3 y 4 units "css-px">>'));
  assert.deepEqual(map.data.pos.snap(), { x: 3, point: { x: 3, y: 4, units: "css-px" } });
  const revision = map.rev;
  assert.throws(() => transfer(map)(Hson.data.fromSource('<position <x 3 y 4 units "wrong">>')), /occurrence/i);
  assert.equal(map.rev, revision);
  const restored = install_libraries_snapshot(structuredClone(map.capture())).map;
  assert.deepEqual(restored.data.pos.snap(), map.data.pos.snap());
});

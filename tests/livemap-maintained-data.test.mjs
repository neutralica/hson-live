import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap, hsonTransform } from "hson-live";
import { hsonLiveMap as dataOnly } from "hson-live/livemap/data";
import { documentAuthoring } from "hson-live/livemap/authoring";
import { internal_livemap_aggregate_authority as authority } from "../dist/api/livemap/livemap.internal.js";
import { acquire_livemap_projected_identity as acquire } from "../dist/api/livemap/livemap.projected.identity-handle.js";
import { parse_authored_document_library as parseDocument } from "../dist/api/livemap/livemap.document.quad-authoring.js";
import { install_libraries_snapshot } from "../dist/api/livemap/livemap.install.js";

const pointer = { hson: '<name "Pointer" x ?{pos «x»} y ?{pos «y»} visible true>' };
const pos = { hson: "<x 4 y -0>" };
const output = { parts: { xy: { document: '<output hson:part "x: ?{calc/x} y: ?{view «y»}"/>' } } };
const calc = { queries: { x: Hson.query`<hson:query ?{view «x»}>` } };

test("only the trusted receiving definition admits bare direct member references", () => {
  const map = hsonLiveMap.create({ view: pointer, pos });
  assert.deepEqual(map.data.view.snap(), {name:"Pointer", x:4, y:-0, visible:true});
  assert.deepEqual(map.data.view.at([]).asObject().object.keys(), ["name","x","y","visible"]);
  assert.equal(map.rev, 0);
  assert.throws(() => hsonTransform.fromHson(pointer.hson).toNode(), /bare/);
  assert.throws(() => Hson.data.fromSource(pointer.hson), /requires JSON or Hson Data/);
  assert.throws(() => dataOnly.create({ view: pointer, pos }), /data-mode/);
  assert.equal(dataOnly.create({ view: pointer, pos }, documentAuthoring).data.view.snap(["x"]), 4);
  const ordinary = hsonLiveMap.create({
    pos, literal:{hson:'<x "?{pos «x»}" // ?{missing}\n y <nested 4>>'},
    json:{json:{x:"?{pos «x»}"}}
  });
  ordinary.data.pos.at(["x"]).set(5);
  assert.equal(ordinary.data.literal.snap(["x"]), "?{pos «x»}");
  assert.equal(ordinary.data.json.snap(["x"]), "?{pos «x»}");
  for (const invalid of [
    "<x <nested ?{pos «x»}>>",
    "<x [?{pos «x»}]>", "<x ?{pos «x»}suffix>", "<x ?{pos «x»>",
    "<x ?{pos «x»} x ?{pos «y»}>", "<x ?{missing}>",
    "<x ?{pos «missing»}>", "<x ?{pos «x»} y <p/>>",
  ]) assert.throws(() => hsonLiveMap.create({ pos, calc, view:{hson:invalid} }), invalid);
  assert.throws(() => hsonLiveMap.create({ calc, view: {hson:"<x ?{calc/x}>"} }), /dependency cycle/);
});

test("trusted maintained Data selections preserve authored order, scalar distinctions and ownership", () => {
  const selection = '<before true chosen ?{primary «pick» OR ?{backup «pick» OR -0}} after false>';
  const map = hsonLiveMap.create({
    primary: {json: {pick: null}},
    backup: {json: {pick: false}},
    view: {hson: selection},
    downstream: {hson: '<copy ?{view «chosen»}>'},
  });
  const view = map.data.view;
  assert.equal(view.snap(["chosen"]), null);
  map.data.primary.at(["pick"]).delete();
  assert.equal(view.snap(["chosen"]), false);
  map.data.backup.at(["pick"]).delete();
  assert.equal(map.data.downstream.snap(["copy"]), -0);
  map.data.primary.at([]).asObject().object.setKey("pick", "");
  assert.deepEqual(view.snap(), {before: true, chosen: "", after: false});
  assert.deepEqual(view.at([]).asObject().object.keys(), ["before", "chosen", "after"]);
  assert.throws(() => view.at(["chosen"]).set(""), /conflicts with maintained Data/);
  assert.throws(() => Hson.data.fromSource(selection), /requires JSON or Hson Data/);
  const quoted = hsonLiveMap.create({literal: {json: {selection}}});
  assert.equal(quoted.data.literal.snap(["selection"]), selection);
  assert.throws(() => hsonLiveMap.create({one: {hson: '<x ?{one «x» OR 0}>'}}), /cycle/);
});

test("transitive diamonds, same-Library ordinary dependencies and downstream Query and Part", () => {
  const map = hsonLiveMap.create({
    page:{document:"<main <hson-part lib:at=output/xy/> <hson-part lib:at=output/xy/>/>"}, output, calc,
    view:{hson:"<x ?{left «x»} y ?{right «y»}>"},
    right:{hson:"<y ?{middle «pair.y»}>"},
    middle:{hson:"<pair ?{pos}>"},
    left:{hson:"<x ?{middle «pair.x»}>"},
    self:{hson:"<input 4 mirror ?{self «input»}>"},
    pos
  });
  assert.equal(map.doc.page.hson().match(/x: 4 y: -0/g)?.length, 2);
  const seen = [];
  const stop = map.commits.observe(commit => seen.push([
    commit.rev,map.data.view.snap(),map.queries.read("calc/x").scalar(),map.doc.page.hson().match(/x: 8 y: 2/g)?.length
  ]));
  try {
    const changed = map.batch(w => {
      w.data.pos.at([]).set({x:7,y:2});
      w.data.pos.at(["x"]).set(8);
      w.data.self.at(["input"]).set(9);
    });
    assert.equal(changed.rev,1);
    assert.deepEqual(seen,[[1,{x:8,y:2},8,2]]);
    assert.deepEqual(map.data.middle.snap(["pair"]), {x:8,y:2});
    assert.deepEqual(map.data.self.snap(), {input:9,mirror:9});
    assert.equal(map.data.pos.at([]).set({x:8,y:2}).changed,false);
    assert.equal(seen.length,1);
    const before = map.capture();
    assert.throws(() => map.data.pos.at(["y"]).delete(), /required source path/);
    assert.deepEqual(map.capture(),before);
  } finally { stop(); }
});

test("dynamic admission is atomic and supports forward edges and same-batch Document preview", () => {
  const map = hsonLiveMap.create({ pos, output, page:{document:"<main/>"} });
  const before = map.capture();
  for (const definitions of [
    { a: { hson:"<x ?{a «x»}>" } },
    { a: { hson:"<x ?{a}>" } },
    { a:{hson:"<x ?{b «y»}>"},b:{hson:"<y ?{a «x»}>" }},
    { a:{hson:"<x ?{page}>" } },
    { a:{hson:"<x ?{output}>" } },
  ]) {
    assert.throws(() => map.admit(definitions), /cycle|ordinary Data Library/);
    assert.deepEqual(map.capture(),before);
  }
  const result = map.admit({
    next: {document:"<hson-part lib:at=output/xy/>"}, calc, view: {hson:"<x ?{relay «x»} y ?{relay «y»}>"},
    relay: {hson:"<x ?{pos «x»} y ?{pos «y»}>"}
  });
  assert.equal(result.commit.rev,1);
  assert.match(map.doc.must("next").hson(), /x: 4 y: -0/);
  const incoming = parseDocument("<hson-part lib:at=output/xy/>").root.$_content[0];
  const commit = map.batch(w => {
    w.doc.page.at([1,0]).asElement().insert(0,incoming);
    w.data.pos.at([]).set({x:26,y:27});
  });
  assert.equal(commit.rev,2);
  assert.ok(JSON.stringify(commit.operations.find(entry=>entry.library==="page")).includes("x: 26 y: 27"));
  assert.match(map.doc.page.hson(), /x: 26 y: 27/);
  assert.match(map.doc.must("next").hson(), /x: 26 y: 27/);
});

test("maintained child values replace exactly and preserve ordinary identities", () => {
  const map = hsonLiveMap.create({
    src:{hson:'<payload <\'9\' "nine" \'2\' "two" children [-0,false,null,"?{literal}"]> empty null>'},
    dst:{hson:"<payload ?{src «payload»} nil ?{src «empty»} ordinary <flag true>>"},
    selected:{hson:"<n ?{src «payload.children.0»} key ?{src «payload.\"9\"»}>"}
  });
  const dst=map.data.dst;
  const rootKeys = () => dst.at(["payload"]).asObject().object.keys();
  assert.deepEqual(rootKeys(),["9","2","children"]);
  assert.deepEqual(dst.snap(["payload","children"]),[-0,false,null,"?{literal}"]);
  assert.equal(dst.snap(["nil"]),null);
  assert.deepEqual(map.data.selected.snap(),{n:-0,key:"nine"});
  const ordinary=acquire(dst,["ordinary"]), copied=acquire(dst,["payload"]);
  const rev=map.rev;
  assert.equal(map.data.src.at(["payload","children",0]).set(-0).rev,rev);
  assert.equal(copied.active,true);
  map.data.src.at(["payload"]).replace(Hson.data.fromSource('<\'9\' "nine" children [0,null]>'));
  assert.deepEqual(rootKeys(),["9","children"]);
  assert.equal(Object.is(map.data.selected.snap(["n"]),0),true);
  assert.equal(copied.active,false);
  assert.equal(ordinary.active,true);
  assert.deepEqual(ordinary.snap(),{flag:true});
  map.data.src.at(["payload","children"]).asArray().array.move(0,1);
  assert.equal(map.data.selected.snap(["n"]),null);
  assert.throws(() => map.data.src.at(["payload","children"]).asArray().array.clear(),/required source path/);
});

test("independent edit conflicts abort the whole batch even for equal values", () => {
  const map=hsonLiveMap.create({ pos, view:{ hson:"<x ?{pos «x»} payload ?{pos} visible true>" } });
  const view=map.data.view, object=view.at([]).asObject().object;
  const before=map.capture();
  const conflicts = [
    () => view.at(["x"]).set(4), () => view.at(["x"]).delete(), () => view.at(["x"]).replace(4),
    () => view.at(["payload","x"]).set(4), () => view.at(["payload"]).asObject().object.deleteKey("missing"),
    () => view.at([]).set({x:4,visible:false}), () => view.at([]).replace({x:4,payload:{x:4,y:-0},visible:true}),
    () => object.setKey("x",4), () => object.deleteMany(["visible","x"]), () => object.clear(),
    () => object.renameKey("x","x"), () => object.renameKey("x","other"), () => object.renameKey("visible","x"),
    () => map.batch(w => { w.data.pos.at(["x"]).set(9); w.data.view.at(["x"]).set(4); }),
  ];
  for (const [index, conflict] of conflicts.entries()) {
    assert.throws(conflict,/conflicts with maintained Data/, `conflict ${index}`);
    assert.deepEqual(map.capture(),before);
  }
  view.at([]).set({visible:false});
  object.renameKey("visible","enabled");
  assert.deepEqual(view.snap(),{x:4,payload:{x:4,y:-0},enabled:false});
  map.data.pos.at(["x"]).set(10);
  assert.deepEqual(view.snap(),{x:10,payload:{x:10,y:-0},enabled:false});
});

test("invalid source, receiver or Document candidates publish no partial state", () => {
  const sourceSchema=Hson.schema`<hson:schema:data <root <'x' <number min=0> 'y' <any>>>>`;
  const receiverSchema=Hson.schema`<hson:schema:data <root <'x' <number max=100> 'y' <any>>>>`;
  const map=hsonLiveMap.create({ pos:{...pos,schema:sourceSchema},view:{hson:"<x ?{pos «x»} y ?{pos «y»}>",schema:receiverSchema},
    calc,output,page:{document:"<hson-part lib:at=output/xy/>"} });
  const baseline=map.capture();
  let observed=0;
  const stop=map.commits.observe(()=>observed++);
  try {
    assert.throws(()=>map.data.pos.at([]).set({x:-1,y:3}),/Schema/);
    assert.throws(()=>map.data.pos.at([]).set({x:101,y:3}),/Schema/);
    assert.throws(()=>map.data.pos.at([]).set({x:99,y:[]}),/requires a primitive/);
    assert.deepEqual(map.capture(),baseline);
    assert.equal(observed,0);
    assert.equal(map.data.pos.at([]).set({x:100,y:37}).rev,1);
    assert.equal(observed,1);
    assert.match(map.doc.page.hson(),/x: 100 y: 37/);
  } finally { stop(); }
});

test("restore checks exact configured material and a fresh capture only installs values", () => {
  const map=hsonLiveMap.create({pos,view:pointer});
  const first=map.capture();
  map.data.pos.at(["y"]).set(0);
  const later=map.capture();
  const mixed={...first,libraries:first.libraries.map(entry=>entry.name==="pos"
    ? later.libraries.find(candidate=>candidate.name==="pos") : entry)};
  assert.throws(()=>map.restore(mixed),/Saved material disagrees with maintained Data/);
  assert.deepEqual(map.capture(),later);
  map.restore(structuredClone(first));
  assert.equal(Object.is(map.data.view.snap(["y"]),-0),true);
  map.data.pos.at(["x"]).set(12);
  assert.equal(map.data.view.snap(["x"]),12);

  const material=install_libraries_snapshot(first).map;
  assert.equal(material.data.must("pos").at(["x"]).set(41).rev,1);
  assert.equal(material.data.must("view").snap(["x"]),4);
  material.data.must("view").at(["x"]).set(42);
  assert.equal(material.data.must("view").snap(["x"]),42);
});

test("large accepted values remain within the same budget for edits and restore", () => {
  const map = hsonLiveMap.create({src:{json:{x:"seed"}},dst:{hson:"<x ?{src «x»} visible true>"}});
  const text = "x".repeat(2_100_000);
  assert.equal(map.data.src.at(["x"]).set(text).rev, 1);
  assert.equal(map.data.src.at(["x"]).set(text).changed, false);
  const capture = map.capture();
  assert.equal(map.data.dst.at(["visible"]).set(false).rev, 2);
  map.restore(capture);
  assert.equal(map.data.dst.snap(["visible"]), true);
  assert.equal(map.data.dst.snap(["x"]), text);
});

test("joint retirement fences stale sources, destinations and prepared successors", () => {
  const map=hsonLiveMap.create({pos,view:pointer,mirror:{hson:"<pair ?{view}>"},spare:{json:{count:0}}});
  const engine=authority(map);
  const binding=name=>engine.libraryBindings().find(b=>b.name===name);
  const retire=(...names)=>engine.prepareRetirement({libraries:names.map(binding),queries:[]});
  const source=binding("pos"), view=binding("view"), oldView=map.data.view, oldPos=map.data.pos;
  const before=map.capture();
  const writes=[{kind:"set",target:engine.target(source.identity,["x"]),value:6}];
  const prepared=engine.prepare(writes);
  assert.throws(()=>retire("pos"),/original source/);
  assert.throws(()=>retire("pos","view"),/original source/);
  assert.deepEqual(map.capture(),before);
  assert.equal(engine.accept(retire("pos","view","mirror")).commit.rev,1);
  assert.throws(()=>engine.accept(prepared),/stale|retired/i);
  assert.throws(()=>map.restore(before),/current Library topology/);
  map.admit({view:pointer,pos});
  assert.notEqual(binding("pos").identity,source.identity);
  assert.notEqual(binding("view").identity,view.identity);
  assert.throws(()=>oldPos.at(["x"]).set(10),/another map authority/);
  assert.throws(()=>oldView.root(),/another map authority/);
  map.data.pos.at(["x"]).set(15);
  assert.equal(map.data.view.snap(["x"]),15);
});

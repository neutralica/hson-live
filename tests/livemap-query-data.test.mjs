import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap, hsonTransform } from "hson-live";
import { internal_livemap_aggregate_authority as authority } from "../dist/api/livemap/livemap.internal.js";
import { parse_authored_document_library as parseDocument } from "../dist/api/livemap/livemap.document.quad-authoring.js";
import { install_libraries_snapshot } from "../dist/api/livemap/livemap.install.js";
import { acquire_livemap_projected_identity as acquire } from "../dist/api/livemap/livemap.projected.identity-handle.js";
import { prepare_document_graph_operation } from "../dist/api/livemap/livemap.document.mutation.js";
import { classify_live_root_mode } from "../dist/api/livemap/livemap.document.js";
import { has_part_connector } from "../dist/api/livemap/livemap.document.construction-markers.js";
import { is_complete_livemap_document, seal_livemap_graph } from "../dist/api/livemap/livemap.node-admission.js";
import { qualify_exact_hson_graph } from "../dist/internal/exact-node-qualification.js";
import { assert_complete_document } from "../dist/internal/complete-document-validation.js";

test("maintained displays agree with full private qualification and preserve rollback", () => {
  for (const region of [false, true]) {
    const map = hsonLiveMap.create({
      input: { json: { title: "First" } },
      presentation: { queries: { label: Hson.query`<hson:query ?{input «title»}>` } },
      ui: { parts: { card: { document: region
        ? '<output hson:part <span part:optional "?{presentation/label}"/>/>'
        : '<output hson:part "?{presentation/label}"/>' } } },
      page: { document: '<main <p "before"/> <hson-part at=ui/card/> <p "after"/>/>' },
    });
    const engine = authority(map), id = engine.libraryBindings().find(b => b.name === "page").identity;
    const current = () => engine.currentLocalDocument(id).document;
    const write = value => map.data.input.at(["title"]).set(value);
    let operation;
    for (const value of ["second", "<& \" >", "é", "", "restored", "last"]) {
      const before = current();
      const commit = write(value);
      operation = commit.operations.find(entry => entry.library === "page").operation;
      // The region changes its whole output at an empty boundary. For a
      // continuing nonempty span the operation addresses its own STR slot.
      const whole = region && (value === "" || value === "restored");
      assert.equal(operation.replacement.$_tag, whole ? "output" : "_hson_str");
      assert.equal(operation.target.path.length, whole ? 6 : region ? 10 : 8);
      const full = prepare_document_graph_operation(before.root, "document", operation, before.overlay);
      const after = current();
      assert.deepEqual(after.root, full.root);
      assert.ok(Object.isFrozen(after.root));
      qualify_exact_hson_graph(after.root, "test", "document-root", true);
      assert.equal(classify_live_root_mode(after.root), "document");
      assert.equal(has_part_connector(after.root), false);
      assert_complete_document(after.root);
      const planned = prepare_document_graph_operation(before.root, "document", operation, before.overlay, before.root);
      assert.deepEqual(planned.identityEffects, full.identityEffects);
      assert.deepEqual(planned.root, full.root);
      assert.equal(is_complete_livemap_document(planned.root), ["second", "<& \" >", "last"].includes(value));
      // Mere storage sealing and a different predecessor cannot convey the proof.
      const copy = seal_livemap_graph(structuredClone(before.root));
      for (const witness of [copy, before.root]) {
        const detached = prepare_document_graph_operation(copy, "document", operation, before.overlay, witness);
        assert.equal(is_complete_livemap_document(detached.root), false);
      }
    }
    const saved = map.capture(), prior = current(), rev = map.rev;
    for (const value of ["bad\0text", "\udc00"]) {
      assert.throws(() => write(value));
      assert.equal(map.rev, rev);
      assert.equal(current().root, prior.root);
      assert.equal(current().overlay, prior.overlay);
      assert.deepEqual(map.capture(), saved);
    }
    const bad = { ...operation, replacement: { $_tag: "_hson_str", $_content: ["a", "b"] } };
    for (const witness of [undefined, prior.root]) {
      assert.throws(() => prepare_document_graph_operation(prior.root, "document", bad, prior.overlay, witness),
        { code: "INVALID_DOCUMENT_REPLACEMENT" });
    }
  }
});

const source = () => ({ hson: '<slide <title "First" id -0 payload <\'9\' [1,true,null] \'2\' "two">>>' });
const presentation = {
  queries: {
    activeSlide: Hson.query`<hson:query ?{deck «slide»}>`,
    published: Hson.query`<hson:query ?{card}>`,
  },
};
const card = {
  hson: '<name "Card" title ?{presentation/activeSlide «title»} id ?{presentation/activeSlide «id»} payload ?{presentation/activeSlide «payload»} visible <flag true>>',
};
const ui = { parts: { card: {
  document: '<output hson:part "?{presentation/published «title»}, ?{card «id»}"/>',
} } };

test("forward mixed dependencies and a diamond preserve exact values and publish together", () => {
  const map = hsonLiveMap.create({
    page: { document: "<hson-part at=ui/card/>" },
    ui,
    tail: { hson: "<title ?{projection/shared «title»} alternate ?{presentation/published «title»} payload ?{card «payload»}>" },
    projection: {queries:{shared:Hson.query`<hson:query ?{card}>`}},
    card, presentation, deck: source(),
  });
  assert.equal(map.rev, 0);
  assert.match(map.doc.page.hson(), /First, -0/);
  assert.deepEqual(map.data.card.at([]).asObject().object.keys(), ["name","title","id","payload","visible"]);
  assert.deepEqual(map.data.card.at(["payload"]).asObject().object.keys(), ["9","2"]);
  assert.deepEqual(map.data.tail.snap(["payload","9"]), [1,true,null]);
  const untouched = acquire(map.data.card, ["visible"]);
  const oldPayload = acquire(map.data.card, ["payload"]);
  const seen = [];
  const unsubscribe = map.commits.observe(({rev}) => seen.push([
    rev, map.data.tail.snap(), map.queries.read("projection/shared",["title"]).scalar(), map.doc.page.hson(),
  ]));
  try {
    const commit = map.batch(stage => {
      stage.data.deck.at(["slide","title"]).set("Middle");
      stage.data.deck.at(["slide","title"]).set("Last");
      stage.data.deck.at(["slide","id"]).set(0);
      stage.data.deck.at(["slide","payload"]).replace(Hson.data.fromSource('<\'2\' "new" \'9\' [-0,null]>'));
    });
    assert.equal(commit.rev, 1);
    assert.equal(seen.length, 1);
    assert.equal(seen[0][1].title, "Last");
    assert.equal(seen[0][1].alternate, "Last");
    assert.deepEqual(seen[0][1].payload["9"], [-0,null]);
    assert.equal(seen[0][2], "Last");
    assert.match(seen[0][3], /Last, 0/);
    assert.deepEqual(map.data.card.at(["payload"]).asObject().object.keys(), ["2","9"]);
    assert.equal(oldPayload.active, false);
    assert.equal(untouched.active, true);
    const retained = map.queries.read("presentation/published");
    assert.equal(map.data.deck.at(["slide","id"]).set(0).changed, false);
    assert.equal(map.queries.read("presentation/published"), retained);
    for (const write of [
      () => map.data.card.at(["title"]).set("Last"),
      () => map.data.card.at(["payload","9",0]).set(1),
      () => map.data.card.at([]).asObject().object.renameKey("visible","title"),
    ]) assert.throws(write, /conflicts with maintained Data/);
    const before = map.capture();
    assert.throws(()=>map.data.deck.at(["slide","title"]).delete(), /required source path/);
    assert.deepEqual(map.capture(), before);
  } finally { unsubscribe(); }
  assert.throws(() => Hson.data.fromSource(card.hson));
  assert.throws(() => hsonTransform.fromHson(card.hson).toNode());
});

test("dynamic admission and Document preview read completed mixed dependencies", () => {
  const map = hsonLiveMap.create({page:{document:"<main/>"}, ui, deck:source()});
  assert.equal(map.admit({card,presentation}).commit.rev,1);
  const cardSource = parseDocument("<hson-part at=ui/card/>").root.$_content[0];
  const commit = map.batch(stage => {
    stage.doc.page.at([1,0]).asElement().insert(0,cardSource);
    stage.data.deck.at(["slide","title"]).set("Preview");
  });
  assert.equal(commit.rev,2);
  assert.match(map.doc.page.hson(), /Preview, -0/);
  assert.ok(JSON.stringify(commit.operations.find(entry=>entry.library==="page")).includes("Preview, -0"));
  const before = map.capture();
  assert.throws(() => map.admit({
    loop: {hson:"<title ?{next/selected}>"},
    next: {queries:{selected:Hson.query`<hson:query ?{loop «title»}>`}},
  }), /dependency cycle/);
  assert.deepEqual(map.capture(),before);
  assert.equal(map.data("loop"),undefined);
});

test("cycles follow selected member paths and required downstream validation rejects atomically", () => {
  const self = hsonLiveMap.create({
    receiver: {hson:"<result ?{calc/input} input 9>"},
    calc: {queries:{input:Hson.query`<hson:query ?{receiver «input»}>`}},
  });
  assert.equal(self.data.receiver.snap(["result"]),9);
  self.data.receiver.at(["input"]).set(7);
  assert.equal(self.data.receiver.snap(["result"]),7);
  for (const query of [Hson.query`<hson:query ?{receiver}>`, Hson.query`<hson:query ?{receiver «result»}>`]) {
    assert.throws(() => hsonLiveMap.create({
      receiver: {hson:"<result ?{calc/input} input 9>"},
      calc: {queries:{input:query}},
    }), /dependency cycle/);
  }
  assert.throws(() => hsonLiveMap.create({
    receiver: {hson:"<result ?{calc/upstream}>"},
    calc: {queries:{
      upstream:Hson.query`<hson:query ?{other «result»}>`,
      downstream:Hson.query`<hson:query ?{receiver «result»}>`,
    }},
    other: {hson:"<result ?{calc/downstream}>"},
  }), /dependency cycle/);
  const schema = Hson.schema`<hson:schema:data <object <'x' <number max="10">>>>`;
  const map = hsonLiveMap.create({
    input: {hson:"<x 2>"},
    calc: {queries:{x:Hson.query`<hson:query ?{input «x»}>`}},
    middle: {hson:"<x ?{calc/x}>"},
    next: {queries:{x:Hson.query`<hson:query ?{middle «x»}>`}},
    checked: {hson:"<x ?{next/x}>",schema},
    page: {document:"<hson-part at=out/xy/>"},
    out: {parts:{xy:{document:'<output hson:part "?{checked «x»}"/>'}}},
  });
  const before = map.capture();
  assert.throws(()=>map.data.input.at(["x"]).set(11),/Schema/);
  assert.deepEqual(map.capture(),before);
  assert.match(map.doc.page.hson(),/<output "2"/);
  assert.equal(map.queries.read("next/x").scalar(),2);
  assert.equal(map.data.input.at(["x"]).set(10).rev,1);
  assert.match(map.doc.page.hson(),/<output "10"/);
});

test("configured restore verifies exact derived values and protected order", () => {
  const map = hsonLiveMap.create({deck:source(),presentation,card});
  const first = map.capture();
  map.data.deck.at(["slide","id"]).set(0);
  const after = map.capture();
  const forged = structuredClone(first);
  forged.libraries.find(entry=>entry.name==="card").root = after.libraries.find(entry=>entry.name==="card").root;
  assert.throws(()=>map.restore(forged),/Saved material disagrees/);
  assert.deepEqual(map.capture(),after);
  const reordered = hsonLiveMap.create({card:{hson:'<name "Card" id -0 title "First" payload <\'9\' [1,true,null] \'2\' "two"> visible <flag true>>'}}).capture();
  forged.libraries.find(entry=>entry.name==="card").root = reordered.libraries.find(entry=>entry.name==="card").root;
  assert.throws(()=>map.restore(forged),/authored order/);
  map.restore(structuredClone(first));
  assert.equal(Object.is(map.data.card.snap(["id"]),-0),true);
  const material = install_libraries_snapshot(first).map;
  material.data.must("deck").at(["slide","title"]).set("Ordinary");
  assert.equal(material.data.must("card").snap(["title"]),"First");
  material.data.must("card").at(["title"]).set("Editable");
  assert.equal(material.data.must("card").snap(["title"]),"Editable");
});

test("Query lifetimes remain pinned until the receiver retires", () => {
  const map = hsonLiveMap.create({
    src:{hson:"<x 4>"},
    calc:{queries:{x:Hson.query`<hson:query ?{src «x»}>`}},
    dst:{hson:"<x ?{calc/x}>"},
  });
  const engine = authority(map);
  const oldQuery = {name:"calc/x",lifetime:engine.queryLifetime("calc/x")};
  const oldReceiver = engine.libraryBindings().find(entry=>entry.name==="dst");
  const parked = engine.prepare([{kind:"set",target:engine.target(engine.libraryBindings().find(entry=>entry.name==="src").identity,["x"]),value:5}]);
  assert.throws(()=>engine.prepareRetirement({libraries:[],queries:[oldQuery]}),/requires its original Query/);
  assert.equal(map.data.dst.snap(["x"]),4);
  engine.accept(engine.prepareRetirement({libraries:[oldReceiver],queries:[oldQuery]}));
  assert.throws(()=>engine.accept(parked),/stale/);
  map.admit({
    dst:{hson:"<x ?{calc/x}>"},
    calc:{queries:{x:Hson.query`<hson:query ?{src «x»}>`}},
  });
  assert.notEqual(engine.queryLifetime("calc/x"),oldQuery.lifetime);
  assert.throws(()=>engine.prepareRetirement({libraries:[],queries:[oldQuery]}),/stale lifetime/);
  assert.equal(map.data.must("dst").snap(["x"]),4);
});

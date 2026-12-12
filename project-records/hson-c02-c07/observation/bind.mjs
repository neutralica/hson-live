import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(process.argv[2] ?? ".");
const load = relative => import(pathToFileURL(resolve(root, relative)).href);
const manifest = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const { hsonLiveMap, hsonLiveTree } = await load(manifest.exports["."].import);
const { make_livemap_document_location_factory } = await load("dist/api/livemap/livemap.document.location.js");
const { runtime_for_tree } = await load("dist/api/livetree/runtime/livetree-runtime.js");

const definitions = {
  state: { json: { count: 1, label: "items" } },
  page: { document: '<html <head/> <body <article "x"/> <aside/>/>/>' },
};
const results = [];
for (const governed of [false, true]) {
  const owner = governed ? hsonLiveMap.locus.create(definitions) : hsonLiveMap.create(definitions);
  const state = owner.data.must("state");
  const data = state.at(["count"]);
  const label = state.at(["label"]);
  const page = owner.doc.must("page");
  const doc = page.at([1, 0]);
  const dataProxy = typeof state.proxy === "function" ? state.proxy().count.$_ : undefined;
  const documentProxy = typeof page.proxy === "function" ? page.proxy([1, 0]).$_ : undefined;
  const tree = hsonLiveTree.fromHson('<small "initial"/>', { isolated: true });
  const calls = [];
  const mapper = () => { calls.push("mapped"); return "unexpected"; };
  const attempts = {
    data: () => tree.bind.text(data, mapper),
    ...(dataProxy === undefined ? {} : { dataProxy: () => tree.bind.path(dataProxy, mapper) }),
    document: () => tree.bind.attr(doc, "title", mapper),
    ...(documentProxy === undefined ? {} : { documentProxy: () => tree.bind.path(documentProxy, mapper) }),
    mixed: () => tree.bind.paths([data, doc], mapper),
    lookalike: () => tree.bind.path({ snap: data.snap, watch: data.watch, feed: data.feed }, mapper),
  };
  for (const attempt of Object.values(attempts)) assert.throws(attempt, /authentic passive/);
  assert.deepEqual(calls, []);
  assert.equal(tree.text.get(), "initial");

  const zeroSources = [];
  const stopEmpty = tree.bind.paths([], (_tree, values, previous) => zeroSources.push([values, previous ?? null]));
  stopEmpty();
  stopEmpty();
  assert.deepEqual(zeroSources, [[[], null]]);

  const transitionLog = [];
  const hasFeed = typeof data.feed === "function";
  const stopFeed = hasFeed ? data.feed(event => transitionLog.push({
    revision: event.commit.rev, operations: event.ops.length, value: event.value,
  })) : () => {};
  // Snap before registering, with no calling code between those operations.
  // The owner of this receiving UI calls stopView before retiring the target.
  let previous = data.snap();
  const applications = [];
  const render = (value, prior) => {
    applications.push([value, prior]);
    tree.text.set(String(value) + " " + label.snap());
  };
  const initial = previous;
  const stopData = data.watch(value => { render(value, previous); previous = value; });
  const stopLabel = label.watch(() => { const value = data.snap(); render(value, previous); previous = value; });
  const stopView = () => { stopData(); stopLabel(); };
  render(initial, undefined);
  await data.set(2);
  assert.equal(tree.text.get(), "2 items");
  assert.deepEqual(transitionLog.map(x => x.value), hasFeed ? [2] : []);
  stopView(); stopFeed(); stopView(); tree.remove();
  await data.set(3);
  assert.deepEqual(applications, [[1, undefined], [2, 1]]);
  results.push({ governed, cases: Object.keys(attempts), initialCallbackCount: calls.length,
    proxyAvailable: [dataProxy !== undefined, documentProxy !== undefined], zeroSources, callbackDomains: [typeof data.snap(), typeof doc.snap(), doc.snap()],
    hasFeed, transitionLog, applications });
  if (governed) owner.dispose();
}

// Private positive control. The internal factory supplies the location accepted
// by the authenticity predicate. Its watcher forwards real map notifications.
const map = hsonLiveMap.create(definitions);
const page = map.doc.must("page");
const doc = page.at([1, 0]);
const mixedCommit = [];
const stopMixed = map.data.must("state").at(["count"]).feed(({ ops, commit }) => {
  mixedCommit.push({
    matched: ops.map(op => op.kind),
    all: commit.operations.map(({ library, operation }) => [library, operation.domain ?? operation.kind]),
  });
});
map.batch(writer => {
  writer.data.must("state").at(["count"]).set(2);
  writer.doc.must("page").at([1, 0]).asElement().attrs.set("lang", "en");
});
stopMixed();
assert.deepEqual(mixedCommit, [{ matched: ["set"], all: [["state", "set"], ["page", "graph"]] }]);
const active = new Set();
let subscriptions = 0;
let releases = 0;
const rawAt = make_livemap_document_location_factory(
  { get rev() { return map.rev; }, root: () => page.root() },
  "document",
  {},
  (_path, listener) => {
    subscriptions++;
    const stop = doc.watch(() => listener(rawAt([1, 0]).snap()));
    const off = () => { active.delete(off); releases++; stop(); };
    active.add(off);
    return off;
  },
);
const raw = rawAt([1, 0]);
assert.equal(raw.snap().$_tag, "article");
const tree = hsonLiveTree.fromHson("<small/>", { isolated: true });
const runtime = runtime_for_tree(tree);
const rawValues = [];
let duringInitial;
const stop = tree.bind.path(raw, (_target, value, previous) => {
  rawValues.push([value.$_tag, value.$_attrs?.title ?? null, previous?.$_attrs?.title ?? null]);
  if (rawValues.length === 1) {
    duringInitial = subscriptions;
    doc.asElement().attrs.set("title", "before registration");
  }
});
assert.equal(duringInitial, 0);
assert.equal(doc.asElement().attrs.get("title"), "before registration");
assert.deepEqual(rawValues, [["article", null, null]]);
assert.equal(active.size, 1);
doc.asElement().attrs.set("title", "later");
assert.deepEqual(rawValues, [["article", null, null], ["article", "later", null]]);
assert.equal(runtime.ownerDisposables.size, 1);
tree.remove();
assert.equal(runtime.ownerDisposables.size, 0);
assert.equal(active.size, 0);
stop();
doc.asElement().attrs.set("title", "after retirement");
assert.equal(rawValues.length, 2);
assert.equal(releases, 1);
console.log(JSON.stringify({ public: results, mixedCommit, internal: { subscriptions, releases, duringInitial, rawValues } }, null, 2));

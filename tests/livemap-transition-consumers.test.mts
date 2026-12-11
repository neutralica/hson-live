import { hsonLiveTree } from "../src/index.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonLiveMap } from "../src/index.ts";
import type { PreparedLiveMapAuthorityTransition } from "../src/api/livemap/livemap.authority.ts";
import { parse_authored_document_library } from "../src/api/livemap/livemap.document.quad-authoring.ts";
import { livemap_document_observation_evidence } from "../src/api/livemap/livemap.document.capture.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { create_locus_hosted_aggregate_internal } from "../src/api/locus/locus.aggregate.ts";
import { is_Node } from "../src/core/node-guards.ts";

test("a reentrant Data watch preserves delivery-time reads and commit-positioned Document evidence", () => {
  const map = hsonLiveMap.create({
    state: { json: { count: 0 } },
    page: { document: '<html title="initial" <head/> <body/>/>' },
  });
  const page = map.doc.must("page"), state = map.data.must("state");
  const aggregate = internal_livemap_aggregate_authority(map);
  const id = aggregate.libraryBindings().find(entry => entry.name === "state")!.identity;
  const docId = aggregate.libraryBindings().find(entry => entry.name === "page")!.identity;
  const seen: unknown[] = [], feeds: unknown[] = [], commits: Parameters<Parameters<typeof aggregate.observe>[0]>[0][] = [];
  const write = (count: number, title: string) => map.batch(stage => {
    stage.data.must("state").at(["count"]).set(count);
    stage.doc.must("page").at([]).asElement().attrs.set("title", title);
  });
  const stopWatch = state.at(["count"]).watch(value => { if (value === 1) write(2, "inner"); });
  const stopFeed = aggregate.feed(id, ["count"], event => feeds.push([event.commit.rev, event.value]));
  const stopDocument = page.commits.observe(observation => {
    if (observation.kind !== "commit") return;
    const html = livemap_document_observation_evidence(observation)?.root.$_content[0];
    seen.push([observation.commit.rev, is_Node(html) ? html.$_attrs?.["title"] : undefined]);
  });
  const stopCommits = aggregate.observe(commit => commits.push(commit));
  try {
    assert.equal(write(1, "outer").rev, 1);
  } finally {
    stopWatch(); stopFeed(); stopDocument(); stopCommits();
  }
  assert.equal(map.rev, 2);
  assert.deepEqual(feeds, [[1, 2], [2, 2]]);
  assert.deepEqual(seen, [[1, "outer"], [2, "inner"]]);
  assert.deepEqual(commits.map(commit => commit.operations[0]?.submittedIndex), [0, 0]);
  assert.equal(aggregate.documentStateFor(docId, commits[0]!), undefined);
});

test("Mirror consumes structural identity evidence at each observed commit", () => {
  for (const reentrant of [false, true]) {
    const map = hsonLiveMap.create({
      state: { json: { count: 0 } },
      page: { document: '<main @:main <a @:one title="one"/> <a @:two title="two"/>/>' },
    });
    const page = map.doc.must("page"), state = map.data.must("state");
    const subject = page.q("main");
    assert.ok(subject);
    const path = subject.path();
    const mirror = hsonLiveTree.attach(page);
    const revisions: number[] = [];
    const stopObserving = page.commits.observe(observation => {
      if (observation.kind === "commit") revisions.push(observation.commit.rev);
    });
    const moveBack = () => map.batch(stage => stage.doc.must("page").at(path).asElement().move(1, 0));
    const stopWatching = state.at(["count"]).watch(count => { if (reentrant && count === 1) moveBack(); });
    try {
      map.batch(stage => {
        stage.data.must("state").at(["count"]).set(1);
        stage.doc.must("page").at(path).asElement().move(0, 1);
      });
      if (!reentrant) moveBack();
      assert.equal(map.rev, 2);
      assert.deepEqual(revisions, [1, 2]);
      assert.deepEqual(page.q("one")?.path(), [1, 0, 0]);
      assert.deepEqual(page.q("two")?.path(), [1, 0, 1]);
      assert.equal(mirror.realization!.failure, undefined);
      assert.equal(mirror.realization!.status, "active");
      assert.equal(mirror.realization!.realizedRevision, 2);
    } finally {
      stopWatching();
      stopObserving();
      mirror.disposeAttachment();
    }
  }
});

test("Mirror keeps a synchronous local identity across pending attribute observations", () => {
  const map = hsonLiveMap.create({
    state: { json: { count: 0 } },
    page: { document: '<main id="main" <a id="one"/>/>' },
  });
  const page = map.doc.must("page"), mirror = hsonLiveTree.attach(page);
  const anchor = mirror.currentRoot()!.find.byId("one");
  assert.ok(anchor);
  let quid: string | undefined;
  const stop = map.data.must("state").at(["count"]).watch(count => {
    if (count !== 1) return;
    const root = page.at([]).asElement();
    assert.ok(root);
    root.attrs.set("title", "inner");
    quid = anchor.quid;
  });
  try {
    map.batch(stage => {
      stage.data.must("state").at(["count"]).set(1);
      stage.doc.must("page").at([]).asElement().attrs.set("title", "outer");
    });
    assert.ok(quid);
    assert.equal(anchor.quid, quid);
    assert.equal(mirror.realization!.failure, undefined);
    assert.equal(mirror.realization!.realizedRevision, 2);
  } finally { stop(); mirror.disposeAttachment(); }
});

test("Locus requests the bounded publication while the candidate is pending", async () => {
  const map = hsonLiveMap.create({ state: { json: { count: 0 } } });
  const aggregate = internal_livemap_aggregate_authority(map);
  let token: PreparedLiveMapAuthorityTransition | undefined;
  let checked: unknown, published: unknown;
  const locus = create_locus_hosted_aggregate_internal({
    map,
    beforeInstall(transition, hosted) {
      assert.equal(map.rev, 0);
      assert.equal("hosted" in transition.commit, false);
      assert.equal(aggregate.prepareHostedPublication(transition), hosted);
      token = transition;
      checked = hosted;
    },
  });
  const outputs: unknown[] = [];
  const stop = locus.on_commit((hosted, representation) => {
    published = hosted;
    outputs.push([map.rev, representation?.prevRev, representation?.rev, representation?.operations.length]);
  });
  try {
    const accepted = await locus.stage(writer => writer.data.must("state").at(["count"]).set(1));
    assert.equal(accepted, checked);
    assert.equal(published, checked);
    assert.deepEqual(outputs, [[1, 0, 1, 1]]);
    assert.ok(token);
    assert.throws(() => aggregate.prepareHostedPublication(token!), /stale/);
    const unchanged = await locus.stage(writer => writer.data.must("state").at(["count"]).set(1));
    assert.equal(unchanged?.changed, false);
    assert.deepEqual(outputs, [[1, 0, 1, 1]]);
  } finally {
    stop();
    locus.dispose();
  }
});

test("standalone scoped CSS publishes the owned operation it admitted", () => {
  const map = hsonLiveMap.create({
    parts: { parts: { item: { document: '<button hson:part/>', stylesheet: ':scope{color:red}' } } },
    page: { document: '<main <hson-part @:part lib="parts" at="item"/>/>' },
  });
  const aggregate = internal_livemap_aggregate_authority(map);
  const id = aggregate.libraryBindings().find(entry => entry.name === "page")!.identity;
  const page = map.doc.must("page");
  const css = { format: "hson-document-css-2" as const, entries: [{ kind: "text" as const, text: "button { color: blue; }" }] };
  const supplied = new Proxy({ domain: "css" as const, kind: "replace" as const, stylesheet: css }, {});
  const commit = aggregate.commit([{ target: aggregate.target(id, []), kind: "css", operation: supplied }]);
  css.entries[0]!.text = "changed by caller";
  assert.equal(commit.rev, 1);
  assert.equal("hosted" in commit, false);
  assert.deepEqual(commit.operations[0]?.operation, { domain: "css", kind: "replace", stylesheet: {
    format: "hson-document-css-2" as const, entries: [{ kind: "text", text: "button { color: blue; }" }],
  } });
  assert.match(page.css.snapshot(), /button \{ color: blue; \}/);
});

test("authored Part insertion qualifies the original operand in its candidate slot", () => {
  const map = hsonLiveMap.create({
    parts: { parts: { item: { document: '<button hson:part "Ok"/>' } } },
    page: { document: "<main <i/>/>" },
  });
  const page = map.doc.must("page");
  const { root } = parse_authored_document_library('<hson-part lib="parts" at="item"/>');
  const carrier = root.$_content[0];
  assert.ok(is_Node(carrier));
  const connector = carrier.$_tag === "hson-part" ? carrier : carrier.$_content[0];
  assert.ok(is_Node(connector) && connector.$_tag === "hson-part");
  connector.$_meta = { index: "0" };
  const target = { kind: "path" as const, path: [0, 0, 1, 0, 0, 0] };
  const before = page.root();
  assert.throws(() => page.document.content.insert(target, 1, connector), /invalid in its receiving context/);
  assert.throws(() => map.batch(stage => stage.doc.must("page").content.insert(target, 1, connector)), /invalid in its receiving context/);
  assert.equal(map.rev, 0);
  assert.deepEqual(page.root(), before);
});

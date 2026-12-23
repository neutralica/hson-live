import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { Hson, hsonLiveHost, hsonLiveMap } from "../src/index.ts";
import { action_event_arguments } from "../src/internal/action-args.ts";
import { fixed_event_application, read_event_argument_plan } from "../src/internal/event-argument-plan.ts";
import { interaction_descriptors_from_root } from "../src/internal/interaction-partitions.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { locus_map_internal } from "../src/internal/governor-maps.ts";
import { decode_hosted_root, encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { parse_authored_document_library } from "../src/api/livemap/livemap.document.quad-authoring.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { admit_projected_value } from "../src/core/projected-value-admission.ts";
import { materialize_projected_value } from "../src/core/projected-value-materialization.ts";
import { ordered_projected_value_at } from "../src/core/ordered-projected-value-mutation.ts";
import { projected_value_from_hson_node, projected_value_to_hson_root } from "../src/core/projected-value-graph.ts";
import { deck } from "./fixtures/hson-queries-deck.mts";

const { deckData, deckState, components, presentation } = deck;
const localDeck = { deckData: { json: deckData.json }, deckState: { json: deckState.json },
  components: { parts: components.parts }, presentation, page: { document: deck.page.document } };

const page = (value: ReturnType<typeof hsonLiveMap.create>) => value.doc.must("page");
const selected = (map: ReturnType<typeof hsonLiveMap.create>) => map.queries.read("presentation/activeSlide")?.materialize();
const snapshotState = (locus: ReturnType<typeof hsonLiveMap.locus.create>) => locus.cut({ data: ["deckState"], documents: ["page"] });

test("portable Part Event restoration reauthorizes exact ordered sites with new runtime registrations", () => {
  const part = Hson.part`<hson:part:button
    event:one={<hson:event on:click {local:RUN()}>}
    event:two={<hson:event on:click {local:RUN()}>}
  />`;
  const definitions = {
    page: {access: "shared", document: Hson.document`<main <hson-part lib:at=ui/button/>/>`},
    ui: {parts: {button: part}},
  } as const;
  const source = hsonLiveMap.locus.create(definitions);
  const restore: ReturnType<typeof source.cut> = JSON.parse(JSON.stringify(source.cut()));
  const original = JSON.stringify(restore);
  const previous = original.match(/event-[a-f0-9]{32}\/part\/[a-f0-9]{32}\/[a-f0-9]{64}/g) ?? [];
  assert.equal(previous.length, 2);
  const restored = hsonLiveMap.locus.create(definitions, {restore});
  try {
    const renewed = JSON.stringify(restored.cut()).match(/event-[a-f0-9]{32}\/part\/[a-f0-9]{32}\/[a-f0-9]{64}/g) ?? [];
    assert.equal(renewed.length, 2);
    assert.notEqual(renewed[0], previous[0]);
    assert.notEqual(renewed[1], previous[1]);
    assert.deepEqual(renewed.map(id => id.split("/")[2]), previous.map(id => id.split("/")[2]));
  } finally {
    restored.dispose();
    source.dispose();
  }
  const system = restore.libs.libraries.at(-1)!;
  const data = materialize_projected_value(projected_value_from_hson_node(decode_hosted_root(system.root)));
  assert.ok(data && typeof data === "object" && "descriptors" in data && Array.isArray(data.descriptors));
  const wrongOrder = encode_hosted_root(projected_value_to_hson_root(admit_projected_value({descriptors: [...data.descriptors].reverse()})));
  const changed = {...restore, libs: {...restore.libs, libraries: [
    ...restore.libs.libraries.slice(0, -1), {...system, root: wrongOrder},
  ]}};
  const unqualified = hsonLiveMap.locus.create(definitions, {restore: changed});
  try {
    assert.doesNotMatch(JSON.stringify(unqualified.cut()), /event-[a-f0-9]{32}\/part\//);
  } finally { unqualified.dispose(); }
});

test("a compatible local restore rebinds maintained regions and rejects inconsistent candidates", () => {
  const map = hsonLiveMap.create(localDeck);
  const state = map.data.must("deckState");
  const exact = map.capture();
  const detached = structuredClone(exact);
  const initial = page(map).hson();
  const initialOccurrence = page(map).q("current")!;
  state.at(["currentSlide"]).set(1);
  const subsequent = map.capture();
  const oldOccurrence = page(map).q("current")!;
  const wrong = { ...detached, libraries: detached.libraries.map(entry => entry.name === "deckState"
    ? subsequent.libraries.find(value => value.name === entry.name)! : entry) };
  assert.throws(() => map.restore(wrong), /maintained region disagrees/i);
  assert.equal(map.rev, 1);
  assert.equal(oldOccurrence.active, true);
  state.at(["currentSlide"]).set(2);
  map.restore(detached);
  assert.equal(map.rev, exact.revision);
  assert.deepEqual(map.capture(), exact);
  assert.equal(page(map).hson(), initial);
  assert.equal(state.snap(["currentSlide"]), 0);
  assert.deepEqual(selected(map), deck.deckData.json.slides[0]);
  assert.equal(initialOccurrence.active, false);
  assert.equal(oldOccurrence.active, false);
  state.at(["currentSlide"]).set(3);
  assert.match(page(map).hson(), /<code language="html"/);
});

test("trusted configuration reconstructs omitted material and validates supplied derived state", async () => {
  const source = hsonLiveMap.locus.create(deck);
  try {
    await source.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(3));
    const both = structuredClone(snapshotState(source));
    const dataOnly = structuredClone(source.cut({ data: ["deckState"] }));
    const stale = structuredClone(both);
    const baseline = hsonLiveMap.locus.create(deck);
    try {
      const wrongIndex = snapshotState(baseline).libs.libraries.find(entry => entry.name === "deckState")!;
      const wrong = { ...stale, libs: { ...stale.libs, libraries: stale.libs.libraries.map(entry => entry.name === "deckState" ? wrongIndex : entry) } };
      assert.throws(() => hsonLiveMap.locus.create(deck, { restore: wrong }), /maintained region disagrees/i);
      const wrongStyles = { ...stale, libs: { ...stale.libs, libraries: stale.libs.libraries.map(entry =>
        entry.name === "page" ? { ...entry, css: { ...entry.css!, entries: entry.css!.entries.map(style =>
          style.kind === "rule" ? { ...style, declarations: style.declarations.map(([key, value]) =>
            [key, key === "color" ? "pink" : value] as const) } : style) } } : entry) } };
      assert.throws(() => hsonLiveMap.locus.create(deck, { restore: wrongStyles }), /maintained Part styles disagree/i);
    } finally { baseline.dispose(); }
    for (const restore of [both, dataOnly]) {
      const recovered = hsonLiveMap.locus.create(deck, { restore });
      try {
        const map = locus_map_internal(recovered);
        assert.match(page(map).hson(), /<code language="html"/);
        assert.deepEqual(selected(map), deck.deckData.json.slides[3]);
        assert.equal(recovered.rev, 0, "fresh reconstruction begins its own runtime position");
        await recovered.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(2));
        assert.match(page(map).hson(), /H.S.O.N/);
        assert.doesNotMatch(page(map).hson(), /<code/);
      } finally { recovered.dispose(); }
    }
  } finally { source.dispose(); }
});

test("trusted Part spelling preserves maintenance after direct and portable Locus restore", async () => {
  for (const encodedOpening of [false, true]) {
    for (const unusedLiteral of [false, true]) {
      const caption = encodedOpening
        ? String.raw`<hson:part:output "Current: ?\u007Bmetrics/current}"/>`
        : '<hson:part:output "Current: ?{metrics/current}"/>';
      const definitions = {
        values: { access: "private", json: { index: 1 } },
        metrics: { queries: { current: Hson.query`<hson:query ?{values «index»}>` } },
        labels: { access: "private", parts: {
          caption: { document: caption },
          literal: { document: String.raw`<hson:part:em "\u003F{undeclared/literal}"/>` },
          ...(unusedLiteral ? { unused: { document: '<hson:part:p "?{metrics/current}"/>' } } : {}),
        } },
        page: { access: "shared", document: '<main <hson-part lib:at=labels/caption/> <hson-part lib:at=labels/literal/>/>' },
      } as const;
      const initial = hsonLiveMap.locus.create(definitions);
      try {
        await initial.data.must("values").at(["index"]).set(2);
        const before = initial.doc.must("page").snap();
        assert.match(before, /Current: 2/);
        assert.match(before, /\?\{undeclared\/literal\}/);
        const direct = initial.cut({ data: ["values"], documents: ["page"] });
        const withoutPage = initial.cut({ data: ["values"], documents: [] });
        for (const restore of [direct, JSON.parse(JSON.stringify(direct)), JSON.parse(JSON.stringify(withoutPage))]) {
          const reopened = hsonLiveMap.locus.create(definitions, { restore });
          try {
            assert.equal(reopened.doc.must("page").snap(), before);
            await reopened.data.must("values").at(["index"]).set(7);
            assert.equal(reopened.queries.read("metrics/current")?.materialize(), 7);
            assert.match(reopened.doc.must("page").snap(), /Current: 7/);
            assert.match(reopened.doc.must("page").snap(), /\?\{undeclared\/literal\}/);
          } finally { reopened.dispose(); }
        }
        if (encodedOpening && !unusedLiteral) {
          const entry = new URL("../src/index.ts", import.meta.url).href;
          const child = spawnSync(process.execPath, ["--import=tsx", "--input-type=module", "--eval", `
            import { readFileSync } from "node:fs";
            import { hsonLiveMap } from ${JSON.stringify(entry)};
            const { definitions, restore } = JSON.parse(readFileSync(0, "utf8"));
            const reopened = hsonLiveMap.locus.create(definitions, { restore });
            try {
              const before = reopened.doc.must("page").snap();
              await reopened.data.must("values").at(["index"]).set(7);
              const query = reopened.queries.read("metrics/current").materialize();
              process.stdout.write(JSON.stringify({ before, query, after: reopened.doc.must("page").snap() }));
            } finally { reopened.dispose(); }
          `], { encoding: "utf8", timeout: 10_000, input: JSON.stringify({ definitions, restore: direct }) });
          assert.equal(child.status, 0, child.stderr);
          const result = JSON.parse(child.stdout);
          assert.equal(result.before, before);
          assert.equal(result.query, 7);
          assert.match(result.after, /Current: 7/);
          assert.match(result.after, /\?\{undeclared\/literal\}/);
        }
      } finally { initial.dispose(); }
    }
  }
});

test("retiring a consumer permits producer retirement and a trusted capture can restore the consumer", () => {
  const map = hsonLiveMap.create(localDeck), authority = internal_livemap_aggregate_authority(map);
  const capture = map.capture(), shell = page(map).q("current");
  assert.ok(shell);
  const path = shell.path();
  assert.ok(path);
  page(map).at(path).delete();
  const lifetime = authority.queryLifetime("presentation/activeSlide");
  assert.ok(lifetime);
  const retirement = authority.prepareQueryChanges([{ kind: "retire", name: "presentation/activeSlide", lifetime }]);
  authority.accept(retirement);
  assert.equal(map.queries.read("presentation/activeSlide"), undefined);
  assert.throws(() => map.restore(capture), /unknown maintained reference root/i);
  map.admit({ presentation: deck.presentation });
  map.restore(capture);
  assert.equal(shell.active, false);
  map.data.must("deckState").at(["currentSlide"]).set(2);
  assert.match(page(map).hson(), /H.S.O.N/);
});

test("local capture retains an occurrence's authored identity across movement", () => {
  const map = hsonLiveMap.create(localDeck), document = page(map), shell = document.q("page")!;
  const before = map.capture(), initial = document.q("current")!, original = document.hson();
  assert.ok(shell.path());
  shell.move(0, 1);
  assert.equal(initial.active, true);
  assert.notEqual(document.hson(), original);
  const moved = structuredClone(map.capture());
  const reopened = hsonLiveMap.create(localDeck);
  reopened.restore(moved);
  assert.deepEqual(page(reopened).q("current")?.path(), initial.path());
  map.restore(structuredClone(before));
  assert.equal(initial.active, false);
  assert.equal(document.hson(), original);
  map.restore(before);
  map.data.must("deckState").at(["currentSlide"]).set(2);
  assert.match(document.hson(), /H.S.O.N/);
});

test("a same-process Locus cut cannot silently lose a dynamically established maintained occurrence", async () => {
  const config = { ...deck, page: { access: "shared", document: Hson.document`<html <head/> <body <main/>/>/>` } } as const;
  const locus = hsonLiveMap.locus.create(config);
  try {
    const node = parse_authored_document_library('<hson-part lib:at=components/slide :slide:data=?{presentation/activeSlide}/>').root.$_content[0];
    assert.ok(is_Node(node));
    await locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().insert(0, node));
    const capture = snapshotState(locus);
    assert.throws(() => hsonLiveMap.locus.create(config, { restore: capture }), /do not establish every maintained Part/i);
    const verified = hsonLiveMap.locus.create({ ...config, page: { access: "shared", document:
      Hson.document`<html <head/> <body <main <hson-part lib:at=components/slide :slide:data=?{presentation/activeSlide}/>/>/>/>` } },
    { restore: capture });
    try {
      await verified.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(2));
      assert.match(page(locus_map_internal(verified)).hson(), /H.S.O.N/);
    } finally { verified.dispose(); }
  } finally { locus.dispose(); }
});

test("restore rejects a stripped maintained text namespace", () => {
  const map = hsonLiveMap.create({
    d: { json: { title: "Visible" } },
    parts: { parts: {
      card: { document: Hson.document`<hson:part:section <p @:title "?{d «title»}"/>/>` },
    } },
    page: { document: Hson.document`<hson-part @:card lib:at=parts/card/>` },
  });
  const saved = map.capture();
  const stripped = { ...saved, libraries: saved.libraries.map(entry => entry.name === "page"
    ? { ...entry, scopes: { ...entry.scopes!, occurrences: entry.scopes!.occurrences.map(scope => ({ ...scope, bindings: [] })) } }
    : entry) };
  assert.throws(() => map.restore(stripped), /maintained Part scope disagrees/i);
  assert.ok(map.doc.must("page").q("card")?.q("title")?.active);
});

function resourceDefinitions(kind: "static" | "text" | "structural", styled = true) {
  const document = kind === "structural"
    ? '<hson:part:button event:act num:n=?{model «count»} title="Number ^{n}" "Read"/>'
    : kind === "text" ? '<hson:part:button event:act "Read ?{model «count»}"/>' : '<hson:part:button event:act "Read"/>';
  return {
    model: { json: { count: 1, memo: "initial" } },
    parts: { parts: { button: { document,
      events: { act: kind === "structural" ? "<hson:event on:click num:argument_value=^{n} {host:ACT(<'value' ^{argument_value}>)}>" : "<hson:event on:click {host:ACT()}>" },
      ...(styled ? { css: { color: "green" } } : {}),
    } } },
    page: { document: '<main <hson-part lib:at=parts/button @:control/> <p @:outside "Unaffected"/>/>' },
  };
}

test("incompatible resource writes leave the accepted Document and its publications intact", async () => {
  const definitions = resourceDefinitions("structural");
  const source = hsonLiveMap.locus.create(definitions);
  const document = source.doc.must("page");
  const authority = internal_livemap_aggregate_authority(locus_map_internal(source));
  const identity = authority.libraryBindings().find(binding => binding.name === "page")?.identity;
  assert.ok(identity);
  let publications = 0;
  let realizations = 0;
  const stopCommit = authority.observe(() => { publications++; });
  const stopRealization = authority.observeLocalDocument(identity, () => { realizations++; });
  try {
    const original = document.q("control");
    assert.ok(original);
    const originalCut = source.cut();
    const cssError = /Document "page" maintained Part at .*stylesheet subject/;
    await assert.rejects(async () => document.css.clearAll(), cssError);
    await assert.rejects(async () => document.css.stylesheet("button{color:blue}"), cssError);
    await assert.rejects(source.stage(writer => {
      writer.data.must("model").at(["memo"]).set("attempted");
      writer.doc.must("page").css.clearAll();
    }), cssError);
    await assert.rejects(async () => original.listen.event(Hson.event`<hson:event on:input {host:SUPPLEMENT()}>`),
      /Document "page" maintained Part at .*Events disagree/);
    assert.equal(source.rev, 0);
    assert.equal(original.active, true);
    assert.equal(publications, 0);
    assert.equal(realizations, 0);
    assert.deepEqual(source.cut(), originalCut);

    await document.css.sel("main").set.color("red");
    const outside = document.q("outside");
    assert.ok(outside);
    await outside.listen.event(Hson.event`<hson:event on:input {host:OUTSIDE()}>`);
    assert.equal(publications, 2);
    assert.equal(realizations, 2);
    assert.equal(original.active, true);
    const cut = source.cut();
    const reopened = hsonLiveMap.locus.create(definitions, { restore: JSON.parse(JSON.stringify(cut)) });
    try {
      assert.match(reopened.doc.must("page").css.snapshot(), /color:green/);
      assert.match(reopened.doc.must("page").css.snapshot(), /main\{color:red;\}/);
      assert.match(JSON.stringify(reopened.cut()), /OUTSIDE/);
    } finally { reopened.dispose(); }
  } finally {
    stopCommit();
    stopRealization();
    source.dispose();
  }

  const local = hsonLiveMap.create(definitions);
  const capture = local.capture();
  assert.throws(() => local.batch(writer => {
    writer.doc.must("page").css.clearAll();
    writer.data.must("model").at(["memo"]).set("attempted");
  }), /maintained Part at .*stylesheet subject/);
  assert.equal(local.rev, 0);
  assert.deepEqual(local.capture(), capture);
  local.restore(local.capture());
});

test("resource qualification follows the completed replacement in either command order", async () => {
  for (const clearFirst of [true, false]) {
    const definitions = resourceDefinitions("structural");
    const source = hsonLiveMap.locus.create(definitions);
    try {
      await source.stage(writer => {
        const clear = () => writer.doc.must("page").css.clearAll();
        const replace = () => writer.data.must("model").at(["count"]).set(2);
        if (clearFirst) { clear(); replace(); }
        else { replace(); clear(); }
      });
      assert.equal(source.rev, 1);
      const document = source.doc.must("page");
      assert.match(document.hson(), /Number 2/);
      assert.match(document.css.snapshot(), /color:green/);
      const cut = source.cut();
      const reopened = hsonLiveMap.locus.create(definitions, { restore: JSON.parse(JSON.stringify(cut)) });
      try {
        assert.equal(reopened.doc.must("page").hson(), document.hson());
        await reopened.data.must("model").at(["count"]).set(3);
        assert.match(reopened.doc.must("page").hson(), /Number 3/);
      } finally { reopened.dispose(); }
    } finally { source.dispose(); }
  }
});

test("whole-sheet takeover and extra Events remain available outside protected ownership", async () => {
  for (const kind of ["static", "text", "structural"] as const) {
    const definitions = resourceDefinitions(kind, kind !== "structural");
    const source = hsonLiveMap.locus.create(definitions);
    try {
      const document = source.doc.must("page");
      await document.css.clearAll();
      assert.equal(document.css.snapshot(), "");
      const sheet = "button{color:blue}";
      await document.css.stylesheet(sheet);
      const target = document.q(kind === "structural" ? "outside" : "control");
      assert.ok(target);
      await target.listen.event(Hson.event`<hson:event on:input {host:SUPPLEMENT()}>`);
      const reopened = hsonLiveMap.locus.create(definitions, { restore: JSON.parse(JSON.stringify(source.cut())) });
      try {
        assert.equal(reopened.doc.must("page").css.snapshot(), sheet);
        assert.match(JSON.stringify(reopened.cut()), /SUPPLEMENT/);
        if (kind === "text") {
          await reopened.data.must("model").at(["count"]).set(3);
          assert.match(reopened.doc.must("page").hson(), /Read 3/);
        }
      } finally { reopened.dispose(); }
    } finally { source.dispose(); }
  }
});

test("anonymous maintained assignments refuse a completed swap, even when the initial renderings agree", async () => {
  const control = resourceDefinitions("structural").parts.parts.button;
  const definitions = {
    model: { json: { left: 1, right: 1, memo: "initial" } },
    parts: { parts: {
      left: { ...control, document: control.document.replace("«count»", "«left»") },
      right: { ...control, document: control.document.replace("«count»", "«right»") },
    } },
    page: { document: '<main <hson-part lib:at=parts/left/> <hson-part lib:at=parts/right/> <p "First"/> <p "Second"/>/>' },
  };
  const requiresAlias = /maintained Document relocation requires an authored Part alias/i;
  const rendered = (markup: string) => [...markup.matchAll(/title="Number (\d+)"/g)].map(match => Number(match[1]));
  const local = hsonLiveMap.create(definitions);
  const localAuthority = internal_livemap_aggregate_authority(local);
  const localPage = local.doc.must("page");
  const localBefore = local.capture();
  let localCommits = 0;
  const stopLocal = localAuthority.observe(() => { localCommits++; });
  try {
    assert.deepEqual(rendered(localPage.hson()), [1, 1]);
    assert.throws(() => localPage.at([1, 0]).asElement()!.move(0, 1), requiresAlias);
    assert.throws(() => local.batch(writer => {
      writer.doc.must("page").at([1, 0]).asElement().move(0, 1);
      writer.data.must("model").at(["left"]).set(2);
    }), requiresAlias);
    assert.equal(local.rev, 0);
    assert.equal(localCommits, 0);
    assert.deepEqual(local.capture(), localBefore);

    local.batch(writer => {
      const main = writer.doc.must("page").at([1, 0]).asElement();
      main.move(0, 1);
      main.move(1, 0);
      main.move(2, 3);
      writer.data.must("model").at(["left"]).set(2);
    });
    assert.equal(local.rev, 1);
    assert.equal(localCommits, 1);
    assert.deepEqual(rendered(localPage.hson()), [2, 1]);
    assert.match(localPage.snap(), /<p>Second<\/p><p>First<\/p>/);
    const reopened = hsonLiveMap.create(definitions);
    reopened.restore(JSON.parse(JSON.stringify(local.capture())));
    assert.equal(reopened.doc.must("page").hson(), localPage.hson());
  } finally { stopLocal(); }

  const locus = hsonLiveMap.locus.create(definitions);
  const page = locus.doc.must("page");
  const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
  const identity = authority.libraryBindings().find(binding => binding.name === "page")!.identity;
  let commits = 0, realizations = 0;
  const stopCommit = authority.observe(() => { commits++; });
  const stopRealization = authority.observeLocalDocument(identity, () => { realizations++; });
  try {
    const before = locus.cut();
    await assert.rejects(async () => page.at([1, 0]).asElement()!.move(0, 1), requiresAlias);
    await assert.rejects(locus.stage(writer => {
      writer.data.must("model").at(["left"]).set(2);
      writer.doc.must("page").at([1, 0]).asElement().move(0, 1);
    }), requiresAlias);
    assert.equal(locus.rev, 0);
    assert.equal(commits, 0);
    assert.equal(realizations, 0);
    assert.deepEqual(locus.cut(), before);

    await locus.stage(writer => {
      const main = writer.doc.must("page").at([1, 0]).asElement();
      main.move(0, 1);
      main.move(1, 0);
      main.move(2, 3);
      writer.data.must("model").at(["left"]).set(2);
    });
    assert.equal(locus.rev, 1);
    assert.equal(commits, 1);
    assert.equal(realizations, 1);
    const reopened = hsonLiveMap.locus.create(definitions, { restore: JSON.parse(JSON.stringify(locus.cut())) });
    try { assert.equal(reopened.doc.must("page").hson(), page.hson()); }
    finally { reopened.dispose(); }

    await locus.stage(writer => {
      // Move the right region away from its authored slot and retire it in the same candidate.
      writer.doc.must("page").at([1, 0]).asElement().move(1, 3);
      writer.doc.must("page").at([1, 0, 3]).delete();
      writer.data.must("model").at(["left"]).set(3);
    });
    assert.equal(locus.rev, 2);
    assert.deepEqual(rendered(page.hson()), [3]);
  } finally { stopRealization(); stopCommit(); locus.dispose(); }
});

test("an independently displaced anonymous text carrier refuses even inside an anchored Part", async () => {
  const definitions = {
    model: { json: { heading: "Initial" } },
    parts: { parts: {
      card: { document: '<hson:part:section <h2 "?{model «heading»}"/> <p "Body"/> <hson-part lib:at=parts/label/>/>' },
      label: { document: '<hson:part:span "Nested ?{model «heading»}"/>' },
    } },
    page: { document: '<main <hson-part lib:at=parts/card @:card/> <aside "Sibling"/>/>' },
  };
  const requiresAlias = /maintained Document relocation requires an authored Part alias/i;
  const local = hsonLiveMap.create(definitions);
  const card = local.doc.must("page").q("card")!;
  const before = local.capture();
  assert.throws(() => local.doc.must("page").at(card.path()!).asElement()!.move(0, 1), requiresAlias);
  assert.equal(local.rev, 0);
  assert.deepEqual(local.capture(), before);

  local.doc.must("page").at([1, 0]).asElement()!.move(0, 1);
  const reopenedLocal = hsonLiveMap.create(definitions);
  reopenedLocal.restore(JSON.parse(JSON.stringify(local.capture())));
  reopenedLocal.data.must("model").at(["heading"]).set("Local");
  assert.match(reopenedLocal.doc.must("page").snap(), /<aside>Sibling<\/aside><section><h2>Local<\/h2><p>Body<\/p><span>Nested Local<\/span>/);

  const locus = hsonLiveMap.locus.create(definitions);
  try {
    const page = locus.doc.must("page");
    const prior = locus.cut();
    await assert.rejects(async () => page.at(page.q("card")!.path()!).asElement()!.move(0, 1), requiresAlias);
    assert.equal(locus.rev, 0);
    assert.deepEqual(locus.cut(), prior);
    await page.at([1, 0]).asElement()!.move(0, 1);
    const cut = locus.cut();
    for (const restore of [cut, JSON.parse(JSON.stringify(cut))]) {
      const reopened = hsonLiveMap.locus.create(definitions, { restore });
      try {
        await reopened.data.must("model").at(["heading"]).set("Updated");
        assert.match(reopened.doc.must("page").snap(),
          /<aside>Sibling<\/aside><section><h2>Updated<\/h2><p>Body<\/p><span>Nested Updated<\/span>/);
      } finally { reopened.dispose(); }
    }
  } finally { locus.dispose(); }
});

test("a moved authored anchor keeps its maintenance across exact and portable Locus restoration", async () => {
  const definitions = resourceDefinitions("structural");
  const source = hsonLiveMap.locus.create(definitions);
  try {
    const selected = source.doc.must("page");
    const anchor = selected.q("control");
    assert.ok(anchor);
    assert.deepEqual(anchor.path(), [1, 0, 0]);
    await selected.at([1, 0]).asElement()!.move(0, 1);
    assert.equal(source.rev, 1);
    assert.deepEqual(anchor.path(), [1, 0, 1]);

    const cut = source.cut();
    const portable: typeof cut = JSON.parse(JSON.stringify(cut));
    for (const restore of [cut, portable]) {
      const reopened = hsonLiveMap.locus.create(definitions, { restore });
      const app = hsonLiveHost.create({ name: "moved-maintained-part", actions: {
        ADVANCE: { target: "host", authority: "locus", handler({ stage }) { stage.data.must("model").at(["count"]).set(2); } },
      } });
      try {
        app.bind(reopened);
        const page = reopened.doc.must("page");
        assert.deepEqual(page.q("control")?.path(), [1, 0, 1]);
        assert.equal(page.hson(), selected.hson());
        const outcome = await app.actions.invokeOn(reopened, "ADVANCE");
        assert.equal(outcome.state, "succeeded");
        assert.equal(outcome.completionRev, 1);
        assert.match(page.hson(), /Number 2/);
        assert.match(page.css.snapshot(), /color:green/);
        const system = reopened.cut().libs.libraries.at(-1)!;
        const descriptors = interaction_descriptors_from_root(projected_value_from_hson_node(decode_hosted_root(system.root)));
        assert.equal(descriptors.length, 1);
        const descriptor = descriptors[0]!;
        assert.equal(ordered_projected_value_at(descriptor, ["key"]), "ACT");
        const plan = ordered_projected_value_at(descriptor, ["eventArgs"]);
        assert.ok(plan);
        const application = fixed_event_application(read_event_argument_plan("click", plan));
        assert.deepEqual(action_event_arguments(application?.data)?.materialize(), { value: 2 });
      } finally { await app.dispose(); reopened.dispose(); }
    }

    const withoutAnchor = { ...portable, libs: { ...portable.libs, libraries: portable.libs.libraries.map(entry =>
      entry.name !== "page" || entry.scopes === undefined ? entry : { ...entry, scopes: { ...entry.scopes,
        document: entry.scopes.document.map(binding => binding.name === "control" ? { ...binding, name: "drifted" } : binding) } }) } };
    assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: withoutAnchor }), /maintained Part scope disagrees/i);
    const wrongCSS = { ...portable, libs: { ...portable.libs, libraries: portable.libs.libraries.map(entry =>
      entry.name !== "page" || entry.css === undefined ? entry : { ...entry, css: { ...entry.css, entries: entry.css.entries.map(style =>
        style.kind !== "rule" ? style : { ...style, declarations: style.declarations.map(([name, value]) =>
          [name, name === "color" ? "pink" : value] as const) }) } }) } };
    assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: wrongCSS }), /maintained Part styles disagree/i);
    const withoutEvent = encode_hosted_root(projected_value_to_hson_root(admit_projected_value({ descriptors: [] })));
    const wrongEvent = { ...portable, libs: { ...portable.libs, libraries: portable.libs.libraries.map((entry, index) =>
      index === portable.libs.libraries.length - 1 ? { ...entry, root: withoutEvent } : entry) } };
    assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: wrongEvent }), /maintained Part Events disagree/i);

    const otherParent = hsonLiveMap.locus.create({ ...definitions,
      page: { document: '<main <section <hson-part lib:at=parts/button @:control/>/> <p @:outside "Unaffected"/>/>' } });
    try {
      assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: JSON.parse(JSON.stringify(otherParent.cut())) }),
        /maintained Part scope disagrees/i);
    } finally { otherParent.dispose(); }
  } finally { source.dispose(); }
});

test("restoring nested siblings authenticates the enclosing authored alias chain", async () => {
  const base = resourceDefinitions("structural");
  const control = base.parts.parts.button;
  const outer = (side: "left" | "right") => ({
    document: '<hson:part:section data-side="' + side + '" <h2 "?{model «heading»}"/>'
      + ' <hson-part lib:at=parts/' + side + ' @:control/> <p @:outside <em "Unaffected"/>/>/>',
  });
  const definitions = {
    model: { json: { left: 1, right: 1, heading: "Live heading" } },
    parts: { parts: {
      left: { ...control, document: control.document.replace("«count»", "«left»") },
      right: { ...control, document: control.document.replace("«count»", "«right»") },
      leftOuter: outer("left"), rightOuter: outer("right"),
    } },
    page: { document: '<main <hson-part lib:at=parts/leftOuter @:left/> <hson-part lib:at=parts/rightOuter @:right/>/>' },
  };
  const swapped = /<section data-side="right"><h2>Live heading<\/h2><button title="Number 1">Read<\/button><p><em>Unaffected<\/em><\/p><\/section><section data-side="left"><h2>Live heading<\/h2><button title="Number 2">Read<\/button>/;
  const nested = /<section data-side="left"><h2>Live heading<\/h2><p><em>Unaffected<\/em><\/p><button title="Number 2">Read<\/button><\/section><section data-side="right"><h2>Live heading<\/h2><button title="Number 1">Read<\/button>/;

  for (const { path, expected } of [{ path: [1, 0, 0], expected: nested }, { path: [1, 0], expected: swapped }]) {
    const source = hsonLiveMap.locus.create(definitions);
    try {
      const document = source.doc.must("page");
      await document.at(path).asElement()!.move(path.length === 3 ? 1 : 0, path.length === 3 ? 2 : 1);
      const direct = source.cut();
      for (const restore of [direct, JSON.parse(JSON.stringify(direct))]) {
        const restored = hsonLiveMap.locus.create(definitions, { restore });
        try {
          assert.equal(restored.doc.must("page").hson(), document.hson());
          await restored.data.must("model").at(["left"]).set(2);
          assert.match(restored.doc.must("page").snap(), expected);
          await restored.data.must("model").at(["heading"]).set("Updated heading");
          assert.equal(restored.doc.must("page").snap().match(/<h2>Updated heading<\/h2>/g)?.length, 2);
        } finally { restored.dispose(); }
      }
      const portable: typeof direct = JSON.parse(JSON.stringify(direct));
      if (path.length === 2) {
        const wrongNamespace = { ...portable, libs: { ...portable.libs, libraries: portable.libs.libraries.map(entry =>
          entry.name !== "page" || entry.scopes === undefined ? entry : { ...entry, scopes: { ...entry.scopes,
            document: entry.scopes.document.map(binding => binding.name === "left" ? { ...binding, name: "drifted" } : binding) } }) } };
        assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: wrongNamespace }), /maintained Part scope disagrees/i);
      } else {
        const wrongParent = { ...portable, libs: { ...portable.libs, libraries: portable.libs.libraries.map(entry =>
          entry.name !== "page" || entry.scopes === undefined ? entry : { ...entry, scopes: { ...entry.scopes,
            occurrences: entry.scopes.occurrences.map(scope => ({ ...scope, bindings: scope.bindings.map(binding =>
              binding.name === "outside" ? { ...binding, path: validate_document_path([...binding.path, 0]) } : binding) })) } }) } };
        assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: wrongParent }), /maintained Part scope disagrees/i);
      }
      await source.data.must("model").at(["left"]).set(2);
      assert.match(document.snap(), expected);
    } finally { source.dispose(); }

    const local = hsonLiveMap.create(definitions);
    const document = local.doc.must("page");
    document.at(path).asElement()!.move(path.length === 3 ? 1 : 0, path.length === 3 ? 2 : 1);
    const direct = local.capture();
    for (const capture of [direct, JSON.parse(JSON.stringify(direct))]) {
      const restored = hsonLiveMap.create(definitions);
      restored.restore(capture);
      assert.equal(restored.doc.must("page").hson(), document.hson());
      restored.data.must("model").at(["left"]).set(2);
      assert.match(restored.doc.must("page").snap(), expected);
    }
  }
});

test("restore rejects missing or additional authored Events inside a maintained region", () => {
  const map = hsonLiveMap.create(localDeck);
  const saved = map.capture();
  const system = saved.libraries.at(-1)!;
  const original = materialize_projected_value(projected_value_from_hson_node(decode_hosted_root(system.root)));
  assert.ok(original && typeof original === "object" && "descriptors" in original && Array.isArray(original.descriptors));
  const heading = original.descriptors.find(descriptor => descriptor && typeof descriptor === "object" && "key" in descriptor && descriptor.key === "READ_BLOCK");
  assert.ok(heading && typeof heading === "object" && !Array.isArray(heading));
  for (const [change, descriptors] of [
    ["missing", original.descriptors.filter(descriptor => descriptor !== heading)],
    ["additional", [...original.descriptors, { ...heading, id: "extra", key: "STALE_ACTION" }]],
  ] as const) {
    const root = encode_hosted_root(projected_value_to_hson_root(admit_projected_value({ descriptors })));
    assert.throws(() => map.restore({ ...saved, libraries: [...saved.libraries.slice(0, -1), { ...system, root }] }),
      /Part Events disagree/i, change);
    assert.equal(map.rev, 0);
  }
});

test("restore rejects a removed receiving alias for a maintained Deck region", () => {
  const map = hsonLiveMap.create(localDeck);
  const saved = map.capture();
  const stripped = { ...saved, libraries: saved.libraries.map(entry => entry.name === "page"
    ? { ...entry, scopes: { ...entry.scopes!, document: entry.scopes!.document.filter(binding => binding.name !== "current") } }
    : entry) };
  assert.throws(() => map.restore(stripped), /maintained Part scope disagrees/i);
  assert.ok(page(map).q("current")?.active);
});

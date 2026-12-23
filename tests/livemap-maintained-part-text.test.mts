import assert from "node:assert/strict";
import { test } from "node:test";
import { lookup_document_quad_internal } from "../src/api/livemap/livemap.document.quad.ts";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { create_locus_hosted_aggregate_internal } from "../src/api/locus/locus.aggregate.ts";

const activeObject = Hson.query`<hson:query ?{scoreboard «blue»}>`;
const caller = Hson.document`<hson:part:article
  data:slide=?{presentation/activeObject}
  str:title=^{slide.title}
  <hson-part lib:at=score/title :caption:str=^{title}/>
/>`;
const subtitle = Hson.document`<hson:part:h3 "Score ?{scoreboard «points»} / ?{scoreboard «points»}"/>`;
const capturedText = Hson.document`<hson:part:p data:slide=%{slide} str:title=^{slide.title} "^{title}"/>`;

function fixture() {
  const map = hsonLiveMap.create({
    scoreboard: { json: { blue: { title: "initial" }, points: 0 } },
    presentation: { queries: { activeObject } },
    score: { parts: {
      caller: { document: caller },
      title: { document: Hson.document`<hson:part:h2 str:caption=%{caption} "^{caption}"/>` },
      direct: { document: subtitle },
      capture: { document: capturedText },
    } },
    page: { document: Hson.document`<main @:shell
      <hson-part @:first lib:at=score/caller/>
      <hson-part @:second lib:at=score/caller/>
      <hson-part @:number lib:at=score/direct/>
      <hson-part @:static lib:at=score/capture :slide:data={<title "initial">}/>
    />` },
  });
  return { map, page: map.doc.must("page"), state: map.data.must("scoreboard") };
}

test("typed unpacking forwards a maintained Query and ordinary arguments remain snapshots", () => {
  const { map, page, state } = fixture();
  assert.equal(page.hson().match(/initial/g)?.length, 3);
  assert.match(page.hson(), /Score 0 \/ 0/);
  const shell = lookup_document_quad_internal(page, "shell");
  assert.ok(shell);
  const identity = shell.quid;
  const commit = map.batch(writer => {
    writer.data.must("scoreboard").at(["blue", "title"]).set("changed");
    writer.data.must("scoreboard").at(["points"]).set(-0);
  });
  assert.equal(commit.rev, 1);
  assert.equal(lookup_document_quad_internal(page, "shell")?.quid, identity);
  assert.equal(page.hson().match(/changed/g)?.length, 2);
  assert.equal(page.hson().match(/initial/g)?.length, 1);
  assert.match(page.hson(), /Score -0 \/ -0/);
  assert.equal(state.at(["points"]).set(-0).rev, 1);
  assert.equal(commit.operations.filter(entry => entry.library === "page").length, 3);
});

test("direct Data object arguments and escaped or host-resolved question sigils remain distinct", () => {
  const text = "?{missing}";
  const map = hsonLiveMap.create({
    d: { json: { slide: { title: "?{noRescan}" }, score: true } },
    parts: { parts: {
      title: { document: capturedText },
      literal: { document: Hson.document`<hson:part:p "\u003f{escape} ${text} ?{d «${"score"}»} ?{d «score»}"/>` },
    } },
    page: { document: Hson.document`<main <hson-part lib:at=parts/title :slide:data=?{d «slide»}/> <hson-part lib:at=parts/literal/>/>` },
  });
  const page = map.doc.must("page");
  assert.match(page.hson(), /\?\{noRescan\}/);
  assert.match(page.hson(), /\?\{escape\} \?\{missing\} \?\{d «score»\} true/);
  map.batch(writer => {
    writer.data.must("d").at(["slide", "title"]).set("later ?{stillLiteral}");
    writer.data.must("d").at(["score"]).replace(null);
  });
  assert.match(page.hson(), /later \?\{stillLiteral\}/);
  assert.match(page.hson(), /\?\{escape\} \?\{missing\} \?\{d «score»\} null/);
});

test("typed assertions and invalid text conversion reject the complete source and Document transition", () => {
  const { map, page, state } = fixture();
  const before = page.hson();
  assert.throws(() => map.batch(writer => {
    writer.data.must("scoreboard").at(["points"]).set(5);
    writer.data.must("scoreboard").at(["blue", "title"]).replace({ malformed: true });
  }), /does not satisfy str/);
  assert.throws(() => state.at(["points"]).replace({ malformed: true }), /requires a primitive/);
  assert.throws(() => state.at(["points"]).delete(), /required maintained Part path/i);
  assert.equal(state.snap(["points"]), 0);
  assert.equal(page.hson(), before);
  assert.equal(map.rev, 0);
});

test("maintained text follows a moved occurrence and retires with the removed occurrence", () => {
  const { map, page, state } = fixture();
  const shell = page.q("shell");
  const first = page.q("first");
  assert.ok(shell && first);
  const initial = first.path();
  assert.ok(initial);
  page.at(shell.path()!).asElement()!.move(0, 1);
  assert.notDeepEqual(first.path(), initial);
  state.at(["blue", "title"]).set("moved");
  assert.equal(page.hson().match(/moved/g)?.length, 2);
  const second = page.q("second");
  assert.ok(second);
  page.at(second.path()!).delete();
  state.at(["blue", "title"]).set("surviving");
  assert.equal(page.hson().match(/surviving/g)?.length, 1);
  assert.equal(map.rev, 4);
});

test("a hosted source-only write publishes the maintained text successor", async () => {
  const { map, page } = fixture();
  const engine = internal_livemap_aggregate_authority(map);
  const commits: unknown[] = [];
  const authority = create_locus_hosted_aggregate_internal({ map, scopedDocuments: "auto" });
  const observe = engine.observe(commit => commits.push(commit.operations.map(entry => entry.operation)));
  try {
    await authority.stage(writer => { writer.data.must("scoreboard").at(["points"]).set(21); });
    assert.match(page.hson(), /Score 21 \/ 21/);
    assert.equal(map.rev, 1);
    assert.equal(commits.length, 1);
    assert.match(JSON.stringify(commits), /replace-content/);
  } finally { observe(); authority.dispose(); }
});

test("nested quoted arguments preserve repeated live operands and exact path keys", () => {
  const fake = "?{d «secret»}";
  const outer = Hson.document`<hson:part:section str:title=?{d «title»}
    <hson-part lib:at=parts/child :caption:str="^{title} ^{title} ?{d «\"a^{literal}.b\"»}"/>
    <hson-part lib:at=parts/literal :text:str="${fake}"/>
  />`;
  const map = hsonLiveMap.create({
    d: { json: { title: "first", "a^{literal}.b": "exact", secret: "authority-only" } },
    parts: { parts: {
      outer: { document: outer },
      child: { document: Hson.document`<hson:part:h2 str:caption=%{caption} "^{caption}"/>` },
      literal: { document: Hson.document`<hson:part:p "%{text}"/>` },
    } },
    page: { document: Hson.document`<main <hson-part lib:at=parts/outer/>/>` },
  });
  assert.match(map.doc.must("page").hson(), /first first exact/);
  assert.match(map.doc.must("page").hson(), /\?\{d «secret»\}/);
  assert.doesNotMatch(map.doc.must("page").hson(), /authority-only/);
  map.data.must("d").at(["title"]).set("second");
  assert.match(map.doc.must("page").hson(), /second second exact/);
});

test("maintained operands remain prohibited in inline handlers and style bodies", () => {
  for (const document of [
    Hson.document`<hson:part:p onclick="?{input «value»}" "text"/>`,
    Hson.document`<hson:part:section <style "?{input «value»}"/>/>`,
  ]) {
    assert.throws(() => hsonLiveMap.create({
      input: { json: { value: "placeholder" } },
      parts: { parts: { item: { document } } },
      page: { document: Hson.document`<main <hson-part lib:at=parts/item/>/>` },
    }), /placeholders.*unsupported/);
  }
});

test("host text cannot introduce a lexical read of a live local", () => {
  const fake = "^{secret}";
  const item = Hson.document`<hson:part:p str:secret=?{d «note»} "${fake} ^{${"secret"}} ^{secret}"/>`;
  const map = hsonLiveMap.create({
    d: { json: { note: "visible" } },
    parts: { parts: { item: { document: item } } },
    page: { document: Hson.document`<main <hson-part lib:at=parts/item/>/>` },
  });
  assert.match(map.doc.must("page").hson(), /\^\{secret\} \^\{secret\} visible/);
});

test("quoted scalar passage produces text while a bare scalar operand retains its asserted kind", () => {
  const compose = (document: string) => hsonLiveMap.create({
    d: { json: { n: -0 } },
    parts: { parts: {
      outer: { document },
      inner: { document: Hson.document`<hson:part:h2 str:x=%{caption} "^{x}"/>` },
    } },
    page: { document: Hson.document`<main <hson-part lib:at=parts/outer/>/>` },
  });
  const map = compose(Hson.document`<hson:part:section num:n=?{d «n»}
    <hson-part lib:at=parts/inner :caption:str="^{n}"/>
  />`);
  assert.match(map.doc.must("page").hson(), /<h2 "-0"\/>/);
  map.data.must("d").at(["n"]).set(4);
  assert.match(map.doc.must("page").hson(), /<h2 "4"\/>/);
  assert.throws(() => compose(Hson.document`<hson:part:section num:n=?{d «n»}
    <hson-part lib:at=parts/inner :caption:str=^{n}/>
  />`), /requires a str value/);
});

test("Part.write preserves literal scalar arguments through a later authored invocation", () => {
  const map = hsonLiveMap.create({
    d: { json: { key: "private-value" } },
    parts: { parts: { child: { document: Hson.document`<hson:part:p "%{caption}"/>` } } },
  });
  const invocation = map.parts.must("parts").child.write({ caption: "?{d «key»}" });
  map.admit({ outer: { parts: { wrap: { document: Hson.document`<hson:part:section ${invocation}/>` } } },
    page: { document: Hson.document`<main <hson-part lib:at=outer/wrap/>/>` } });
  assert.match(map.doc.must("page").render(), /\?\{d «key»\}/);
  assert.doesNotMatch(map.doc.must("page").render(), /private-value/);
});

test("maintained Part source cannot enter a shared Library", async () => {
  const maintained = { item: { document: Hson.document`<hson:part:p "?{d «key»}"/>` } } as const;
  const staticParts = { item: { document: Hson.document`<hson:part:p "\u003f{d «key»}"/>` } } as const;
  assert.throws(() => hsonLiveMap.locus.create({
    d: { json: { key: "private-value" } }, parts: { parts: maintained, access: "shared" },
  }), /requires a private collection/);
  const encodedOpening = { item: { document: String.raw`<hson:part:p "?\u007bd «key»}"/>` } } as const;
  assert.throws(() => hsonLiveMap.locus.create({
    d: { json: { key: "private-value" } }, parts: { parts: encodedOpening, access: "shared" },
  }), /requires a private collection/);
  const locus = hsonLiveMap.locus.create({
    d: { json: { key: "private-value" } }, parts: { parts: staticParts, access: "shared" },
  });
  try {
    await assert.rejects(locus.admit({ maintained: { parts: maintained, access: "shared" } }), /requires a private collection/);
  } finally { locus.dispose(); }
});

test("inferred maintained sends use the selected Part interface and retain atomicity", () => {
  const map = hsonLiveMap.create({
    state: { json: { summary: { title: "first" }, status: false } },
    components: { parts: {
      host: { document: Hson.document`<hson:part:main <hson-part lib:at=heading :info=?{state «summary»} :flag=?{state «status»}/>/>` },
      heading: { document: Hson.document`<hson:part:h1 obj:details=%{info} "^{details.title} %{flag}"/>` },
    } },
    page: { document: Hson.document`<hson-part lib:at=components/host/>` },
  });
  const page = map.doc.must("page"), state = map.data.must("state");
  assert.match(page.hson(), /first false/);
  map.batch(writer => {
    writer.data.must("state").at(["summary", "title"]).set("updated");
    writer.data.must("state").at(["status"]).set(0);
  });
  assert.match(page.hson(), /updated 0/);
  assert.throws(() => state.at(["summary"]).replace("updated"), /does not satisfy obj/);
  assert.throws(() => state.at(["status"]).replace([]), /does not satisfy scalar/);
  assert.equal(map.rev, 1);
  assert.match(page.hson(), /updated 0/);
});

test("inferred maintained sends refuse unknown, duplicate, Document and dynamically selected receivers", () => {
  const create = (document: ReturnType<typeof Hson.document>) => hsonLiveMap.create({
    state: { json: { title: "first", target: "heading" } },
    components: { parts: {
      heading: { document: Hson.document`<hson:part:h1 str:title=%{title} "^{title}"/>` },
      draft: { document: Hson.document`<hson:part:main doc:body=%{title} <hson-part ^{body}/>/>` },
      host: { document: Hson.document`<hson:part:main str:target=?{state «target»} <hson-part lib:at=^{target} :title=?{state «title»}/>/>` },
    } },
    page: { document },
  });
  assert.throws(() => create(Hson.document`<hson-part lib:at=components/heading :unknown=?{state «title»}/>`), /unexpected Data input unknown/);
  assert.throws(() => create(Hson.document`<hson-part lib:at=components/heading :title=?{state «title»} :title:str="extra"/>`), /Conflicting Part parameter/);
  assert.throws(() => create(Hson.document`<hson-part lib:at=components/draft :title=?{state «title»}/>`), /cannot initialize a Document argument/);
  assert.throws(() => create(Hson.document`<hson-part lib:at=components/host/>`), /requires statically selected Part coordinates/);
  assert.throws(() => create(Hson.document`<hson-part lib:at=components/heading :title="?{state «title»}"/>`), /established lexical kind evidence|whole maintained Data reference/);
});

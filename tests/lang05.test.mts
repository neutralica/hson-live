import assert from "node:assert/strict";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";
import { produce_document_diagnostics } from "../editors/vscode-hson/src/document-diagnostics.js";
import { hson_interpolation_roles, observe_element_header } from "../src/api/transform/parsers/tokenize-hson.js";

test("first-class Part style embeds literal or substituted Data and owns no child", () => {
  const css = Hson.data`<
    '--tone' "navy"
    '@:heading' <color "var(--tone)" _hover <opacity 0.8>>
    '$media' <screen <'& > h2' <padding <value 4 unit "px">>>>
  >`;
  const literal = Hson.part`<hson:part:section .panel str:title=%title
    <h2 @:heading "^{title}"/>
    <hson:style {<
      '--tone' "navy"
      '@:heading' <color "var(--tone)" _hover <opacity 0.8>>
      '$media' <screen <'& > h2' <padding <value 4 unit "px">>>>
    >}/>
  />`;
  const interpolated = Hson.part`<hson:part:section .panel str:title=%title
    <h2 @:heading "^{title}"/>
    <hson:style {${css}}/>
  />`;
  assert.deepEqual(interpolated, literal);
  const map = hsonLiveMap.create({ui:{parts:{panel:interpolated}}});
  const call = map.parts.ui.panel.write({title:"Heading"});
  map.admit({page:{document:Hson.document`<main <hson-part @:first lib:at=ui/panel :title:str="First"/> ${call}/>`}});
  const page = map.doc.must("page");
  assert.match(page.render(), /<section[^>]*><h2[^>]*>Heading<\/h2><\/section>/);
  assert.doesNotMatch(page.render(), /hson:style|hson:part:section/);
  assert.equal(page.css.snapshot().split("color:var(--tone)").length, 3);
  page.q("first")!.delete();
  assert.equal(page.css.snapshot().split("color:var(--tone)").length, 2);
  assert.match(page.css.snapshot(), /@media screen/);
  assert.throws(() => Hson.part`<hson:part:section <hson:style ${css}/>/>`);
  assert.throws(() => Hson.part`<hson:part:section <hson:style ${css} />/>`);
  assert.throws(() => Hson.document`<section ${css}/>`);
  assert.throws(() => Hson.part`<hson:part:section <hson:style <color "navy">/>/>`);
  assert.throws(() => Hson.part`<hson:part:section <hson:style {<color ^tone>}/>/>`);
  assert.throws(() => Hson.part`<hson:part:section <hson:style {<color true>}/>/>`);
  assert.throws(() => Hson.part`<hson:part:section <div <hson:style {<color "navy">}/>/>/>`);
  assert.throws(() => Hson.part`<hson:part:section <hson:style {<>}/> <hson:style {<>}/>/>`);
  assert.throws(() => Hson.part`<section hson:part/>`, /hson:part:element/);
});

test("complete declarative substitutions keep inline attachments and existing Query behavior", () => {
  const event = Hson.event`<hson:event on:click preventDefault ..>`;
  const query = Hson.query`<hson:query ?{state «title» OR "Fallback"}>`;
  const source = '<hson:part:button event:go={<hson:event on:click preventDefault ..>} "Press"/>';
  const part = Hson.part`${source}`;
  assert.equal(part.events?.go, event);
  assert.equal(Hson.part`// before
    ${source}`.events?.go, event);
  assert.doesNotThrow(() => Hson.document`<hson:style xmlns:hson="urn:example"/>`);
  assert.match(Hson.part`<hson:part:hson:style xmlns:hson="urn:example"/>`.document, /hson:part:'hson:style'/);
  const other = Hson.part`<hson:part:button event:go={${event}} str:t=?{view/title} "^{t}"/>`;
  const map = hsonLiveMap.create({state:{json:{title:"Initial"}}, view:{queries:{title:Hson.query`${query}`}},
    ui:{parts:{other}}, page:{document:'<hson-part lib:at=ui/other/>'}});
  assert.match(map.doc.must("page").render(), /<button>Initial<\/button>/);
  map.data.must("state").at(["title"]).replace("Changed");
  assert.match(map.doc.must("page").render(), /<button>Changed<\/button>/);
});

test("inferred sends treat established bare and quoted whole strings alike", () => {
  const bare = Hson.part`<hson:part:section str:title=%title <hson-part lib:at=child :value=^title/>/>`;
  const quoted = Hson.part`<hson:part:section str:title=%title <hson-part lib:at=child :value="^{title}"/>/>`;
  const child = Hson.part`<hson:part:p str:value=%value "^{value}"/>`;
  const map = hsonLiveMap.create({ui:{parts:{bare,quoted,child}},
    a:{document:'<hson-part lib:at=ui/bare :title:str="Ready"/>'},
    b:{document:'<hson-part lib:at=ui/quoted :title:str="Ready"/>'}});
  assert.equal(map.doc.must("a").render(),map.doc.must("b").render());
  assert.match(map.doc.must("a").render(), /<p>Ready<\/p>/);
  assert.throws(() => Hson.part`<hson:part:section <hson-part lib:at=child :value="^{unknown}"/>/>`, /declaration|kind/i);
  assert.throws(() => Hson.part`<hson:part:section num:title=%title <hson-part lib:at=child :value="^{title}"/>/>`, /kind/i);
  assert.throws(() => Hson.part`<hson:part:section str:title=%title <hson-part lib:at=child :value="\u005e{title}"/>/>`, /reference|kind/i);
});


test("the editor's production observer sees the explicit Data and Event interpolation positions", () => {
  for (const [before, after, role] of [
    ["<hson:part:section <hson:style {", "}/>/>", "data-value"],
    ["<hson:part:button event:go={", "}/>", "event-declaration"],
    ["<hson:part:section <hson:style ", "/>/>", "document-content"],
  ] as const) {
    const source = before + after;
    assert.deepEqual(hson_interpolation_roles(source, "document", [{offset:before.length,substitution:0}]), [role]);
  }
  assert.equal(observe_element_header('<hson:style {<color "navy">}/>', [], false, true).interrupted, undefined);
  const part = observe_element_header("<hson:part:section/>");
  assert.deepEqual(part.nameRange, {start:11,end:18});
  assert.equal(part.partDefinition, true);
});


test("quoted native Part names retain their decoded custom and qualified roots", () => {
  const custom = Hson.part`<hson:part:'x-été' "Accent"/>`;
  const svg = Hson.part`<hson:part:svg <linearGradient id="gradient"/>/>`;
  const qualified = Hson.part`<hson:part:'x:y-été' xmlns:x="urn:example" "Qualified"/>`;
  const map = hsonLiveMap.create({ ui: {parts:{custom,svg,qualified}},
    page: {document:"<main <hson-part lib:at=ui/custom/> <hson-part lib:at=ui/svg/> <hson-part lib:at=ui/qualified/>/>"} });
  const html = map.doc.must("page").render();
  assert.match(html, /<x-été>Accent<\/x-été>/);
  assert.match(html, /<svg><linearGradient id="gradient"><\/linearGradient><\/svg>/);
  assert.match(html, /<x:y-été xmlns:x="urn:example">Qualified<\/x:y-été>/);
});

test("whole Event and Query slots preserve runtime and editor placement", () => {
  const event = Hson.event`<hson:event on:click {local:RUN()}>`;
  const query = Hson.query`<hson:query ?{state «title» OR "Fallback"}>`;
  assert.equal(Hson.event`// before
    ${event} // after`, event);
  assert.equal(Hson.query`${query}`, query);
  assert.throws(() => Hson.event`// ${event}
  `, { code: "HSON_TAGGED_TEMPLATE_REQUIRED" });
  assert.throws(() => Hson.query`${query}${query}`, { code: "HSON_TAGGED_TEMPLATE_REQUIRED" });
  const host = [
    'import { Hson } from "hson-live";',
    'const event = Hson.event`<hson:event on:click {local:RUN()}>`;',
    'const query = Hson.query`<hson:query ?{state «title» OR "Fallback"}>`;',
    'Hson.event`// before',
    '  ${event} // after`;',
    'Hson.query`${query}`;',
    'Hson.event`<hson:event on:click {local:${"RUN"}}>`;',
    'Hson.query`// ${query}',
    '`;',
    'Hson.query`${query}${query}`;',
    'Hson.event`  ${event} /* bad */`;',
  ].join("\r\n");
  const issues = produce_document_diagnostics({ fileName: import.meta.dirname + "/lang05.test.mts",
    languageId: "typescript", text: host });
  assert.deepEqual(issues.map(({ code, range }) => [code, host.slice(range.start, range.end)]), [
    ["HSON_TAGGED_TEMPLATE_REQUIRED", '${"RUN"}'],
    ["HSON_TAGGED_TEMPLATE_REQUIRED", "${query}"],
    ["HSON_TAGGED_TEMPLATE_REQUIRED", "${query}"],
    ["HSON_BLOCK_COMMENT_UNSUPPORTED", "/"],
  ]);
});

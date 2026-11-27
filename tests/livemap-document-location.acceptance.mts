import { document_hson_value } from "./helpers/document-hson-value.mts";
// @hson-live-external-test
import assert from "node:assert/strict";
import { ANY_DOCUMENT, Hson, hsonLiveMap, type HsonAuthored, type HsonSchema } from "../src/index.ts";
import { create_test_event_emitter } from "./test-events.mjs";
import { acquire_document_identity } from "./helpers/livemap-identity-internal.mts";
import { is_Node } from "../src/core/node-guards.ts";
import type { HsonNode } from "../src/core/types.ts";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "livemap.document-location",
  title: "Named document library logical locations",
  category: "LiveMap",
  runtime: "node",
  tags: Object.freeze(["document", "path", "traversal", "watch", "public-api", "externally-discoverable"]),
});

const testEvents = create_test_event_emitter("livemap.document-location");
let checks = 0;
function check(name: string, run: () => void): void {
  testEvents.case_begin(name, name);
  try {
    run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

const TreeSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" defs <Node <tag "item" content <repeat <ref "Node">>>> tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <ref "Node">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
const TextSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "string">]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
const MultiSchema: HsonSchema = Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <repeat <tag "item" content "empty">>>]>>]>>` as Parameters<typeof Hson.schema.fromHson>[0]);
const DataSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'items' <array <string>>>>>`;
const item = (): HsonNode => ({ $_tag: "item", $_content: [] });
const tag = (value: unknown): string | undefined => is_Node(value) ? value.$_tag : undefined;
const tree = (source: string) => hsonLiveMap.fromLibraries({ page: { document: source, schema: TreeSchema } });

check("broad composed documents retain logical, relative, and proxy paths", () => {
  const shell = (insert: HsonAuthored) => Hson.document`
    <html <head/> <body ${insert} /> />
  `;
  const document = shell(Hson.document`<section "slide00"/>`);
  const map = hsonLiveMap.fromLibraries({
    home: { document },
    explicit: { document, schema: ANY_DOCUMENT },
  });
  for (const page of [map.doc.must("home"), map.doc.must("explicit")]) {
    assert.equal(tag(document_hson_value(page.at([]).hson())), "html");
    assert.equal(tag(document_hson_value(page.at([0]).hson())), "head");
    assert.equal(tag(document_hson_value(page.at([1]).hson())), "body");
    assert.equal(tag(document_hson_value(page.at([1, 0]).hson())), "section");
    assert.equal(page.at([1, 0, 0]).snap(), "slide00");
    assert.equal(page.at([1]).at([0]), page.at([1, 0]));
    assert.equal(page.at([]).at([1, 0]), page.at([1, 0]));
    assert.equal(page.at([999]).snap(), undefined);
    assert.equal(page.at([999]).present(), undefined);
    assert.equal(page.at([999]).at([0]).snap(), undefined);
    assert.equal(page.proxy().$_, page.at([]));
    assert.equal(page.proxy([1, 0]).$_, page.at([1, 0]));
    assert.equal(page.proxy([1]).$_.at([0]), page.at([1, 0]));
    assert.equal(page.proxy([999]).$_.snap(), undefined);
    const path: readonly number[] = [1, 0, 0];
    assert.equal(page.at(path).snap(), "slide00");
  }
});

check("one-library document locations read root, child, and nested paths", () => {
  const map = tree("<main <item <item/>/>/>");
  const page = map.doc.must("page");
  assert.equal(tag(document_hson_value(page.at([1, 0]).hson())), "main");
  assert.equal(tag(document_hson_value(page.at([1, 0, 0]).hson())), "item");
  assert.equal(tag(document_hson_value(page.at([1, 0, 0, 0]).hson())), "item");
  assert.equal(page.at([1, 0, 0, 1]).snap(), undefined);
  assert.deepEqual(page.at([1, 0, 0]).at([0]).path(), [1, 0, 0, 0]);
  assert.equal(page.at([1, 0, 0]).at([0]), page.at([1, 0, 0, 0]));
});

check("body children and text leaves keep their logical coordinates", () => {
  const multi = hsonLiveMap.fromLibraries({ page: { document: "<main <item/> <item/>/>", schema: MultiSchema } }).doc.must("page");
  assert.equal(tag(document_hson_value(multi.at([1, 0]).hson())), "main");
  assert.equal(tag(document_hson_value(multi.at([1, 0, 0]).hson())), "item");
  assert.equal(tag(document_hson_value(multi.at([1, 0, 1]).hson())), "item");
  const text = hsonLiveMap.fromLibraries({ page: { document: '<main "hello"/>', schema: TextSchema } }).doc.must("page");
  assert.equal(text.at([1, 0, 0]).snap(), "hello");
  assert.equal(text.at([1, 0, 0, 0]).snap(), undefined);
});

check("reads are detached, do not mint QUIDs, and do not advance revision", () => {
  const map = tree("<main <item/>/>");
  const page = map.doc.must("page");
  const before = map.rev;
  const read = document_hson_value(page.at([1, 0, 0]).hson());
  if (!is_Node(read)) throw new Error("Expected item node.");
  read.$_tag = "changed";
  assert.equal(tag(document_hson_value(page.at([1, 0, 0]).hson())), "item");
  assert.equal(page.document.byQuid("000000001"), undefined);
  assert.equal(map.rev, before);
});

check("fixed coordinates resolve their current occupant after insert, move, and remove", () => {
  const map = tree("<main <item id=\"first\"/> <item id=\"second\"/>/>");
  const page = map.doc.must("page");
  const atOne = page.at([1, 0, 1]);
  assert.equal((document_hson_value(atOne.hson()) as HsonNode).$_attrs?.id, "second");
  page.document.content.insert({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0, item());
  assert.equal((document_hson_value(atOne.hson()) as HsonNode).$_attrs?.id, "first");
  page.document.content.move({ kind: "path", path: [0, 0, 1, 0, 0, 0] }, 0, 2);
  assert.equal((document_hson_value(atOne.hson()) as HsonNode).$_attrs?.id, "second");
  page.at([1, 0, 1]).delete();
  assert.equal(atOne.snap() === undefined, false);
});

check("location replacement stays within the selected document Schema", () => {
  const map = tree("<main <item/>/>");
  const page = map.doc.must("page");
  page.at([1, 0, 0]).replace({ $_tag: "item", $_attrs: { id: "replacement" }, $_content: [] });
  assert.equal((document_hson_value(page.at([1, 0, 0]).hson()) as HsonNode).$_attrs?.id, "replacement");
  assert.equal(map.rev, 1);
});

check("map restore refreshes existing document locations and watchers", () => {
  const map = tree("<main <item id=\"before\"/>/>");
  const page = map.doc.must("page");
  const location = page.at([1, 0, 0]);
  const snapshot = map.capture();
  const seen: unknown[] = [];
  location.watch((next) => seen.push(next));
  page.document.attrs.set({ kind: "path", path: [0, 0, 1, 0, 0, 0, 0] }, "id", "after");
  assert.equal((document_hson_value(location.hson()) as HsonNode).$_attrs?.id, "after");
  map.restore(snapshot);
  assert.equal((document_hson_value(location.hson()) as HsonNode).$_attrs?.id, "before");
  assert.deepEqual(seen, ['<item id="after"></item>', '<item id="before"></item>']);
});

check("local identity acquisition does not publish document watch events", () => {
  const map = tree("<main <item/>/>");
  const page = map.doc.must("page");
  let events = 0;
  page.at([1, 0, 0]).watch(() => { events += 1; });
  acquire_document_identity(page.document, { kind: "path", path: [0, 0, 1, 0, 0, 0, 0] });
  assert.equal(events, 0);
});

check("malformed logical paths reject and coordinate inspection is frozen", () => {
  const page = tree("<main <item/>/>").doc.must("page");
  assert.throws(() => page.at([-1]), /not valid/);
  assert.throws(() => page.at([1.5]), /not valid/);
  const path = page.at([1, 0, 0]).path() as number[];
  assert.deepEqual(path, [1, 0, 0]);
  assert.throws(() => path.push(1), TypeError);
  assert.equal("at" in page.document, false);
});

check("data paths remain selected from their named library", () => {
  const map = hsonLiveMap.fromLibraries({ state: { json: { items: ["first"] }, schema: DataSchema } });
  const state = map.data.must("state");
  assert.equal(state.at(["items", 0]).snap(), "first");
  assert.equal(typeof state.at(["items"]).asArray()!.array.push, "function");
});

process.stdout.write(`1..${checks}\n`);
testEvents.terminal("pass");

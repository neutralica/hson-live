// @hson-live-external-test
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { create_test_event_emitter } from "./test-events.mjs";
import { hson_event_host_fixture } from "./fixtures/hson-event-host.mjs";

import {
  discover_hson_tagged_templates,
  type HsonTaggedTemplateDiscoveryResult,
} from "../src/internal/embedded-hson/discover-hson-tagged-templates.ts";
import { read_embedded_hson_body } from "../src/internal/embedded-hson/embedded-hson-source.ts";
import {
  HSON_TAGGED_TEMPLATE_DISCOVERY_PROPOSITIONS,
  type HsonTaggedTemplateDiscoveryProposition,
} from "../src/_tests/hson-tagged-template-discovery-propositions.ts";


const testEvents = create_test_event_emitter("transform.hson-tagged-template-discovery", undefined, import.meta.url);
let checks = 0;

function check(name: HsonTaggedTemplateDiscoveryProposition, body: () => void): void {
  assert.equal(
    name,
    HSON_TAGGED_TEMPLATE_DISCOVERY_PROPOSITIONS[checks],
    "tagged-template discovery propositions must execute once in canonical inventory order",
  );

  testEvents.case_begin(name, name);
  try {
    body();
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

function discover(
  hostText: string,
  fileName = "/workspace/fixture.ts",
): HsonTaggedTemplateDiscoveryResult {
  return discover_hson_tagged_templates(fileName, hostText);
}

const unfinishedSchema = 'import { Hson as author } from "hson-live";\nconst S = author.schema`<hson:schema:data <root <str';
const editableSchema = discover(unfinishedSchema);
assert.deepEqual(editableSchema.sources, []);
assert.equal(editableSchema.incompleteSchemas.length, 1);
assert.equal(unfinishedSchema.slice(editableSchema.incompleteSchemas[0]!.bodyRange.start), "<hson:schema:data <root <str");
assert.deepEqual(discover(unfinishedSchema.replace('"hson-live"', '"other"')).incompleteSchemas, []);

function bodySlices(result: HsonTaggedTemplateDiscoveryResult): readonly string[] {
  return result.sources.map(read_embedded_hson_body);
}

check("official root and hson entrypoints are recognized in source order", () => {
  const hostText = [
    'import { Hson as root } from "hson-live";',
    'import { Hson as Hson } from "hson-live/hson";',
    "root.canonical`a`; Hson.canonical`b`;",
  ].join("\n");
  assert.deepEqual(bodySlices(discover(hostText)), ["a", "b"]);
});

check("all four semantic member tags share official binding discovery", () => {
  const hostText = 'import { Hson as source } from "hson-live"; source.canonical`a`; source.data`1`; source.document`<main/>`; source.schema`<hson:schema:data <root <number>>>`;';
  const found = discover(hostText);
  assert.deepEqual(bodySlices(found), ["a", "1", "<main/>", '<hson:schema:data <root <number>>>']);
  assert.deepEqual(found.sources.map(source => source.authoringKind), ["canonical", "data", "document", "schema"]);
});

check("direct imports and aliases use the exact ImportSpecifier binding", () => {
  const hostText = [
    'import { Hson, Hson as markup } from "hson-live";',
    "Hson.canonical`direct`; markup.canonical`alias`;",
  ].join("\n");
  assert.deepEqual(bodySlices(discover(hostText)), ["direct", "alias"]);
});

check("function parameter and nested-scope shadowing are excluded", () => {
  const hostText = [
    'import { Hson as markup } from "hson-live";',
    "markup.canonical`outer`;",
    "function example(markup: unknown) { markup.canonical`parameter`; }",
    "function nested() { { const markup = String.raw; markup.canonical`nested`; } markup.canonical`again`; }",
  ].join("\n");
  assert.deepEqual(bodySlices(discover(hostText)), ["outer", "again"]);
});

check("local, block, loop, and catch bindings shadow only their lexical regions", () => {
  const hostText = [
    'import { Hson as markup } from "hson-live";',
    "function local() { const markup = String.raw; markup.canonical`local`; }",
    "{ let markup = String.raw; markup.canonical`block`; }",
    "for (const markup of []) { markup.canonical`loop`; }",
    "try {} catch (markup) { markup.canonical`catch.canonical`; }",
    "markup.canonical`official`;",
  ].join("\n");
  assert.deepEqual(bodySlices(discover(hostText)), ["official"]);
});

check("unrelated and relative imports never establish official provenance", () => {
  const hostText = [
    'import { Hson as wrong } from "other-package";',
    'import { Hson as internal } from "../src/hson.js";',
    "wrong`a`; internal`b`;",
  ].join("\n");
  assert.deepEqual(discover(hostText), { sources: [], interpolated: [], incompleteEvents: [], incompleteSchemas: [], incompleteQueries: [], incompleteContainers: [] });
});

check("namespace, default, type-only, re-export, CommonJS, alias, and wrapper forms are excluded", () => {
  const hostText = [
    'import api from "hson-live";',
    'import * as namespace from "hson-live";',
    'import type { Hson as typed } from "hson-live";',
    'export { Hson } from "hson-live";',
    'const required = require("hson-live");',
    "const assigned = namespace.Hson;",
    "const wrapper = (value: unknown) => value;",
    "api`a`; namespace.Hson.canonical`b`; typed`c`; required.Hson.canonical`d`; assigned`e`; wrapper`f`;",
  ].join("\n");
  assert.deepEqual(discover(hostText), { sources: [], interpolated: [], incompleteEvents: [], incompleteSchemas: [], incompleteQueries: [], incompleteContainers: [] });
});

check("facade, element, parenthesized, non-null, optional, and generic tag forms are excluded", () => {
  const hostText = [
    'import { Hson } from "hson-live";',
    "({ Hson }).Hson.canonical`property`;",
    "({ Hson })[\"Hson\"]`element`;",
    "(Hson)`parenthesized`;",
    "Hson!`nonnull`;",
    "Hson?.`optional`;",
    "Hson<string>`generic`;",
  ].join("\n");
  assert.deepEqual(discover(hostText), { sources: [], interpolated: [], incompleteEvents: [], incompleteSchemas: [], incompleteQueries: [], incompleteContainers: [] });
});

check("empty, one-line, multiline, indented, escaped, and terminal templates preserve exact bodies", () => {
  const hostText = [
    'import { Hson as h } from "hson-live";',
    "h.canonical``; h.canonical`one`; h.canonical`\n  <main>\n`; h.canonical`escaped \\\` and \\\\`; h.canonical`last`",
  ].join("\n");
  assert.deepEqual(bodySlices(discover(hostText)), ["", "one", "\n  <main>\n", "escaped \\\` and \\\\", "last"]);
});

check("physical CRLF is retained in exact template and body ranges", () => {
  const hostText = 'import { Hson } from "hson-live";\r\nconst x = Hson.canonical`\r\n  <main>\r\n`;';
  const result = discover(hostText);
  assert.deepEqual(bodySlices(result), ["\r\n  <main>\r\n"]);
  const source = result.sources[0];
  assert.ok(source);
  assert.equal(hostText.slice(source.templateRange.start, source.templateRange.end), "`\r\n  <main>\r\n`");
});

check("TSX with adjacent JSX is supported while non-TS extensions fail closed", () => {
  const hostText = [
    'import { Hson } from "hson-live";',
    "const view = <main>{Hson.canonical`inside`}</main>;",
  ].join("\n");
  assert.deepEqual(bodySlices(discover(hostText, "/workspace/view.tsx")), ["inside"]);
  assert.deepEqual(discover(hostText, "/workspace/view.js"), { sources: [], interpolated: [], incompleteEvents: [], incompleteSchemas: [], incompleteQueries: [], incompleteContainers: [] });
  assert.deepEqual(discover(hostText, "/workspace/view.mts"), { sources: [], interpolated: [], incompleteEvents: [], incompleteSchemas: [], incompleteQueries: [], incompleteContainers: [] });
});

check("compiler-host filename identity supports editor-shaped TS and TSX paths", () => {
  const tsText = 'import { Hson } from "hson-live";\nHson.canonical`inside`;';
  const tsxText = 'import { Hson } from "hson-live";\nconst view = <main>{Hson.canonical`inside`}</main>;';
  const fileNames = [
    "fixture.ts",
    "/Users/example/project/fixture.ts",
    "/Users/example/project with spaces/fixture.ts",
    new URL("file:///Users/example/project/fixture.ts").pathname,
  ];
  for (const fileName of fileNames) {
    assert.deepEqual(bodySlices(discover(tsText, fileName)), ["inside"], fileName);
  }
  assert.deepEqual(
    bodySlices(discover(tsxText, "/Users/example/project with spaces/view.tsx")),
    ["inside"],
  );
});

check("one and multiple substitutions are classified without becoming Hson sources", () => {
  const hostText = [
    'import { Hson as h } from "hson-live";',
    "h.canonical`<main ${value}>`;",
    "h.canonical`<pair ${a} ${b}>`;",
  ].join("\n");
  const result = discover(hostText);
  assert.equal(result.sources.length, 0);
  assert.deepEqual(result.interpolated.map((item) => item.substitutionRanges.length), [1, 2]);
  assert.deepEqual(result.interpolated.map((item) => item.authoringKind), ["canonical", "canonical"]);
  const contextual = discover('import { Hson as h } from "hson-live"; h.data`<main ${value}/>`; h.document`<foo ${value}>`;');
  assert.deepEqual(contextual.interpolated.map((item) => item.authoringKind), ["data", "document"]);
  assert.deepEqual(
    result.interpolated.flatMap((item) => item.substitutionRanges.map((range) => hostText.slice(range.start, range.end))),
    ["${value}", "${a}", "${b}"],
  );
});

check("nested, multiline, and complex substitution expressions remain opaque exact ranges", () => {
  const hostText = [
    'import { Hson as h } from "hson-live";',
    "h.canonical`a ${a + b} b ${fn({ nested: true })} c ${`nested ${template}`} d ${",
    "  condition ? left : right",
    "}`;",
  ].join("\n");
  const result = discover(hostText);
  assert.equal(result.sources.length, 0);
  assert.deepEqual(
    result.interpolated[0]?.substitutionRanges.map((range) => hostText.slice(range.start, range.end)),
    ["${a + b}", "${fn({ nested: true })}", "${`nested ${template}`}", "${\n  condition ? left : right\n}"],
  );
});

check("an unrelated recoverable parser error does not suppress a valid later template", () => {
  const hostText = [
    "const broken = ;",
    'import { Hson } from "hson-live";',
    "Hson.canonical`valid`;",
  ].join("\n");
  assert.deepEqual(bodySlices(discover(hostText)), ["valid"]);
});

check("parser damage overlapping imports or tagged templates is omitted", () => {
  const damagedImport = 'import { Hson as } from "hson-live";\nHson.canonical`x`;';
  const damagedTemplate = 'import { Hson } from "hson-live";\nHson.canonical`unterminated';
  assert.deepEqual(discover(damagedImport), { sources: [], interpolated: [], incompleteEvents: [], incompleteSchemas: [], incompleteQueries: [], incompleteContainers: [] });
  assert.deepEqual(discover(damagedTemplate), { sources: [], interpolated: [], incompleteEvents: [], incompleteSchemas: [], incompleteQueries: [], incompleteContainers: [] });
});

check("substituted discoveries remain segregated from authoritative Hson parsing", () => {
  const hostText = 'import { Hson } from "hson-live";\nHson.canonical`<main ${value}>`;';
  const result = discover(hostText);
  assert.equal(result.sources.length, 0);
  assert.equal(result.interpolated.length, 1);
  assert.deepEqual(
    result.interpolated[0]?.substitutionRanges.map((range) => hostText.slice(range.start, range.end)),
    ["${value}"],
  );
});

check("official Event tags preserve raw ranges for complete, substituted, and unfinished templates", () => {
  const body = "\r\n<hson:event on:click str:argument_text=\"🧪\\u0061\" {local:save(<'text' ^{argument_text}>)}>\r\n";
  const text = [
    'import { Hson } from "hson-live";',
    'import { Hson as authored } from "hson-live/hson";',
    'import { Hson as other } from "other-package";',
    'function shadow(authored: unknown) { authored.event`ignored`; }',
    'const object = { event: String.raw }; object.event`ignored`; other.event`ignored`;',
    'Hson.event`' + body + '`;',
    "authored.event`<hson:event on:click {host:save()}>`;",
    'authored.event`<hson:event on:click ${value} {local:save}>`;',
    'authored.event`<hson:event on:',
  ].join("\r\n");
  const file = join(hson_event_host_fixture(resolve(import.meta.dirname, "..")), "event-discovery.mts");
  const result = discover(text, file);
  assert.deepEqual(result.sources.map(source => source.authoringKind), ["event", "event"]);
  assert.deepEqual(bodySlices(result), [body, "<hson:event on:click {host:save()}>"]);
  const first = result.sources[0]!;
  assert.equal(text.slice(first.tagRange.start, first.tagRange.end), "Hson.event");
  assert.equal(text.slice(first.templateRange.start, first.templateRange.end), "`" + body + "`");
  assert.equal(result.interpolated[0]?.authoringKind, "event");
  assert.deepEqual(result.interpolated[0]?.substitutionRanges.map(({ start, end }) => text.slice(start, end)), ["${value}"]);
  assert.equal(result.incompleteEvents[0]?.authoringKind, "event");
  assert.deepEqual(result.incompleteEvents.map(read_embedded_hson_body), ["<hson:event on:"]);

  const escapedEnd = text + "\\`";
  const unfinished = discover(escapedEnd, file).incompleteEvents[0]!;
  assert.equal(escapedEnd.slice(unfinished.bodyRange.start, unfinished.bodyRange.end), "<hson:event on:\\`");
});

assert.equal(
  checks,
  HSON_TAGGED_TEMPLATE_DISCOVERY_PROPOSITIONS.length,
  "every tagged-template discovery proposition must execute exactly once",
);

testEvents.terminal("pass");

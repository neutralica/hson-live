import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { AppearanceSpanCache, type ConstructSpan } from "../src/appearance-spans.js";
import { constructIds, constructs, type ColonRole, type Construct, type Context } from "../src/appearance-constructs.js";
import { duplicatePalette, editablePalette, initialPaletteState, paletteById, readPaletteState, replacePalette,
  resolveConstruct, type ConstructRecipes, type Mode, type Palette } from "../src/construct-palette.js";
import { load_hson_grammar } from "../src/highlighting.js";
import { proposeConversion } from "../src/appearance-conversion.js";
import { editablePalette as editLegacy, initialAppearance } from "../src/appearance-model.js";
import type { BindingDocument } from "../src/binding-intelligence.js";

const grammar = load_hson_grammar(resolve(__dirname, ".."));
const containers = new AppearanceSpanCache();

function document(body: string, host: "mixed" | "markdown" | "ts" | "tsx", tag = "part"): BindingDocument {
  const filename = host === "mixed" ? "appearance.hson" : host === "markdown" ? "appearance.md" : "appearance." + host;
  const text = host === "mixed" ? body : host === "markdown" ? "Front matter\r\n```hson\r\n" + body + "\r\n```"
    : 'import { Hson } from "hson-live";\r\nconst value = Hson.' + tag + '`' + body + '`;';
  return {text, fileName: "/" + filename, uri: "untitled:" + filename, version: 1,
    languageId: host === "mixed" ? "hson" : host === "markdown" ? host : host === "ts" ? "typescript" : "typescriptreact",
    ...(host === "mixed" ? {mixedScratchpad: true as const} : {})};
}

async function classified(input: BindingDocument) {
  const spans = containers.getConstructs(await grammar, input);
  assert.ok(spans.every(({range}, i) => range.start < range.end && (i === 0 || spans[i - 1]!.range.end <= range.start)),
    "one classified owner per physical UTF-16 interval");
  return spans;
}

type Segment = readonly [string, Construct, ColonRole?];
function expectSegments(input: BindingDocument, spans: readonly ConstructSpan[], pieces: readonly Segment[], from = 0) {
  const spelling = pieces.map(([text]) => text).join("");
  const start = input.text.indexOf(spelling, from);
  assert.ok(start >= 0, spelling);
  let end = start;
  for (const [text, construct, colonRole] of pieces) {
    const current = end;
    end += text.length;
    const actual = spans.find(({range}) => range.start === current);
    assert.deepEqual([actual?.range.start, actual?.range.end, actual?.construct, actual?.colonRole], [current, end, construct, colonRole], spelling);
  }
  return start;
}

const colon = (role: ColonRole): Segment => [":", "punctuation.qualifier", role];

test("AP-02–04 preserve independent grammar pieces across mixed, fenced and tagged hosts", async () => {
  const part = '<hson:part:section @:deck part:optional data:blocks=%{wire} <hson-part for::ix=^{blocks} lib:at=cards/slide :id:num=?{state «ix»}/>/>';
  const event = '<hson:event on:key:down :x:num=42 :ok:bool=false {local:save()}>';
  const query = '<hson:query arr:r=?{rows} <pick for::ix=^{r} where={^{ix} IS 0}>>';
  const schema = "<hson:schema:data <def:Identifiable <'id' <number int min=0>> root ^{Identifiable}>>";
  for (const host of ["mixed", "markdown", "ts", "tsx"] as const) {
    for (const [body, tag] of [[part, "part"], [event, "event"], [query, "query"], [schema, "schema"]]) {
      const input = document(body!, host, tag);
      const spans = await classified(input);
      const check = (pieces: readonly Segment[], from?: number) => expectSegments(input, spans, pieces, from);
      if (tag === "part") {
        check([["@", "identity.prefix"], colon("identity"), ["deck", "identity.quad"]]);
        check([["hson", "declaration.prefix"], colon("namespace"), ["part", "part.declaration"]]);
        check([["part", "part.directivePrefix"], colon("directive"), ["optional", "part.directive"]]);
        check([["data", "binding.kind"], colon("bindingKind"), ["blocks", "part.receivingArgument"], ["=", "punctuation.assignment"]]);
        check([colon("bindingDirection"), ["id", "argument.name"], colon("bindingKind"), ["num", "binding.kind"], ["=", "punctuation.assignment"]]);
        check([["cards", "part.selector.library"], ["/", "part.selector.separator"], ["slide", "part.selector.member"]]);
      }
      if (tag === "part" || tag === "query") {
        check([["for", "iteration.keyword"], colon("omittedIteratorSlot"), colon("iteratorSecond"), ["ix", "iteration.name"], ["=", "punctuation.assignment"]]);
      }
      if (tag === "event") {
        check([["on", "event.selectorDomain"], colon("selectorFamily"), ["key", "event.selectorFamily"], colon("selectorName"), ["down", "event.selectorName"]]);
        check([["local", "event.destinationDomain"], colon("destination"), ["save", "event.action"], ["(", "structure.application"], [")", "structure.application"]]);
        check([["=", "punctuation.assignment"], ["42", "value.number"]]);
        check([["=", "punctuation.assignment"], ["false", "value.boolean"]]);
      }
      if (tag === "schema") {
        check([["hson", "declaration.prefix"], colon("namespace"), ["schema", "schema.declaration"], colon("specialization"), ["data", "schema.subject"]]);
        check([["def", "schema.definitionQualifier"], colon("definition"), ["Identifiable", "schema.definition"]]);
        check([["'", "string.quotes"], ["id", "schema.member"], ["'", "string.quotes"]]);
        check([["min", "schema.constraint"], ["=", "punctuation.assignment"], ["0", "schema.operand"]]);
        const read = input.text.indexOf("^{Identifiable}") + 2;
        assert.deepEqual(spans.filter(({range}) => range.start === read).map(({construct, foregroundFrom}) => [construct, foregroundFrom]),
          [["schema.reference", "schema.definition"]]);
        check([["root", "schema.operation"]]);
        check([["number", "schema.operation"]]);
      }
    }
  }
});

test("AP-07 and AP-09 split outer quotation, nested keys, fallbacks, and physical host ranges", async () => {
  const part = String.raw`<hson:part:'section' data:row=%{row} --amount="a ?{settings «size» OR "x\ny"} b" title="^{row.\"a b\"}" "^{row.0?}"/>`;
  for (const host of ["mixed", "markdown", "ts", "tsx"] as const) {
    const input = document(part, host);
    const spans = await classified(input);
    const check = (pieces: readonly Segment[]) => expectSegments(input, spans, pieces);
    check([["'", "string.quotes"], ["section", "element.name"], ["'", "string.quotes"]]);
    check([["--amount", "attribute.name"], ["=", "punctuation.assignment"], ['"', "attribute.quotes"]]);
    check([["«", "reference.pathDelimiters"], ["size", "reference.path"], ["»", "reference.pathDelimiters"]]);
    check([['"', "string.quotes"], ["x", "value.string"], ["\\n", "escape.character"], ["y", "value.string"], ['"', "string.quotes"]]);
    check([[".", "reference.separator"], ['\\"', "string.quotes"], ["a b", "reference.selector"], ['\\"', "string.quotes"], ["}", "reference.braces"]]);
    check([[".", "reference.separator"], ["0", "reference.index"], ["?", "reference.optional"], ["}", "reference.braces"]]);
  }
  const body = String.raw`<hson:part:section title="before \u0061 ` + '${({ignored: "<example>"})}' + '\r\nafter" "plain"/>';
  const input = document(body, "tsx");
  const spans = await classified(input);
  const hole = input.text.indexOf('${'), end = input.text.indexOf('}', hole + 20) + 1;
  assert.ok(spans.every(({range}) => range.end <= hole || range.start >= end));
  expectSegments(input, spans, [["\\u0061", "escape.character"]]);
  expectSegments(input, spans, [["after", "value.attributeString"], ['"', "attribute.quotes"]]);
  expectSegments(input, spans, [['"', "string.quotes"], ["plain", "value.string"], ['"', "string.quotes"]]);
});

test("escaped fallback boundaries, bare fallback values and cooked multiline source use reader ranges", async () => {
  const escaped = String.raw`<hson:part:a data:r=%{wire} title="?{r «\"a\"» OR \"x\"}" />`;
  const numeric = '<hson:part:a data:r=%{wire} title="?{r «a» OR 24}" />';
  for (const host of ["mixed", "markdown", "ts"] as const) {
    const input = document(escaped, host);
    expectSegments(input, await classified(input), [['\\"', "string.quotes"], ["x", "value.string"], ['\\"', "string.quotes"], ["}", "reference.braces"]]);
    const fallback = document(numeric, host);
    expectSegments(fallback, await classified(fallback), [["24", "value.number"], ["}", "reference.braces"]]);
  }

  const multiline = '<a title="line\ntext" tail="OK"/>';
  const incomplete = document(multiline.slice(0, -2), "ts", "document");
  expectSegments(incomplete, await classified(incomplete), [["text", "value.attributeString"], ['"', "attribute.quotes"]]);
  expectSegments(incomplete, await classified(incomplete), [["tail", "attribute.name"], ["=", "punctuation.assignment"],
    ['"', "attribute.quotes"], ["OK", "value.attributeString"], ['"', "attribute.quotes"]]);

  for (const trivia of ["", " ", "\r\n", " // comment\n"]) {
    const trailing = document('<a title="line\ntext"' + trivia, "ts", "document");
    expectSegments(trailing, await classified(trailing), [["text", "value.attributeString"], ['"', "attribute.quotes"]]);
  }

  const cooked: BindingDocument = {fileName: "/cooked.ts", uri: "untitled:cooked.ts", languageId: "typescript", version: 1,
    text: 'import { hson } from "hson-live"; hson.fromHson(' + JSON.stringify(multiline) + ');'};
  const spans = await classified(cooked);
  expectSegments(cooked, spans, [["text", "value.attributeString"], ['\\"', "attribute.quotes"]]);
  expectSegments(cooked, spans, [["tail", "attribute.name"], ["=", "punctuation.assignment"],
    ['\\"', "attribute.quotes"], ["OK", "value.attributeString"], ['\\"', "attribute.quotes"], ["/", "structure.elementEnd"], [">", "structure.angle"]]);
});

test("AP-05, AP-06, AP-08 and AP-09 retain physical punctuation owners in nested and interrupted source", async () => {
  const complete = '<hson:part:output event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX} {local:save(?{row «"a b".0»} [1,2])}>}'
    + ' num:d=?{local:DISTANCE(?{move «x»}) OR 0} "^{d}"/>';
  for (const body of [complete, complete.slice(0, -2)]) for (const host of ["mixed", "markdown", "ts"] as const) {
    const input = document(body, host);
    const spans = await classified(input);
    expectSegments(input, spans, [["{", "structure.attachment"], ["<", "structure.angle"]]);
    expectSegments(input, spans, [[")", "structure.application"], ["}", "event.actionDelimiter"], [">", "structure.angle"], ["}", "structure.attachment"]]);
    expectSegments(input, spans, [["(", "structure.application"], ["?", "reference.maintained.marker"], ["{", "reference.braces"]]);
    expectSegments(input, spans, [["«", "reference.pathDelimiters"], ['"', "string.quotes"], ["a b", "reference.selector"],
      ['"', "string.quotes"], [".", "reference.separator"], ["0", "reference.index"], ["»", "reference.pathDelimiters"], ["}", "reference.braces"]]);
    expectSegments(input, spans, [["[", "structure.array"], ["1", "value.number"], [",", "structure.separator"], ["2", "value.number"], ["]", "structure.array"]]);
    expectSegments(input, spans, [["local", "event.destinationDomain"], colon("destination"), ["DISTANCE", "executable.name"], ["(", "structure.application"]]);
    expectSegments(input, spans, [[".", "reference.separator"], ["clientX", "event.nativeProperty"], ["}", "reference.braces"]]);
  }
  const input = document('<hson:event on:formdata str:f=^{formdata:get("email")} ..>', "mixed");
  const spans = await classified(input);
  expectSegments(input, spans, [["formdata", "event.nativeRoot"], colon("nativeOperation"), ["get", "event.operation"], ["(", "structure.application"],
    ['"', "string.quotes"], ["email", "event.field"], ['"', "string.quotes"], [")", "structure.application"], ["}", "reference.braces"]]);
  expectSegments(input, spans, [["..", "structure.emptyContent"], [">", "structure.angle"]]);
});

test("LANG and GFX controls retain joined definitions, refinement targets, wildcard roles and structured sends", async () => {
  const source = `<hson:schema:data <
    def:Identifiable <'id' <number min=0>>
    def:Strict <ref ^{Identifiable} 'id' <number min=1>>
    def:Tagged <'any' true any <string>>
    root <join [^{Strict}, ^{Tagged}]>>>`;
  const schema = document(source, "tsx", "schema");
  const schemaSpans = await classified(schema);
  expectSegments(schema, schemaSpans, [["ref", "schema.operation"]]);
  expectSegments(schema, schemaSpans, [["^", "reference.local.marker"],
    ["{", "reference.braces"], ["Identifiable", "schema.reference"], ["}", "reference.braces"]]);
  expectSegments(schema, schemaSpans, [["join", "schema.operation"]]);
  expectSegments(schema, schemaSpans, [["'", "string.quotes"], ["any", "schema.member"], ["'", "string.quotes"]]);
  expectSegments(schema, schemaSpans, [["any", "schema.modifier"]], schema.text.indexOf("true"));
  expectSegments(schema, schemaSpans, [["true", "schema.operand"]]);
  assert.equal(schemaSpans.find(span => span.range.start === schema.text.indexOf("ref ^{Identifiable}") + 6)?.foregroundFrom, "schema.definition");

  const forward = document('<hson:part:div num:x=%{x} .first .second #id --scale=?{state «scale» OR 0}'
    + ' <hson-part lib:at=lib/card :scale:num=^{x} :point:obj={<x ^{x} y 0>}/>/>', "mixed");
  const spans = await classified(forward);
  expectSegments(forward, spans, [[".", "attribute.name"], ["first", "attribute.name"]]);
  expectSegments(forward, spans, [[".", "attribute.name"], ["second", "attribute.name"]]);
  expectSegments(forward, spans, [["#", "attribute.name"], ["id", "attribute.name"]]);
  expectSegments(forward, spans, [["--scale", "attribute.name"], ["=", "punctuation.assignment"]]);
  expectSegments(forward, spans, [[":", "punctuation.qualifier", "bindingDirection"], ["point", "argument.name"], colon("bindingKind"),
    ["obj", "binding.kind"], ["=", "punctuation.assignment"], ["{", "structure.attachment"], ["<", "structure.angle"]]);
  expectSegments(forward, spans, [[">", "structure.angle"], ["}", "structure.attachment"], ["/", "structure.elementEnd"], [">", "structure.angle"]]);
});

test("saved Light and Dark colors, links and overrides seed only their related Appearance controls", () => {
  const seed = initialPaletteState();
  seed.active = "house";
  const house = editablePalette(seed, "house");
  house.constructs = {
    "attribute.qualifier": {base: {dark: {color: "#203D57"}, light: {color: "#95614C"}}},
    "schema.operation": {base: {dark: {color: "#434672"}, light: {color: "#993644"}}},
    "schema.definition": {base: {dark: {color: "#784733"}, light: {color: "#773673"}}},
    "part.directive": {base: {dark: {color: {follow: "attribute.qualifier"}}, light: {color: "#329724"}}},
    "event.selectorName": {base: {dark: {color: "#938146"}, light: {color: "#287831"}}},
    "punctuation.qualifier": {base: {dark: {color: "#276D94"}, light: {color: "#BB702B"}}, document: {dark: {color: "#654230"}}},
    "reference.braces": {base: {dark: {color: "#AE9144"}, light: {color: "#310214"}},
      document: {dark: {color: {follow: "punctuation.qualifier"}}}},
  };
  const original = structuredClone(seed);
  const state = readPaletteState(seed);
  assert.deepEqual(state, original);
  const stored = paletteById(state, "house")!;
  for (const mode of ["light", "dark"] as const) {
    for (const [target, predecessor, context] of [
      ["schema.definitionQualifier", "attribute.qualifier", "base"], ["event.selectorFamily", "event.selectorName", "base"],
      ["part.directivePrefix", "part.directive", "document"], ["structure.attachment", "reference.braces", "document"],
    ] as const) {
      const inherited = resolveConstruct(stored, target, context, mode).color;
      assert.equal(inherited, resolveConstruct(stored, predecessor, context, mode).color);
      assert.notEqual(inherited, resolveConstruct(stored, "schema.definition", "base", mode).color);
    }
  }
  duplicatePalette(state, stored, "copy", "Copy");
  const copy = paletteById(readPaletteState(state), "copy")!;
  assert.deepEqual(copy.constructs["structure.attachment"]?.document?.dark?.color, {follow: "punctuation.qualifier"});
  assert.deepEqual(copy.constructs["schema.definitionQualifier"]?.base?.dark?.color, {follow: "attribute.qualifier"});
  assert.notEqual(copy.constructs["part.directive"]?.base?.dark, stored.constructs["part.directive"]?.base?.dark);
  replacePalette(state, stored, "copy");
  assert.equal(resolveConstruct(paletteById(readPaletteState(state), "copy"), "structure.attachment", "document", "dark").color, "#654230");
  stored.constructs["schema.definitionQualifier"] = {base: {dark: {color: "#486712"}}};
  assert.equal(resolveConstruct(stored, "schema.definitionQualifier", "base", "dark").color, "#486712");
  assert.equal(resolveConstruct(stored, "schema.definitionQualifier", "base", "light").color, "#95614C");
  assert.equal(resolveConstruct(stored, "schema.operation", "base", "dark").color, "#434672");
  assert.deepEqual(seed, original, "reading and editing the isolated copy leave the saved original intact");
  const custom: Palette = {id: "custom", name: "Custom", constructs: {"attribute.qualifier": {base: {light: {color: "theme"}}}}};
  assert.equal(resolveConstruct(custom, "schema.definitionQualifier", "base", "light").color, undefined);
});

test("qualifier migration retains the new link to a customized legacy qualifier", () => {
  const predecessor = initialAppearance();
  predecessor.assignments.all = "house";
  editLegacy(predecessor, "house")!.roles["attribute.qualifier"] = {dark: {foreground: "#114477"}, light: {foreground: "#992200"}};
  const original = structuredClone(predecessor);
  const converted = paletteById(proposeConversion(predecessor).state, "house")!;
  assert.deepEqual(predecessor, original);
  assert.equal(converted.constructs["schema.definitionQualifier"], undefined);
  assert.equal(resolveConstruct(converted, "schema.definitionQualifier", "base", "dark").color, "#114477");
  const base = converted.constructs["attribute.qualifier"]!.base!;
  base.dark = {color: "#667788"};
  assert.equal(resolveConstruct(converted, "schema.definitionQualifier", "base", "dark").color, "#667788");
  assert.equal(resolveConstruct(converted, "schema.definitionQualifier", "base", "light").color, "#992200");
});

test("every exposed cell resolves distinct mode-specific recipes", () => {
  const palette: Palette = {id: "sentinels", name: "Sentinels", constructs: {}};
  let seed = 0x101020;
  const entries: {id: Construct; context: Context; mode: Mode; color: string}[] = [];
  for (const id of constructIds) {
    const row: ConstructRecipes = {};
    for (const context of ["base", ...constructs[id].overrides] as const) for (const mode of ["light", "dark"] as const) {
      const color = "#" + (++seed).toString(16).toUpperCase();
      (row[context] ??= {})[mode] = {color};
      entries.push({id, context, mode, color});
    }
    palette.constructs[id] = row;
  }
  const saved = readPaletteState({version: 3, active: palette.id, palettes: [palette]});
  for (const {id, context, mode, color} of entries) assert.equal(resolveConstruct(saved.palettes[0], id, context, mode).color, color, id);
  assert.equal(entries.length, 238);
});

import assert from "node:assert/strict";
import Module from "node:module";
import { resolve } from "node:path";
import { test } from "node:test";
import { AppearanceSpanCache, regionalTokens } from "../src/appearance-spans.js";
import { binding_definition_at, binding_highlights, HsonBindingCache, overlay_binding_highlights, type BindingDocument } from "../src/binding-intelligence.js";
import type { Construct } from "../src/appearance-constructs.js";
import { load_hson_grammar, embedded_binding_highlights } from "../src/highlighting.js";
import { local_hson_schema_symbols, schema_reference_at, schema_target_at } from "../src/hson-schema-symbols.js";
import { readPaletteState } from "../src/construct-palette.js";

const grammarPromise = load_hson_grammar(resolve(__dirname, ".."));
const part = '<section hson:part data:rows=%{wire} <li for:rows:ix=^{rows} "^{rows.kind} ^{ix}"/>'
  + ' <li for:rows=^{rows} "^{rows}"/> "^{rows.kind?} ^{unknown}"/>';
const child = '<hson:event on:pointer:move num:y=^{pointer.clientX} when={^{y} IS 0}'
  + ' :move:num=^{y} :prior:num=^{seed} {local:SAVE(<\'value\' ^{y}>)}>';
const outer = '<output hson:part num:seed=?{state «n»} num:input=%{wire}'
  + ' event:move={' + child + '}'
  + ' num:d=?{local:DISTANCE(^{input} ?{move «move» OR ?{state «n»}}) OR 0}'
  + ' "^{d} ^{seed}"/>';

function document(body: string, tag?: string): BindingDocument {
  const text = tag === undefined ? body : 'import { Hson } from "hson-live"; const value = "ok";\r\nconst source = Hson.'
    + tag + '`' + body + '`;';
  return {text, fileName: tag === undefined ? "/colors.hson" : "/colors.ts", uri: "untitled:colors",
    version: 1, languageId: tag === undefined ? "hson" : "typescript", ...(tag === undefined ? {mixedScratchpad: true as const} : {})};
}

test("Part reads retain use identity through iterator shadowing, source order and incomplete declarations", async () => {
  const grammar = await grammarPromise;
  const bindings = new HsonBindingCache(), cache = new AppearanceSpanCache(bindings);
  for (const tag of [undefined, "part", "document"]) {
    const input = document(part, tag);
    const {text} = input;
    const snapshot = bindings.get(input);
    const spans = cache.getConstructs(grammar, input);
    const outerTarget = text.indexOf("data:rows") + 5, first = text.indexOf("for:rows:ix");
    const sibling = text.indexOf("for:rows=", first);
    const reads: [string, number, number, number, Construct | undefined][] = [
      ["^{rows}", first, 4, outerTarget, "part.receivingArgument"],
      ["^{rows.kind}", first, 4, first + 4, "iteration.name"],
      ["^{ix}", first, 2, first + 9, "iteration.name"],
      ["^{rows}", sibling, 4, outerTarget, "part.receivingArgument"],
      ["^{rows}", text.indexOf('"^{rows}"'), 4, sibling + 4, "iteration.name"],
      ["^{rows.kind?}", sibling, 4, outerTarget, "part.receivingArgument"],
      ["^{unknown}", sibling, 7, -1, undefined],
    ];
    for (const [literal, after, length, target, owner] of reads) {
      const start = text.indexOf(literal, after) + 2, end = start + length;
      const span = spans.find(span => span.range.start === start && span.range.end === end);
      assert.deepEqual([span?.construct, span?.foregroundFrom], ["reference.local.content", owner], literal);
      assert.equal(binding_definition_at(snapshot, start)?.target.start, target < 0 ? undefined : target);
      const token = binding_highlights(snapshot).find(token => token.range.start === start);
      assert.equal(token?.modifiers.includes("hsonRead"), target < 0 ? undefined : true);
      assert.equal(binding_definition_at(snapshot, start - 2), undefined);
    }
    for (const [needle, role] of [["wire", "reference.incoming.content"], ["kind", "reference.member"], ["?}", "reference.optional"]] as const) {
      const at = text.indexOf(needle);
      const span = spans.find(({range}) => range.start <= at && at < range.end);
      assert.equal(span?.construct, role);
      assert.equal(span.foregroundFrom, undefined);
    }
  }
  for (const body of [part.slice(0, -2), '<p hson:part data:x=%{a} doc:x=%{b} "^{x}"/>']) {
    const input = document(body);
    const at = body.lastIndexOf("^{") + 2;
    assert.equal(binding_definition_at(bindings.get(input), at), undefined);
    assert.equal(cache.getConstructs(grammar, input).find(span => span.range.start === at)?.foregroundFrom, undefined);
  }
});

test("nested Event and executable roles survive in mixed, tagged, explicit Document and unfinished hosts", async () => {
  const grammar = await grammarPromise;
  const bindings = new HsonBindingCache(), cache = new AppearanceSpanCache(bindings);
  for (const [body, tag, closed] of [
    [outer, undefined, true], [outer, "part", true], [outer, "document", true],
    [outer.replace(" event:", ' id="${value}" event:'), "part", true],
    [outer.slice(0, -2), undefined, false], [outer.slice(0, -2), "part", false],
  ] as const) {
    const input = document(body, tag), {text} = input;
    const snapshot = bindings.get(input);
    const spans = cache.getConstructs(grammar, input);
    const tokens = tag === undefined ? overlay_binding_highlights(regionalTokens(grammar, text, "all", snapshot.revision), binding_highlights(snapshot))
      : embedded_binding_highlights(grammar, snapshot);
    const eventHead = text.indexOf(child), absolute = (needle: string, skip = 0) => text.indexOf(needle, eventHead) + skip;
    const check = (start: number, length: number, use: Construct, owner?: Construct) => {
      const span = spans.find(span => span.range.start <= start && start < span.range.end);
      assert.deepEqual([span?.construct, span?.foregroundFrom], [use, owner], text.slice(start, start + length));
      if (owner !== undefined) {
        assert.deepEqual([span?.range.start, span?.range.end], [start, start + length]);
        assert.ok(tokens.find(token => token.range.start === start)?.modifiers.includes("hsonRead"));
      }
      return span;
    };
    check(eventHead + 6, 5, "event.head");
    check(absolute("on:pointer"), 2, "event.selectorDomain");
    check(absolute("num:y"), 3, "binding.kind");
    check(absolute("num:y", 4), 1, "argument.name");
    check(absolute("^{pointer.", 2), 7, "event.nativeRoot");
    check(absolute("clientX"), 7, "event.nativeProperty");
    check(absolute("IS 0"), 2, "query.operator");
    assert.equal(binding_definition_at(snapshot, absolute("clientX")), undefined);
    const eventUses = [...text.matchAll(/\^\{y\}/g)];
    assert.equal(eventUses.length, 3);
    for (const use of eventUses) {
      const at = use.index + 2;
      assert.equal(check(at, 1, "reference.local.content", "argument.name")?.foregroundContext, "base");
      assert.equal(binding_definition_at(snapshot, at)?.target.start, absolute("num:y", 4));
    }
    const capture = absolute("^{seed}", 2);
    const captured = check(capture, 4, "reference.local.content", closed ? "argument.name" : undefined);
    assert.equal(captured?.context, "base");
    assert.equal(captured?.foregroundContext, closed ? "document" : undefined);
    assert.equal(binding_definition_at(snapshot, capture)?.target.start, closed ? text.indexOf("num:seed") + 4 : undefined);
    check(absolute("DISTANCE"), 8, "executable.name");
    check(absolute("DISTANCE(", 8), 1, "structure.application");
    check(absolute("«move»"), 1, "reference.pathDelimiters");
    check(absolute("?{move", 2), 4, "reference.address");
    check(absolute("«move»", 1), 4, "reference.path");
    check(absolute("OR 0"), 2, "query.operator");
    check(absolute("^{input}", 2), 5, "reference.local.content", closed ? "part.receivingArgument" : undefined);
    if (closed) {
      const result = absolute("^{d}", 2);
      check(result, 1, "reference.local.content", "argument.name");
      assert.equal(binding_definition_at(snapshot, result)?.target.start, absolute("num:d", 4));
    }
    const hole = text.indexOf("${");
    if (hole >= 0) assert.ok(spans.every(({range}) => range.end <= hole || range.start >= hole + 8));
  }
  const collision = '<section hson:part num:x=%{wire} event:go={ <hson:event on:click num:x=1 :out:num=^{x}> }/>';
  for (const tag of [undefined, "part", "document"]) for (const body of [collision, collision.slice(0, -2)]) {
    const input = document(body, tag);
    const at = input.text.indexOf("^{x}") + 2;
    const root = cache.getConstructs(grammar, input).find(span => span.range.start === at);
    assert.equal(root?.construct, "reference.local.content");
    assert.equal(root.foregroundFrom, undefined);
    assert.equal(binding_definition_at(bindings.get(input), at), undefined);
  }
  const native = document("<hson:event on:click num:x=1 {local:RUN(<'x' ^{x} 'native' ^{click.clientX}>)}>", "event");
  const nativeSpans = cache.getConstructs(grammar, native);
  for (const [word, construct, skip] of [["^{click", "event.nativeRoot", 2], ["clientX", "event.nativeProperty", 0]] as const) {
    const at = native.text.indexOf(word) + skip;
    const span = nativeSpans.find(span => span.range.start === at);
    assert.equal(span?.construct, construct);
    assert.equal(span.foregroundFrom, undefined);
    assert.equal(binding_definition_at(bindings.get(native), at), undefined);
  }
  for (const body of [
    "<hson:event on:click num:x=1 num:x=2 :out:num=^{x}>",
    "<hson:event on:click :out:num=^{x} num:x=1>",
  ]) {
    const input = document(body, "event"), at = input.text.indexOf("^{x}") + 2;
    assert.equal(binding_definition_at(bindings.get(input), at), undefined);
    assert.equal(cache.getConstructs(grammar, input).find(span => span.range.start === at)?.foregroundFrom, undefined);
  }
});

test("current Query and Schema references retain their use and target identities", async () => {
  const grammar = await grammarPromise, bindings = new HsonBindingCache(), cache = new AppearanceSpanCache(bindings);
  const q = document("<hson:query arr:r=?{rows} num:n=?{state} <pick for::r=^{r} where={^{r} IS ^{n}}>>", "query");
  const qs = cache.getConstructs(grammar, q);
  for (const [offset, owner, target] of [
    [q.text.indexOf("for::r=^{r}") + 9, "query.binding", q.text.indexOf("arr:r") + 4],
    [q.text.indexOf("where={^{r}") + 9, "iteration.name", q.text.indexOf("for::r") + 5],
    [q.text.indexOf("IS ^{n}") + 5, "query.binding", q.text.indexOf("num:n") + 4],
  ] as const) {
    assert.deepEqual(qs.find(span => span.range.start === offset && span.range.end === offset + 1)?.foregroundFrom, owner);
    assert.equal(binding_definition_at(bindings.get(q), offset)?.target.start, target);
  }
  for (const [name, resolved] of [["Age", true], ["Unknown", false]] as const) {
    const input = document('<hson:schema:data <def:Age <number int> root ^{' + name + '}>>', "schema");
    const at = input.text.indexOf("^{" + name) + 2;
    const spans = cache.getConstructs(grammar, input);
    const root = spans.find(span => span.range.start === at && span.range.end === at + name.length);
    assert.equal(root?.construct, "schema.reference");
    assert.equal(root.foregroundFrom, resolved ? "schema.definition" : undefined);
    const symbols = local_hson_schema_symbols(input.fileName, input.text);
    if (resolved) assert.equal(schema_reference_at(symbols, at)?.name, "Age");
    assert.equal(schema_target_at(symbols, at)?.range.start, resolved ? input.text.indexOf("def:Age") + 4 : undefined);
    assert.equal(spans.find(span => span.range.start === at - 2)?.foregroundFrom, undefined);
  }
});

test("legacy declarations and uses share recipes, and protected substitutions retain independent tagged navigation", async () => {
  const grammar = await grammarPromise, bindings = new HsonBindingCache(), cache = new AppearanceSpanCache(bindings);
  for (const tag of [undefined, "part", "document"]) {
    const input = document(outer, tag);
    for (const [use, declaration, declarationSkip] of [["^{seed}", "num:seed", 4], ["^{y}", "num:y", 4], ["^{input}", "num:input", 4]] as const) {
      const spans = cache.get(grammar, input);
      const root = spans.find(span => span.range.start === input.text.indexOf(use) + 2);
      const target = spans.find(span => span.range.start === input.text.indexOf(declaration) + declarationSkip);
      assert.ok(root && target);
      assert.equal(root.construct, "reference.local.content");
      assert.deepEqual([root.role, root.family], [target.role, target.family]);
    }
  }
  for (const [tag, body, header, skip, owner] of [
    ["event", "<hson:event on:click num:x=1 :v:num=^{x}>", "num:x", 4, "argument.name"],
    ["query", "<hson:query data:x=?{state} ^{x}>", "data:x", 5, "query.binding"],
  ] as const) {
    const nested = document('<div "${Hson.' + tag + '`' + body + '`}"/>', "document");
    const snapshot = bindings.get(nested);
    const at = nested.text.indexOf("^{x}") + 2;
    assert.equal(cache.getConstructs(grammar, nested).find(span => span.range.start === at)?.foregroundFrom, owner);
    assert.equal(binding_definition_at(snapshot, at)?.target.start, nested.text.indexOf(header) + skip);
  }
});

test("real decoration and hover adapters resolve declaration colors in both modes without reparsing", async () => {
  const grammar = await grammarPromise;
  let lines = 0;
  const counted = {
    ...grammar,
    tokenizeLine: (...args: Parameters<typeof grammar.tokenizeLine>) => {
      lines++;
      return grammar.tokenizeLine(...args);
    },
  };
  const binding = new HsonBindingCache(), spans = new AppearanceSpanCache(binding);
  let version = 1, text = outer + "\n" + part;
  const colors = {
    version: 3, active: "test", palettes: [{id: "test", name: "Test", constructs: {
      "reference.local.content": {base: {dark: {color: "#538917"}, light: {color: "#316827"}}},
      "part.receivingArgument": {base: {dark: {color: "#AB1340"}, light: {color: "#B32558"}}},
      "iteration.name": {base: {dark: {color: "#1742C7"}, light: {color: "#2361DE"}}},
      "argument.name": {
        base: {dark: {color: "#A731E5"}, light: {color: "#B423D1"}},
        document: {dark: {color: {follow: "iteration.name"}}, light: {color: {follow: "iteration.name"}}},
      },
    }}],
  };
  let state = readPaletteState(colors);
  const original = structuredClone(state);
  const disposable = () => ({dispose() {}});
  class Range { constructor(readonly start: number, readonly end: number) {} }
  class MarkdownString {
    value = "";
    appendMarkdown(text: string) { this.value += text; }
    appendText(text: string) { this.value += text; }
  }
  class Hover { constructor(readonly contents: MarkdownString, readonly range: Range) {} }
  let hover: {provideHover(document: unknown, position: number, cancellation: unknown): Promise<Hover | undefined>} | undefined;
  let updates = 0;
  const fakeDocument = {
    languageId: "hson", fileName: "/colors.hson", uri: "untitled:colors",
    get version() { return version; },
    getText: () => text, positionAt: (offset: number) => offset, offsetAt: (position: number) => position,
  };
  const paints = new Map<string, Range[]>();
  const fakeEditor = {document: fakeDocument, setDecorations: (type: {color: string}, ranges: Range[]) => paints.set(type.color, ranges)};
  const theme = {kind: 2};
  const vscode = {window: {
    activeColorTheme: theme, visibleTextEditors: [fakeEditor], onDidChangeVisibleTextEditors: disposable, onDidChangeActiveColorTheme: disposable,
    createTextEditorDecorationType: ({color}: {color: string}) => ({color, ...disposable()}),
  }, workspace: {
    getConfiguration: () => ({get: () => false, update: () => { updates++; }}),
    onDidChangeConfiguration: disposable, onDidCloseTextDocument: disposable, onDidChangeTextDocument: disposable,
  }, languages: {
    registerHoverProvider: (_: unknown, provider: typeof hover) => { hover = provider; return disposable(); },
  }, ColorThemeKind: {Light: 1, HighContrastLight: 4}, DecorationRangeBehavior: {ClosedClosed: 1}, Range, Hover, MarkdownString};
  const load = Reflect.get(Module, "_load");
  Reflect.set(Module, "_load", function(this: unknown, name: string, ...args: unknown[]) {
    return name === "vscode" ? vscode : Reflect.apply(load, this, [name, ...args]);
  });
  const {AppearanceRenderer} = await import("../src/appearance-renderer.js").finally(() => Reflect.set(Module, "_load", load));
  const renderer = new AppearanceRenderer(Promise.resolve(counted), spans, () => state, () => ({
    example: "Mixed", family: "all", mode: "dark", target: "active",
  }));
  try {
    const at = (needle: string) => text.indexOf(needle) + 2;
    const captured = at("^{seed}"), local = at("^{y}"), received = at("^{input}"), unresolved = at("^{unknown}");
    const expectColor = (range: Range, wanted: string) => {
      const matches = [...paints].filter(([, ranges]) => ranges.some(paint => paint.start <= range.start && range.start < paint.end));
      assert.deepEqual(matches.map(([color]) => color), [wanted]);
      assert.ok(matches[0]![1].some(paint => paint.start === range.start && paint.end === range.end));
    };
    await renderer.refresh();
    expectColor(new Range(captured, captured + 4), "#1742C7");
    expectColor(new Range(local, local + 1), "#A731E5");
    expectColor(new Range(received, received + 5), "#AB1340");
    expectColor(new Range(unresolved, unresolved + 7), "#538917");
    const dark = await hover?.provideHover(fakeDocument, captured, {isCancellationRequested: false});
    assert.deepEqual(dark?.range, new Range(captured, captured + 4));
    assert.match(dark?.contents.value ?? "", /Local reference root.*Base.*#1742C7[\s\S]*Binding color from Argument name/);
    const initial = lines;
    await renderer.refresh();
    assert.equal(lines, initial);
    assert.ok(initial > 0);
    theme.kind = 1;
    state = structuredClone(state);
    state.palettes[0]!.constructs["iteration.name"]!.document = {light: {color: "#CB5712"}};
    await renderer.refresh();
    assert.equal(lines, initial);
    expectColor(new Range(captured, captured + 4), "#CB5712");
    expectColor(new Range(local, local + 1), "#B423D1");
    expectColor(new Range(received, received + 5), "#B32558");
    expectColor(new Range(unresolved, unresolved + 7), "#316827");
    assert.equal(updates, 0);
    assert.deepEqual(readPaletteState(colors), original);
    text += "\n// revised";
    version++;
    await renderer.refresh();
    assert.ok(lines > initial);
    console.log(JSON.stringify({initialTextMateLines: initial, unchanged: 0, paletteOnly: 0, changed: lines - initial}));
  } finally {
    renderer.dispose();
  }
});

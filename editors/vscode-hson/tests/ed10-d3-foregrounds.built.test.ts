import assert from "node:assert/strict";
import Module from "node:module";
import { resolve } from "node:path";
import { test } from "node:test";
import { initialAppearance } from "../src/appearance-model.js";
import { buildAppearanceExamples } from "../src/appearance-examples.js";
import { appearanceExampleForegrounds, paletteForegrounds } from "../src/appearance-foreground.js";
import { AppearanceSpanCache, type ConstructSpan } from "../src/appearance-spans.js";
import { constructIds, constructs } from "../src/appearance-constructs.js";
import { type Mode, type Palette, type PaletteState } from "../src/construct-palette.js";
import { load_hson_grammar } from "../src/highlighting.js";
import { HsonBindingCache } from "../src/binding-intelligence.js";
import { SourceRevision } from "../src/source-revision.js";

test("119 Appearance cells reach the editor and inspection in both modes with native coloring enabled and disabled", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const examples = buildAppearanceExamples(grammar);
  const cells = constructIds.flatMap(id => (["base", ...constructs[id].overrides] as const).map(context => ({id, context})));
  assert.equal(cells.length, 119);
  const makeColor = (n: number) => "#" + (0x100000 + n * 301).toString(16).toUpperCase();
  let authoringMode: "data" | undefined;
  let languageId = "hson", legacy = false;
  let text = "", version = 0, mode: Mode = "dark", nesting = true;
  const settingsWrites: unknown[] = [];
  const colors = new Map<string, Range[]>();
  const disposable = () => ({dispose() {}});
  class Range { constructor(readonly start: number, readonly end: number) {} }
  class ThemeColor { constructor(readonly id: string) {} }
  class MarkdownString {
    value = "";
    appendText(text: string) { this.value += text; }
    appendMarkdown(text: string) { this.value += text; }
  }
  class Hover { constructor(readonly contents: MarkdownString, readonly range: Range) {} }
  const document = {get languageId() { return languageId; }, fileName: "/matrix.hson", uri: "untitled:matrix",
    get version() { return version; }, getText: () => text, positionAt: (number: number) => number, offsetAt: (number: number) => number};
  const editor = {document, setDecorations: (type: {key: string}, ranges: Range[]) => colors.set(type.key, ranges)};
  const theme = {kind: 2};
  let hover: {provideHover(document: unknown, position: number, cancellation: unknown): Promise<Hover | undefined>} | undefined;
  const vscode = {window: {activeColorTheme: theme, visibleTextEditors: [editor], onDidChangeVisibleTextEditors: disposable,
    onDidChangeActiveColorTheme: disposable, createTextEditorDecorationType: ({color}: {color: string | ThemeColor}) => {
      const key = typeof color === "string" ? color : color.id;
      return {key, dispose() { colors.delete(key); }};
    }}, workspace: {
    onDidChangeConfiguration: disposable, onDidCloseTextDocument: disposable, onDidChangeTextDocument: disposable,
    getConfiguration: () => ({get: () => nesting, update: (...args: unknown[]) => settingsWrites.push(args)}),
  }, languages: {registerHoverProvider: (_: unknown, provider: typeof hover) => { hover = provider; return disposable(); }},
    ColorThemeKind: {Light: 1, HighContrastLight: 4}, DecorationRangeBehavior: {ClosedClosed: 1}, Range, Hover, MarkdownString, ThemeColor};
  const load = Reflect.get(Module, "_load");
  Reflect.set(Module, "_load", function(this: unknown, name: string, ...args: unknown[]) {
    return name === "vscode" ? vscode : Reflect.apply(load, this, [name, ...args]);
  });
  const {AppearanceRenderer} = await import("../src/appearance-renderer.js").finally(() => Reflect.set(Module, "_load", load));
  const palette: Palette = {id: "matrix", name: "Matrix", constructs: {}};
  const saved: PaletteState = {version: 3, active: palette.id, palettes: [palette]};
  const cache = new AppearanceSpanCache();
  const predecessor = initialAppearance();
  const renderer = new AppearanceRenderer(Promise.resolve(grammar), cache, () => legacy ? predecessor : saved,
    () => authoringMode ? undefined : {example: "Mixed", family: "all", mode, target: "active"}, () => authoringMode ?? "all");
  const inspect = (offset: number) => hover!.provideHover(document, offset, {isCancellationRequested: false});
  const emitted = () => [...colors].flatMap(([key, ranges]) => ranges.map(range => ({key, range})));
  try {
    for (const selectedMode of ["light", "dark"] as const) {
      mode = selectedMode;
      theme.kind = mode === "light" ? 1 : 2;
      for (const [index, {id, context}] of cells.entries()) {
        const sample = examples(id, context);
        assert.ok(sample, id + "/" + context);
        authoringMode = sample.authoringMode;
        text = sample.text;
        version++;
        const original = makeColor(index + (mode === "dark" ? cells.length : 0));
        const replacement = makeColor(index + 2 * cells.length);
        // Distinct neighboring base colors and just the targeted override. A
        // Base sample can therefore exercise the inherited Base recipe.
        palette.constructs = Object.fromEntries(constructIds.map((key, i) =>
          [key, {base: {[mode]: {color: makeColor(400 + i)}}}]));
        const recipe = {color: original};
        palette.constructs[id]![context] = {[mode]: recipe};
        for (const enabled of [false, true]) {
          nesting = enabled;
          recipe.color = original;
          await renderer.refresh();
          const resolve = paletteForegrounds(palette, mode, nesting);
          const example = appearanceExampleForegrounds(sample.spans, resolve, id, context);
          assert.equal(example.note, undefined, id + "/" + context);
          const affected: readonly ConstructSpan[] = sample.spans.filter(span => resolve(span).color === original);
          assert.ok(affected.some(span => span.construct === id && span.foregroundFrom === undefined), id + "/" + context);
          for (const span of affected) {
            const decision = resolve(span);
            assert.deepEqual(decision.resolution.recipes, [{id, context}]);
            const actual = emitted().filter(({range}) => span.range.start < range.end && range.start < span.range.end);
            assert.deepEqual(actual, [{key: original, range: new Range(span.range.start, span.range.end)}], id + "/" + context);
            const info = await inspect(span.range.start);
            assert.deepEqual(info?.range, new Range(span.range.start, span.range.end));
            assert.ok(info?.contents.value.startsWith("**" + constructs[span.construct].label + "**"));
            assert.ok(info?.contents.value.includes(original));
            if (span.foregroundFrom) assert.ok(info?.contents.value.includes("Binding color from " + constructs[id].label));
          }
          const before = emitted().filter(({key}) => key !== original);
          recipe.color = replacement;
          await renderer.refresh();
          assert.deepEqual(emitted().filter(({key}) => key !== replacement), before, id + " isolates its painter");
          assert.equal(emitted().filter(({key}) => key === replacement).length, affected.length);
        }
      }
    }

    authoringMode = undefined;
    // Measure revision work at the actual renderer entrypoint. The weak sets
    // distinguish new evidence from returning already-built objects.
    let layouts = 0, snapshots = 0;
    const seenLayouts = new WeakSet(), seenSnapshots = new WeakSet();
    const structure = SourceRevision.prototype.structure;
    const get = HsonBindingCache.prototype.get;
    SourceRevision.prototype.structure = function(region) {
      const result = structure.call(this, region);
      if (!seenLayouts.has(result)) { seenLayouts.add(result); layouts++; }
      return result;
    };
    HsonBindingCache.prototype.get = function(input) {
      const result = get.call(this, input);
      if (!seenSnapshots.has(result)) { seenSnapshots.add(result); snapshots++; }
      return result;
    };
    try {
      for (const size of [48, 192]) {
        text = "<s ".repeat(size) + '"hello"' + "/>".repeat(size);
        version++;
        layouts = snapshots = 0;
        palette.constructs = {"structure.angle": {document: {dark: {color: {follow: "attribute.qualifier"}}}},
          "attribute.qualifier": {base: {dark: {color: "#C13609"}}}};
        nesting = true;
        await renderer.refresh();
        const first = [layouts, snapshots];
        assert.deepEqual(first, [1, 1]);
        assert.equal(emitted().filter(item => item.key === "#C13609").length, 2 * size);
        const hoverBefore = await inspect(3);
        assert.match(hoverBefore?.contents.value ?? "", /Angle delimiters \(Document\) → Attribute qualifier \(Base\)/);
        assert.match(hoverBefore?.contents.value ?? "", /Structural depth 2/);
        await renderer.refresh();
        assert.deepEqual([layouts, snapshots], first);
        palette.constructs["structure.angle"] = {document: {dark: {color: "theme"}}};
        await renderer.refresh();
        assert.deepEqual([layouts, snapshots], first);
        assert.equal(emitted().filter(item => item.key.startsWith("editorBracketHighlight.foreground")).length, 2 * size);
        assert.match((await inspect(3))?.contents.value ?? "", /HSON nesting color \(editorBracketHighlight.foreground2\)/);
        nesting = false;
        await renderer.refresh();
        assert.equal(emitted().filter(item => item.key.startsWith("editorBracketHighlight")).length, 0);
        assert.match((await inspect(3))?.contents.value ?? "", /VS Code theme/);
        assert.deepEqual([layouts, snapshots], first);
        console.log(JSON.stringify({size, ranges: 2 * size, cold: first, unchanged: [0, 0], paletteOnly: [0, 0]}));
      }
    } finally {
      SourceRevision.prototype.structure = structure;
      HsonBindingCache.prototype.get = get;
    }
    const documentAngles = examples("structure.angle", "document")!;
    palette.constructs = {"structure.angle": {base: {dark: {color: "#123456"}}}};
    const inherited = appearanceExampleForegrounds(documentAngles.spans, paletteForegrounds(palette, "dark", true), "structure.angle", "document");
    assert.equal(inherited.note, "The highlighted construct uses Angle delimiters (Base).");
    assert.ok(inherited.colors.some(part => part.affected && part.color === "#123456"));
    const documentAttachment = examples("structure.attachment", "base")!;
    palette.constructs = {"structure.attachment": {document: {dark: {color: "#456789"}}}};
    const masked = appearanceExampleForegrounds(documentAttachment.spans, paletteForegrounds(palette, "dark", true), "structure.attachment", "base");
    assert.equal(masked.note, "The highlighted construct uses Attachment braces (Document).");
    assert.ok(masked.colors.some(part => part.affected && part.color === "#456789"));

    legacy = true;
    nesting = true;
    for (const host of ["hson", "markdown"]) {
      languageId = host;
      text = host === "hson" ? "<catalog «1,2»>" : "```hson\n<catalog «1,2»>\n```";
      version++;
      await renderer.refresh();
      assert.deepEqual(emitted().find(({range}) => range.start === text.indexOf("«")),
        {key: "editorBracketHighlight.foreground2", range: new Range(text.indexOf("«"), text.indexOf("«") + 1)});
      assert.match((await inspect(text.indexOf("«")))?.contents.value ?? "", /Array delimiters.*HSON nesting color/);
    }
    assert.deepEqual(settingsWrites, []);
  } finally {
    renderer.dispose();
  }
});

test("protected substitutions bound provisional depth without dropping reached grammatical parents", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const cache = new AppearanceSpanCache();
  const prefix = 'import { Hson } from "hson-live"; const x = Hson.part`';
  const hole = '${["<", "«", "}"]}';
  const bodies = [
    '<div hson:part event:go={<hson:event on:formdata str:f=^{formdata:get("em' + hole + 'ail")} ..>} <b/>/>',
    '<div hson:part num:d=?{local:DISTANCE(?{state «x' + hole + '»}) OR 0} <b/>/>',
  ];
  for (const [index, body] of bodies.entries()) {
    const fileName = "/protected.ts";
    const text = prefix + body + "`;";
    const start = text.indexOf(hole);
    const spans = cache.getConstructs(grammar, {fileName, text, languageId: "typescript", uri: "untitled:protected", version: index + 1});
    assert.ok(spans.every(({range}) => range.end <= start || range.start >= start + hole.length));
    const before = spans.filter(span => span.range.end <= start && span.delimiter);
    assert.deepEqual(before.map(span => span.delimiter!.depth), [1, 2, 3, 4, 5]);
    assert.deepEqual(before.map(span => span.construct), index === 0
      ? ["structure.angle", "structure.attachment", "structure.angle", "reference.braces", "structure.application"]
      : ["structure.angle", "reference.braces", "structure.application", "reference.braces", "reference.pathDelimiters"]);
    assert.ok(before.slice(-2).every(span => span.delimiter?.unmatched && span.delimiter.evidence === "expected"));
  }
});


test("an unfinished Event reference ends at its own operand before a framed sibling Action", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const cache = new AppearanceSpanCache();
  for (const [i, operand] of ['"start ^{row"', '^{row'].entries()) {
    const text = '<hson:event on:click :f:str=' + operand + ' :g:str="ready" {local:go()}>';
    const spans = cache.getConstructs(grammar, {fileName: "/event.hson", languageId: "hson", uri: "untitled:event",
      text, version: i + 1, mixedScratchpad: true});
    const at = (needle: string, offset = 0) => spans.find(span => span.range.start === text.indexOf(needle) + offset)?.delimiter;
    assert.equal(at("^{row", 1)?.unmatched, true);
    assert.equal(at("{local")?.depth, 2);
    assert.equal(at("go(", 2)?.depth, 3);
  }
});

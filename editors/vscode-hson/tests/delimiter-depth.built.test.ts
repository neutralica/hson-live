import { test } from "node:test";
import assert from "node:assert/strict";
import { HSON_DEPTH_COLOR_IDS, depthColor, delimiterDepths } from "../src/delimiter-depth.js";
import { StructuralDocumentEvidenceCache, structural_document_evidence, editingLayout, type StructuralDocumentEvidence } from "../src/structural-editing.js";

async function run(): Promise<void> {
  let checks = 0;
  const check = (name: string, body: () => void) => { body(); console.log(`ok ${++checks} - ${name}`); };
  const prefix = 'import { Hson } from "hson-live/hson";\n';
  const template = (body: string) => prefix + 'const value=Hson.canonical`' + body + '`;';
  const pairs = (evidence: StructuralDocumentEvidence) => evidence.languageId === "markdown" ? [] : evidence.regions
    .filter(region => region.parentRegion === undefined)
    .flatMap(region => [...delimiterDepths(editingLayout(evidence.text, region)).values()].sort((a, b) => a.range.start - b.range.start));
  const depths = (text: string, language: "typescript" | "typescriptreact" | "markdown" = "typescript") =>
    pairs(structural_document_evidence(`/workspace/source.${language === "typescriptreact" ? "tsx" : "ts"}`, language, text));
  const shape = (text: string, language: "typescript" | "typescriptreact" = "typescript") => depths(text, language)
    .map(token => [text.slice(token.range.start, token.range.end), token.depth, token.unmatched]);

  check("angles, guillemets, and legacy arrays share explicit source depth", () => {
    assert.deepEqual(shape(template('<\n x «\n <\n y [\n ]\n >\n »\n>')),
      [['<', 1, false], ['«', 2, false], ['<', 3, false], ['[', 4, false],
        [']', 4, false], ['>', 3, false], ['»', 2, false], ['>', 1, false]]);
    assert.deepEqual(shape(template('<a 1 b 2 c <> d «»>')).map(token => token[1]), [1, 2, 2, 2, 2, 1]);
  });
  check("document closers color only their angle, retaining the separate slash", () => {
    const text = template('<main\n <section\n <div\n <p "hello"/>\n />\n />\n/>');
    assert.deepEqual(shape(text).map(token => token[1]), [1, 2, 3, 4, 4, 3, 2, 1]);
    assert.ok(depths(text).every(token => text[token.range.start] !== '/'));
  });
  check("current Schema definition, refinement, array, join and reference pairs have authored depth", () => {
    const text = prefix + "const schema=Hson.schema`<hson:schema:data <def:Id <'id' <number>> def:Strict <ref ^{Id} 'id' <number min=1>> root <join [^{Strict}, ^{Id}]>>>`;";
    assert.deepEqual(shape(text).map(([symbol, depth]) => [symbol, depth]), [
      ["<", 1], ["<", 2], ["<", 3], ["<", 4], [">", 4], [">", 3],
      ["<", 3], ["{", 4], ["}", 4], ["<", 4], [">", 4], [">", 3],
      ["<", 3], ["[", 4], ["{", 5], ["}", 5], ["{", 5], ["}", 5], ["]", 4], [">", 3], [">", 2], [">", 1],
    ]);
    assert.ok(depths(text).every(token => !token.unmatched));
  });
  check("strings, escapes, comments, and quoted names never contribute depth", () => {
    const text = template('<\n\'name < « [ > » ]\' "string < « > »"\n// < « [ > » ]\nreal «"escaped \\\" <", 1»\n>');
    assert.deepEqual(shape(text).map(token => token[0]), ['<', '«', '»', '>']);
    const document = template('<p title="< « > »" "literal"/>');
    assert.deepEqual(shape(document).map(token => token[0]), ['<', '>']);
  });
  check("multiline quote state ignores delimiter-looking body lines for every newline kind", () => {
    for (const eol of ['\n', '\r\n', '\r']) {
      const text = template('<a "' + eol + '<not structure>' + eol + '«still text» // [' + eol + '" b «1»>');
      assert.deepEqual(shape(text).map(token => token[0]), ['<', '«', '»', '>']);
    }
  });
  check("substitution expressions are masked, including quotes and multiline expressions", () => {
    for (const body of ['<a «${["<", "»"]}, <b 1>»>', '<a "before ${"< «"} after" b <c 1>>', '<a ${\n ["<", "«"]\n} b <c 1>>']) {
      assert.deepEqual(shape(template(body)).map(token => token[1]), body.includes('«${') ? [1, 2, 3, 3, 2, 1] : [1, 2, 2, 1]);
    }
  });
  check("binding aliases work in TS and TSX while namespace imports and shadows retain their exclusion", () => {
    const languages: readonly ("typescript" | "typescriptreact")[] = ['typescript', 'typescriptreact'];
    for (const language of languages) {
      const alias = 'import { Hson as Alias } from "hson-live/hson"; const x=Alias.data`<a 1>`;';
      const namespace = 'import * as lib from "hson-live/hson"; const x=lib.Hson.document`<p/>`;';
      assert.equal(depths(alias, language).length, 2);
      assert.deepEqual(depths(namespace, language), []);
      assert.deepEqual(depths('import * as lib from "hson-live/hson"; function f(lib:any){ return lib.Hson.data`<a 1>`; }', language), []);
      assert.deepEqual(depths('import * as lib from "other"; const x=lib.Hson.data`<a 1>`;', language), []);
      assert.deepEqual(depths('import type * as lib from "hson-live/hson"; const x=lib.Hson.data`<a 1>`;', language), []);
      assert.deepEqual(depths('import * as lib from "hson-live/hson"; const x=lib?.Hson.data`<a 1>`;', language), []);
      assert.deepEqual(depths(prefix + 'function f(Hson:any){ return Hson.data`<a 1>`; }', language), []);
      assert.deepEqual(depths('const Hson=String.raw; const x=Hson.data`<a 1>`;', language), []);
    }
  });
  check("separate regions reset both quote state and malformed delimiter stacks", () => {
    const text = prefix + 'const a=Hson.data`<a «`; const b=Hson.data`<b 1>`; const c=Hson.data`"unclosed <`; const d=Hson.data`<d 1>`;';
    assert.deepEqual(shape(text), [['<', 1, true], ['«', 2, true], ['<', 1, false], ['>', 1, false], ['<', 1, false], ['>', 1, false]]);
    assert.deepEqual(shape(template('«]»')).map(token => token[2]), [false, true, false]);
  });
  check("non-template calls, ordinary host text, and native Markdown receive no custom colors", () => {
    assert.deepEqual(depths(prefix + 'const x=["<", "«"]; const y=`<a 1>`; Hson.data.fromSource("<a 1>");'), []);
    assert.deepEqual(depths('```hson\n<a «1»>\n```', 'markdown'), []);
  });
  check("depth results reuse bounded document/version evidence and disappear with the region", () => {
    const documents = new StructuralDocumentEvidenceCache(2);
    const text = template('<a 1>');
    const evidence = documents.get('file:///source.ts', 1, '/workspace/source.ts', 'typescript', text);
    const first = delimiterDepths(editingLayout(text, evidence.regions[0]!));
    const repeated = documents.get('file:///source.ts', 1, '/workspace/source.ts', 'typescript', text);
    assert.equal(delimiterDepths(editingLayout(text, repeated.regions[0]!)), first);
    const next = documents.get('file:///source.ts', 2, '/workspace/source.ts', 'typescript', 'const ordinary=1;');
    assert.deepEqual(pairs(next), []);
  });
  check("nested templates keep independent depth, protected JavaScript and exact CRLF/astral offsets", () => {
    const text = prefix + 'const page=Hson.document`<main ${\r\n fn("😀", Hson.data`<items «1»>`, `<ordinary [0]/>`)\r\n} <span/>/>`;';
    const result = depths(text);
    assert.deepEqual(result.map(item => text.slice(item.range.start, item.range.end)), ['<', '<', '>', '>', '<', '«', '»', '>']);
    const inner = text.indexOf('<items');
    assert.deepEqual(result.filter(item => item.range.start >= inner && item.range.start < inner + '<items «1»>'.length).map(item => item.depth), [1, 2, 2, 1]);
    assert.ok(result.every(item => !item.unmatched));
    const ordinary = text.indexOf('<ordinary');
    assert.ok(result.every(item => item.range.end <= ordinary || item.range.start >= ordinary + '<ordinary [0]/>'.length));
  });
  check("deep regions use an iterative stack with no cross-region depth carry", () => {
    const text = template('«'.repeat(2000) + '»'.repeat(2000)) + 'const other=Hson.data`<>`;';
    const result = depths(text);
    assert.equal(result.length, 4002);
    assert.equal(result[1999].depth, 2000);
    assert.equal(result[2000].depth, 2000);
    assert.equal(result[4000].depth, 1);
    assert.ok(result.every(token => !token.unmatched));
  });
  check("depth delegates to the established three slots and unexpected color", () => {
    const tokens = depths(template('<a «<b [1]>»>'));
    assert.deepEqual(tokens.slice(0, 4).map(depthColor), [...HSON_DEPTH_COLOR_IDS.slice(0, 3), HSON_DEPTH_COLOR_IDS[0]]);
    assert.equal(depthColor(depths(template('<a'))[0]!), HSON_DEPTH_COLOR_IDS[3]);
  });
}
void test("Delimiter depth decorations", run);

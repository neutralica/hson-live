import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { hson_event_host_fixture } from "../../../tests/fixtures/hson-event-host.mjs";

import { runInNewContext } from "node:vm";
import { Hson } from "../../../src/hson-authoring.js";
import { tokenize_authored_document_library } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { parse_hson } from "../../../src/api/transform/parsers/parse-hson.js";
import { parse_authored_document_library } from "../../../src/api/livemap/livemap.document.quad-authoring.js";
import { hsonLiveMap } from "../../../src/api/livemap/livemap.public.js";
import { parse_named_document_event } from "../../../src/internal/authored-events.js";
import { parse_authored_query } from "../../../src/internal/authored-queries.js";
import { read_executable_application } from "../../../src/internal/executable-application.js";
import { compile_hson_schema_declaration } from "../../../src/internal/hson-schema/authored/compile-source.js";
import { formatting_target_is_current } from "../src/formatting-target.js";
import { scratchpadCompletions } from "../src/scratchpad-completion.js";
import {
  StructuralDocumentEvidenceCache,
  structural_array_pair_for_bracket,
  structural_closer_for_less_than,
  structural_document_evidence,
  structural_editing_evidence,
  structural_input_plan,
  structural_generated_pair_at,
  editingLayout,
  editingStructuralLayout,
  structural_formatting_edits,
  structural_newline_plan,
  structural_newline_plan_from_evidence,
  structural_regions,
  structural_region_at_evidence,
  structural_typing_snippet,
} from "../src/structural-editing.js";

const check = (name: string, body: () => void): void => { void test(name, body); };
const prefix = 'import { Hson } from "hson-live/hson";\nconst value = Hson.canonical`';
const template = (body: string): string => prefix + body + "`;";
const closer = (markedBody: string): ">" | "/>" | undefined => {
  const cursor = markedBody.indexOf("|");
  const body = markedBody.replace("|", "");
  const before = template(body);
  const hostOffset = prefix.length + cursor;
  const after = before.slice(0, hostOffset) + "<" + before.slice(hostOffset);
  return structural_closer_for_less_than("/workspace/source.ts", "typescript", after, hostOffset + 1);
};
const applyEdits = (text: string, edits: readonly Readonly<{ start: number; end: number; text: string }>[]): string => {
  let result = text;
  for (const edit of [...edits].reverse()) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  return result;
};
const format = (text: string, insertSpaces = true, tabSize = 2): string => applyEdits(text,
  structural_formatting_edits("/workspace/source.ts", "typescript", text, { insertSpaces, tabSize }));
const arrayPair = (marked: string, language: "typescript" | "markdown" = "typescript"): boolean => {
  const offset = marked.indexOf("|");
  const text = marked.slice(0, offset) + marked.slice(offset + 1);
  return structural_array_pair_for_bracket(language === "markdown" ? "/workspace/readme.md" : "/workspace/source.ts", language, text, offset);
};


const typingSnippet = (marked: string, typed: "=" | "{"): string | undefined => {
  const cursor = marked.indexOf("|");
  const text = marked.slice(0, cursor) + marked.slice(cursor + 1);
  return structural_typing_snippet(structural_document_evidence("/workspace/source.ts", "typescript", text), cursor, typed);
};
const authored = (body: string, kind = "document"): string => prefix.replace("Hson.canonical", `Hson.${kind}`) + body + "`;";

const assertTypingResult = (marked: string, typed: "=" | "{", expected: string): void => {
  const snippet = typingSnippet(marked, typed);
  assert.equal(snippet, expected, marked);
  assert.ok(snippet !== undefined);
  const offset = marked.indexOf('|');
  const text = marked.replace('|', '');
  const insertion = snippet.replace('$0', '');
  const cursor = offset + snippet.indexOf('$0');
  assert.equal(text.slice(0, offset) + insertion + text.slice(offset), marked.replace('|', insertion));
  assert.equal(cursor, offset + (typed === '=' ? 2 : 1));
};

check("maintained reference navigation pairs while Query and Part source are incomplete", () => {
  for (const [kind, body, typed, before, after] of [
    ["query", "|", "<", "<", ">"],
    ["query", "<hson:query <pick\n  |", "<", "<", ">"],
    ["query", "<hson:query ?{deckData |}>", "[", "«", "»"],
    ["query", "<hson:query invalid ?{deckData|", "[", "«", "»"],
    ["document", '<hson:part:p "?{deckData |', "[", "«", "»"],
    ["document", '<hson:part:p title="?{deckData |}"/>', "[", "«", "»"],
    ["document", '<hson:part:svg <circle cx=?{deckData |}/>', "[", "«", "»"],
    ["part", '<hson:part:div #meter .panel --distance=?{track |}/>', "[", "«", "»"],
    ["part", '<hson:part:div .panel --distance="calc(?{track |})"/>', "[", "«", "»"],
    ["document", '<svg <circle cx=?{deckData |}/>', "[", undefined, undefined],
    ["document", '<hson-part lib:at=parts/x :slide:data=?{deckData|/>', "[", "«", "»"],
    ["document", '<//tag\nhson:part:p data:slide=//input\n?{deckData |', "[", "«", "»"],
    ["document", '<hson:part:p <hson-part :value:num="?{deckData |}"/>/>', "[", "[", ""],
    ["document", '<p "literal ?{deckData |}"/>', "[", "[", ""],
    ["document", '<hson:part:p "literal \\u003f{deckData |}"/>', "[", "[", ""],
    ["document", '<hson:part:p "^{deckData|}"/>', "[", "[", ""],
  ] as const) {
    const marked = authored(body, kind);
    const offset = marked.indexOf("|");
    const text = marked.replace("|", "");
    const evidence = structural_editing_evidence("/workspace/source.ts", "typescript", text);
    const plan = structural_input_plan(evidence, offset, typed, { insertSpaces: true, tabSize: 2 });
    assert.deepEqual([plan?.beforeCursor, plan?.afterCursor], [before, after], body);
  }
});

check("mixed Scratchpad editing recovers local Document, Part and Query paths", () => {
  const indentation = { insertSpaces: true, tabSize: 2 };
  const input = (marked: string) => {
    const at = marked.indexOf("|");
    const text = marked.replace("|", "");
    const evidence = structural_editing_evidence("scratchpad.hson", "hson", text, "mixed");
    return { evidence, at, plan: (typed: string) => structural_input_plan(evidence, at, typed, indentation) };
  };
  for (const body of [
    '<bad [>\n<hson:query ?{store |}>',
    '<unfinished [\n<hson:query ?{store|',
    '<hson:query\n\n<pick ?{store|',
    '<broken [\n\n<hson:part:article "?{store |}"/>',
    '<main <invalid broken=> <hson-part lib:at=parts/x :row:data=?{store|}/>/ >',
    '<hson:part:article title="?{store|}" broken= />',
    '<hson:part:article "?{store |',
  ]) {
    const { plan } = input(body);
    assert.deepEqual(plan("[")?.generated, { opener: "«", closer: "»" }, body);
    const paired = input(body.replace("|", "«|»"));
    assert.equal(structural_generated_pair_at(paired.evidence, paired.at, { opener: "«", closer: "»" }), true, body);
    assert.equal(paired.plan("]")?.end, paired.at + 1, body);
  }
  for (const [body, before, after] of [
    ['<article "literal ?{store |}"/>', "[", ""],
    ['<hson:part:article "literal \\u003f{store |}"/>', "[", ""],
    ['<hson:part:article <script "?{store |}"/>/>', "[", ""],
    ['<hson:query "?{store |}">', "[", ""],
    ['<bad [\n"<hson:query ?{store|}>"', "[", ""],
    ['<hson:query // ?{store|\n>', "[", ""],
    ['[1 |]', undefined, undefined],
    ['<entry | >', "«", "»"],
  ] as const) {
    const plan = input(body).plan("[");
    assert.deepEqual([plan?.beforeCursor, plan?.afterCursor], [before, after], body);
  }
  const reused = input('<bad [>\n<hson:query ?{store |»}>');
  assert.deepEqual(reused.plan("[")?.generated, { opener: "«", closer: "" });
  const complete = input('<bad [>\n<hson:query ?{store«title|»}>');
  assert.equal(complete.plan("]")?.end, complete.at + 1);
  assert.equal(input('<bad [>\n<hson:query ?|>').plan("{")?.afterCursor, "}");
  const header = input('<bad [>\n<hson:query <pi|>>');
  assert.deepEqual(scratchpadCompletions(header.evidence.text, header.at).map(item => item.candidate.label), ["pick"]);
  const attribute = input('<bad [>\n<section title|/>');
  assert.equal(structural_typing_snippet(attribute.evidence, attribute.at, "="), '="$0"');
  const placeholder = input('<bad [>\n<hson:part:section "%|"/>');
  assert.equal(structural_typing_snippet(placeholder.evidence, placeholder.at, "{"), "{$0}");
});

check("mixed Scratchpad formatting qualifies each region and skips uncertain source", () => {
  const first = '<entry  ["one"] >';
  const broken = '<bad [>\n';
  const document = '<p    title="literal [text]"   "ok"/>';
  const query = '<hson:query ?{store«key»}>';
  const incomplete = '<unfinished  "quoted [';
  const source = [first, broken, document, query, incomplete].join("\n");
  const formatted = applyEdits(source, structural_formatting_edits("/scratch.hson", "hson", source,
    {insertSpaces: true, tabSize: 2}, undefined, "mixed"));
  assert.match(formatted, /^<entry «"one"»>/);
  assert.ok(formatted.includes('<p title="literal [text]" "ok"/>'));
  assert.ok(formatted.includes(broken + "\n") && formatted.includes(query) && formatted.endsWith(incomplete));
});
check("formatting preserves the exact LF/CRLF interpolation before a data closer", () => {
  for (const eol of ['\n', '\r\n']) {
    const host = 'import { Hson } from "hson-live/hson";' + eol + 'const value = Hson.data`';
    const hole = '${' + eol + '  1' + eol + '}';
    const input = host + '<value' + eol + hole + ' >`;';
    const expected = host + '<' + eol + '  value' + eol + '  ' + hole + eol + '>`;';
    const edits = structural_formatting_edits('/workspace/source.ts', 'typescript', input, { insertSpaces: true, tabSize: 2 });
    assert.equal(applyEdits(input, edits), expected, JSON.stringify(eol));
    assert.equal(format(expected), expected, 'safe formatting is idempotent');
    const region = structural_regions('/workspace/source.ts', 'typescript', input)[0]!;
    for (const edit of edits) for (const range of region.protectedRanges) {
      assert.ok(edit.start === edit.end ? edit.start <= range.start || edit.start >= range.end : edit.end <= range.start || edit.start >= range.end,
        `protected expression intersected by ${JSON.stringify(edit)}`);
    }
    assert.equal(applyEdits(input, edits).slice(expected.indexOf('${'), expected.indexOf('${') + hole.length), hole);
    const ranged = structural_formatting_edits('/workspace/source.ts', 'typescript', input, { insertSpaces: true, tabSize: 2 }, region.bodyRange);
    assert.equal(applyEdits(input, ranged), expected, 'Format Selection shares the protected edit invariant');
  }
});

check("formatting distinguishes real whitespace from multiple opaque JavaScript substitutions", () => {
  for (const eol of ['\n', '\r\n']) {
    const first = '${' + eol + '  (() => ({ label: "😀", nested: { list: [1, { ok: true }] } }))()' + eol + '}';
    const second = '${' + eol + '  fn({ value: { another: "🚀" } })' + eol + '}';
    const input = authored('<main   ' + first + '   <span   title="ok"/>   ' + second + '   />');
    const expected = input.replace('<main   ', '<main ').replace('<span   title=', '<span title=').replace('/>   ' + second, '/> ' + second);
    const edits = structural_formatting_edits('/workspace/source.ts', 'typescript', input, { insertSpaces: true, tabSize: 2 });
    const result = applyEdits(input, edits);
    assert.equal(result, expected);
    for (const hole of [first, second]) assert.equal(result.slice(result.indexOf(hole), result.indexOf(hole) + hole.length), hole);
    for (const range of structural_regions('/workspace/source.ts', 'typescript', input)[0]!.protectedRanges) {
      assert.ok(edits.every(edit => edit.start === edit.end ? edit.start <= range.start || edit.start >= range.end : edit.end <= range.start || edit.start >= range.end));
      // A selection containing only a protected expression must not acquire edits.
      assert.deepEqual(structural_formatting_edits('/workspace/source.ts', 'typescript', input, { insertSpaces: true, tabSize: 2 }, { start: range.start + 1, end: range.end - 1 }), []);
    }
  }
});

check("multiline substitutions retain later attribute and Part positions in UTF-16 for LF and CRLF", () => {
  for (const eol of ['\n', '\r\n']) {
    const hole = '${' + eol + '  fragment("😀", {' + eol + '    value: 1' + eol + '  })' + eol + '}';
    for (const [body, typed, snippet] of [
      ['<main ' + hole + ' <span title|/>/>', '=', '="$0"'],
      ['<main ' + hole + ' "Hello %|"/>', '{', '{$0}'],
      ['<main ' + hole + ' <span title="%|"/>/>', '{', '{$0}'],
      ['<main ' + hole + '<span data-title|/>/>', '=', '="$0"'],
      ['<main ' + hole + '"%|"/>', '{', '{$0}'],
      ['<span title="' + hole + '" data-title|/>', '=', '="$0"'],
      ['<span title="' + hole + '" data-next="%|"/>', '{', '{$0}'],
      ['<main $|' + hole + '/>', '{', '{$0}'],
      ['<main ' + hole + '$|/>', '{', '{$0}'],
    ] satisfies readonly (readonly [string, "=" | "{", string])[]) {
      const exact = '// 🚀' + eol + authored(body).replace(';\nconst', ';' + eol + 'const');
      assertTypingResult(exact, typed, snippet);
      const result = exact.replace('|', snippet.replace('$0', ''));
      assert.ok(result.includes(hole));
      assert.equal(result.slice(0, exact.indexOf('|')), exact.slice(0, exact.indexOf('|')));
      assert.equal(result.slice(exact.indexOf('|') + snippet.replace('$0', '').length), exact.slice(exact.indexOf('|') + 1));
    }
  }
});

check("multiline protection keeps JavaScript and malformed substitutions outside every gesture", () => {
  for (const body of ['<main ${\n fn("😀 title|")\n}/>', '<main ${\n ({ key: 1| })\n}/>',
    '<main ${\n fragment(\n} <span title|/>/>', '<main ${\n fragment\n <span title|/>/>',
    '<main @:same @:again ${\n fragment\n} <span title|/>/>']) {
    for (const typed of ['=', '{'] satisfies readonly ('=' | '{')[]) assert.equal(typingSnippet(authored(body), typed), undefined, body);
  }
  const hole = '${\r\n fragment("😀")\r\n}';
  const input = authored('\r\n<main   @:root\r\n' + hole + '\r\n<span   title="hello"/>\r\n/>\r\n');
  const evidence = structural_document_evidence('/workspace/source.ts', 'typescript', input);
  const protectedRange = evidence.regions[0]!.protectedRanges[0]!;
  const edits = structural_formatting_edits('/workspace/source.ts', 'typescript', input, { insertSpaces: true, tabSize: 2 });
  assert.ok(edits.length > 0);
  assert.ok(edits.every(edit => edit.end <= protectedRange.start || edit.start >= protectedRange.end));
  assert.ok(applyEdits(input, edits).includes(hole));
});

const nestedAuthoring = (inner: string, depth = 1): string => {
  let expression = inner;
  for (let level = 0; level < depth; level++) expression = 'Hson.document`<main ${' + expression + '}/>`';
  return 'import { Hson } from "hson-live/hson";\n// 😀\nconst page = ' + expression + ';';
};
check("innermost recognized templates retain all conveniences through multiple protected ancestors", () => {
  for (const depth of [1, 2, 3]) {
    for (const [inner, typed, expected] of [
      ['Hson.document`<span title|/>`', '=', '="$0"'],
      ['Hson.document`<span $|/>`', '{', '{$0}'],
      ['Hson.document`<span "%|"/>`', '{', '{$0}'],
      ['Hson.document`<span title="%|"/>`', '{', '{$0}'],
      ['Hson.document`<main ${fragment} <span title|/>/>`', '=', '="$0"'],
      ['Hson.document`<main ${\n fragment("😀")\n} <span title="%|"/>/>`', '{', '{$0}'],
      ['Hson.data`$|`', '{', '{$0}'],
      ['Hson.data`<value $|>`', '{', '{$0}'],
    ] satisfies readonly (readonly [string, "=" | "{", string])[]) {
      const marked = nestedAuthoring(inner, depth);
      assertTypingResult(marked, typed, expected);
      const text = marked.replace('|', '');
      const region = structural_region_at_evidence(structural_document_evidence('/workspace/source.ts', 'typescript', text), marked.indexOf('|'));
      assert.equal(text.slice(region!.bodyRange.start, region!.bodyRange.end), inner.slice(inner.indexOf('`') + 1, -1).replace('|', ''));
    }
  }
});
check("inner modes, unrelated nested templates, escapes and protected expressions remain authoritative", () => {
  for (const inner of ['Hson.data`<span title|/>`', 'Hson.schema`$|`', 'Hson.schema`<value "%|">`',
    'Hson.data`"%|"`', '`<span title|/>`', 'String.raw`<span "%|"/>`',
    'Hson.document`<span \\$|/>`', 'Hson.document`<span "\\%|"/>`',
    'Hson.document`<span ${fn("$|")}/>`', 'Hson.document`<span // %|\n/>`']) {
    for (const typed of ['=', '{'] satisfies readonly ('=' | '{')[]) assert.equal(typingSnippet(nestedAuthoring(inner, 2), typed), undefined, inner);
  }
  const marked = nestedAuthoring('Hson.document`<span title|/>`');
  const text = marked.replace('|', '');
  const evidence = structural_document_evidence('/workspace/source.ts', 'typescript', text);
  const inner = structural_region_at_evidence(evidence, marked.indexOf('|'))!;
  assert.equal(structural_region_at_evidence(evidence, inner.bodyRange.start), inner);
  assert.equal(structural_region_at_evidence(evidence, inner.bodyRange.end), inner);
  assert.equal(structural_region_at_evidence(evidence, inner.bodyRange.start - 1), undefined);
  assert.equal(structural_region_at_evidence(evidence, inner.bodyRange.end + 1), undefined);
  for (const offset of [-1, text.length + 1, NaN]) assert.equal(structural_region_at_evidence(evidence, offset), undefined);
  const sibling = nestedAuthoring('[Hson.data`1`, Hson.document`<span title|/>`, Hson.data`2`]');
  assertTypingResult(sibling, '=', '="$0"');
});

check("shared nested lookup also preserves closer, Enter, array and formatting consumers", () => {
  const marked = nestedAuthoring('Hson.document`<main @:inner |/>`', 2);
  const offset = marked.indexOf('|');
  const text = marked.replace('|', '');
  assert.equal(structural_closer_for_less_than('/workspace/source.ts', 'typescript', text.slice(0, offset) + '<' + text.slice(offset), offset + 1), '/>');
  assert.deepEqual(structural_newline_plan('/workspace/source.ts', 'typescript', text, offset, { insertSpaces: true, tabSize: 2 }, '\n'), { beforeCursor: '\n  ', afterCursor: '\n' });
  const data = nestedAuthoring('Hson.data`<values |>`', 2);
  assert.equal(arrayPair(data), true);
  const input = nestedAuthoring('Hson.document`<span   title="😀"/>`', 2);
  assert.equal(format(input), input.replace('<span   title=', '<span title='));
});

check("attribute assignment snippets use authored checkpoints and preserve exact source/cursor", () => {
  for (const body of ['<span title|/>', '<span data-title|/>', '<span title| />', '<span title |/>',
    '<span title| disabled/>', '<span id="one" title|/>', '<main @:main <span @:label title|/>/>',
    '<span at|/>', '<span title|>']) {
    const marked = authored(body);
    const snippet = typingSnippet(marked, "=");
    // A mismatched structural closer is rejected by the production parser.
    if (body.endsWith('|>')) { assert.equal(snippet, undefined); continue; }
    assert.equal(snippet, '="$0"', body);
    const cursor = marked.indexOf('|');
    const result = marked.replace('|', snippet!.replace('$0', '|'));
    assert.equal(result, marked.replace('|', '="|"'));
    assert.equal(result.indexOf('|'), cursor + 2);
  }
});
check("Part scalar assignments start with a bare literal snippet", () => {
  assert.equal(typingSnippet(authored('<hson-part lib:at=parts/card :count:num|/>'), "="), '=${1:0}');
  assert.equal(typingSnippet(authored('<hson-part lib:at=parts/card :ready:bool|/>'), "="), '=${1:false}');
  assert.equal(typingSnippet(authored('<hson-part lib:at=parts/card :label:str|/>'), "="), '="$0"');
});
check("attribute assignment leaves existing values, syntax, protected source and other modes alone", () => {
  for (const body of ['<hson-part @:part lib| lib:at=card/>', '<hson-part lib=parts lib:at|/>', '<hson-part lib:at|', '<span title|="old"/>', '<span title| = "old"/>', '<span title=|"old"/>',
    '<span title|"text"/>', '<span title| "text"/>', '<span title| 42/>', '<span title|\n = "old"/>', '<span ti|tle/>',
    '<span "ti|tle"/>', '<span title="ti|tle"/>', '<span // title|\n/>', '<span ${fn("title|")} />',
    '<span "content" title|/>', '<span @:same @:again title|/>', '<span title|', '<span bad="\\q" title|/>']) {
    assert.equal(typingSnippet(authored(body), '='), undefined, body);
  }
  for (const kind of ['data', 'schema', 'canonical']) assert.equal(typingSnippet(authored('<span title|/>', kind), '='), undefined);
  for (const marked of ['let title|;', 'const x = `<span title|/>`;', 'const Hson = String.raw; const x = Hson.document`<span title|/>`;']) {
    assert.equal(typingSnippet(marked, '='), undefined, marked);
  }
  assert.equal(typingSnippet(authored('<span title|/>').slice(0, -2), '='), undefined, 'unterminated host template');
});
check("JavaScript interpolation pairs only scanner-proven content and quoted values", () => {
  for (const [body, kind] of [
    ['<span $|/>', 'document'], ['<span @:label $|/>', 'document'], ['<span title="$|"/>', 'document'],
    ['<span "$|"/>', 'document'], ['<span ${first} $|/>', 'document'], ['<span $|${last}/>', 'document'],
    ['<span "before $|"/>', 'document'], ['<span title="$|after"/>', 'document'],
    ['$|', 'data'], ['<value $|', 'data'], ['<value $|>', 'data'], ['«$|»', 'data'], ['"$|"', 'data'], ['$|', 'canonical'],
  ]) assert.equal(typingSnippet(authored(body!, kind), '{'), '{$0}', `${kind}: ${body}`);
  for (const [body, kind] of [['<span $|}/>', 'document'], ['$|}', 'data'], ['"$|}"', 'data'], ['<span $|name}/>', 'document'], ['<span $|fn({ value: 1 })}/>', 'document'], ['"$|name}"', 'data']]) {
    assert.equal(typingSnippet(authored(body!, kind), '{'), '{$0', `existing closer ${body}`);
  }
});
check("partial quoted gestures preserve surrounding source, quotes, closers and cursor positions", () => {
  for (const [body, kind, typed, inserted, delta] of [
    ['<span title="${first} partial" next|/>', 'document', '=', '=""', 2],
    ['<span "before $|"/>', 'document', '{', '{}', 1],
    ['<span title="$|after"/>', 'document', '{', '{}', 1],
    ['<span title="pre${first}$|suffix" next="fixed"/>', 'document', '{', '{}', 1],
    ['<label "pre$|suffix">', 'data', '{', '{}', 1],
    ['"pre$|suffix"', 'canonical', '{', '{}', 1],
    ['<span title="pre$|}suffix"/>', 'document', '{', '{', 1],
    ['<span title="pre$|name}suffix"/>', 'document', '{', '{', 1],
    ['<span "${first} %|"/>', 'document', '{', '{}', 1],
  ] satisfies readonly (readonly [string, string, "=" | "{", string, number])[]) {
    const marked = authored(body, kind), cursor = marked.indexOf('|'), before = marked.replace('|', '');
    const snippet = typingSnippet(marked, typed);
    assert.equal(snippet, inserted.slice(0, delta) + '$0' + inserted.slice(delta));
    assert.ok(snippet !== undefined);
    const after = before.slice(0, cursor) + snippet.replace('$0', '') + before.slice(cursor);
    assert.equal(after, authored(body.replace('|', inserted), kind));
    assert.equal(cursor + snippet.indexOf('$0'), cursor + delta);
    assert.equal(after.slice(0, cursor), before.slice(0, cursor));
    assert.equal(after.slice(cursor + inserted.length), before.slice(cursor));
    assert.equal((after.match(/"/g) ?? []).length, (before.match(/"/g) ?? []).length + (typed === '=' ? 2 : 0));
    if (typed === '{') assert.ok(after.endsWith(before.slice(before.lastIndexOf('"'))), 'authored closing quote and structural suffix survive');
    const complete = after.replace('${}', '${0}');
    const regions = structural_regions('/workspace/source.ts', 'typescript', complete);
    assert.equal(regions.length, 1);
    if (before.includes('${first}')) assert.ok(complete.includes('${first}'));
  }
});
check("interpolation pairing rejects names, comments, escapes, schema and JavaScript", () => {
  for (const [body, kind] of [
    ['<sp$|an/>', 'document'], ['<span ti$|tle/>', 'document'], ['<span title=$|/>', 'document'],
    ['<span // $|\n/>', 'document'], ['<span ${fn("$|")}/>', 'document'],
    ['<span \\$|/>', 'document'], ['<value \\$|>', 'data'], ['<value "\\$|">', 'data'],
    ['$|', 'schema'], ['<value $|>', 'schema'], ['<value +1 next $|>', 'data'],
  ]) assert.equal(typingSnippet(authored(body!, kind), '{'), undefined, `${kind}: ${body}`);
  for (const marked of ['const x = `$|`;', 'const x = $|;', '// $|', 'const x = `%|`;', 'const x = "%|";']) {
    assert.equal(typingSnippet(marked, '{'), undefined, marked);
  }
});
check("Part placeholders pair in quoted document text and ordinary attribute values", () => {
  for (const body of ['<span "%|"/>', '<span "Hello %|!"/>', '<span title="%|"/>', '<span title=%|/>', '<script src="%|"/>', '<style media="%|"/>',
    '<span @:label title="prefix %| suffix"/>', '<main <span "%{first}%|"/>/>',
    '<span ${fragment} "%|"/>', '<span "%|%{last}"/>', '<span "%{first}%|%{last}"/>', '<span title="%|}"/>', '<span "%|name}"/>']) {
    assert.equal(typingSnippet(authored(body), '{'), body.includes('%|}') || body.includes('%|name}') ? '{$0' : '{$0}', body);
  }
});
check("Part placeholder typing reuses decoded selector closers and preserves incomplete suffixes", () => {
  for (const reference of ['slide.title', 'slide.items.0.label', 'slide."odd.key"', 'slide."brace}key"',
    String.raw`slide."quote\"key"`, String.raw`slide."slash\\key"`]) {
    const value = JSON.stringify('%|' + reference + '}');
    for (const body of ['<span ' + value + '/>', '<span title=' + value + '/>']) {
      assertTypingResult(authored(body), '{', '{$0');
    }
  }
  assertTypingResult(authored('<span "%{first} %|slide.items.0.label} %{last}"/>'), '{', '{$0');
  assertTypingResult(authored('<span title=%|slide.title}/>'), '{', '{$0');
  assertTypingResult(authored('<span title=%|slide.items.0.label}/>'), '{', '{$0');
  for (const suffix of ['slide.title', 'slide.items.0.', 'slide.0', 'slide.-1}']) {
    assertTypingResult(authored('<span ' + JSON.stringify('%|' + suffix) + '/>'), '{', '{$0}');
  }
  for (const body of ['<span "%{slide.%|title}"/>', '<span "%{slide.items.%|0}"/>']) {
    assert.equal(typingSnippet(authored(body), '{'), undefined, body);
  }
});
check("bare Part reference witnesses preserve source and validate the whole document", () => {
  for (const sigil of ['%', '^']) {
    for (const [suffix, snippet] of [['/>', '{$0}'], ['}/>', '{$0'], ['name}/>', '{$0'],
      ['model.items.0.label}/>', '{$0'], ['model."brace}key"}/>', '{$0']] as const) {
      assertTypingResult(authored('<span title=' + sigil + '|' + suffix), '{', snippet);
    }
    for (const body of ['<span title=prefix-' + sigil + '|/>', '<span title=' + sigil + '|suffix/>',
      '<span title=' + sigil + '|}suffix/>', '<span title=' + sigil + '|}'+ sigil + '{other}/>',
      '<span title=' + sigil + '|model[-1]}/>', '<span title=' + sigil + '{na|}/>',
      '<span onClick=' + sigil + '|/>', '<style <span title=' + sigil + '|/>/>']) {
      assert.equal(typingSnippet(authored(body), '{'), undefined, body);
    }
    for (const body of ['<script src=' + sigil + '|/>', '<style media=' + sigil + '|/>',
      '<main ${before} <span title=' + sigil + '|/> ${after}/>',
      '<main data:d="%{payload}" <span title=' + sigil + '|/>/>',
      '<hson-part lib=parts lib:at=card :title:str=' + sigil + '|/>',
      '<main @:card <span title=' + sigil + '|/>/>',
      '<main "😀"\r\n <span title=' + sigil + '|/> <i/>/>']) {
      assertTypingResult(authored(body), '{', '{$0}');
    }
    assert.throws(() => tokenize_authored_document_library('<span title=' + sigil + '{}/>'));
    assert.doesNotThrow(() => tokenize_authored_document_library('<span title=' + sigil + '{name}/>'));
  }
});
check("bare references fall back when attribute lowering rejects incomplete values", () => {
  for (const sigil of ['%', '^']) {
    for (const name of ['style', 'hson:part']) {
      const source = authored('<span ' + name + '=' + sigil + '|/>');
      assert.doesNotThrow(() => assert.equal(typingSnippet(source, '{'), undefined));
      assert.throws(() => tokenize_authored_document_library('<span ' + name + '=' + sigil + '{/>'));
    }
    for (const name of ['title', 'data-title']) {
      assertTypingResult(authored('<span ' + name + '=' + sigil + '|/>'), '{', '{$0}');
    }
  }
});
check("Part placeholders exclude unsupported Part payloads and other template modes", () => {
  for (const body of ['<span %|/>', '<sp%|an/>', '<span style="color:%|"/>', '<span onClick="%|"/>',
    '<script "%|"/>', '<style <span "%|"/>/>', '<span ${fn("%|")}/>', '<span // %|\n/>',
    '<span "\\%|"/>', '<span "%|', '<span @:one @:two "%|"/>', '<span "%{par%|}"/>', '<span title="%{open %|"/>', '<main @:same <span @:same "%|"/>/>']) {
    assert.equal(typingSnippet(authored(body), '{'), undefined, body);
  }
  for (const kind of ['data', 'schema', 'canonical']) assert.equal(typingSnippet(authored('"%|"', kind), '{'), undefined, kind);
});

check("authored QUADs preserve closer and Enter plans, including nested declarations and slots", () => {
  const hostPrefix = prefix.replace("Hson.canonical", "Hson.document");
  for (const body of ['<main |/>', '<main @:main |/>', '<main <p @:label/> |/>', '<main @:main ${fragment} |/>']) {
    const offset = hostPrefix.length + body.indexOf("|");
    const text = hostPrefix + body.replace("|", "") + "`;";
    assert.deepEqual(structural_newline_plan('/workspace/source.ts', 'typescript', text, offset, { insertSpaces: true, tabSize: 2 }, '\n'),
      { beforeCursor: '\n  ', afterCursor: '\n' }, body);
    assert.equal(structural_closer_for_less_than('/workspace/source.ts', 'typescript', text.slice(0, offset) + '<' + text.slice(offset), offset + 1), '/>', body);
  }
});

check("authored gestures protect quotes, multiline content, comments, JavaScript, and canonical boundaries", () => {
  const hostPrefix = prefix.replace("Hson.canonical", "Hson.document");
  for (const body of ['<main @:main "te|xt"/>', '<main @:main "first\nse|cond"/>', '<main @:main // co|mment\n/>', '<main @:main ${fn("te|xt")} />']) {
    const offset = hostPrefix.length + body.indexOf('|');
    const text = hostPrefix + body.replace('|', '') + '`;';
    assert.equal(structural_newline_plan('/workspace/source.ts', 'typescript', text, offset, { insertSpaces: true, tabSize: 2 }, '\n'), undefined, body);
    assert.equal(structural_closer_for_less_than('/workspace/source.ts', 'typescript', text.slice(0, offset) + '<' + text.slice(offset), offset + 1), undefined, body);
    assert.equal(structural_array_pair_for_bracket('/workspace/source.ts', 'typescript', text, offset), false, body);
  }
  assert.equal(closer('<main @:main |/>'), "/>");
  const markdown = '```hson\n<main @:main />\n```';
  assert.deepEqual(structural_newline_plan('/workspace/source.md', 'markdown', markdown, markdown.indexOf('/>'), { insertSpaces: true, tabSize: 2 }, '\n'),
    { beforeCursor: '\n  ', afterCursor: '\n' });
});

check("authored document formatting preserves nested QUADs, connector admission, and exact text", () => {
  const bodies = [
    '\n<nav   @:navigation\n<a   @:next href="/next" "  Next  "/>\n<a @:previous href="/previous" "Previous"/>\n/>\n',
    '\n<html\n<head/>\n<body\n<main\n<hson-part   @:content lib=parts lib:at=content/>\n/>\n/>\n/>\n',
    '\n<main @:main\n<p @:text "first\n  second\nthird"/>\n// comment @:untouched\n/>\n',
  ];
  for (const body of bodies) {
    const hostPrefix = prefix.replace("Hson.canonical", "Hson.document");
    const input = hostPrefix + body + "`;";
    const result = format(input);
    assert.notEqual(result, input, "valid authored source must actually format");
    assert.equal(format(result), result, "formatting must be idempotent");
    const formattedBody = result.slice(hostPrefix.length, -2);
    assert.deepEqual(parse_authored_document_library(formattedBody), parse_authored_document_library(body));
    const map = hsonLiveMap.create({
      parts: { parts: { content: { document: '<hson:part:article "Body"/>' } } },
      page: { document: formattedBody },
    });
    const page = map.doc.must("page");
    if (page.mode !== "document") throw new Error("Expected document Library");
    for (const declaration of parse_authored_document_library(body).declarations) assert.ok(page.q(declaration.name));
    assert.doesNotMatch(JSON.stringify(page.at([]).snap()), /\$_meta|@:|hson-part/);
  }
  const result = format(prefix.replace("Hson.canonical", "Hson.document") + bodies[0] + "`;");
  assert.ok(result.includes('\n  <a @:next href="/next" "  Next  "/>'));
});

check("explicit standalone Document formatting preserves QUAD meaning and canonical rejection", () => {
  const source = '// authored source\n<main   @:title\n<p   @:body "  exact content  "/>\n/>\n';
  const options = {insertSpaces:true,tabSize:2};
  const edits = structural_formatting_edits('/workspace/page.hson','hson',source,options,undefined,'document');
  assert.ok(edits.length);
  const formatted = applyEdits(source,edits);
  assert.deepEqual(parse_authored_document_library(formatted),parse_authored_document_library(source));
  assert.deepEqual(structural_formatting_edits('/workspace/page.hson','hson',formatted,options,undefined,'document'),[]);
  for (const mode of ['canonical','data',undefined] as const) {
    assert.deepEqual(structural_formatting_edits('/workspace/page.hson','hson',source,options,undefined,mode),[]);
  }
  for (const source of ['<main @:bad-name  />','<main @000000001  />','<main @:same <p @:same/>  />','<main @:title']) {
    assert.deepEqual(structural_formatting_edits('/workspace/page.hson','hson',source,options,undefined,'document'),[]);
  }
});

check("authored formatting protects interpolation expressions and keeps declaration meaning", () => {
  const body = '\n<main   @:main\n${fragment}\n<p   @:label "${text}"/>\n${optional}\n/>\n';
  const input = prefix.replace("Hson.canonical", "Hson.document") + body + "`;";
  const result = format(input);
  assert.notEqual(result, input);
  assert.equal(format(result), result);
  for (const expression of ['${fragment}', '${text}', '${optional}']) assert.ok(result.includes(expression));
  assert.ok(result.includes('\n  <p @:label "${text}"/>'));
  assert.deepEqual(result.match(/@:[A-Za-z]+/g), input.match(/@:[A-Za-z]+/g));
});

check("formatting rejects malformed declarations and retains canonical context boundaries", () => {
  for (const body of ['<main @:bad-name  />', '<main @:same @:again  />', '<main @000000001  />', '<main @:same <p @:same/>  />']) {
    const text = prefix.replace("Hson.canonical", "Hson.document") + body + "`;";
    assert.deepEqual(structural_formatting_edits('/workspace/source.ts', 'typescript', text, { insertSpaces: true, tabSize: 2 }), []);
  }
  assert.equal(format(template('<main   @:main/>')), template('<main   @:main/>'));
});

check("a bracket gesture creates a canonical pair at locally recognizable array positions", () => {
  assert.equal(arrayPair(template("|")), true);
  assert.equal(arrayPair(template("«|»")), true);
  assert.equal(arrayPair(template("<items | >")), true);
  assert.equal(arrayPair(template("\n<\n  items |\n>\n")), true);
  assert.equal(arrayPair('import { Hson as Alias } from "hson-live/hson"; const value = Alias.canonical`|`;'), true);
  assert.equal(arrayPair("Prose [link]\n```hson\n|\n```", "markdown"), true);
});
check("a bracket gesture defers to ordinary typing in strings, substitutions, and non-Hson text", () => {
  assert.equal(arrayPair(template('"|"')), false);
  assert.equal(arrayPair(template('"abc|')), false);
  assert.equal(arrayPair(template('"a\\"b|"')), false);
  assert.equal(arrayPair('import { Hson } from "hson-live/hson"; const value = Hson.canonical`<data ${[|1,2]}>`;'), false);
  assert.equal(arrayPair('const values = |;'), false);
  assert.equal(arrayPair('const value = `|`;'), false);
  assert.equal(arrayPair('const Hson = String.raw; const value = Hson.canonical`|`;'), false);
  assert.equal(arrayPair("Prose |\n```hson\n«1,2»\n```", "markdown"), false);
  assert.equal(arrayPair(template("<tag |/>")), false);
});

check("binding-recognized document context selects the element closer", () => assert.equal(closer("<main |/>"), "/>"));
check("all four semantic member tags share structural regions and formatting", () => {
  const text = 'import { Hson } from "hson-live";\n'
    + 'const a=Hson.canonical`<a  1>`;\n'
    + 'const b=Hson.data`<b  2>`;\n'
    + 'const c=Hson.document`<main/>`;\n'
    + 'const d=Hson.schema`<hson:schema:data <root <\'count\' <number>>>>`;\n';
  assert.equal(structural_regions("/workspace/source.ts", "typescript", text).length, 4);
  const formatted = format(text);
  assert.ok(formatted.includes('Hson.canonical`<a 1>`'));
  assert.ok(formatted.includes('Hson.data`<b 2>`'));
  const contextInvalid = 'import { Hson } from "hson-live"; Hson.data`<main  <p "x"/>/>`; Hson.document`<foo  1>`;';
  const stillFormatted = format(contextInvalid);
  assert.ok(stillFormatted.includes('Hson.data`<main <p "x"/>/>`'));
  assert.ok(stillFormatted.includes('Hson.document`<foo 1>`'));
});
check("Schema formatting preserves its compiled definition and structural literals", () => {
  const body = [
    '<hson:schema:data <',
    "def:Label <string>",
    'root <',
    "'profile' <",
    "'name' ^{Label}",
    "'tags' optional <array <string>>",
    "'choice' <oneof [",
    '"[literal]", // [comment]',
    '<number>',
    ']>',
    '>',
    '>',
    '>>',
  ].join('\n');
  const before = compile_hson_schema_declaration(body);
  assert.ok(before.ok, JSON.stringify(before));
  const input = authored('\n' + body + '\n', 'schema') + '\nconst outside = [1, 2];';
  const expectedBody = [
    '<hson:schema:data <',
    "    def:Label <string>",
    '    root <',
    "      'profile' <",
    "        'name' ^{Label}",
    "        'tags' optional <array <string>>",
    "        'choice' <oneof «",
    '            "[literal]", // [comment]',
    '            <number>',
    '»>>>>>',
  ].join('\n');
  const output = format(input);
  assert.equal(output, authored('\n' + expectedBody + '\n', 'schema') + '\nconst outside = [1, 2];');
  const after = compile_hson_schema_declaration(expectedBody);
  assert.ok(before.ok && after.ok);
  assert.deepEqual(after.value.orderedDefinition, before.value.orderedDefinition);
  assert.equal(format(output), output);
  for (const [source, expected] of [
    ['<hson:schema:data <root <tuple [<string>, <number>]>>>', '<hson:schema:data <root <tuple «<string>, <number>»>>>'],
  ]) {
    const original = compile_hson_schema_declaration(source), converted = compile_hson_schema_declaration(expected);
    assert.ok(original.ok && converted.ok);
    assert.deepEqual(converted.value.orderedDefinition, original.value.orderedDefinition);
    assert.equal(format(authored(source, 'schema')), authored(expected, 'schema'));
  }
  const open = input.indexOf('[\n');
  assert.equal(applyEdits(input, structural_formatting_edits('/workspace/source.ts', 'typescript', input,
    { insertSpaces: true, tabSize: 2 }, { start: open, end: open + 1 })), input);
  assert.equal(format(authored('\n<hson:schema:data <root <oneof [<number>,\n', 'schema')), authored('\n<hson:schema:data <root <oneof [<number>,\n', 'schema'));
  const marked = authored('<hson:schema:data <root <oneof |>>>', 'schema');
  assert.equal(arrayPair(marked), true);
  const offset = marked.indexOf('|');
  const unmarked = marked.replace('|', '');
  assert.deepEqual(structural_newline_plan('/workspace/source.ts', 'typescript', unmarked, offset, { insertSpaces: true, tabSize: 2 }, '\n'),
    { beforeCursor: '\n      ', afterCursor: '\n' });
});
check("Event templates keep Event-specific typing and formatting authority", () => {
  const file = join(hson_event_host_fixture(resolve("../..")), "events.ts");
  const plain = authored("<hson:event  on:click {local:go()}>", "event");
  const forbiddenHole = authored('<hson:event  on:click ${expr} {local:go}>', "event");
  for (const text of [plain, forbiddenHole, plain.slice(0, -2)]) {
    assert.deepEqual(structural_regions(file, "typescript", text), []);
    assert.deepEqual(structural_formatting_edits(file, "typescript", text, { insertSpaces: true, tabSize: 2 }), []);
  }
  assert.equal(typingSnippet(authored('<hson:event on:click n:num| {local:go}>', "event"), "="), undefined);
  assert.equal(arrayPair(authored('<hson:event on:click :n:arr={|} {local:go}>', "event")), true);
  assert.equal(format(plain + '\nconst data = Hson.data`<a  1>`;'), plain + '\nconst data = Hson.data`<a 1>`;');
});
check("Event Enter uses the tag line until the root is present and returns to it for the backtick", () => {
  const file = "/workspace/source.ts";
  const host = 'import { Hson, type HsonAuthored } from "hson-live";\r\n\tHson.event`';
  const options = { insertSpaces: false, tabSize: 4 };
  const header = host + '\r\n\t<hson:event\r\n\t\ton:pointer:down\r\n\t\t{host:ANYTHING}';
  for (const tail of ['`;', '']) {
    for (const [before, indent] of [[host, '\t'], [header, '\t\t'], [header + '\r\n\t\tonce', '\t\t'],
      [header + '\r\n\t>', '\t']]) {
      const evidence = structural_editing_evidence(file, "typescript", before + tail);
      assert.deepEqual(structural_newline_plan_from_evidence(evidence, before.length, options, '\r\n'),
        { beforeCursor: '\r\n' + indent, afterCursor: '' });
    }
    const before = header + '\r\n\t\t';
    const evidence = structural_editing_evidence(file, "typescript", before + tail);
    assert.deepEqual(structural_input_plan(evidence, before.length, '>', options),
      { start: before.length - 2, end: before.length, beforeCursor: '\t>', afterCursor: '' });
  }
});
check("an existing Event root sets formatting and typing depth independently of the tag", () => {
  const file = "/workspace/source.ts";
  const options = { insertSpaces: true, tabSize: 3 };
  for (const rootColumn of [0, 2, 4]) {
    for (const hostColumn of new Set([rootColumn, 4, 2])) {
      const root = " ".repeat(rootColumn);
      const tag = " ".repeat(hostColumn);
      const host = 'import { Hson } from "hson-live";\n' + tag + 'Hson.event`\n';
      const body = root + '<hson:event\non:pointer:down\n{host:ANYTHING}\n';
      const tail = '`;';
      const unfinished = host + body + '       ';
      const withCloser = host + body + root + '>';
      const evidence = (text: string) => structural_editing_evidence(file, "typescript", text + tail);
      assert.deepEqual(structural_input_plan(evidence(unfinished), unfinished.length, '>', options),
        { start: unfinished.length - 7, end: unfinished.length, beforeCursor: root + '>', afterCursor: '' });
      const headerEnd = (host + body).indexOf('\n{host:');
      assert.deepEqual(structural_newline_plan_from_evidence(evidence(unfinished), headerEnd, options, '\n'),
        { beforeCursor: '\n' + root + '   ', afterCursor: '' });
      assert.deepEqual(structural_newline_plan_from_evidence(evidence(withCloser), withCloser.length, options, '\n'),
        { beforeCursor: '\n' + tag, afterCursor: '' });
      assert.equal(format(withCloser + '\n         ' + tail, true, 3),
        host + [root + '<hson:event', root + '   on:pointer:down', root + '   {host:ANYTHING}', root + '>', tag + tail].join('\n'));
    }
  }
});
check("Event formatting only indents frame-owned lines and uses editor settings", () => {
  const options = { insertSpaces: false, tabSize: 4 };
  const host = 'import { Hson, type HsonAuthored } from "hson-live";\r\n\tHson.event`';
  const lines = ['<hson:event ', 'on:pointer:down', ' // keep < >',
    ':name:str="a  <', '   keep >"', ':value:data={', '<row', 'name "  value  "', '>', '}', '{host:ANYTHING}',
    '${(() => {', '   return Hson.data`<a  1>`;', '})()}', '    >', '  `;'];
  const indented = ['<hson:event ', '\ton:pointer:down', ' // keep < >',
    '\t:name:str="a  <', '   keep >"', '\t:value:data={', '\t\t<row', '\t\t\tname "  value  "',
    '\t\t>', '\t}', '\t{host:ANYTHING}', '${(() => {', '   return Hson.data`<a  1>`;', '})()}', '    >', '\t`;'];
  const input = [host, ...lines].join('\r\n');
  const expected = [host, ...indented].join('\r\n');
  assert.equal(format(input, options.insertSpaces, options.tabSize), expected);
  assert.equal(format(expected, options.insertSpaces, options.tabSize), expected);
  const start = input.indexOf('on:pointer'), end = input.indexOf(' // keep');
  assert.equal(applyEdits(input, structural_formatting_edits('/workspace/source.ts', 'typescript', input, options, { start, end })),
    input.replace('on:pointer:down', '\ton:pointer:down'));
});
check("Event formatting distinguishes an empty range from mixed and document scope", () => {
  const options = { insertSpaces: true, tabSize: 2 };
  const prefix = '// opening\nimport { Hson } from "hson-live";\nconst value = 1;\n';
  const application = "{host:ANYTHING()}";
  const block = `Hson.event\`\n<hson:event\non:pointer:down\n${application}\n>\n\`;\n`;
  const source = prefix + block + block;
  const edits = (start: number, end: number) =>
    structural_formatting_edits("/workspace/source.ts", "typescript", source, options, { start, end });
  assert.deepEqual(edits(3, 3), []);
  const header = source.indexOf('on:pointer:down');
  assert.deepEqual(edits(header, header), []);
  const mixed = edits(prefix.indexOf('const value'), source.indexOf(application));
  assert.equal(applyEdits(source, mixed), prefix + block.replace('on:pointer:down', '  on:pointer:down') + block);
  assert.equal(format(source), prefix + block.replace(/^(on:|\{host:)/gm, '  $1').repeat(2));
});
check("Event range formatting can include the closing backtick without including adjacent host text", () => {
  for (const [eol, hostIndent] of [["\n", "  "], ["\r\n", "\t"]]) {
    const text = ['import { Hson } from "hson-live";', 'function wrap() {', hostIndent + 'Hson.event`', '<hson:event',
      'on:pointer:down', '{host:ANYTHING}', '>', '`;', '}', 'const adjacent = Hson.data`<a  1>`;', 'const untouched={b:2};'].join(eol);
    const options = { insertSpaces: hostIndent !== "\t", tabSize: 2 };
    const backtick = text.indexOf(eol + '`;') + eol.length;
    const range = (start: number, end: number) =>
      applyEdits(text, structural_formatting_edits("/workspace/source.ts", "typescript", text, options, { start, end }));
    const withClosingIndent = text.slice(0, backtick) + hostIndent + text.slice(backtick);
    assert.equal(range(backtick, backtick + 1), withClosingIndent);
    assert.equal(range(backtick, backtick + 2), withClosingIndent);
    const destination = text.indexOf(eol + '{host:ANYTHING}') + eol.length;
    assert.equal(range(destination, backtick), text.slice(0, destination) + hostIndent + text.slice(destination));
    assert.equal(range(backtick + 1, backtick + 2), text);
    const document = applyEdits(text, structural_formatting_edits("/workspace/source.ts", "typescript", text, options));
    assert.equal(document, withClosingIndent.replace(eol + 'on:pointer:down', eol + hostIndent + 'on:pointer:down')
      .replace(eol + '{host:ANYTHING}', eol + hostIndent + '{host:ANYTHING}').replace('<a  1>', '<a 1>'));
  }
});
check("Event formatting recovers a bounded partial or invalid declaration", () => {
  const host = 'import { Hson } from "hson-live";\n  Hson.event`\n';
  const partial = '<hson:event\nunknown:broken\nonce\n          `;';
  assert.equal(format(host + partial, true, 4), host + '<hson:event\n    unknown:broken\n    once\n  `;');
  const unsafeQuote = '<hson:event\n:unknown:str="a\n  keep  \n          `;';
  assert.equal(format(host + unsafeQuote), host + '<hson:event\n  :unknown:str="a\n  keep  \n          `;');
  for (const unrelated of ['<hson:eventual\nplain\n>`;', '<hson:event\nunterminated']) {
    assert.equal(format(host + unrelated), host + unrelated);
  }
  const invalidTail = "<hson:event\non:click {local:go()}\n>\nodd  trailing text\n          `;";
  assert.equal(format(host + invalidTail), host + "<hson:event\n  on:click {local:go()}\n>\nodd  trailing text\n          `;");
});
check("an awaited host formatter cannot redirect the Hson phase to a newly focused editor", () => {
  const originalDocument = { isClosed: false };
  const originalEditor = { document: originalDocument };
  const otherEditor = { document: { isClosed: false } };
  assert.equal(formatting_target_is_current(originalEditor, originalDocument, originalEditor), true);
  assert.equal(formatting_target_is_current(originalEditor, originalDocument, otherEditor), false);
  originalDocument.isClosed = true;
  assert.equal(formatting_target_is_current(originalEditor, originalDocument, originalEditor), false);
});
check("binding-recognized data context selects the object closer", () => assert.equal(closer("<a true b |>"), ">"));
check("an empty template has no guessed structural mode", () => assert.equal(closer("|"), undefined));
check("nested document context retains document mode", () => assert.equal(closer("<main <section |/>/>"), "/>"));
check("strings and comments do not acquire structural completion", () => {
  assert.equal(closer('"text|"'), undefined);
  assert.equal(closer("<a true // comment | here\nb false>"), undefined);
});
check("a closer already belonging to the new construct is reused", () => assert.equal(closer("|/>"), undefined));
check("context is recomputed after surrounding edits", () => {
  assert.equal(closer("<main |/>"), "/>");
  assert.equal(closer("<a true b |>"), ">");
});
check("local Hson spellings and fromHson strings are outside structural regions", () => {
  assert.deepEqual(structural_regions("/workspace/a.ts", "typescript", 'const Hson=String.raw; Hson.canonical`<x/>`;'), []);
  assert.deepEqual(structural_regions("/workspace/a.ts", "typescript", 'import { hson } from "hson-live"; hson.liveMap.fromHson(`<x/>`);'), []);
});
check("interpolation expressions are protected", () => {
  const text = 'import { Hson } from "hson-live"; const x=1; const value=Hson.canonical`<a ${x}>`;';
  const region = structural_regions("/workspace/a.ts", "typescript", text)[0]!;
  assert.equal(region.protectedRanges.length, 1);
  const offset = text.indexOf("x}>" as string);
  const prospective = text.slice(0, offset) + "<" + text.slice(offset);
  assert.equal(structural_closer_for_less_than("/workspace/a.ts", "typescript", prospective, offset + 1), undefined);
});
check("interpolation expressions remain protected during formatting", () => {
  for (const [kind, body] of [
    ["document", "\n <body\n ${example}\n />\n"],
    ["data", "\n <outer ${example}>\n"],
    ["document", "\n <p \"${example}\"/>\n"],
  ] as const) {
    const input = `import { Hson } from "hson-live"; const example = "";${"\n"}const value=Hson.${kind}\`${body}\`;`;
    const region = structural_regions("/workspace/source.ts", "typescript", input)[0]!;
    assert.equal(input.slice(region.protectedRanges[0]!.start, region.protectedRanges[0]!.end), "${example}");
    const formatted = format(input);
    assert.ok(formatted.includes("${example}"));
    assert.equal(format(formatted), formatted);
  }
});

check("quoted document interpolation does not suppress formatting of the enclosing Hson region", () => {
  const input = 'import { Hson } from "hson-live";\nconst pulsePage = "/pulse";\n'
    + 'const mainShell = Hson.document`\n<html\n<head\n<style ".pulse-mount{position:fixed;left:0;bottom:0}"/>\n/>\n'
    + '<body\n<iframe\nsrc="${pulsePage}"\ntitle="Pulse diagnostics"\n/>\n/>\n/>\n`;\nconst ordinary =  1;\nconst unrelated = `  untouched`;\n';
  const expected = input.replace(
    '\n<html\n<head\n<style ".pulse-mount{position:fixed;left:0;bottom:0}"/>\n/>\n<body\n<iframe\nsrc="${pulsePage}"\ntitle="Pulse diagnostics"\n/>\n/>\n/>\n',
    '\n<html\n  <head\n    <style ".pulse-mount{position:fixed;left:0;bottom:0}"/>\n  />\n  <body\n    <iframe\n      src="${pulsePage}"\n      title="Pulse diagnostics"\n/>/>/>\n',
  );
  assert.equal(structural_regions("/workspace/source.ts", "typescript", input).length, 1);
  assert.equal(format(input), expected);
  assert.equal(format(expected), expected);
});

check("document formatting repairs nesting without rewriting tokens", () => {
  const input = template('\n   <main\n<section\n       <p "hello"/>\n />\n      />\n');
  const expected = template('\n<main\n  <section\n    <p "hello"/>\n/>/>\n');
  assert.equal(format(input), expected);
  assert.equal(format(expected), expected);
});
check("data formatting follows object and array structure", () => {
  const input = template('\n <\nuser <\nname "Ada"\nitems [\n1,\n2\n]\n>\n>\n');
  const expected = template('\n<\n  user <\n    name "Ada"\n    items «\n      1,\n      2\n»>>\n');
  assert.equal(format(input), expected);
});
check("inline, multiline, nested, and object-member arrays use guillemets without changing layout", () => {
  const cases = [
    ["[1, 2]", "«1,2»"],
    ["[\n1,\n2\n]", "«\n  1,\n  2\n»"],
    ["[[1,2], [3,4]]", "««1,2»,«3,4»»"],
    ["<data [1,2]>", "<data «1,2»>"],
  ] as const;
  for (const [input, expected] of cases) {
    assert.equal(format(template(input)), template(expected));
    assert.equal(format(template(expected)), template(expected));
  }
});
check("array-like characters in strings and unrelated TypeScript stay unchanged", () => {
  const input = 'import { Hson } from "hson-live/hson";\nconst ordinary = [1, 2];\nconst text = "[outside]";\nconst value = Hson.canonical`["[inside]", [1,2]]`;';
  const expected = input.replace('["[inside]", [1,2]]', '«"[inside]",«1,2»»');
  assert.equal(format(input), expected);
  assert.equal(format(expected), expected);
});
check("TypeScript substitutions and Markdown prose keep their brackets", () => {
  const typeScript = 'import { Hson } from "hson-live/hson";\nconst value = Hson.canonical`<data [1,2] other ${[3,4]}>`;';
  assert.equal(format(typeScript), typeScript.replace("<data [1,2]", "<data «1,2»"));
  const markdown = "Prose [link](target) stays.\n```hson\n[1,2]\n```\n```js\n[3,4]\n```\n";
  const output = applyEdits(markdown, structural_formatting_edits("/workspace/readme.md", "markdown", markdown, { insertSpaces: true, tabSize: 2 }));
  assert.equal(output, markdown.replace("```hson\n[1,2]", "```hson\n«1,2»"));
});
check("object sibling indentation follows containers rather than member sequence", () => {
  const input = template('\n<data 1\n       data2 2\n data3 <\n           data4 4\n  data5 5\n >\n>\n');
  const expected = template('\n<\n  data 1\n  data2 2\n  data3 <\n    data4 4\n    data5 5\n>>\n');
  assert.equal(format(input), expected);
});
check("multiline data objects move the first member below the opener and are idempotent", () => {
  const input = template("\n<data 1\n  data2 2\n  data3 3\n>\n");
  const expected = template("\n<\n  data 1\n  data2 2\n  data3 3\n>\n");
  assert.equal(format(input), expected);
  assert.equal(format(expected), expected);
});
check("single-line data objects and document element heads remain inline", () => {
  assert.equal(format(template("<data 1>")), template("<data 1>"));
  assert.equal(format(template("[\n1,\n2\n]")), template("«\n  1,\n  2\n»"));
  const document = template('\n<article class="note"\n  <h1 "Hello"/>\n  <p "Text"/>\n/>\n');
  assert.equal(format(document), document);
});
check("nested multiline objects move only their own first member", () => {
  const input = template("\n<data 1\n  nested <a 1\n    b 2\n  >\n>\n");
  const expected = template("\n<\n  data 1\n  nested <\n    a 1\n    b 2\n>>\n");
  assert.equal(format(input), expected);
});
check("nested inline objects stay inline while multiline nested siblings normalize independently", () => {
  const inline = template("\n<data 1\n  nested <a 1>\n>\n");
  assert.equal(format(inline), template("\n<\n  data 1\n  nested <a 1>\n>\n"));
  const siblings = template("\n<left <  a 1\n b 2\n>\nright < c 3\n d 4\n>\n>\n");
  const expected = template("\n<\n  left <\n    a 1\n    b 2\n  >\n  right <\n    c 3\n    d 4\n>>\n");
  assert.equal(format(siblings), expected);
});
check("balanced inline objects use the enclosing depth active at the line's first content", () => {
  const input = template("\n <\n a <\nb    <c   1>>\nd 2\n>\n");
  const expected = template("\n<\n  a <\n    b <c 1>>\n  d 2\n>\n");
  const output = format(input);
  assert.equal(output, expected);
  assert.equal(format(output), output);
  assert.deepEqual(parse_hson(output.slice(prefix.length, -2)), parse_hson(input.slice(prefix.length, -2)));
});
check("later inline closers do not dedent earlier content and nested siblings stay aligned", () => {
  const input = template("\n<\na <\nb <c 1 d 2>\ne 3\n>\nf 4\n>\n");
  const expected = template("\n<\n  a <\n    b <c 1 d 2>\n    e 3\n  >\n  f 4\n>\n");
  assert.equal(format(input), expected);
});
check("multiple trailing closers update the depth only for following lines", () => {
  const input = template("\n<\na <\nb <c <d 1>>>\nf 4\n>\n");
  const expected = template("\n<\n  a <\n    b <c <d 1>>>\n  f 4\n>\n");
  assert.equal(format(input), expected);
});
check("parser-owned compact closer groups stay together on a content line", () => {
  const input = template("\n<\n  a <\n    b <\n      c <\n        value 1>>>\n  d 2\n>\n");
  const expected = template("\n<\n  a <\n    b <\n      c <\n        value 1>>>\n  d 2\n>\n");
  const output = format(input);
  assert.equal(output, expected);
  assert.equal(format(output), output);
  assert.deepEqual(parse_hson(output.slice(prefix.length, -2)), parse_hson(input.slice(prefix.length, -2)));
});
check("nested compact closer groups stay intact across multiline objects", () => {
  const input = template('\n<\n  data <no "way" jose "!">\n  nested <\n    no "way" jose "!">>\n');
  const expected = template('\n<\n  data <no "way" jose "!">\n  nested <\n    no "way" jose "!">>\n');
  assert.equal(format(input), expected);
});
check("a leading closer still dedents at its own token position", () => {
  const input = template("\n<\na <\nb 1\n>\nc 2\n>\n");
  const expected = template("\n<\n  a <\n    b 1\n  >\n  c 2\n>\n");
  assert.equal(format(input), expected);
});
check("safe comments are preserved and an opening-line comment conservatively skips layout", () => {
  const safe = template("\n<a 1\n// retained between members\nb 2\n>\n");
  assert.equal(format(safe), template("\n<\n  a 1\n  // retained between members\n  b 2\n>\n"));
  const ambiguous = template("\n<a 1 // remains attached on the opening line\nb 2\n>\n");
  assert.equal(format(ambiguous), template("\n<a 1 // remains attached on the opening line\n  b 2\n>\n"));
});
check("layout preserves the parser's canonical Hson value", () => {
  const source = "<data 1\n  nested <  a \"kept\"\n    b [1, 2]\n  >\n  tail false\n>";
  const formattedHost = format(template(source));
  const formatted = formattedHost.slice(prefix.length, -2);
  assert.deepEqual(parse_hson(formatted), parse_hson(source));
});
check("layout preserves the authored line-ending convention", () => {
  const input = template("\r\n<data 1\r\ndata2 2\r\n>\r\n");
  assert.equal(format(input), template("\r\n<\r\n  data 1\r\n  data2 2\r\n>\r\n"));
});
check("live Enter and formatting follow the same editor indentation", () => {
  const input = template('\n<main\n<section\n<p/>\n/>\n/>\n');
  for (const insertSpaces of [true, false]) for (const tabSize of [2, 4, 8]) {
    const output = format(input, insertSpaces, tabSize);
    const indent = insertSpaces ? " ".repeat(tabSize) : "\t";
    assert.ok(output.includes("\n" + indent + "<section\n" + indent.repeat(2) + "<p/>"));
    assert.equal(format(output, insertSpaces, tabSize), output);
    const close = input.indexOf('<p') + 2;
    assert.deepEqual(structural_newline_plan('/workspace/source.ts', 'typescript', input, close,
      { insertSpaces, tabSize }, '\n'), { beforeCursor: "\n" + indent.repeat(3), afterCursor: "\n" + indent.repeat(2) });
  }
});
check("host base margins are preserved while selections and Markdown use the selected unit", () => {
  const input = 'import { Hson } from "hson-live/hson";\nfunction f() {\n\tconst value=Hson.data`\n<\na <\nb 1\n>\n>\n\t`;\n}';
  const start = input.indexOf('\n<') + 1, end = input.lastIndexOf('`');
  const options = { insertSpaces: false, tabSize: 8 };
  const edits = structural_formatting_edits('/workspace/source.ts', 'typescript', input, options, { start, end });
  const output = applyEdits(input, edits);
  assert.ok(output.includes('\n\t<\n\t\ta <\n\t\t\tb 1\n\t>>'));
  assert.ok(output.includes('\n\tconst value='));
  const markdown = '   ```hson\n<\na <\nb 1\n>\n>\n   ```';
  const formatted = applyEdits(markdown, structural_formatting_edits('/workspace/source.md', 'markdown', markdown, options));
  assert.equal(formatted, '   ```hson\n   <\n   \ta <\n   \t\tb 1\n   >>\n   ```');
});
check("comments, strings, escapes, and member order remain byte-stable", () => {
  const input = template('\n<\nsecond "a\\n\\\"b"\n// retained exactly\nfirst true\n>\n');
  const output = format(input);
  assert.ok(output.includes('second "a\\n\\\"b"'));
  assert.ok(output.includes("// retained exactly"));
  assert.ok(output.indexOf("second") < output.indexOf("first"));
});
check("multiple templates format while unrelated host and template text stay untouched", () => {
  const input = 'import { Hson } from "hson-live";\nconst ordinary=`  untouched`;\nconst a=Hson.canonical`\n <a\n<b/>\n/>\n`;\nconst host =  1;\nconst b=Hson.canonical`\n <\nx true\n>\n`;';
  const output = format(input);
  assert.ok(output.includes("ordinary=`  untouched`"));
  assert.ok(output.includes("const host =  1;"));
  assert.ok(output.includes("\n<a\n  <b/>\n/>"));
  assert.ok(output.includes("\n<\n  x true\n>"));
});
check("invalid Hson regions are skipped without preventing safe sibling formatting", () => {
  const input = 'import { Hson } from "hson-live";\nconst invalid=Hson.canonical`\n <data 1\n<data2 2>\n>\n`;\nconst valid=Hson.canonical`\n <data 1\ndata2 2\n>\n`;';
  const output = format(input);
  assert.ok(output.includes('invalid=Hson.canonical`\n <data 1\n<data2 2>\n>\n`'));
  assert.ok(output.includes('valid=Hson.canonical`\n<\n  data 1\n  data2 2\n>\n`'));
});
check("fromHson literals remain untouched by formatting", () => {
  const input = 'import { hson } from "hson-live";\nhson.fromHson(`\n <data 1\ndata2 2\n>\n`);';
  assert.equal(format(input), input);
});
check("horizontal token trivia follows canonical Hson adjacency without touching lexical content", () => {
  const input = template('<p       class  =  "x  y" enabled\t\t"a  b"\t\t""   ""   />');
  const expected = template('<p class="x  y" enabled "a  b" "" ""/>');
  assert.equal(format(input), expected);
  assert.equal(format(expected), expected);

  const namesAndArrays = template("<   'quoted name\\'s'    [  1  ,\t2   ,  \"three  spaces\"  ]   >");
  const normalized = template("<'quoted name\\'s' «1,2,\"three  spaces\"»>");
  assert.equal(format(namesAndArrays), normalized);
  assert.deepEqual(parse_hson(normalized.slice(prefix.length, -2)), parse_hson(namesAndArrays.slice(prefix.length, -2)));
});
check("horizontal normalization preserves comments and vertical trivia", () => {
  const input = template('\n<main\n  <h1    "Deck"\n\n\n  />\n\n  <p   "Deck is running."   />\n  // comment   content remains exact\n/>\n');
  const expected = template('\n<main\n  <h1 "Deck"\n\n\n  />\n\n  <p "Deck is running."/>\n  // comment   content remains exact\n/>\n');
  assert.equal(format(input), expected);
  assert.ok(format(input).includes('comment   content remains exact'));
});
check("range formatting applies object layout only when the selection includes the object", () => {
  const input = template("\n<data 1\ndata2 2\n>\n");
  const objectStart = input.indexOf("<data");
  const objectEnd = input.indexOf(">", objectStart) + 1;
  const output = applyEdits(input, structural_formatting_edits("/workspace/source.ts", "typescript", input,
    { insertSpaces: true, tabSize: 2 }, { start: objectStart, end: objectEnd }));
  assert.equal(output, template("\n<\n  data 1\n  data2 2\n>\n"));
});
check("range formatting changes only intersecting Hson regions", () => {
  const input = 'import { Hson } from "hson-live";\nconst a=Hson.canonical`\n <a\n<b/>\n/>\n`;\nconst b=Hson.canonical`\n <b\n<c/>\n/>\n`;';
  const firstStart = input.indexOf("<a");
  const firstEnd = input.indexOf("`;", firstStart);
  const output = applyEdits(input, structural_formatting_edits("/workspace/source.ts", "typescript", input,
    { insertSpaces: true, tabSize: 2 }, { start: firstStart, end: firstEnd }));
  assert.ok(output.includes("\n <a\n  <b/>\n/>"));
  assert.ok(output.includes("\n <b\n<c/>\n/>"));
});
check("range formatting canonicalizes only array delimiters inside the selected Hson region", () => {
  const input = 'import { Hson } from "hson-live/hson";\nconst first = Hson.canonical`[1,2]`;\nconst second = Hson.canonical`[3,4]`;';
  const start = input.indexOf("[1,2]");
  const output = applyEdits(input, structural_formatting_edits("/workspace/source.ts", "typescript", input,
    { insertSpaces: true, tabSize: 2 }, { start, end: start + 5 }));
  assert.equal(output, input.replace("[1,2]", "«1,2»"));
});
check("newline between a pair creates an inner line and dedented closer", () => {
  const text = template("<main/>");
  const offset = text.indexOf("/>");
  assert.deepEqual(structural_newline_plan("/workspace/a.ts", "typescript", text, offset, { insertSpaces: true, tabSize: 2 }, "\n"), {
    beforeCursor: "\n  ", afterCursor: "\n",
  });
  const objectText = template("<data 1 child <>>");
  const objectOffset = objectText.indexOf(">", objectText.indexOf("child <"));
  assert.deepEqual(structural_newline_plan("/workspace/a.ts", "typescript", objectText, objectOffset,
    { insertSpaces: true, tabSize: 2 }, "\n"), {
    beforeCursor: "\n    ", afterCursor: "\n",
  });
});
check("smart newline uses recovered depth and protects non-structural cursor contexts", () => {
  const plan = (body: string, marker: string): ReturnType<typeof structural_newline_plan> => {
    const text = template(body);
    const offset = text.indexOf(marker) + marker.indexOf("|");
    return structural_newline_plan("/workspace/a.ts", "typescript", text.replace("|", ""), offset,
      { insertSpaces: true, tabSize: 2 }, "\n");
  };
  assert.deepEqual(plan("<data 1|", "|"), { beforeCursor: "\n  ", afterCursor: "" });
  assert.deepEqual(plan("<data 1\n  <data2 2|>\n>", "2|"), { beforeCursor: "\n    ", afterCursor: "\n  " });
  assert.deepEqual(plan('<a "bad\\q"|>', "|"), { beforeCursor: "\n  ", afterCursor: "\n" });
  assert.equal(plan('<a "te|xt">', "te|"), undefined);
  assert.equal(plan("<a 1 // no|te\nb 2>", "no|"), undefined);
  const interpolated = 'import { Hson } from "hson-live"; const value=1; const x=Hson.canonical`<a ${val|ue}>`;';
  const interpolationOffset = interpolated.indexOf("|");
  assert.equal(structural_newline_plan("/workspace/a.ts", "typescript", interpolated.replace("|", ""), interpolationOffset,
    { insertSpaces: true, tabSize: 2 }, "\n"), undefined);
});

check("canonical Markdown fences use the same formatter and auto-close authority", () => {
  const input = "Before\n```hson\n <main\n<section\n/>\n />\n```\nAfter\n```json\n  untouched\n```";
  const output = applyEdits(input, structural_formatting_edits("/workspace/readme.md", "markdown", input, { insertSpaces: true, tabSize: 2 }));
  assert.equal(output, "Before\n```hson\n<main\n  <section\n/>/>\n```\nAfter\n```json\n  untouched\n```");
  const marked = "```hson\n<main |/>\n```";
  const cursor = marked.indexOf("|");
  const clean = marked.replace("|", "");
  const prospective = clean.slice(0, cursor) + "<" + clean.slice(cursor);
  assert.equal(structural_closer_for_less_than("/workspace/readme.md", "markdown", prospective, cursor + 1), "/>");
});
check("canonical Markdown hson fences use the multiline object layout", () => {
  const input = "```hson\n<data 1\ndata2 2\n>\n```";
  const output = applyEdits(input, structural_formatting_edits("/workspace/readme.md", "markdown", input, { insertSpaces: true, tabSize: 2 }));
  assert.equal(output, "```hson\n<\n  data 1\n  data2 2\n>\n```");
});
check("Markdown structural regions share delimiter kind and width lifetime with highlighting", () => {
  const cases = [
    ["````hson\n```\n<x/>\n`````\nAfter", "<x/>", "After"],
    ["~~~~hson\n```\n<x/>\n~~~~\nAfter", "<x/>", "After"],
    ["```hson\n~~~~\n<x/>\n````\nAfter", "<x/>", "After"],
  ] as const;
  for (const [text, bodyToken, afterToken] of cases) {
    const region = structural_regions("/workspace/readme.md", "markdown", text)[0]!;
    assert.ok(text.indexOf(bodyToken) >= region.bodyRange.start && text.indexOf(bodyToken) < region.bodyRange.end);
    assert.ok(text.indexOf(afterToken) >= region.bodyRange.end);
  }
});
check("non-Hson Markdown fences remain visual-only and untouched", () => {
  const text = "```Hson\n <x/>\n```\n```hson-extra\n <y/>\n```";
  assert.deepEqual(structural_regions("/workspace/readme.md", "markdown", text), []);
  assert.deepEqual(structural_formatting_edits("/workspace/readme.md", "markdown", text, { insertSpaces: true, tabSize: 2 }), []);
});

check("unchanged large-document position queries reuse bounded binding evidence and edits invalidate it", () => {
  let analyses = 0;
  const cache = new StructuralDocumentEvidenceCache(2, (fileName, languageId, text) => {
    analyses += 1;
    return structural_document_evidence(fileName, languageId, text);
  });
  const filler = Array.from({ length: 10_000 }, (_, index) => `const filler${index} = ${index};`).join("\n");
  const text = `import { Hson } from "hson-live";\n${filler}\nconst value = Hson\`<main/>\`;`;
  const offset = text.indexOf("/>", text.indexOf("Hson.canonical`"));
  const evidence = cache.get("file:///large.ts", 1, "/workspace/large.ts", "typescript", text);
  for (let index = 0; index < 100; index += 1) {
    const reused = cache.get("file:///large.ts", 1, "/workspace/large.ts", "typescript", text);
    assert.equal(reused, evidence);
    structural_newline_plan_from_evidence(reused, offset, { insertSpaces: true, tabSize: 2 }, "\n");
  }
  assert.equal(analyses, 1);
  const edited = text.replace("<main/>", "<main><child/></>");
  cache.get("file:///large.ts", 2, "/workspace/large.ts", "typescript", edited);
  assert.equal(analyses, 2);
  cache.invalidate("file:///large.ts");
  cache.get("file:///large.ts", 2, "/workspace/large.ts", "typescript", edited);
  assert.equal(analyses, 3);
  cache.clear();
  cache.get("file:///large.ts", 2, "/workspace/large.ts", "typescript", edited);
  assert.equal(analyses, 4);
});

check("multiline literals preserve content bytes while closing framing and surrounding structure format", () => {
  for (const eol of ["\n", "\r\n"]) for (const insertSpaces of [true, false]) for (const tabSize of [2, 4, 8]) {
    const literal = '"' + eol + '    a' + eol + '  ' + eol + '\t  b // « [ >' + eol + '      "';
    const text = template('<' + eol + 'value   ' + literal + eol + 'list [1,  2]' + eol + '>');
    const output = format(text, insertSpaces, tabSize);
    assert.notEqual(output, text);
    const compact = literal.slice(0, literal.lastIndexOf(eol)) + '"';
    assert.ok(output.includes(compact));
    const edits = structural_formatting_edits("/workspace/source.ts", "typescript", text, { insertSpaces, tabSize });
    const start = text.indexOf(literal), end = start + literal.length;
    assert.deepEqual(edits.filter(edit => edit.end > start && edit.start < end),
      [{start: start + literal.lastIndexOf(eol), end: end - 1, text: ""}]);
    const selected = structural_formatting_edits("/workspace/source.ts", "typescript", text,
      { insertSpaces, tabSize }, { start, end });
    assert.ok(applyEdits(text, selected).includes(compact));
    assert.deepEqual(parse_hson(output.slice(prefix.length, -2)), parse_hson(text.slice(prefix.length, -2)));
    assert.equal(format(output, insertSpaces, tabSize), output);
  }
  const zeroWidth = template('<text "\nfirst\n\n" other 1>');
  assert.ok(format(zeroWidth, false, 8).includes('"\nfirst\n\n"'));
  assert.equal(arrayPair(template('"\n a | b\n"')), false);
  assert.equal(arrayPair(template('"\n a |')), false);
  assert.equal(format(template('<a "\n unterminated >')), template('<a "\n unterminated >'));
});

check("standalone Hson uses the selected unit at its empty host margin", () => {
  const input = '<\nslides «\n<\nid "intro"\n>\n»\n>';
  assert.deepEqual(structural_regions('/workspace/slides.hson', 'hson', input), [{
    kind: 'standalone', bodyRange: { start: 0, end: input.length },
    protectedRanges: [], baseIndentation: '', bodyStartsAtLineStart: true,
  }]);
  for (const tabSize of [2, 4, 8]) for (const insertSpaces of [true, false]) {
    const options = { tabSize, insertSpaces };
    const output = applyEdits(input, structural_formatting_edits('/workspace/slides.hson', 'hson', input, options));
    const unit = insertSpaces ? " ".repeat(tabSize) : "\t";
    assert.equal(output, ['<', unit + 'slides «', unit.repeat(2) + '<', unit.repeat(3) + 'id "intro"',
      '>»>'].join('\n'));
    assert.deepEqual(structural_formatting_edits('/workspace/slides.hson', 'hson', output, options), []);
    assert.equal(template(output), format(template(input), insertSpaces, tabSize));
    assert.deepEqual(parse_hson(output), parse_hson(input));
  }
});
check("standalone literal content, comments, selection boundaries, and invalid input retain shared protections", () => {
  const options = { tabSize: 8, insertSpaces: false };
  for (const eol of ['\n', '\r\n']) {
    const literal = '"' + eol + '        first' + eol + '            nested' + eol + '  ' + eol + '        third' + eol + '    "';
    const input = ['<', '// keep this comment', 'text ' + literal, 'child <', 'id 1', '>', '>'].join(eol);
    const output = applyEdits(input, structural_formatting_edits('/workspace/source.hson', 'hson', input, options));
    const compact = literal.slice(0, literal.lastIndexOf(eol)) + '"';
    assert.ok(output.includes(compact));
    assert.ok(output.includes('// keep this comment'));
    assert.deepEqual(parse_hson(output), parse_hson(input));
    const start = input.indexOf('child <'), end = input.lastIndexOf('>');
    const edits = structural_formatting_edits('/workspace/source.hson', 'hson', input, options, { start, end });
    assert.ok(edits.length > 0);
    assert.ok(edits.every(edit => edit.start >= start && edit.end <= end));
    const selected = applyEdits(input, edits);
    assert.equal(selected.slice(0, start), input.slice(0, start));
    assert.ok(selected.includes(literal));
    assert.deepEqual(parse_hson(selected), parse_hson(input));
    const literalStart = input.indexOf(literal);
    const literalEdits = structural_formatting_edits('/workspace/source.hson', 'hson', input, options,
      { start: literalStart, end: literalStart + literal.length });
    assert.ok(applyEdits(input, literalEdits).includes(compact));
  }
  for (const invalid of ['<a 1', '<a "\n unclosed', '<a «1>', '<a 1> garbage']) {
    assert.deepEqual(structural_formatting_edits('/workspace/source.hson', 'hson', invalid, options), []);
  }
});

check("bare member/value opener adjacency normalizes to one space through all formatting regions", () => {
  for (const [body, expected] of [
    ['<content<id "intro"> blocks«1, 2»>', '<content <id "intro"> blocks «1,2»>'],
    ['<content<> blocks[1, 2]>', '<content <> blocks «1,2»>'],
    ['<types<root <array <ref "Item">>>>', '<types <root <array <ref "Item">>>>'],
  ]) {
    assert.equal(format(template(body)), template(expected));
    const standalone = applyEdits(body, structural_formatting_edits('/workspace/a.hson', 'hson', body, { tabSize: 8, insertSpaces: false }));
    assert.equal(standalone, expected);
    assert.deepEqual(parse_hson(body), parse_hson(standalone));
    assert.deepEqual(structural_formatting_edits('/workspace/a.hson', 'hson', standalone, { tabSize: 4, insertSpaces: true }), []);
    const markdown = '```hson\n' + body + '\n```';
    assert.equal(applyEdits(markdown, structural_formatting_edits('/workspace/a.md', 'markdown', markdown, { tabSize: 8, insertSpaces: false })),
      '```hson\n' + expected + '\n```');
  }
  const literal = '"\ncontent<\n  blocks«\n    "';
  const body = '<text ' + literal + ' content<id 1>>';
  assert.ok(format(template(body)).includes(literal.slice(0, literal.lastIndexOf('\n')) + '"'));
  const comments = '<content<> // content< blocks«\nnext 1>';
  assert.ok(format(template(comments)).includes('// content< blocks«'));
  const input = '<first<> second«1»>';
  const edits = structural_formatting_edits('/workspace/a.hson', 'hson', input, { tabSize: 2, insertSpaces: true }, { start: 6, end: 8 });
  assert.equal(applyEdits(input, edits), '<first <> second«1»>');
});

check("local Part references pair through the production checkpoint and preserve structural formatting", () => {
  for (const body of ['<span "^|"/>', '<span title="^|"/>', '<hson-part ^|/>', '<main doc:c="%{control}" <hson-part ^|/>' , '<main <hson-part ^|']) {
    assertTypingResult(authored(body), '{', '{$0}');
  }
  assertTypingResult(authored('<hson-part ^|control}/>'), '{', '{$0');
  for (const body of ['<span ^|/>', '<hson-part^|/>', '<hson-part lib=parts lib:at=x ^|/>', '<script "^|"/>', '<span // ^|\n/>']) {
    assert.equal(typingSnippet(authored(body), '{'), undefined, body);
  }
  for (const body of ['<span "#|"/>', '<span title="#|"/>', '<hson-part #|/>']) assert.equal(typingSnippet(authored(body), '{'), undefined);
  for (const sigil of ['%', '^']) for (const reference of ['model.items.0.label', 'model."odd}key"']) {
    assertTypingResult(authored('<p ' + JSON.stringify(sigil + '|' + reference + '}') + '/>'), '{', '{$0');
  }
  const body = '<main doc:c="%{control}" data:d="%{payload}"\n<hson-part ^{c}/>\n<p ' + JSON.stringify('^{d."odd}key".0.label}') + '/>\n/>';
  const source = authored(body), formatted = format(source);
  assert.ok(formatted.includes('<hson-part ^{c}/>'));
  assert.ok(formatted.includes(JSON.stringify('^{d."odd}key".0.label}')));
  assert.deepEqual(parse_authored_document_library(formatted.slice(formatted.indexOf('<main'), formatted.lastIndexOf('`'))).root,
    parse_authored_document_library(body).root);
  assert.equal(format(formatted), formatted);
});

check("inserting a closer uses its anchor and overtyping a compact group uses the last anchor", () => {
  for (const [prefix, key, suffix] of [
    ["<a [", "]", "]>"], ["<a <", ">", ">>"], ["<a «", "»", "»>"],
  ] as const) for (const existing of [false, true]) {
    const line = prefix + "\r\n      ";
    const text = line + (existing ? suffix : "");
    const plan = structural_input_plan(structural_editing_evidence("input.hson", "hson", text),
      line.length, key, { insertSpaces: true, tabSize: 2 });
    assert.ok(plan);
    assert.equal(text.slice(0, plan.start) + plan.beforeCursor + "|" + plan.afterCursor + text.slice(plan.end),
      prefix + "\r\n" + (existing ? "" : "  ") + key + "|" + (existing ? suffix.slice(1) : ""));
  }
});

check("framed strings close on the final content line across LF, CRLF and interpolation", () => {
  for (const newline of ["\n", "\r\n"]) for (const hole of ["", "${word}"]) {
    const body = ['"', "    alpha", "      beta" + hole, '  "'].join(newline);
    const source = authored(body, "data");
    const formatted = format(source);
    assert.equal(formatted, authored(body.slice(0, body.lastIndexOf(newline)) + '"', "data"));
    assert.equal(format(formatted), formatted);
    const literal = formatted.slice(formatted.indexOf("`"), formatted.lastIndexOf("`") + 1);
    const value = runInNewContext("Hson.data.parse" + literal + ".materialize()", { Hson, word: "!" });
    assert.equal(value, "alpha\n  beta" + (hole ? "!" : ""));
  }
});

check("local structural gestures survive independent malformed regions", () => {
  const options = { insertSpaces: false, tabSize: 4 };
  const cases = [
    [authored('<bad a "bad\\q"/>\n<parent |/>', 'document'), '<', '<|/>'],
    [authored('<main |<aside/>/>', 'document'), '<', '<|/>'],
    [authored('<main <broken attr=\n|<also-broken attr=???\n/>', 'document'), '<', '<|/>'],
    [authored('<bad «1] items |>', 'data'), '[', undefined],
    [authored('<a |] broken', 'data'), '[', '[|'],
    [authored('<a ${fn({key: [1]})} items |>', 'data'), '<', '<|>'],
    [authored('<a ${fn({key: [1|]})}>', 'data'), '<', undefined],
    [authored('<a "broken <« [ |', 'data'), '[', '[|'],
    [authored('<a 1 // comment|\nb 2>', 'data'), '[', '[|'],
    [authored('<a \\|>', 'data'), '[', '[|'],
    [authored('<hson:event on:click :value:data={ <row |}>', 'event'), '<', '<|>'],
    [authored('<hson:event on:click :value:data={ <row items |}>', 'event'), '[', undefined],
    [authored('<hson:event on:click |>', 'event'), '<', '<|>'],
    [authored('<hson:event on:click :value:data=\n|>', 'event'), '{', '{|}'],
    [authored('|   >', 'data'), '<', '<|'],
  ] as const;
  for (const [marked, typed, expected] of cases) {
    const offset = marked.indexOf("|");
    const evidence = structural_editing_evidence("/workspace/source.ts", "typescript", marked.replace("|", ""));
    const plan = structural_input_plan(evidence, offset, typed, options);
    assert.equal(plan && plan.beforeCursor + "|" + plan.afterCursor, expected, marked);
  }
  const unfinishedHole = 'import { Hson } from "hson-live"; const data = Hson.data`${ {x:1}';
  const inExpression = structural_editing_evidence("/workspace/source.ts", "typescript", unfinishedHole);
  assert.equal(structural_input_plan(inExpression, unfinishedHole.length, "[", options), undefined);

  const incomplete = 'import { Hson } from "hson-live";\n  const data = Hson.data`<items «\r\n  \t\t';
  const evidence = structural_editing_evidence("/workspace/source.ts", "typescript", incomplete);
  assert.deepEqual(structural_newline_plan_from_evidence(evidence, incomplete.length, options, "\r\n"),
    { beforeCursor: "\r\n  \t\t", afterCursor: "" });
});

check("template scaffolding uses official bindings, including aliases and JavaScript", () => {
  const host = 'import { Hson as Author } from "hson-live";\n';
  for (const [tag, expected] of [["data", "`<|>`"], ["document", "`<|/>`"]] as const) {
    for (const [file, language] of [["source.ts", "typescript"], ["source.js", "javascript"]] as const) {
      for (const suffix of [";", "`;"]) {
        const prefix = host + "const x = Author." + tag;
        const text = prefix + suffix;
        const evidence = structural_editing_evidence(file, language, text);
        const plan = structural_input_plan(evidence, prefix.length, "`", { insertSpaces: true, tabSize: 2 });
        assert.ok(plan, text);
        assert.equal(plan.beforeCursor + "|" + plan.afterCursor + text.slice(plan.end), expected + ";");
      }
    }
  }
  for (const text of [
    'const x = obj.data;',
    host + 'function f(Author: unknown) { Author.document; }',
    host + 'const x = Author.schema;',
    host + 'const x = Author.event;',
  ]) {
    const offset = text.indexOf(";", text.lastIndexOf("."));
    assert.equal(structural_input_plan(structural_editing_evidence("x.ts", "typescript", text), offset, "`",
      { insertSpaces: true, tabSize: 2 }), undefined, text);
  }
  for (const suffix of ["`<main", "`<main/>`;", "`<main ${value"]) {
    const prefix = host + "const x = Author.document";
    const text = prefix + suffix;
    assert.deepEqual(structural_input_plan(structural_editing_evidence("x.ts", "typescript", text), prefix.length, "`",
      { insertSpaces: true, tabSize: 2 }), { start: prefix.length, end: prefix.length + 1, beforeCursor: "`", afterCursor: "" });
  }
});

check("Schema closer groups and complete Query indentation preserve structure", () => {
  const schema = authored("<hson:schema:data <\ndef:User <\n'name' <string>\n'age' <number>\n     >\n root ^{User} >>", "schema");
  const aligned = format(schema);
  assert.ok(aligned.includes("\n    >\n    root ^{User} >>"), aligned);
  assert.equal(format(aligned), aligned);
  const raw = '<hson:query\ndata:rows=?{store «rows»}\nnum:current=?{state «index»}\n<pick for::ix=^{rows}\nwhere={^{ix} IS ^{current}}\n   >>';
  const expected = '<hson:query\n  data:rows=?{store «rows»}\n  num:current=?{state «index»}\n  <pick for::ix=^{rows}\n    where={^{ix} IS ^{current}}\n>>';
  const options = { insertSpaces: true, tabSize: 2 };
  const mixed = (text: string) => applyEdits(text, structural_formatting_edits("/scratch.hson", "hson", text, options, undefined, "mixed"));
  assert.equal(mixed(raw), expected);
  assert.equal(mixed(expected), expected);
  assert.equal(mixed(raw.replace("IS", "???")), raw.replace("IS", "???"));
  const opaque = raw.replace("^{ix} IS ^{current}", "\n ^{ix} IS\n ^{current}\n");
  assert.ok(mixed(opaque).includes("where={\n ^{ix} IS\n ^{current}\n}"));
});

check("standalone receiving applications indent without changing compact source or literal arguments", () => {
  const options = {insertSpaces: true, tabSize: 2};
  const format = (source: string) => [...structural_formatting_edits("receiving.hson", "hson", source, options)]
    .reverse().reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
  const compact = "<count ?{local:COUNT_WORDS(?{draft «text»}) OR 0}>";
  assert.equal(format(compact), compact);
  const expanded = "<count ?{\nlocal:COUNT_WORDS(\n?{ draft «text» }\n) OR 0\n}>";
  const aligned = "<count ?{\n  local:COUNT_WORDS(\n    ?{ draft «text» }\n  ) OR 0\n}>";
  assert.equal(format(expanded), aligned);
  assert.equal(format(aligned), aligned);
  const literal = '<caption ?{\nlocal:LABEL(\n"line one\n  exact  line two"\n) OR ""\n}>';
  assert.equal(format(literal), literal.replace("\nlocal:", "\n  local:").replace('\n"line', '\n    "line').replace("\n) OR", "\n  ) OR"));
  const crlf = expanded.replaceAll("\n", "\r\n");
  assert.equal(format(crlf), aligned.replaceAll("\n", "\r\n"));
  assert.equal(format(expanded.replace("COUNT_WORDS(", "COUNT_WORDS (")), expanded.replace("COUNT_WORDS(", "COUNT_WORDS ("));
});


check("Enter indents a proven receiving application and its argument list", () => {
  const source = "<count ?{local:COUNT() OR 0}>";
  const evidence = structural_editing_evidence("/workspace/stats.hson", "hson", source);
  const options = {insertSpaces: true, tabSize: 2};
  assert.deepEqual(structural_newline_plan_from_evidence(evidence, source.indexOf("?{") + 2, options, "\n"),
    { beforeCursor: "\n  ", afterCursor: "" });
  assert.deepEqual(structural_newline_plan_from_evidence(evidence, source.indexOf("(") + 1, options, "\n"),
    { beforeCursor: "\n    ", afterCursor: "\n  " });
});

check("embedded receiving applications use host offsets and leave unrelated templates untouched", () => {
  const options = { insertSpaces: true, tabSize: 2 };
  for (const newline of ["\n", "\r\n"]) {
    const body = ['<count ?{', 'local:COUNT_WORDS(', '?{ draft «text» }', ') OR 0', '}>'].join(newline);
    const before = [
      'import { hsonLiveMap as map } from "hson-live/livemap";',
      '// Typed alongside an astral character 🚀',
      'const unrelated = { hson: `' + body + '` };',
      'const live = map.create({',
      '  stats: { hson: `' + body + '` },',
      '});',
    ].join(newline);
    const aligned = ['<count ?{', '    local:COUNT_WORDS(', '      ?{ draft «text» }', '    ) OR 0', '  }>'].join(newline);
    const start = before.lastIndexOf(body);
    const formatting = (text: string, range?: { start: number; end: number }) =>
      applyEdits(text, structural_formatting_edits("/workspace/receiving.ts", "typescript", text, options, range));
    const expected = before.slice(0, start) + aligned + before.slice(start + body.length);
    assert.equal(formatting(before), expected);
    assert.equal(formatting(expected), expected);
    assert.equal(formatting(before, { start, end: start + body.length }), expected);
    assert.equal(formatting(before, { start: 0, end: start }), before);
  }
});

check("embedded receiving Enter requires a literal under the admitted constructor syntax", () => {
  const options = { insertSpaces: true, tabSize: 2 };
  const source = [
    'import { hsonLiveMap as map } from "hson-live";',
    'function build() {',
    '  return map.create({stats: {hson: `<count ?{local:COUNT() OR 0}>`}});',
    '}',
  ].join("\n");
  const evidence = (text: string) => structural_editing_evidence("/workspace/receiving.ts", "typescript", text);
  assert.deepEqual(structural_newline_plan_from_evidence(evidence(source), source.indexOf("?{") + 2, options, "\n"),
    { beforeCursor: "\n    ", afterCursor: "" });
  assert.deepEqual(structural_newline_plan_from_evidence(evidence(source), source.indexOf("COUNT(") + 6, options, "\n"),
    { beforeCursor: "\n      ", afterCursor: "\n    " });
  for (const unowned of [
    source.replace("function build()", "function build(map: unknown)"),
    source.replace("hson-live", "other"),
    source.replace('OR 0', 'OR ${value}'),
    source.replace('COUNT()', 'CO\\u0055NT()'),
    source.replace('map.create', 'map.admit'),
  ]) {
    assert.equal(evidence(unowned).regions.some(region => region.executableData !== undefined), false);
  }
});

check("Part-local executables use the same checked application indentation", () => {
  const text = [
    'import { Hson } from "hson-live/hson";',
    'const part = Hson.part`<hson:part:p str:label=%{title} str:status=?{local:FORMAT(',
    ' ^{label}',
    ' ) OR "waiting"',
    ' } "^{status}"/>`;',
  ].join("\r\n");
  const file = "/workspace/standing.ts";
  const options = {insertSpaces: true, tabSize: 2};
  const evidence = structural_editing_evidence(file, "typescript", text);
  assert.equal(editingLayout(text, evidence.regions[0]!).applications.length, 1);
  assert.deepEqual(structural_newline_plan_from_evidence(evidence, text.indexOf("FORMAT(") + 7, options, "\r\n"),
    {beforeCursor: "\r\n    ", afterCursor: ""});
  const formatted = applyEdits(text, structural_formatting_edits(file, "typescript", text, options));
  assert.match(formatted, /\r\n    \^\{label\}\r\n  \) OR "waiting"/u);
});

check("ED10-C1 retains all twelve Document and Part recovery witnesses", () => {
  const shapes = [
    ['bare same line', 'title=${OPAQUE} /> />', 'HSON_INTERPOLATION_POSITION_INVALID', 36, 39],
    ['bare with all closes', 'title=${OPAQUE} /> /> />', 'HSON_INTERPOLATION_POSITION_INVALID', 36, 39],
    ['quoted missing outer', 'title="${OPAQUE}" /> />', 'HSON_CONTAINER_UNTERMINATED', 38, 41],
    ['quoted with all closes', 'title="${OPAQUE}" /> /> />', 'admitted', 38, 41],
    ['quoted then invalid attribute', 'title="${OPAQUE}" id=oops /> />', 'HSON_ATTRIBUTE_QUOTES_REQUIRED', 46, 49],
    ['line-leading closer', 'title=${OPAQUE} />\n          />', 'HSON_INTERPOLATION_POSITION_INVALID', 36, 49],
  ] as const;
  const options = { insertSpaces: true, tabSize: 2 };
  const file = "/workspace/recovery.ts";
  for (const kind of ["document", "part"] as const) for (const [name, suffix, verdict, innerClose, middleClose] of shapes) {
    const marker = kind === "part" ? "hson:part:" : "";
    const body = '<' + marker + 'main <middle <span ' + suffix;
    const text = authored(body, kind);
    const label = kind + " " + name;
    const admission = () => runInNewContext("Hson." + kind + "`" + body + "`", { Hson, OPAQUE: 123 });
    if (verdict === "admitted") assert.doesNotThrow(admission, label);
    else assert.throws(admission, { code: verdict }, label);
    const evidence = structural_editing_evidence(file, "typescript", text);
    const region = evidence.regions[0]!;
    const source = editingLayout(text, region);
    const hole = text.indexOf('${OPAQUE}');
    assert.deepEqual(region.protectedRanges, [{ start: hole, end: hole + '${OPAQUE}'.length }], label);
    assert.equal(structural_input_plan(evidence, hole + 3, ">", options), undefined, label);
    const confirmed = name === "quoted with all closes" || name === "quoted missing outer";
    const pairs = [text.indexOf("<span"), text.indexOf("<middle")].map(open =>
      source.pairs.find(pair => pair.open?.start === open)!);
    assert.deepEqual(pairs.map(pair => pair.close?.start),
      [innerClose, middleClose].map(offset => region.bodyRange.start + marker.length + offset), label);
    assert.deepEqual(pairs.map(pair => pair.evidence), confirmed ? ["reader", "physical"] : ["provisional", "provisional"], label);
    for (const { close } of pairs) for (const [index, typed] of ["/", ">"].entries()) {
      assert.ok(close, label);
      const at = close.start + index;
      assert.deepEqual(structural_input_plan(evidence, at, typed, options),
        confirmed ? { start: at, end: at + 1, beforeCursor: typed, afterCursor: "" } : undefined, label);
    }
    if (!confirmed) {
      assert.deepEqual(structural_formatting_edits(file, "typescript", text, options), [], label);
      const at = pairs[1]!.close!.start;
      assert.deepEqual(structural_newline_plan_from_evidence(evidence, at, options, "\n"),
        { beforeCursor: "\n    ", afterCursor: "" }, label);
      assert.equal(source.frames.find(frame => frame.start === region.bodyRange.start)?.authoredCloser, undefined, label);
    }
  }
});

check("independently observed Document siblings retain closer authority after a malformed child", () => {
  const text = authored('<main <span title="${OPAQUE}" id=oops /> <strong title="ok"/> />');
  const evidence = structural_editing_evidence("/workspace/recovery.ts", "typescript", text);
  const later = text.indexOf("/>", text.indexOf("<strong"));
  const earlier = text.indexOf("/>", text.indexOf("<span"));
  const options = { insertSpaces: true, tabSize: 2 };
  assert.equal(structural_input_plan(evidence, earlier, "/", options), undefined);
  assert.deepEqual(structural_input_plan(evidence, later, "/", options),
    { start: later, end: later + 1, beforeCursor: "/", afterCursor: "" });
});

check("interrupted element endings keep subsequent edits tentative across nested recovery", () => {
  const file = "/workspace/interrupted-headers.ts";
  const options = { insertSpaces: true, tabSize: 2 };
  const sibling = '<strong title="ok"/>';
  const ambiguous = [
    'title=${OPAQUE} (oops />',
    'title=${OPAQUE} [oops />',
    'title=${OPAQUE} {([oops />',
    'title=${OPAQUE} «oops />',
    'title="${OPAQUE}" id=oops (oops />',
    'title="${OPAQUE}" id=oops [1] />',
    'id=oops >',
    'id=oops />',
    'id=oops <em title="unread"/> >',
  ];
  const exactOvertype = (at: number, typed: string) =>
    ({ start: at, end: at + 1, beforeCursor: typed, afterCursor: "" });

  for (const kind of ["document", "part"] as const) for (const header of ambiguous) {
    const marker = kind === "part" ? "hson:part:" : "";
    // Exercise a neighboring reader-owned sibling and two dependent closes.
    const body = '<' + marker + 'main <middle <span ' + header + ' ' + sibling
      + '\n          />\n        />';
    const text = authored(body, kind);
    const evidence = structural_editing_evidence(file, "typescript", text);
    const span = text.indexOf("<span");
    const siblingStart = text.indexOf(sibling);
    const siblingClose = siblingStart + sibling.length - 2;
    const middleClose = text.indexOf("/>", siblingClose + 2);
    const outerClose = text.indexOf("/>", middleClose + 2);
    for (let at = span; at < siblingStart; at++) {
      const typed = text[at]!;
      if ("/>]»})".includes(typed)) assert.equal(structural_input_plan(evidence, at, typed, options), undefined, body);
    }
    for (const [index, typed] of ["/", ">"].entries()) {
      assert.deepEqual(structural_input_plan(evidence, siblingClose + index, typed, options),
        exactOvertype(siblingClose + index, typed), body);
      for (const at of [middleClose, outerClose]) {
        assert.equal(structural_input_plan(evidence, at + index, typed, options), undefined, body);
      }
    }
    assert.deepEqual(structural_newline_plan_from_evidence(evidence, middleClose, options, "\n"),
      { beforeCursor: "\n    ", afterCursor: "" }, body);
    assert.deepEqual(structural_newline_plan_from_evidence(evidence, outerClose, options, "\n"),
      { beforeCursor: "\n  ", afterCursor: "" }, body);
    const hole = text.indexOf('${OPAQUE}');
    if (hole >= 0) {
      assert.deepEqual(evidence.regions[0]!.protectedRanges, [{ start: hole, end: hole + '${OPAQUE}'.length }], body);
      assert.equal(structural_input_plan(evidence, hole + 3, ">", options), undefined, body);
    }
    assert.deepEqual(structural_formatting_edits(file, "typescript", text, options, undefined, undefined, evidence.revision),
      [], body);
  }

  // A Part can own a compound closer even though the tentative child was
  // popped by a lone greater-than. Its unresolved position still guides Enter.
  const incomplete = authored("<hson:part:main <span id=oops >\n          ", "part").slice(0, -2);
  const evidence = structural_editing_evidence(file, "typescript", incomplete);
  const at = incomplete.length;
  assert.equal(structural_input_plan(evidence, at, ">", options), undefined);
  assert.deepEqual(structural_newline_plan_from_evidence(evidence, at, options, "\n"),
    { beforeCursor: "\n  ", afterCursor: "" });

  const valid = authored('<hson:part:main <span id="ok"/>\n          />', "part");
  const validEvidence = structural_editing_evidence(file, "typescript", valid);
  const close = valid.lastIndexOf("/>");
  assert.deepEqual(structural_input_plan(validEvidence, close, "/", options),
    { start: close - 10, end: close + 1, beforeCursor: "/", afterCursor: "" });
});

check("empty structural editing evidence retains the versioned formatting revision", () => {
  const cache = new StructuralDocumentEvidenceCache(8, structural_editing_evidence);
  const fileName = "/workspace/empty-structure.ts";
  const plain = 'export const value = "ordinary";';
  const tagged = 'import { Hson } from "hson-live";\nconst value = Hson.event`<hson:event on:input\n:text:str=^{input.target.value}\n>`;';
  const get = (version: number, text: string) =>
    cache.get("file://" + fileName, version, fileName, "typescript", text);
  const old = get(1, plain);
  assert.equal(old.revision.input.version, 1);
  assert.deepEqual(old.regions, []);
  assert.equal(get(1, plain), old);
  assert.deepEqual(structural_formatting_edits(fileName, "typescript", plain,
    { insertSpaces: true, tabSize: 2 }, undefined, undefined, old.revision), []);
  const current = get(2, tagged);
  assert.notEqual(current.revision, old.revision);
  assert.equal(current.regions[0]?.revision, current.revision);
  assert.deepEqual(get(1, plain).regions, []);
  assert.equal(get(2, tagged), current);
  const field = tagged.indexOf(":text");
  assert.deepEqual(structural_formatting_edits(fileName, "typescript", tagged,
    { insertSpaces: true, tabSize: 2 }, undefined, undefined, current.revision),
    [{ start: field, end: field, text: "  " }]);
});

check("audit E uses one argument continuation in standalone and attached Events", () => {
  const event = [
    "<hson:event on:key:down",
    "str:keypress=^{key.key} num:keycode=1 bool:isShift=true",
    "{local:LOG_KEYSTROKES(",
    "^{keypress} <'details' [^{keycode},^{isShift}]>",
    ")}",
    ">",
  ];
  const file = "/workspace/layout.ts";
  for (const newline of ["\n", "\r\n"]) for (const unit of ["  ", "    ", "\t"]) for (const attached of [false, true]) {
    const options = { insertSpaces: unit !== "\t", tabSize: unit === "\t" ? 8 : unit.length };
    const margin = "\t ";
    const kind = attached ? "part" : "event";
    const left = attached ? ["<hson:part:section", "event:edit={"] : [];
    const right = attached ? ["}", "<span \"sibling\"/>", "/>"] : [];
    const sourceLines = [...left, ...event, ...right];
    const source = sourceLines.join(newline);
    const admission = (body: string) => runInNewContext("Hson." + kind + "`" + body + "`", { Hson });
    assert.doesNotThrow(() => admission(source), source);
    const host = 'import { Hson } from "hson-live";' + newline + margin + "const value = Hson." + kind + "`";
    const unformatted = host + source + "`;";
    const formatted = format(unformatted, options.insertSpaces, options.tabSize);
    const nesting = attached ? 2 : 0;
    const levels = [...(attached ? [0, 1] : []), ...[0, 1, 1, 2, 1, 0].map(level => level + nesting),
      ...(attached ? [0, 1, 0] : [])];
    const expectedLines = sourceLines.slice(0, left.length + 4).map((line, index) =>
      index === 0 ? line : margin + unit.repeat(levels[index]!) + line);
    expectedLines.push(margin + (attached ? ")}>}" : ")}>"));
    if (attached) expectedLines.push(margin + unit + '<span "sibling"/>', margin + "/>");
    const expected = host + expectedLines.join(newline) + "`;";
    assert.equal(formatted, expected);
    assert.doesNotThrow(() => admission(formatted.slice(host.length, -2)));
    assert.equal(format(formatted, options.insertSpaces, options.tabSize), formatted);
    const evidence = structural_editing_evidence(file, "typescript", unformatted);
    const afterOpen = unformatted.indexOf("LOG_KEYSTROKES(") + "LOG_KEYSTROKES(".length;
    assert.deepEqual(structural_newline_plan_from_evidence(evidence, afterOpen, options, newline),
      { beforeCursor: newline + margin + unit.repeat(nesting + 2), afterCursor: "" });
    const closer = unformatted.indexOf(")}");
    assert.deepEqual(structural_input_plan(evidence, closer, ")", options),
      { start: closer, end: closer + 1, beforeCursor: margin + unit.repeat(nesting + 1) + ")", afterCursor: "" });
    // Prefix the next line with incomplete arguments and use the reached argument site.
    const partial = unformatted.slice(0, afterOpen) + "`;";
    assert.deepEqual(structural_newline_plan_from_evidence(structural_editing_evidence(file, "typescript", partial),
      afterOpen, options, newline), { beforeCursor: newline + margin + unit.repeat(nesting + 2), afterCursor: "" });
  }
});

check("audit P keeps the compact Event and attachment returns at the Part header base", () => {
  const options = { insertSpaces: true, tabSize: 4 };
  const file = "/workspace/layout.ts";
  const lines = ["<hson:part:section", "event:edit={", "<hson:event on:input", ":text:str=^{input.target.value}", ">}"];
  const source = authored(lines.join("\n"), "part");
  const aligned = authored(lines.map((line, index) => "    ".repeat([0, 1, 2, 3, 0][index]!) + line).join("\n"), "part");
  assert.equal(format(aligned, true, 4), aligned);
  const damaged = aligned.replace("\n>}", "\n       >}");
  const evidence = structural_editing_evidence(file, "typescript", damaged);
  const root = evidence.regions[0]!;
  const layout = editingStructuralLayout(damaged, root);
  const closer = damaged.indexOf(">}");
  const group = layout.closerGroup(closer);
  assert.equal(group?.returnTo, 0);
  assert.equal(group?.authoredCloser, true);
  assert.deepEqual(group?.members.map(member => member.role), ["header", "attachment"]);
  assert.equal(layout.position(damaged.indexOf("event:edit")).role, "header");
  const start = closer - 7;
  assert.deepEqual(structural_input_plan(evidence, closer + 1, "}", options),
    { start, end: closer + 2, beforeCursor: ">}", afterCursor: "" });
  assert.equal(format(damaged, true, 4), aligned);
  // The outer syntax is deliberately incomplete. Completing it leaves the run compact.
  assert.equal(format(source.replace(">}`", ">}\n/>`"), true, 4), aligned.replace(">}`", ">}/>`"));
});

check("executable Query arguments, structured operands and fallback share return anchors", () => {
  const options = { insertSpaces: true, tabSize: 4 };
  const source = [
    "<hson:query ?{", "local:READ(", "<", "x 1", "y false", ">",
    "?{calibration «label»}", ") OR", "<value 0>", "}>",
  ].join("\r\n");
  const expected = source.split("\r\n").map((line, index) =>
    "    ".repeat([0, 1, 2, 3, 3, 2, 2, 1, 2, 0][index]!) + line).join("\r\n");
  assert.doesNotThrow(() => runInNewContext("Hson.query`" + source + "`", { Hson }));
  const text = authored(source, "query");
  assert.equal(format(text, true, 4), authored(expected, "query"));
  const evidence = structural_editing_evidence("/workspace/query.ts", "typescript", text);
  for (const [token, depth] of [["?{", 1], ["READ(", 2], [") OR", 2]] as const) {
    const at = text.indexOf(token) + token.length;
    assert.deepEqual(structural_newline_plan_from_evidence(evidence, at, options, "\r\n"),
      { beforeCursor: "\r\n" + "    ".repeat(depth), afterCursor: "" });
  }
  const partial = text.slice(0, text.indexOf("READ(") + "READ(".length);
  assert.deepEqual(structural_newline_plan_from_evidence(
    structural_editing_evidence("/workspace/partial.ts", "typescript", partial), partial.length, options, "\r\n"),
    { beforeCursor: "\r\n        ", afterCursor: "" });
});

check("current Schema definitions, joins, refinements and terminators keep their compiled meaning", () => {
  const source = [
    "<hson:schema:data <",
    "def:A <",
    "'name' <string minlen=1 ..>",
    ">",
    "def:B <",
    "'age' <number int min=0 ..>",
    ">",
    "root <join [^{A}, ^{B}]>",
    ">>",
  ].join("\n");
  const admit = (value: string) => runInNewContext("Hson.schema`" + value + "`", { Hson }).toHson();
  const original = admit(source);
  const expected = [
    "<hson:schema:data <",
    "\t\tdef:A <",
    "\t\t\t'name' <string minlen=1 ..>",
    "\t\t>",
    "\t\tdef:B <",
    "\t\t\t'age' <number int min=0 ..>",
    "\t\t>",
    "\t\troot <join «^{A}, ^{B}»>",
    ">>",
  ].join("\n");
  const formatted = format(authored(source, "schema"), false, 4);
  assert.equal(formatted, authored(expected, "schema"));
  assert.equal(admit(expected), original);
  assert.equal(format(formatted, false, 4), formatted);
  assert.throws(() => admit(source.replace("min=0 ..>", "min=0 ...>")));
});

check("Part layout keeps maintained HTML, SVG and CSS and forwarded operands through quoted host content", () => {
  const source = [
    "<hson:part:section obj:settings=?{settings} obj:packet=?{packet OR <x 0>} num:rate=%{rate}",
    '<div #meter .panel aria-label="?{settings «label» OR "unavailable"}"',
    'title="first',
    '   exact ${OPAQUE}',
    '   last"',
    '--distance="?{settings «width» OR 0}px"',
    '/>',
    '<svg .meter aria-label="?{settings «label»}" --distance="?{settings «width» OR 0}px"/>',
    '<hson-part lib:at=leaf :packet:obj=^{packet} :rate:num=^{rate}/>',
    '/>',
  ].join("\r\n");
  const admit = (value: string) => runInNewContext("Hson.part`" + value + "`", { Hson, OPAQUE: "< > }" }).document;
  const original = admit(source);
  const text = authored(source, "part");
  const formatted = format(text, true, 4);
  assert.ok(formatted.includes("\r\n    <div #meter .panel"));
  assert.ok(formatted.includes('\r\n        title="first\r\n   exact ${OPAQUE}\r\n   last"'));
  assert.ok(formatted.includes("\r\n    <svg .meter"));
  assert.ok(formatted.includes("\r\n    <hson-part lib:at=leaf :packet:obj=^{packet} :rate:num=^{rate}/>"));
  const start = formatted.indexOf("<hson:part:section");
  assert.equal(admit(formatted.slice(start, -2)), original);
  assert.equal(format(formatted, true, 4), formatted);
  const evidence = structural_editing_evidence("/workspace/layout.ts", "typescript", formatted);
  const hole = formatted.indexOf('${OPAQUE}');
  assert.equal(structural_newline_plan_from_evidence(evidence, hole + 3, { insertSpaces: true, tabSize: 4 }, "\r\n"), undefined);
});

check("mixed Scratchpad joins split closers at the final return anchor", () => {
  const body = '<hson:part:section\n  event:edit={\n    <hson:event on:input\n      :text:str=^{input.target.value}\n        >}\n/>';
  const options = { insertSpaces: true, tabSize: 2 };
  const align = (source: string) => applyEdits(source,
    structural_formatting_edits("/workspace/mixed.hson", "hson", source, options, undefined, "mixed"));
  const compact = body.replace("        >}\n/>", ">}/>");
  assert.equal(align(body), compact);
  assert.equal(align(body.replace(">}", ">\n}")), compact);
  assert.equal(align(compact), compact);
});

check("the audit indentation matrix converges to the intended layout under each indentation policy", () => {
  const fixtures = [
    ["M", "event", ["<hson:event on:pointer:move", "throttle=16", ":x:num=^{pointer.clientX}", ":y:num=^{pointer.clientY}", ">"],
      [0, 1, 1, 1, 0]],
    ["E", "event", ["<hson:event on:key:down", "str:keypress=^{key.key} num:keycode=1 bool:isShift=false",
      "{local:LOG_KEYSTROKES(", "^{keypress} ^{keycode} ^{isShift}", ")}", ">"], [0, 1, 1, 2, 0],
      ["<hson:event on:key:down", "str:keypress=^{key.key} num:keycode=1 bool:isShift=false",
        "{local:LOG_KEYSTROKES(", "^{keypress} ^{keycode} ^{isShift}", ")}>"]],
    ["P", "part", ["<hson:part:section", "event:edit={", "<hson:event on:input", ":text:str=^{input.target.value}", ">", "}", "/>"],
      [0, 1, 2, 3, 0], ["<hson:part:section", "event:edit={", "<hson:event on:input", ":text:str=^{input.target.value}", ">}/>"]],
    ["X", "part", ["<hson:part:output", "event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX}>}", "num:d=?{",
      "local:DISTANCE(", "?{move «x»}", ") OR 0", "}", '"^{d}"', "/>"], [0, 1, 1, 2, 3, 2, 1, 1, 0]],
    ["Query", "query", ["<hson:query data:slides=?{deckData «slides»} num:current=?{deckState «currentSlide»}",
      "<pick for::ix=^{slides} where={^{ix} IS ^{current}}>", ">"], [0, 1, 0]],
    ["Schema", "schema", ["<hson:schema:data <", "def:A <'age' <number int min=0 ..>>", "def:B <'name' <string minlen=2>>",
       "def:Joined <join [^{A}, ^{B}]>", "def:Refined <ref ^{Joined} 'age' <number min=2>>", "root ^{Refined}", ">", ">"],
      [0, 2, 2, 2, 2, 2, 0], ["<hson:schema:data <", "def:A <'age' <number int min=0 ..>>", "def:B <'name' <string minlen=2>>",
        "def:Joined <join «^{A}, ^{B}»>", "def:Refined <ref ^{Joined} 'age' <number min=2>>", "root ^{Refined}", ">>"]],
    ["Data", "data", ["<a [1,", "2] b <c 1", "d 2>>"], [0, 1, 2, 2, 2], ["<", "a «1,", "2» b <", "c 1", "d 2>>"]],
    ["Document", "document", ["<p", 'title="Hello"', '<b "hi"/>', "/>"], [0, 1, 1, 0]],
  ] as const;
  const meaning = (body: string, kind: string) => {
    const key = (value: unknown) => JSON.stringify(value, (name, item) => {
      const at = typeof item === "number" || item && typeof item.index === "number";
      if (at && ["header", "start", "end", "actionStart", "keyStart", "keyEnd", "closeArguments"].includes(name)) return;
      return item instanceof Map ? [...item] : item;
    });
    switch (kind) {
      case "event": return key(parse_named_document_event(body));
      case "query": return key(parse_authored_query(body));
      case "schema": {
        const result = compile_hson_schema_declaration(body);
        assert.ok(result.ok, body);
        return key(result.value.orderedDefinition);
      }
      case "part": {
        const {root, events} = parse_authored_document_library(body);
        const part = root.$_content[0];
        assert.ok(part && typeof part === "object" && "$_attrs" in part);
        const attrs = {...part.$_attrs};
        const application = attrs["num:d"];
        if (typeof application === "string") attrs["num:d"] = key(read_executable_application(application, true));
        return key([{...root, $_content: [{...part, $_attrs: attrs}]}, events]);
      }
      case "document": return key(parse_authored_document_library(body).root);
      default: return key(parse_hson(body));
    }
  };
  let total = 0;
  for (const [name, kind, lines, levels, layout = lines] of fixtures) for (const eol of ["\n", "\r\n"]) for (const unit of ["  ", "    ", "\t"]) {
    for (const tagged of [false, true]) for (let variant = 0; variant < 12; variant++) {
      const source = lines.map((line, j) => j === 0 ? line : " ".repeat((11 * variant + 5 * j) % 13) + line).join(eol);
      const margin = tagged ? unit === "  " ? "" : "\t " : "";
      const host = tagged ? 'import { Hson } from "hson-live";' + eol + margin + "const value = Hson." + kind + "`" : "";
      const tail = tagged ? "`;" : "";
      const expected = layout.map((line, j) => (j ? margin : "") + unit.repeat(levels[j]!) + line).join(eol);
      const options = {insertSpaces: unit !== "\t", tabSize: unit === "\t" ? 8 : unit.length};
      const formatEdits = (text: string) => structural_formatting_edits(tagged ? "/audit.ts" : "/audit.hson",
        tagged ? "typescript" : "hson", text, options, undefined, tagged ? undefined : "mixed");
      const original = host + source + tail;
      const edits = formatEdits(original);
      assert.ok(edits.every((edit, index) => index === 0 || edits[index - 1]!.end <= edit.start));
      const actual = applyEdits(original, edits);
      const label = [name, tagged, JSON.stringify(eol), JSON.stringify(unit), variant].join(" ");
      assert.equal(actual, host + expected + tail, label);
      assert.equal(meaning(source, kind), meaning(expected, kind), label);
      assert.deepEqual(formatEdits(actual), [], label);
      total++;
    }
  }
  assert.equal(total, 1152);
});

check("safe closer chains respect comments, blank lines, range and atomic closes", () => {
  const body = '<main\n<section\n<p\n"title"\n />\n       />\n\n       />';
  const expected = '<main\n  <section\n    <p\n      "title"\n  />/>\n\n/>';
  assert.equal(format(authored(body, "document")), authored(expected, "document"));
  const commented = body.replace(" />\n       />", " /> // separate\n       />");
  assert.equal(format(authored(commented, "document")),
    authored(expected.replace("  />/>", "    /> // separate\n  />"), "document"));
  const text = authored(body, "document");
  const start = text.indexOf("       />");
  const edits = structural_formatting_edits("/range.ts", "typescript", text, {insertSpaces: true, tabSize: 2}, {start, end: start + 9});
  assert.deepEqual(edits, [{start, end: start + 7, text: "  "}]);
  assert.equal(applyEdits(text, edits).slice(0, start), text.slice(0, start));
});

check("framing is verified across host slots and independent inner quotes", () => {
  const slots = "$" + "{first} $" + "{second}";
  for (const eol of ["\n", "\r\n"]) {
    const content = '    typed ^{field."quote"} and \\"escape\\"  ';
    const body = ['<hson:part:section obj:field=%{field}', '<p title="', '    exact attribute  ', '  "',
      '"', content, "    " + slots, '  "', '/>', '/>'].join(eol);
    const expected = ['<hson:part:section obj:field=%{field}', '  <p title="', '    exact attribute  ', '  "',
      '    "', content, "    " + slots + '"', '/>/>'].join(eol);
    const text = authored(body, "part");
    assert.equal(format(text), authored(expected, "part"));
    assert.equal(format(authored(expected, "part")), authored(expected, "part"));
    for (const [first, second] of [["", ""], ["  ", "\n"], ["😀", '^{fake."name"}']]) {
      const evaluate = (value: string) => runInNewContext("Hson.part`" + value + "`", {Hson, first, second}).document;
      assert.equal(evaluate(body), evaluate(expected));
    }
    for (const literal of ['"first' + eol + '  "', '"' + eol + '    first\\n' + eol + ' ' + eol + '  "',
      '"' + eol + '  "', '"' + eol + '  ' + eol + '  "']) {
      const source = ["<", "value " + literal, "other 1", ">"].join(eol);
      assert.equal(format(authored(source, "data")), authored(["<", "  value " + literal, "  other 1", ">"].join(eol), "data"));
    }
  }
});

check("recoverable child and sibling layout survives damaged enclosing source", () => {
  const partial = '<hson:part:section\n event:edit={\n   <hson:event on:input\n    :text:str=^{input.target.value}\n        >\n  }';
  const formatted = '<hson:part:section\n  event:edit={\n    <hson:event on:input\n      :text:str=^{input.target.value}\n>}';
  assert.equal(format(authored(partial, "part")), authored(formatted, "part"));
  assert.equal(format(authored(formatted, "part")), authored(formatted, "part"));
  const child = '<a [1,\n       2] b <c 1\n       d 2>';
  assert.equal(format(authored(child, "data")), authored("<a [1,\n    2] b <c 1\n    d 2>", "data"));
  const broken = '<main <middle <span title=${OPAQUE} />\n          />';
  assert.equal(format(authored(broken, "document")), authored(broken, "document"));
  const mixed = '<oops\n\n<hson:event on:click\n  {local:OK(\n1 false\n )}\n  >';
  const edits = structural_formatting_edits("/mixed.hson", "hson", mixed, {insertSpaces: true, tabSize: 2}, undefined, "mixed");
  assert.equal(applyEdits(mixed, edits), '<oops\n\n<hson:event on:click\n  {local:OK(\n    1 false\n)}>');
});

check("partially read applications retain exact closed arguments and independent siblings", () => {
  const cases = [
    ["query", '<hson:query ?{\nlocal:READ(\n<\n        name "label"\n          >\n?{draft OR ',
      '<hson:query ?{\nlocal:READ(\n    <\n      name "label"\n    >\n?{draft OR '],
    ["part", "<hson:part:section\n  num:d=?{\n  local:COUNT(\n1\n  ) OR 0\n           }",
      "<hson:part:section\n  num:d=?{\n    local:COUNT(\n      1\n    ) OR 0\n  }"],
    ["document", '<main\n <broken id=oops />\n  <strong title="ok"\n      <b\n"fine"\n          />\n   />\n            />',
      '<main\n <broken id=oops />\n  <strong title="ok"\n    <b\n      "fine"\n  />/>\n            />'],
    ["event", '<hson:event on:change\n  {local:REPORT(\n"\n    alpha\n    beta\n  "\n)\n}\n>',
      '<hson:event on:change\n  {local:REPORT(\n    "\n    alpha\n    beta"\n)}>'],
  ] as const;
  for (const [kind, before, after] of cases) {
    assert.equal(format(authored(before, kind)), authored(after, kind));
    assert.equal(format(authored(after, kind)), authored(after, kind));
  }
  assert.equal(parse_named_document_event(cases[3][1]).args.length, parse_named_document_event(cases[3][2]).args.length);
});

check("independently admitted Document siblings normalize their reached opener and return anchors", () => {
  const root = '<broken id=oops/>\n    <b\n  "ok"\n    />';
  const expectedRoot = '<broken id=oops/>\n<b\n  "ok"\n/>';
  assert.equal(format(authored(root, "document")), authored(expectedRoot, "document"));
  const nested = '<main\n  <broken id=oops/>\n      <b\n"ok"\n      />\n          />';
  const expectedNested = '<main\n  <broken id=oops/>\n  <b\n    "ok"\n  />\n          />';
  assert.equal(format(authored(nested, "document")), authored(expectedNested, "document"));
  assert.equal(format(authored(expectedNested, "document")), authored(expectedNested, "document"));
});

check("a wider selection retains formatting of a fully selected array beside a partial pair", () => {
  const source = "<a [ 1 , 2 ] b [ 3 , 4 ]>";
  const start = source.indexOf("["), first = source.indexOf("]") + 1, next = source.lastIndexOf("[") + 1;
  for (const end of [first, next]) {
    const edits = structural_formatting_edits("/range.hson", "hson", source, {insertSpaces: true, tabSize: 2}, {start, end});
    assert.ok(edits.every(edit => edit.start >= start && edit.end <= end));
    const output = applyEdits(source, edits);
    assert.equal(output, "<a «1,2» b [ 3 , 4 ]>");
    assert.deepEqual(parse_hson(output), parse_hson(source));
  }
});

check("typing uses reached array and attachment sites with independently occupied operands", () => {
  const options = { insertSpaces: true, tabSize: 2 };
  for (const [kind, marked, typed, expected] of [
    ["data", "<row [1,|]>", "[", "<row [1,«|»]>"],
    ["data", "<row |]>", "[", "<row [|]>"],
    ["data", "<row |»>", "[", "<row «|»>"],
    ["data", "<row «1|", "]", "<row «1»|"],
    ["data", "<row |1 broken", "[", undefined],
    ["data", "<first | second \"unfinished", "[", undefined],
    ["data", "<row |   ${fn('[]')}>", "[", undefined],
    ["data", "<row |>", '"', '<row "|">'],
    ["data", '<row "|">', '"', '<row ""|>'],
    ["part", "<hson:part:main event:go={|}/>", "<", "<hson:part:main event:go={<|>}/>"],
    ["part", "<hson:part:main event:go={|", "<", "<hson:part:main event:go={<|>"],
    ["part", "<hson:part:main event:go={|>}/>", "<", "<hson:part:main event:go={<|>}/>"],
    ["part", "<hson:part:main event:go={|>", "<", "<hson:part:main event:go={<|>"],
    ["part", "<hson:part:main event:go={|>/>", "<", "<hson:part:main event:go={<|>/>"],
    ["part", "<hson:part:main event:go={| >unreached}/>", "<", undefined],
    ["part", "<hson:part:main event:go={| />", "<", "<hson:part:main event:go={<|> />"],
    ["part", "<hson:part:main event:go={|<hson:event on:click {local:f()}>}/>", "<", undefined],
    ["part", "<hson:part:main event:go=|/>", "{", "<hson:part:main event:go={|}/>"],
    ["part", "<hson:part:main <hson-part :items:arr={|}/>", "[", "<hson:part:main <hson-part :items:arr={«|»}/>"],
    ["document", "<main style=|/>", "<", "<main style=<|>/>"],
    ["document", "<main style=<width |>/>", "<", "<main style=<width <|>>/>"],
    ["document", '<main style=<width |>/>', '"', '<main style=<width "|">/>'],
    ["schema", "<hson:schema:data <root <join |>>>", "[", "<hson:schema:data <root <join «|»>>>"],
    ["schema", "<hson:schema:data <root <join |[<string>, <number>]>>>", "[", undefined],
    ["schema", "<hson:schema:data <root <number |>>>", "[", undefined],
    ["schema", "<hson:schema:data <root <join |>>>", '"', undefined],
    ["schema", "<hson:schema:data <root <join |>>>", "<", undefined],
    ["event", "<hson:event on:click :n:data={|} :m:num=broken", "[", "<hson:event on:click :n:data={«|»} :m:num=broken"],
    ["event", "<hson:event on:click {local:f|}>", "(", "<hson:event on:click {local:f(|)}>"],
    ["event", "<hson:event on:click {local:f(|)}>","[", "<hson:event on:click {local:f(«|»)}>"],
    ["event", "<hson:event on:click {local:f(|false)}>","[", undefined],
    ["query", "<hson:query ?{local:f(?{store |}) OR 0}>", "[", "<hson:query ?{local:f(?{store «|»}) OR 0}>"],
    ["query", "<hson:query ?{local:f(0) OR |}>", "[", "<hson:query ?{local:f(0) OR «|»}>"],
    ["query", "<hson:query arr:rows=?{rows} <pick for:x=^{rows} where= |>>", "{", "<hson:query arr:rows=?{rows} <pick for:x=^{rows} where= {|}>>"],
    ["query", "<hson:query arr:rows=?{rows} <pick for:x=^{rows} where= | {^{x} IS 1}>>", "{", undefined],
    ["query", "<hson:query invalid where= |>", "{", undefined],
    ["query", "<hson:query ?{store OR |}>", "[", "<hson:query ?{store OR «|»}>"],
    ["query", "<hson:query ?{store OR |}>", '"', '<hson:query ?{store OR "|"}>'],
    ["query", '<hson:query ?{store OR "|"}>', '"', '<hson:query ?{store OR ""|}>'],
    ["query", '<hson:query ?{local:f(?{store OR "|"}) OR 0}>', '"', '<hson:query ?{local:f(?{store OR ""|}) OR 0}>'],
    ["query", "<hson:query ?{store OR «1|»}>", "]", "<hson:query ?{store OR «1»|}>"],
    ["part", '<hson:part:main "^{a.\"some|key\"}"/>', "[", '<hson:part:main "^{a.\"some[|key\"}"/>'],
  ] as const) {
    const input = authored(marked, kind);
    const offset = input.indexOf("|");
    const text = input.replace("|", "");
    const evidence = structural_editing_evidence("/workspace/input.ts", "typescript", text);
    const plan = structural_input_plan(evidence, offset, typed, options);
    const result = plan === undefined ? undefined : text.slice(0, plan.start) + plan.beforeCursor + "|" + plan.afterCursor + text.slice(plan.end);
    assert.equal(result, expected === undefined ? undefined : authored(expected, kind), marked);
    if (plan?.generated?.closer) {
      const changed = result!.replace("|", "");
      const changedEvidence = structural_editing_evidence("/workspace/input.ts", "typescript", changed);
      assert.equal(structural_generated_pair_at(changedEvidence, result!.indexOf("|"), plan.generated), true, marked);
    }
  }

  for (const [mode, before, expected] of [
    ["data", "<row |", "<row «|»"],
    ["mixed", "<broken [\n\n<hson:part:main event:go={|}/>", "<broken [\n\n<hson:part:main event:go={<|>}/>"],
    ["mixed", "<hson:schema:data <root <tuple |>>>", "<hson:schema:data <root <tuple «|»>>>"],
  ] as const) {
    const offset = before.indexOf("|"), text = before.replace("|", "");
    const evidence = structural_editing_evidence("input.hson", "hson", text, mode);
    const plan = structural_input_plan(evidence, offset, mode === "mixed" && before.includes("event:") ? "<" : "[", options);
    assert.ok(plan, before);
    assert.equal(text.slice(0, plan.start) + plan.beforeCursor + "|" + plan.afterCursor + text.slice(plan.end), expected);
  }
});

check("typing the last close returns an entire compact group to its outer anchor", () => {
  const options = { insertSpaces: true, tabSize: 2 };
  for (const kind of ["document", "part"]) {
    const text = authored('<main\n  <child\n  />', kind);
    const evidence = structural_editing_evidence("/workspace/input.ts", "typescript", text);
    assert.equal(structural_input_plan(evidence, text.lastIndexOf("`"), ">", options), undefined, kind);
  }
  for (const [body, kind, key, expected] of [
    ["<hson:event on:click {local:f(«\n       |»)}>", "event", "]", "<hson:event on:click {local:f(«\n»|)}>"],
    ["<hson:event on:click {local:f(«\n       |»)}>", "event", "»", "<hson:event on:click {local:f(«\n»|)}>"],
    ["<row «\r\n  »|", "data", ">", "<row «\r\n»>|"],
    ["<row «\n  »\n  |", "data", ">", "<row «\n»>|"],
    ["<row «\n  » // keep\n  |", "data", ">", "<row «\n  » // keep\n>|"],
    ["<main\n  <child\n  />/|", "document", ">", "<main\n  <child\n/>/>|"],
    ["<hson:event\n  on:click\n  {local:f(\n  )}|", "event", ">", "<hson:event\n  on:click\n  {local:f(\n)}>|"],
  ] as const) {
    const marked = authored(body + "\n", kind);
    const text = marked.replace("|", "");
    const evidence = structural_editing_evidence("/workspace/input.ts", "typescript", text);
    const result = structural_input_plan(evidence, marked.indexOf("|"), key, options);
    assert.ok(result, body);
    assert.equal(text.slice(0, result.start) + result.beforeCursor + "|" + result.afterCursor + text.slice(result.end), authored(expected + "\n", kind));
  }
});

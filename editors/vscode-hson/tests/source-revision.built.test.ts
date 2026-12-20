import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { produce_document_diagnostics } from "../src/document-diagnostics.js";
import { HsonBindingCache, binding_definition_at } from "../src/binding-intelligence.js";
import { hson_delimiter_depths } from "../src/delimiter-depth.js";
import { HsonEditorCompletionCache } from "../src/editor-completion.js";
import { hson_highlights, load_hson_grammar } from "../src/highlighting.js";
import { AppearanceSpanCache, regionalTokens } from "../src/appearance-spans.js";
import { scratchpadCompletions } from "../src/scratchpad-completion.js";
import { forget_source_revision, source_region, source_revision, type SourceRevision } from "../src/source-revision.js";
import { StructuralDocumentEvidenceCache, structural_editing_evidence } from "../src/structural-editing.js";
import { create_hson_source_program } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { Hson } from "../../../src/hson-authoring.js";

const M = '<hson:event on:pointer:move\n  throttle="16"\n  :x:num=^{pointer.clientX}\n  :y:num=^{pointer.clientY}\n>';
const I = '<output hson:part event:move={' + M + '}/>';
const P = '<section hson:part\n  event:edit={\n    <hson:event on:input\n      :text:str=^{input.target.value}\n>}';
const E = '<hson:event on:key:down\n  str:keypress=^{key.key} num:keycode="1" bool:isShift="true" bool:isRepeat="false"\n  {local:LOG_KEYSTROKES(\n    ^{keypress} ^{keycode} ^{isShift} ^{isRepeat}\n  )}\n>';
const B = '<section hson:part part:optional data:blocks=%{blocks} <hson-part for:each=^{blocks} at=^{each.kind} :block:data=^{each}/>/>';
const X = '<output hson:part event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX}>} num:d=?{local:DISTANCE(?{move «x»}) OR 0} "^{d}"/>';
const vertical = '<output hson:part str:caption=%{caption} title="😀 CAPTION"\n'
  + '  event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX} :label:str=^{caption?}>}\n'
  + '  num:d=?{local:DISTANCE(?{move «x»}) OR 0} "^{d}"/>';

const bare = '<div hson:part obj:settings=?{settings}\n--x // before\n= // after\n\n^{settings."x}y"}// trailing /> ignored\n#meter .panel --next="blue" title="caption"/>';
const composed = '<svg hson:part #meter .first .second aria-label="?{settings «label» OR \\"none\\"}" --distance="?{settings «color» OR 0}px ?{settings «width» OR 1}px"/>';
const cssChoice = '<div hson:part --distance="?{settings «color» OR 0}px"/>';

function input(body: string, tagged = false, kind = "part", version = 1) {
  const fileName = tagged ? "/workspace/source.ts" : "/workspace/scratchpad.hson";
  const text = tagged ? 'import { Hson } from "hson-live/hson";\nconst value = Hson.' + kind + '`' + body + '`;'
    : body;
  return {fileName, text, uri: "file://" + fileName, version,
    languageId: tagged ? "typescript" as const : "hson" as const, ...(tagged ? {} : {mixedScratchpad: true as const})};
}

function structures(revision: SourceRevision) {
  return revision.host === undefined
    ? revision.regions.map(region => revision.structure(source_region(region, region.kind)))
    : [...revision.host.tags.sources, ...revision.host.tags.interpolated].map(source => revision.structure(
      source_region(source.bodyRange, source.authoringKind, revision.host?.tags.interpolated.find(item => item === source)?.substitutionRanges)));
}

function assertPairs(revision: SourceRevision) {
  const {text} = revision.input;
  for (const structure of structures(revision)) {
    const offsets = new Set<number>();
    const lexical = [...structure.tokens, ...structure.trivia].sort((a, b) => a.start - b.start);
    for (const [index, range] of lexical.entries()) {
      assert.ok(range.start >= 0 && range.end <= text.length && range.start < range.end);
      if (index > 0) assert.ok(lexical[index - 1]!.end <= range.start);
      const holes = revision.host?.tags.interpolated.flatMap(source => source.substitutionRanges) ?? [];
      assert.ok(holes.every(hole => range.end <= hole.start || hole.end <= range.start));
    }
    for (const {open, close} of structure.pairs) {
      for (const range of [open, close]) if (range !== undefined) {
        assert.ok(range.start >= 0 && range.end <= text.length && range.start < range.end, JSON.stringify(range));
        for (let i = range.start; i < range.end; i++) {
          assert.equal(offsets.has(i), false, "duplicate physical ownership at " + i);
          offsets.add(i);
        }
      }
    }
  }
}

test("audit declarations and recovered children keep equivalent owners and diagnostics", () => {
  for (const [body, kind] of [[M, "event"], [I, "part"], [P, "part"], [E, "event"], [B, "part"], [X, "part"]]) {
    for (const tagged of [false, true]) {
      const doc = input(body!, tagged, kind);
      const revision = source_revision(doc);
      const [structure] = structures(revision);
      assert.ok(structure?.pairs.some(pair => pair.role === "angle" && pair.open));
      assert.equal(structure.events.length, body === B ? 0 : 1);
      assert.equal(produce_document_diagnostics(doc).filter(issue => issue.code === "HSON_EVENT_REFERENCE_INVALID").length, 0);
      assertPairs(revision);
    }
  }
  for (const tagged of [false, true]) {
    const document = input(P.replace("input.target.value", "input.bad"), tagged);
    assert.equal(produce_document_diagnostics(document).filter(issue => issue.code === "HSON_EVENT_REFERENCE_INVALID").length, 1);
  }
});

test("attachment, application, and path survive a neighboring hole and missing Part closer", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  for (const tagged of [false, true]) for (const eol of ["\n", "\r\n"]) for (const complete of [true, false]) {
    const body = (complete ? vertical : vertical.slice(0, -2)).replaceAll("\n", eol)
      .replace("CAPTION", tagged ? '${["<", "}", "😀"].join("")}' : "caption");
    const document = input(body, tagged);
    const revision = source_revision(document);
    assert.equal(source_revision({...document}), revision);
    const [structure] = structures(revision);
    assert.ok(structure);
    assert.equal(structure.events.length, 1);
    const event = structure.events[0]!;
    assert.equal(event.complete, true);
    assert.equal(document.text.slice(event.range.start, event.range.start + 11), "<hson:event");
    assert.ok(event.observation?.spans.some(span => span.role === "referenceRoot"));
    assert.ok(structure.pairs.some(pair => pair.role === "attachment" && pair.open?.start === event.attachment && pair.close));
    assert.ok(structure.pairs.some(pair => pair.role === "path" && pair.open && pair.close));
    assert.ok(structure.pairs.some(pair => pair.role === "application" && pair.open && pair.close));
    assert.ok(structure.pairs.some(pair => pair.role === "arguments" && pair.open && pair.close));
    assert.ok(structure.pairs.some(pair => pair.role === "angle" && pair.open?.start === event.scope && Boolean(pair.close) === complete));
    const highlights = tagged ? hson_highlights(grammar, document.fileName, document.text, {revision})
      : regionalTokens(grammar, document.text, "all", revision);
    assert.ok(highlights.some(token => token.construct === "event.head"));
    assert.ok(highlights.some(token => token.construct === "reference.path" &&
      document.text.slice(token.range.start, token.range.end) === "x"));
    const holes = revision.host?.tags.interpolated[0]?.substitutionRanges ?? [];
    for (const hole of holes) assert.ok(highlights.every(({range}) => range.end <= hole.start || hole.end <= range.start));
    const evidence = structural_editing_evidence(document.fileName, document.languageId, document.text, tagged ? undefined : "mixed", revision);
    assert.equal(evidence.regions.filter(region => region.parentRegion !== undefined).length, 1);
    assert.equal(hson_delimiter_depths(grammar, evidence).filter(item => item.range.start === event.range.start).length, 1);
    assertPairs(revision);
  }
});

test("recoverable prefix ranges remain bounded in both hosts, with positive siblings and completion", () => {
  const incomplete = '<button hson:part event:move={<hson:event on:po>}';
  for (const tagged of [false, true]) {
    for (let index = 0; index <= vertical.length; index++) assertPairs(source_revision(input(vertical.slice(0, index), tagged)));
    const document = input(incomplete, tagged);
    const offset = document.text.indexOf("on:po") + 5;
    const proposals = tagged ? new HsonEditorCompletionCache().complete(document.fileName, document.text, document.version, offset)
      : scratchpadCompletions(document.text, offset, source_revision(document));
    assert.ok(proposals.some(item => item.candidate.label.startsWith("on:pointer")), JSON.stringify(proposals));
  }
  const siblings = source_revision(input(I + "\n" + I + "\n" + M));
  assert.deepEqual(siblings.regions.map(region => region.kind), ["part", "part", "event"]);
  assert.equal(structures(siblings).flatMap(structure => structure.events).length, 3);
  const multiple = P.replace("input.target.value", "input.bad") + " event:move={" + M + "}";
  for (const tagged of [false, true]) {
    const doc = input(multiple, tagged);
    const [structure] = structures(source_revision(doc));
    assert.ok(structure);
    assert.equal(structure.events.length, 2);
    assert.ok(structure.events.every(event => event.confidence === "framed"));
    assert.equal(produce_document_diagnostics(doc).filter(issue => issue.code === "HSON_EVENT_REFERENCE_INVALID").length, 1);
  }
});

test("effective GFX classification follows exact keys and multiple maintained choices", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  assert.doesNotThrow(() => Hson.part`<div hson:part --distance="?{settings «color» OR 0}px"/>`);
  for (const tagged of [false, true]) for (const body of [bare, cssChoice, composed]) {
    const document = input(body, tagged);
    const revision = source_revision(document);
    const tokens = tagged ? hson_highlights(grammar, document.fileName, document.text, {revision})
      : regionalTokens(grammar, document.text, "all", revision);
    const spelling = (start: number, end: number) => document.text.slice(start, end);
    if (body === bare) {
      assert.ok(tokens.some(({range, construct}) => construct === "reference.member" && spelling(range.start, range.end) === '"x}y"'));
      assert.ok(tokens.some(({range, type}) => type === "hsonComment" && spelling(range.start, range.end).includes("trailing")));
      for (const name of ["meter", "panel", "--next"]) assert.ok(tokens.some(({range, type}) =>
        type !== "hsonString" && spelling(range.start, range.end) === name), name);
    } else {
      const choices = body === composed ? 3 : 1;
      assert.equal(tokens.filter(token => token.construct === "query.operator").length, choices);
      assert.equal(tokens.filter(token => token.construct === "reference.path").length, choices);
      assert.equal(tokens.filter(({range, construct}) => construct === "reference.maintained.marker" && spelling(range.start, range.end) === "?").length, choices);
    }
    assertPairs(revision);
  }
});

test("binding proof, host authority, coordinate mapping, and lifecycle", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const bindings = new HsonBindingCache();
  const appearance = new AppearanceSpanCache(bindings);
  const structural = new StructuralDocumentEvidenceCache(8, structural_editing_evidence);
  const document = input(X);
  const old = source_revision(document);
  const evidence = structural.get(document.uri, document.version, document.fileName, document.languageId, document.text, "mixed");
  assert.equal(evidence.regions[0]?.revision, old);
  const snapshot = bindings.get(document);
  assert.equal(snapshot.revision, old);
  assert.equal(binding_definition_at(snapshot, X.lastIndexOf("{d") + 1)?.target.start, X.indexOf("num:d") + 4);
  assert.equal(appearance.getConstructs(grammar, document), appearance.getConstructs(grammar, document));
  const next = {...document, version: document.version + 1, text: document.text + "\n// change"};
  assert.notEqual(source_revision(next), old);
  const current = bindings.get(next);
  assert.equal(bindings.withPartEvents(snapshot, [2]), snapshot);
  assert.notEqual(bindings.get(document), current);
  assert.equal(bindings.get(next), current);
  assert.equal(source_revision(next), current.revision);
  const nextEvidence = structural.get(next.uri, next.version, next.fileName, next.languageId, next.text, "mixed");
  structural.get(document.uri, document.version, document.fileName, document.languageId, document.text, "mixed");
  assert.equal(structural.get(next.uri, next.version, next.fileName, next.languageId, next.text, "mixed"), nextEvidence);
  // A late request for the preceding revision cannot displace the current entry.
  assert.notEqual(source_revision(document), current.revision);
  assert.equal(source_revision(next), current.revision);
  const distinctMode = {...next, mixedScratchpad: undefined, authoringMode: "data" as const};
  assert.notEqual(source_revision(distinctMode), current.revision);
  for (let index = 0; index < 9; index++) source_revision({...next, uri: "scratch:/independent-" + index});
  assert.notEqual(source_revision(next), current.revision);
  const reopened = source_revision(next);
  forget_source_revision(next.uri);
  assert.notEqual(source_revision(next), reopened);
  const text = 'import { hson } from "hson-live";\nconst a=hson.fromHson("<value \\u0031>"); const b="<not hson>";';
  const staticInput = {...input("", true), text};
  const staleProgram = create_hson_source_program(staticInput.fileName, text + "\n// earlier text");
  assert.equal(source_revision(staticInput, staleProgram).host, undefined);
  assert.deepEqual(produce_document_diagnostics({...staticInput, sourceProgram: staleProgram}), []);

  const mapped = hson_highlights(grammar, staticInput.fileName, staticInput.text, {revision: source_revision(staticInput)});
  assert.ok(mapped.some(token => token.type === "hsonNumber" && text.slice(token.range.start, token.range.end) === "\\u0031"));
  assert.ok(mapped.every(token => token.range.end < text.indexOf("<not hson>")));
  const markdown = source_revision({languageId: "markdown", fileName: "/workspace/readme.md", text: '😀\r\n  ```hson\r\n  <a 1>\r\n  ```\r\n'});
  assert.equal(markdown.markdownFences[0]?.indentation, "  ");
});

test("production name recognition preserves Part ownership with quoted and escaped root names", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  for (const [name, decoded] of [
    ["output", "output"], ["'output'", "output"], [String.raw`'out\u0070ut'`, "output"], [String.raw`'out\'put'`, "out'put"],
  ]) {
    const body = '<' + name + ' hson:part event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX}>}'
      + ' num:d=?{local:DISTANCE(?{move «x»}) OR 0} "^{d}"/>';
    for (const tagged of [false, true]) {
      const doc = input(body, tagged);
      const [layout] = structures(source_revision(doc));
      assert.equal(layout?.frames[0]?.tag, decoded);
      assert.equal(layout?.frames[0]?.partDefinition, true);
      assert.equal(layout?.events[0]?.complete, true);
      assert.ok(layout?.pairs.some(pair => pair.role === "application" && pair.close));
      assert.ok(layout?.pairs.some(pair => pair.role === "arguments" && pair.close));
      assert.equal(binding_definition_at(new HsonBindingCache().get(doc), doc.text.lastIndexOf("^{d}") + 2)?.target.start,
        doc.text.indexOf("num:d") + 4);
      assert.deepEqual(produce_document_diagnostics(doc), []);
      const damaged = input(body.replace("pointer.clientX", "pointer.bad").slice(0, -2), tagged);
      const issues = produce_document_diagnostics(damaged);
      assert.deepEqual(issues.map(issue => [issue.code, damaged.text.slice(issue.range.start, issue.range.end)]), [
        ["HSON_CONTAINER_UNTERMINATED", "<"], ["HSON_EVENT_REFERENCE_INVALID", "^{pointer.bad}"],
      ]);
      const tokens = tagged ? hson_highlights(grammar, doc.fileName, doc.text) : regionalTokens(grammar, doc.text, "all");
      assert.ok(tokens.some(token => token.construct === "event.head"));
    }
  }
});

test("an Event Data operand closes locally in Event, Part and Document frames", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const event = '<hson:event on:pointer:move :packet:data= // gap\r\n {<object [<inner 1>,2]>}>';
  const part = '<output hson:part event:move={' + event + '} "caption"/>';
  for (const [body, kind] of [[event, "event"], [part, "part"], [part, "document"], [part.slice(0, -2), "part"]]) {
    for (const tagged of [false, true]) {
      const doc = input(body!, tagged, kind);
      const revision = source_revision(doc);
      const [layout] = structures(revision);
      assert.ok(layout);
      assertPairs(revision);
      const eventStart = doc.text.indexOf(event);
      const operand = doc.text.indexOf("{<object");
      const operandClose = doc.text.indexOf("}>", operand);
      const pair = layout.pairs.find(pair => pair.role === "eventData");
      assert.deepEqual(pair?.open, {start: operand, end: operand + 1});
      assert.deepEqual(pair?.close, {start: operandClose, end: operandClose + 1});
      assert.equal(pair?.owner, operand);
      assert.equal(layout.frames.find(frame => frame.start === operand)?.parent, eventStart);
      assert.equal(layout.pairs.find(pair => pair.open?.start === eventStart)?.close?.start, operandClose + 1);
      assert.equal(layout.events[0]?.confidence, "framed");
      const attachment = doc.text.indexOf("={<hson:event");
      if (attachment >= 0) {
        assert.equal(layout.pairs.find(pair => pair.open?.start === attachment + 1)?.close?.start, operandClose + 2);
        assert.equal(layout.pairs.find(pair => pair.open?.start === doc.text.indexOf("<output"))?.close?.start,
          body!.endsWith("/>") ? doc.text.indexOf("/>") : undefined);
      }
      const evidence = structural_editing_evidence(doc.fileName, doc.languageId, doc.text, tagged ? undefined : "mixed", revision);
      const depth = hson_delimiter_depths(grammar, evidence);
      for (const [spelling, closing, delta, level] of [
        ["<hson:event", "}>", 1, 1], ["<object", "]>", 1, 2], ["[", ",2]", 2, 3], ["<inner", ">,2", 0, 4],
      ] as const) {
        const open = doc.text.indexOf(spelling);
        const close = doc.text.indexOf(closing, open) + delta;
        assert.equal(layout.pairs.find(pair => pair.open?.start === open)?.close?.start, close);
        for (const at of [open, close]) {
          assert.deepEqual(depth.filter(item => item.range.start === at).map(item => [item.depth, item.unexpected]),
            [[level + Number(attachment >= 0), false]]);
        }
      }
    }
  }
});

test("maintained choice observes production trivia and preserves invalid fallback diagnostics", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  for (const gap of [" ", " // comment\n ", "\t// one\r\n // two\r\n "]) for (const tagged of [false, true]) {
    const body = '<div hson:part num:x=?{settings «x»' + gap + 'OR 0} "^{x}"/>';
    const doc = input(body, tagged);
    const revision = source_revision(doc);
    const [layout] = structures(revision);
    const choice = layout?.references[0];
    assert.equal(choice?.alternativeStart, doc.text.indexOf("OR 0"));
    assert.equal(choice?.closingStart, doc.text.indexOf("0}") + 1);
    const tokens = tagged ? hson_highlights(grammar, doc.fileName, doc.text) : regionalTokens(grammar, doc.text, "all");
    assert.ok(tokens.some(token => token.construct === "query.operator" && token.range.start === choice?.alternativeStart));
    assert.ok(tokens.some(token => token.type === "hsonNumber" && token.range.start === doc.text.indexOf("0}")));
    assert.deepEqual(produce_document_diagnostics(doc), []);
    for (const invalid of [body.replace("OR 0}", "OR }"), body.slice(0, body.indexOf("OR") + 2)]) {
      assert.ok(produce_document_diagnostics(input(invalid, tagged)).length > 0);
    }
  }
});

test("revision correspondence confines completion edits to the caret's literal segment", () => {
  const spelling = String.raw`<main title="😀 \u0061 BEFORE` + '${"host"}' + 'AFTER" />\r\n';
  const doc = input(spelling, true, "document");
  const revision = source_revision(doc);
  const site = revision.host?.tags.interpolated[0];
  assert.ok(site);
  const correspondence = revision.template(site);
  const before = doc.text.indexOf("BEFORE"), after = doc.text.indexOf("AFTER");
  const beforeEdit = correspondence.editAt(before), afterEdit = correspondence.editAt(after);
  assert.ok(beforeEdit && afterEdit);
  assert.equal(correspondence.text.includes(String.raw`😀 \u0061`), true);
  assert.equal(correspondence.text.endsWith("\n"), true);
  assert.equal(beforeEdit.offset + "BEFORE".length, afterEdit.offset);
  assert.deepEqual(afterEdit.toHost({start: afterEdit.offset, end: afterEdit.offset + 5}), {start: after, end: after + 5});
  assert.equal(beforeEdit.toHost({start: beforeEdit.offset, end: afterEdit.offset + 5}), undefined);
  assert.equal(afterEdit.toHost({start: beforeEdit.offset, end: afterEdit.offset + 5}), undefined);
  const inHole = doc.text.indexOf('"host"') + 2;
  assert.equal(correspondence.editAt(inHole), undefined);
  const cache = new HsonEditorCompletionCache();
  assert.deepEqual(cache.complete(doc.fileName, doc.text, doc.version, inHole), []);
  const data = input(String.raw`<label "😀 \u0061 ` + '${"word"}' + '"\r\n value | >', true, "data", 2);
  const caret = data.text.indexOf("|");
  const edits = cache.complete(data.fileName, data.text.replace("|", ""), data.version, caret);
  assert.deepEqual(edits.find(edit => edit.candidate.label === "true")?.range, {start: caret, end: caret});
});

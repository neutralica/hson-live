import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import ts from "typescript";
import { produce_document_diagnostics } from "../src/document-diagnostics.js";
import { HsonBindingCache, binding_definition_at } from "../src/binding-intelligence.js";
import { delimiterDepths } from "../src/delimiter-depth.js";
import { HsonEditorCompletionCache } from "../src/editor-completion.js";
import { hson_highlights, load_hson_grammar } from "../src/highlighting.js";
import { AppearanceSpanCache, regionalTokens } from "../src/appearance-spans.js";
import { scratchpadCompletions } from "../src/scratchpad-completion.js";
import { forget_source_revision, source_region, source_revision, type SourceRevision } from "../src/source-revision.js";
import { StructuralDocumentEvidenceCache, editingLayout, structural_editing_evidence, structural_formatting_edits, structural_input_plan } from "../src/structural-editing.js";
import { create_hson_source_program } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { Hson } from "../../../src/hson-authoring.js";

const M = '<hson:event on:pointer:move\n  throttle=16\n  :x:num=^{pointer.clientX}\n  :y:num=^{pointer.clientY}\n>';
const I = '<output hson:part event:move={' + M + '}/>';
const P = '<section hson:part\n  event:edit={\n    <hson:event on:input\n      :text:str=^{input.target.value}\n>}';
const E = '<hson:event on:key:down\n  str:keypress=^{key.key} num:keycode=1 bool:isShift=true bool:isRepeat=false\n  {local:LOG_KEYSTROKES(\n    ^{keypress} ^{keycode} ^{isShift} ^{isRepeat}\n  )}\n>';
const B = '<section hson:part part:optional data:blocks=%{blocks} <hson-part for:each=^{blocks} lib:at=^{each.kind} :block:data=^{each}/>/>';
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
    assert.equal(evidence.regions.filter(region => region.parentRegion === undefined)
      .flatMap(region => [...delimiterDepths(editingLayout(evidence.text, region)).values()]).filter(item => item.range.start === event.range.start).length, 1);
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
      const key = document.text.indexOf('"x}y"');
      assert.deepEqual(tokens.filter(({range}) => range.start >= key && range.end <= key + 5)
        .map(({range, construct}) => [spelling(range.start, range.end), construct]),
      [['"', "string.quotes"], ["x}y", "reference.selector"], ['"', "string.quotes"]]);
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

/** Drive the production tag with the same literal spelling used by each editor host. */
function literal(body: string): TemplateStringsArray {
  const raw = Object.freeze([body.replace(/\r\n?/g, "\n")]);
  return Object.freeze(Object.assign([...raw], {raw}));
}

test("production name recognition preserves Part ownership with quoted and escaped root names", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const event = 'event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX}>}';
  for (const [name, decoded, header] of [
    ["output", "output", " hson:part " + event],
    ["'output'", "output", " hson:part " + event],
    ["'output'", "output", "hson:part " + event],
    [String.raw`'res\u0075lt'`, "result", "hson:part " + event],
    [String.raw`'re\'sult'`, "re'sult", "// trivia\r\nhson:part " + event],
    ["'preview'", "preview", ' title="caption"hson:part ' + event],
    ["'preview'", "preview", " " + event + "hson:part"],
  ]) {
    const body = '<' + name + header + ' num:d=?{local:DISTANCE(?{move «x»}) OR 0} "^{d}"/>';
    assert.doesNotThrow(() => Hson.part(literal(body)), body);
    for (const tagged of [false, true]) {
      const doc = input(body, tagged);
      const [layout] = structures(source_revision(doc));
      assert.equal(layout?.frames[0]?.tag, decoded);
      assert.equal(layout?.frames[0]?.partDefinition, true);
      assert.equal(layout?.events[0]?.complete, true);
      assert.equal(layout?.events[0]?.scope, doc.text.indexOf("<" + name));
      assert.equal(layout?.events[0]?.range.start, doc.text.indexOf("<hson:event"));
      assert.ok(layout?.pairs.some(pair => pair.role === "application" && pair.close));
      assert.ok(layout?.pairs.some(pair => pair.role === "arguments" && pair.close));
      assert.equal(binding_definition_at(new HsonBindingCache().get(doc), doc.text.lastIndexOf("^{d}") + 2)?.target.start,
        doc.text.indexOf("num:d") + 4);
      assert.deepEqual(produce_document_diagnostics(doc), []);
      const damaged = input(body.replace("pointer.clientX", "pointer.bad").slice(0, -2), tagged);
      const issues = produce_document_diagnostics(damaged);
      assert.deepEqual(issues.map(issue => [issue.code, damaged.text.slice(issue.range.start, issue.range.end)]), [
        ["HSON_CONTAINER_UNTERMINATED", "<"], ["HSON_EVENT_REFERENCE_INVALID", "^{pointer.bad}"],
      ], JSON.stringify({tagged, body}));
      const tokens = tagged ? hson_highlights(grammar, doc.fileName, doc.text) : regionalTokens(grammar, doc.text, "all");
      assert.ok(tokens.some(token => token.construct === "event.head"));
    }
  }
});

test("an Event Data operand closes locally in Event, Part and Document frames", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const event = '<hson:event on:pointer:move :packet:data= // gap\r\n {<object [<inner 1>,2]>}>';
  const part = '<output hson:part event:move={' + event + '} "caption"/>';
  assert.doesNotThrow(() => Hson.event(literal(event)));
  assert.doesNotThrow(() => Hson.part(literal(part)));
  assert.doesNotThrow(() => Hson.document(literal(part)));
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
      const depth = evidence.regions.filter(region => region.parentRegion === undefined)
      .flatMap(region => [...delimiterDepths(editingLayout(evidence.text, region)).values()]);
      for (const [spelling, closing, delta, level] of [
        ["<hson:event", "}>", 1, 1], ["<object", "]>", 1, 2], ["[", ",2]", 2, 3], ["<inner", ">,2", 0, 4],
      ] as const) {
        const open = doc.text.indexOf(spelling);
        const close = doc.text.indexOf(closing, open) + delta;
        assert.equal(layout.pairs.find(pair => pair.open?.start === open)?.close?.start, close);
        for (const at of [open, close]) {
          assert.deepEqual(depth.filter(item => item.range.start === at).map(item => [item.depth, item.unmatched]),
            [[level + 2 * Number(attachment >= 0) + Number(level > 1), false]], JSON.stringify({tagged, body, spelling}));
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

test("nested maintained choices keep the branch facts before each incomplete cut", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const head = '<div hson:part num:x=';
  for (const gap of [" ", " // gap }\r\n "]) {
    const inner = '?{settings «inner»' + gap + 'OR' + gap + '0}';
    const choice = '?{settings «outer»' + gap + 'OR' + gap + inner + '}';
    for (const [applicationStart, applicationEnd] of [["", ""], ["?{local:SELECT(", ") OR 0}"], ["?{local:SELECT() OR" + gap, "}"]]) {
      const complete = head + applicationStart + choice + applicationEnd + ' "^{x}"/>';
      assert.doesNotThrow(() => Hson.part(literal(complete)), complete);
      const start = complete.indexOf(inner);
      const path = complete.indexOf("«inner»");
      const operator = complete.indexOf("OR", path);
      const fallback = start + inner.length - 2;
      const close = fallback + 1;
      const appClose = head.length + applicationStart.length + choice.length + applicationEnd.length;
      const cuts = [path, path + 1, path + "«inner»".length, operator, operator + 1, operator + 2,
        fallback, fallback + 1, close + 1, appClose - 1, appClose, complete.length];
      for (const cut of new Set(cuts)) for (const tagged of [false, true]) {
        const body = complete.slice(0, cut);
        const doc = input(body, tagged);
        const origin = doc.text.indexOf(head);
        const revision = source_revision(doc);
        const [layout] = structures(revision);
        const branch = layout?.references.find(reference => reference.start === origin + start);
        assert.ok(branch, JSON.stringify({tagged, body}));
        assert.equal(branch.pathOpenEnd, cut > path ? origin + path + 1 : undefined, body);
        assert.equal(branch.pathClose, cut >= path + "«inner»".length ? origin + path + "«inner".length : undefined, body);
        assert.equal(branch.alternativeStart, cut >= operator + 2 ? origin + operator : undefined, body);
        assert.equal(branch.closingStart, cut > close ? origin + close : undefined, body);
        assert.equal(layout?.pairs.find(pair => pair.open?.start === origin + path)?.owner,
          cut > path ? origin + start : undefined, body);
        if (cut > path) assert.equal(layout?.pairs.find(pair => pair.open?.start === origin + path)?.role, "path", body);
        if (cut >= operator + 2) {
          const tokens = tagged ? hson_highlights(grammar, doc.fileName, doc.text) : regionalTokens(grammar, doc.text, "all");
          assert.ok(tokens.some(token => token.construct === "query.operator" && token.range.start === origin + operator), body);
          assert.ok(layout?.checkpoints.some(site => site.owner === origin + start && site.offset === origin + operator + 2), body);
        }
        if (applicationStart) {
          const application = layout?.pairs.find(pair => pair.role === "application");
          assert.equal(application?.close?.start, cut >= appClose ? origin + appClose - 1 : undefined, body);
        }
        assertPairs(revision);
        if (cut < complete.length) assert.throws(() => Hson.part(literal(body)), body);
        else assert.deepEqual(produce_document_diagnostics(doc), []);
      }
    }
  }
});

test("Event Data insertion intervals are bounded independently of physical openers", () => {
  for (const tagged of [false, true]) for (const attached of [false, true]) {
    const prefix = attached ? "<'preview'hson:part event:move={" : "";
    const suffix = attached ? ">}/>" : ">";
    const start = prefix + '<hson:event on:click :value:data=';
    const kind = attached ? "part" : "event";
    for (const [marked, eligible] of [
      ["|", true], ["|" + suffix, true], ["| " + suffix, true], [" | " + suffix, true],
      ["\r\n  | " + suffix, true], [" // comment\r\n |" + suffix, true],
      [" // com|ment\r\n " + suffix, false], ["| :later:str=\"x\"" + suffix, true],
    ] as const) {
      const doc = input(start + marked.replace("|", ""), tagged, kind);
      const caret = doc.text.indexOf(start) + start.length + marked.indexOf("|");
      const evidence = structural_editing_evidence(doc.fileName, doc.languageId, doc.text, tagged ? undefined : "mixed");
      const plan = structural_input_plan(evidence, caret, "{", {insertSpaces: true, tabSize: 2});
      assert.equal(plan?.generated?.opener, eligible ? "{" : undefined, JSON.stringify({tagged, attached, marked}));
      if (eligible) assert.equal(plan?.generated?.closer, "}");
    }
    const body = start + ' \r\n{<object [1,2]>}' + suffix;
    assert.doesNotThrow(() => attached ? Hson.part(literal(body)) : Hson.event(literal(body)), body);
    const doc = input(body, tagged, kind);
    const revision = source_revision(doc);
    const [layout] = structures(revision);
    const operand = doc.text.indexOf("{<object");
    const gap = doc.text.indexOf(":value:data=") + ":value:data=".length;
    const pair = layout?.pairs.find(pair => pair.role === "eventData");
    assert.equal(pair?.owner, operand);
    assert.equal(pair?.open?.start, operand);
    assert.equal(pair?.close?.start, doc.text.indexOf("}>", operand));
    assert.deepEqual(layout?.eventDataSites, [{start: gap, end: operand, qualifier: "data", occupancy: "occupied",
      open: operand, uncertainClose: undefined}]);
    assertPairs(revision);

    if (tagged) {
      const protectedDoc = input(start + ' ${({value: "opaque"}).value}   ' + suffix, true, kind);
      const evidence = structural_editing_evidence(protectedDoc.fileName, protectedDoc.languageId, protectedDoc.text);
      for (const caret of [protectedDoc.text.indexOf("opaque"), protectedDoc.text.indexOf("}   ") + 2]) {
        assert.equal(structural_input_plan(evidence, caret, "{", {insertSpaces: true, tabSize: 2}), undefined);
      }
      assertPairs(source_revision(protectedDoc));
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

test("element header observations distinguish attached and structured operands from content", () => {
  const event = 'event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX}>}';
  const rest = ' num:d=?{local:DISTANCE(?{move «x»}) OR 0} "^{d}" <span "inside"/>/>';
  const variants = [
    ['style=<color "red">hson:part ' + event, ["style", "hson:part", "event:move"]],
    ['style=<width <value 2 unit "px">> // >\r\n hson:part ' + event, ["style", "hson:part", "event:move"]],
    ['hson:part style=<> ' + event, ["hson:part", "style", "event:move"]],
    ['title="preview"hson:part ' + event, ["title", "hson:part", "event:move"]],
    ['str:title=%{title} hson:part ' + event, ["str:title", "hson:part", "event:move"]],
    ['obj:settings=?{settings} hson:part ' + event, ["obj:settings", "hson:part", "event:move"]],
    [event + 'hson:part style=<color "red">', ["event:move", "hson:part", "style"]],
    ['#meter .panel hson:part --size="2px" ' + event, ["id", "class", "hson:part", "--size", "event:move"]],
  ] as const;
  for (const [header, names] of variants) {
    const body = "<'output' " + header + rest;
    assert.doesNotThrow(() => Hson.part(literal(body)), body);
    for (const tagged of [false, true]) {
      const doc = input(body, tagged);
      const revision = source_revision(doc);
      const [layout] = structures(revision);
      const root = doc.text.indexOf("<'output'");
      const headerObservation = layout?.elementHeaders.get(root);
      assert.equal(headerObservation?.name, "output", body);
      assert.deepEqual(headerObservation?.items.map(item => item.name), [...names, "num:d"], body);
      assert.equal(headerObservation?.contentStart, body.indexOf('"^{d}"'), body);
      assert.ok(headerObservation?.items.find(item => item.name === "event:move")?.value?.attachment, body);
      const style = headerObservation?.items.find(item => item.name === "style")?.value;
      if (style !== undefined) {
        assert.equal(style.form, "structured");
        const angle = layout?.pairs.find(pair => pair.open?.start === root + style.start);
        assert.equal(angle?.close?.start, root + style.end! - 1, body);
      }
      assert.equal(layout?.frames[0]?.partDefinition, true, body);
      assert.equal(layout?.events[0]?.scope, root, body);
      assert.equal(layout?.events[0]?.range.end, doc.text.indexOf(">}") + 1, body);
      assert.equal(layout?.pairs.find(pair => pair.open?.start === root)?.close?.start, root + body.length - 2);
      assert.equal(binding_definition_at(new HsonBindingCache().get(doc), doc.text.indexOf("^{d}") + 2)?.target.start,
        doc.text.indexOf("num:d") + 4, body);
      assert.deepEqual(produce_document_diagnostics(doc), [], body);
      assertPairs(revision);
      const damaged = input(body.replace("pointer.clientX", "pointer.bad").slice(0, -2), tagged);
      const issues = produce_document_diagnostics(damaged);
      assert.deepEqual(issues.map(issue => [issue.code, damaged.text.slice(issue.range.start, issue.range.end)]), [
        ["HSON_CONTAINER_UNTERMINATED", "<"], ["HSON_EVENT_REFERENCE_INVALID", "^{pointer.bad}"],
      ], body);
    }
  }

  for (const tagged of [false, true]) {
    const body = "<'output'hson:part style=<width <value 2";
    const doc = input(body, tagged);
    const [layout] = structures(source_revision(doc));
    const header = layout?.elementHeaders.get(doc.text.indexOf("<'output'"));
    assert.equal(header?.items.at(-1)?.value?.form, "structured");
    assert.equal(header?.items.at(-1)?.value?.end, undefined);
    assert.equal(header?.contentStart, undefined);
    assert.equal(layout?.frames[0]?.partDefinition, true);
    assert.throws(() => Hson.part(literal(body)));
  }
});

test("executable observers gate operator, argument and delimiter evidence on their grammar positions", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  const head = "<main hson:part num:x=";
  const choice = '?{settings «outer» OR ?{settings «"x}y".0» OR 0}}';
  const application = "?{local:SELECT";
  const variants = [
    {operand: application + "(4) OR// fallback\r\n " + choice + "}", admitted: true, operator: true, args: true, closed: true},
    {operand: application + "(4) // comment\n OR [<count 4>, 2]}", admitted: true, operator: true, args: true, closed: true},
    {operand: application + "(" + choice + " true) OR 0}", admitted: true, operator: true, args: true, closed: true},
    {operand: application + "(4) OR// fallback\r\n " + choice.slice(0, -2), admitted: false, operator: true, args: true, closed: false},
    {operand: application + "(4) ORder 0}", admitted: false, operator: false, args: true, closed: false},
    {operand: application + " OR " + choice, admitted: false, operator: false, args: false, closed: false},
    {operand: application + "(4 OR 0}", admitted: false, operator: false, args: false, closed: false},
    {operand: application + "(", admitted: false, operator: false, args: false, closed: false},
    {operand: application + "(4)", admitted: false, operator: false, args: true, closed: false},
  ];
  for (const {operand, admitted, operator, args, closed} of variants) for (const tagged of [false, true]) {
    const body = head + operand + (admitted ? ' "^{x}"/>' : "");
    if (admitted) assert.doesNotThrow(() => Hson.part(literal(body)), body);
    else assert.throws(() => Hson.part(literal(body)), body);
    const doc = input(body, tagged);
    const revision = source_revision(doc);
    const [layout] = structures(revision);
    const observed = layout?.applications[0];
    assert.ok(observed, body);
    const {origin, source} = observed;
    const at = (offset: number | undefined) => offset === undefined ? undefined : origin + offset;
    assert.equal(doc.text.slice(at(source.destination?.start), at(source.destination?.end)), "local:", body);
    assert.equal(doc.text.slice(at(source.name?.start), at(source.name?.end)), "SELECT", body);
    assert.equal(at(source.argumentsAt), doc.text.indexOf("SELECT") + "SELECT".length, body);
    assert.equal(source.argumentsOpen !== undefined, operand.includes("("), body);
    assert.equal(source.argumentsClose !== undefined, args, body);
    const operatorAt = operator ? doc.text.indexOf(" OR", doc.text.indexOf(")") + 1) + 1 : undefined;
    assert.equal(at(source.operator), operatorAt, body);
    assert.equal(layout?.pairs.find(pair => pair.role === "application")?.close?.start,
      closed ? doc.text.indexOf(operand) + operand.length - 1 : undefined, body);
    const tokens = tagged ? hson_highlights(grammar, doc.fileName, doc.text) : regionalTokens(grammar, doc.text, "all");
    const operators = tokens.filter(token => token.construct === "query.operator");
    if (operatorAt !== undefined) assert.ok(operators.some(token => token.range.start === operatorAt), body);
    else assert.equal(operators.length, 0, body);
    assert.equal(produce_document_diagnostics(doc).length === 0, admitted, body);
    assertPairs(revision);
  }
});

test("Event Data typing consults occupied sites and exact physical brace owners", () => {
  for (const tagged of [false, true]) for (const attached of [false, true]) {
    const prefix = attached ? "<main hson:part data:constant=%{constant} event:click={" : "";
    const suffix = attached ? "}/>" : "";
    const start = prefix + '<hson:event on:click :packet:data=';
    const kind = attached ? "part" : "event";
    for (const [marked, admitted, insert] of [
      ["|>", false, true], [" // gap\r\n\t| >", false, true],
      ["| \r\n {<payload [<count 4>,2]>}>", true, false], [" | {[1,2]}>", true, false],
      ["| // gap\n {", false, false], ["| ^{constant}>", true, false],
      ["// pro|tected\n >", false, false],
    ] as const) {
      const body = start + marked.replace("|", "") + (marked.endsWith(">") ? suffix : "");
      const admit = () => attached ? Hson.part(literal(body)) : Hson.event(literal(body));
      if (admitted) assert.doesNotThrow(admit, body);
      else assert.throws(admit, body);
      const doc = input(body, tagged, kind);
      const revision = source_revision(doc);
      const at = doc.text.indexOf(start) + start.length + marked.indexOf("|");
      const evidence = structural_editing_evidence(doc.fileName, doc.languageId, doc.text, tagged ? undefined : "mixed");
      const plan = structural_input_plan(evidence, at, "{", {insertSpaces: true, tabSize: 2});
      if (!insert) assert.equal(plan, undefined, body);
      else {
        assert.deepEqual(plan, {start: at, end: at, beforeCursor: "{", afterCursor: "}", generated: {opener: "{", closer: "}"}});
        const edited = input(start + marked.replace("|", "{}") + suffix, tagged, kind);
        const editedRevision = source_revision(edited);
        const [layout] = structures(editedRevision);
        const pair = layout?.pairs.find(pair => pair.role === "eventData");
        assert.equal(pair?.open?.start, at);
        assert.equal(pair?.owner, at);
        assert.equal(pair?.close?.start, at + 1);
        assertPairs(editedRevision);
      }
      assertPairs(revision);
    }

    if (attached) for (const operand of ["", "{1", "{[1,2]"]) {
      const body = start + operand + "}/>";
      const doc = input(body, tagged, kind);
      const revision = source_revision(doc);
      const [layout] = structures(revision);
      const brace = doc.text.indexOf("}/>");
      const attachment = layout?.pairs.find(pair => pair.role === "attachment");
      assert.equal(attachment?.close?.start, brace, body);
      assert.equal(layout?.pairs.find(pair => pair.role === "eventData")?.close, undefined, body);
      assert.equal(layout?.events[0]?.complete, false, body);
      assert.throws(() => Hson.part(literal(body)), body);
      const evidence = structural_editing_evidence(doc.fileName, doc.languageId, doc.text, tagged ? undefined : "mixed");
      assert.equal(structural_input_plan(evidence, brace, "{", {insertSpaces: true, tabSize: 2}), undefined, body);
      assertPairs(revision);
    }
  }
});

test("protected literal recovery keeps physical owners separate from grammar", () => {
  const opaque = '${({text: ">}/>"}).text}';
  const part = '<main hson:part ';
  const event = part + 'event:move={<hson:event on:click ';
  const cases = [
    [event + ':packet:data= ' + opaque + ' >}/>',['<main','={<hson:event','<hson:event'], ['/>','}/>','>}/>']],
    [event + ':packet:data= ' + opaque + ' {[1,2]}>}/>', ['<main','={<hson:event','<hson:event'], ['/>','}/>','>}/>']],
    [event + ':packet:data= ' + opaque + ' <nested 4> >}/>', ['<main','={<hson:event','<hson:event'], ['/>','}/>','>}/>']],
    [event + ':packet:data= {' + opaque + '} >}', ['<main','={<hson:event','<hson:event',':data= {'], [undefined,'>}', ' >}', '} >}']],
    [event + ':packet:data= ' + opaque + ' }/>', ['<main','={<hson:event','<hson:event'], ['/>',undefined,undefined]],
    [event + '{local:RUN(' + opaque + ')}>}/>', ['<main','={<hson:event','<hson:event','{local:', 'RUN('], ['/>','}/>','>}/>','}>}/>',')}>}/>']],
    [part + 'num:d=?{local:SELECT(' + opaque + ') OR 0}/>', ['<main','?{local:','SELECT('], ['/>','}/>',') OR 0}']],
    [part + 'num:d=?{local:SELECT(' + opaque + ' }/>', ['<main','?{local:','SELECT('], ['/>',undefined,undefined]],
  ] as const;
  for (const [body, opens, closes] of cases) {
    const doc = input(body, true);
    const revision = source_revision(doc);
    const [layout] = structures(revision);
    assert.ok(layout);
    const origin = doc.text.indexOf(body);
    const start = origin + body.indexOf(opaque);
    const end = start + opaque.length;
    assert.ok(layout.protectedRanges.some(range => range.start === start && range.end === end));
    assertPairs(revision);
    for (const [index, marker] of opens.entries()) {
      const openerDelta = marker === '={<hson:event' || marker === '?{local:' ? 1 : marker.endsWith('(') ? marker.length - 1
        : marker === ':data= {' ? marker.length - 1 : 0;
      const at = origin + body.indexOf(marker) + openerDelta;
      const pair = layout.pairs.find(candidate => candidate.open?.start === at);
      assert.ok(pair, marker + ' in ' + body);
      const closer = closes[index];
      const closeDelta = closer === '>}' || closer === ' >}' ? 1 : 0;
      assert.equal(pair.close?.start, closer === undefined ? undefined : origin + body.lastIndexOf(closer) + closeDelta, body);
      if (marker !== '<main') assert.equal(pair.evidence, closer === undefined ? "unknown" : "physical", body);
    }
    assert.ok(layout.events.every(child => child.range.end <= start && !child.complete), body);
    assert.ok(layout.applications.every(({origin,source}) => source.close === undefined && origin + source.end! <= start), body);
  }
});

test("nested executable endpoints upgrade after repair while provisional guides remain visible", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  for (const tagged of [false, true]) for (const key of ["01", "1", ""]) {
    const body = '<main hson:part num:d=?{local:SELECT(4) OR ?{settings «' + key + (key === "" ? "" : '»}}/>');
    const doc = input(body, tagged);
    const revision = source_revision(doc);
    const [layout] = structures(revision);
    assert.ok(layout);
    const pair = layout.pairs.find(item => item.role === "path");
    const reference = layout.pairs.find(item => item.role === "reference");
    assert.ok(pair?.open && reference?.open);
    assert.equal(pair.evidence, key === "1" ? "reader" : key === "" ? "expected" : "provisional");
    assert.equal(reference.evidence, pair.evidence);
    assert.equal(reference.close?.start, key === "" ? undefined : doc.text.lastIndexOf("}}"));
    const tokens = tagged ? hson_highlights(grammar, doc.fileName, doc.text) : regionalTokens(grammar, doc.text, "all");
    assert.ok(tokens.some(token => token.construct === "reference.pathDelimiters" && token.range.start === pair.open!.start));
    const evidence = structural_editing_evidence(doc.fileName, doc.languageId, doc.text, tagged ? undefined : "mixed", revision);
    assert.equal(delimiterDepths(layout).get(pair.open.start)?.role, "path");
    if (key === "") continue;
    for (const [at, typed] of [[pair.close!.start, "»"], [reference.close!.start, "}"]] as const) {
      const plan = structural_input_plan(evidence, at, typed, {insertSpaces: true, tabSize: 2});
      assert.equal(plan?.end, key === "1" ? at + 1 : undefined);
    }
  }
});

test("Event Data occupancy at opaque literal cutoffs is unknown for editing", () => {
  for (const attached of [false, true]) for (const suffix of ["", " {[1,2]}"]) {
    const parent = attached ? '<main hson:part event:receive={' : "";
    const head = parent + '<hson:event on:click :packet:data=';
    const doc = input(head + ' ${123}' + suffix + ' >' + (attached ? '}/>' : ''), true, attached ? "part" : "event");
    const at = doc.text.indexOf(head) + head.length;
    const revision = source_revision(doc);
    const [layout] = structures(revision);
    assert.equal(layout?.eventDataSites[0]?.occupancy, "unknown");
    const evidence = structural_editing_evidence(doc.fileName, doc.languageId, doc.text, undefined, revision);
    for (const caret of [at, at + 1, at + 3, at + ' ${123}'.length]) {
      assert.equal(structural_input_plan(evidence, caret, "{", {insertSpaces: true, tabSize: 2}), undefined);
    }
  }
});

test("protected recovery leaves competing suffix owners unresolved", () => {
  const prefix = '<main hson:part event:move={<hson:event on:click :packet:data= ';
  const hole = '${({text: ">}/>"}).text}';
  for (const [value, suffix, partCloses] of [
    ["", " <x/> >}/>", false],
    ["", " {<x/>} >}/>", false],
    ["", " <x >}/>", false],
    ["", " { >}/>", true],
    ["{", " >}/>", true],
    ["{", " }/>", true],
  ] as const) {
    const body = prefix + value + hole + suffix;
    const doc = input(body, true);
    const revision = source_revision(doc);
    const [layout] = structures(revision);
    assert.ok(layout);
    const origin = doc.text.indexOf(body);
    const cutoff = doc.text.indexOf(hole);
    const eventOpen = origin + body.indexOf("<hson:event");
    const attachmentOpen = eventOpen - 1;
    assert.deepEqual(layout.events.map(child => [child.range.start, child.range.end]), [[eventOpen, cutoff]], body);
    assert.ok(layout.protectedRanges.some(range => range.start === cutoff && range.end === cutoff + hole.length), body);
    for (const open of [eventOpen, attachmentOpen, ...(value ? [cutoff - 1] : [])]) {
      const pair = layout.pairs.find(candidate => candidate.open?.start === open);
      assert.equal(pair?.evidence, "unknown", body);
      assert.equal(pair?.close, undefined, body);
    }
    const part = layout.pairs.find(pair => pair.open?.start === origin);
    assert.equal(part?.close?.start, partCloses ? origin + body.length - 2 : undefined, body);
    assert.equal(part?.evidence, partCloses ? "physical" : "unknown", body);
    assert.ok(layout.pairs.every(pair => pair.evidence !== "reader" || pair.close!.end <= cutoff), body);
    assertPairs(revision);
  }
});

test("standalone Event recovery and editing use the same cutoff as attachments", () => {
  const options = {insertSpaces: true, tabSize: 2};
  for (const attached of [false, true]) {
    const parent = attached ? '<main hson:part event:move={' : '';
    const prefix = parent + '<hson:event on:click :packet:data= ';
    for (const [value, closer, expected] of [
      ['${123} { ', '>', 'unknown'],
      ['${123} {[1,2]} ', ']', 'provisional'],
      ['{[1,2]} ', ']', 'reader'],
      ['{[1,2]} ', '>', 'reader'],
    ] as const) {
      const body = prefix + value + (attached ? '>}/>' : '>');
      const doc = input(body, true, attached ? "part" : "event");
      const revision = source_revision(doc);
      const [layout] = structures(revision);
      assert.ok(layout);
      const at = closer === "]" ? doc.text.indexOf("]") : doc.text.indexOf(attached ? ">}/>" : ">`");
      const pair = closer === "]" ? layout.pairs.find(candidate => candidate.close?.start === at)
        : layout.pairs.find(candidate => candidate.open?.start === doc.text.indexOf("<hson:event"));
      assert.equal(pair?.evidence, expected);
      const evidence = structural_editing_evidence(doc.fileName, doc.languageId, doc.text, undefined, revision);
      const plan = structural_input_plan(evidence, at, closer, options);
      assert.equal(plan?.end, expected === "reader" ? at + 1 : undefined);
    }
  }
});

test("suffix reference spelling carries no reader or operator authority", () => {
  for (const attached of [false, true]) {
    const parent = attached ? '<main hson:part event:move={' : '';
    const body = parent + '<hson:event on:click :packet:data= ${123} ^{pointer.bad} OR ?{settings «key»}>'
      + (attached ? '}/>' : '');
    const doc = input(body, true, attached ? "part" : "event");
    const [layout] = structures(source_revision(doc));
    assert.ok(layout);
    const cutoff = doc.text.indexOf('${123}');
    const reference = doc.text.indexOf("^{pointer.bad}");
    assert.equal(layout.events[0]?.range.end, cutoff);
    assert.equal(layout.localReferences[0]?.start, reference);
    assert.equal(layout.pairs.find(pair => pair.open?.start === reference + 1)?.evidence, "provisional");
    assert.deepEqual(layout.references, []);
    assert.deepEqual(layout.applications, []);
    assert.ok(layout.pairs.every(pair => pair.evidence !== "reader" || pair.close!.end <= cutoff));
  }

  const body = '<main hson:part num:d=?{local:SELECT(4) OR ${123} ?{settings «key»} OR 0}/>';
  const doc = input(body, true);
  const [layout] = structures(source_revision(doc));
  assert.ok(layout);
  const application = layout.applications[0];
  assert.ok(application);
  assert.equal(application.origin + application.source.operator!, doc.text.indexOf("OR"));
  assert.deepEqual(application.source.choices, []);
  assert.deepEqual(layout.references, []);
  assert.ok(layout.pairs.some(pair => pair.role === "arguments" && pair.close?.start === doc.text.indexOf(")")
    && pair.evidence === "reader"));
  assert.ok(layout.pairs.every(pair => pair.evidence !== "reader" || pair.close!.end <= doc.text.indexOf('${123}')));
});

test("presentation roles own raw nested quotes and retain a later Event across CRLF", async () => {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  for (const tagged of [false, true]) {
    for (const prefix of ["", ...(tagged ? ['${suffix}'] : [])]) {
      const read = '?{settings «"a»}"» OR ?{settings «back» OR "a\\"b"}}';
      const literal = '"😀 ' + prefix + "\r\n  " + read + '"';
      const body = "<svg\r\n aria-label=" + literal + ' #last hson:part event:move={' + M + '}/>';
      const doc = input(body, tagged);
      const revision = source_revision(doc);
      const [layout] = structures(revision);
      assert.ok(layout);
      assert.equal(layout.events.length, 1);
      assert.equal(layout.events[0]?.complete, true);
      assert.deepEqual(produce_document_diagnostics(doc), []);
      assert.deepEqual(layout.references.map(ref => doc.text.slice(ref.start, ref.end)),
        [read, '?{settings «back» OR "a\\"b"}']);
      assert.ok(layout.references.every(ref => ref.closeEvidence === "reader"));
      assert.ok(layout.quotes.some(range => doc.text.slice(range.start, range.end) === literal));
      assert.equal(layout.headers.find(field => field.name === "id")?.value, "last");
      const tokens = tagged ? hson_highlights(grammar, doc.fileName, doc.text, {revision}) : regionalTokens(grammar, doc.text, "all", revision);
      assert.ok(tokens.some(span => doc.text.slice(span.range.start, span.range.end) === "OR"));
      assertPairs(revision);
    }
  }
});

test("an unfinished embedded literal leaves later closers unconfirmed", () => {
  const prefix = '<div hson:part title="x?{settings OR ?{settings OR ';
  const full = prefix + '"hi"}}" event:e={' + M + '}/>';
  for (const tagged of [false, true]) {
    for (let end = prefix.length - 3; end < full.indexOf(" event:e"); end++) {
      const doc = input(full.slice(0, end), tagged);
      const [layout] = structures(source_revision(doc));
      assert.ok(layout);
      assert.ok(layout.headers.every(header => header.name !== "hi"));
      assert.ok(layout.references.every(ref => ref.end <= doc.text.indexOf("<div") + end));
      assert.ok(layout.pairs.every(pair => pair.evidence !== "reader"
        || pair.close!.end <= doc.text.indexOf("<div") + end));
      assert.equal(layout.events.length, 0);
    }
  }
});

test("formatting preserves physical attribute interiors, authored endings and comments", () => {
  const attribute = '"\r\n    display: grid;\r\n\r\n    gap: 1rem;\r\n  "';
  const read = '"X ?{settings OR // a comment with an angle < or quote "\r\n       "x>"}"';
  const body = '<div hson:part\r\n   style=' + attribute + '\r\n       <b ' + read + '/>\r\n/>';
  for (const tagged of [false, true]) {
    const doc = input(body, tagged);
    const edits = structural_formatting_edits(doc.fileName, doc.languageId, doc.text, {insertSpaces:true, tabSize:2}, undefined,
      tagged ? undefined : "mixed");
    assert.ok(edits.length > 0);
    const text = [...edits].reverse().reduce((source, edit) => source.slice(0, edit.start) + edit.text + source.slice(edit.end), doc.text);
    assert.ok(text.includes(attribute));
    assert.ok(text.includes(read));
    assert.deepEqual(produce_document_diagnostics({...doc, text, version:2}), []);
  }
  const schema = "<hson:schema:data <\r\n    root <any <any> // catch all\r\n         'x' <string ..>>\r\n>>";
  const doc = input(schema, true, "schema");
  const edits = structural_formatting_edits(doc.fileName, doc.languageId, doc.text, {insertSpaces:true, tabSize:2});
  const text = [...edits].reverse().reduce((source, edit) => source.slice(0, edit.start) + edit.text + source.slice(edit.end), doc.text);
  assert.ok(text.includes("any <any> // catch all"));
  assert.ok(text.includes("<string ..>"));
  assert.deepEqual(produce_document_diagnostics({...doc, text, version:2}), []);
});

test("mixed and tagged Parts agree on Event-prefix markup names", () => {
  const body = '<hson:eventually hson:part title="?{r OR "x/>"}"/>';
  for (const tagged of [false, true]) {
    const doc = input(body, tagged);
    const layouts = structures(source_revision(doc));
    assert.equal(layouts.length, 1);
    assert.equal(layouts[0]?.references[0]?.closeEvidence, "reader");
    assert.deepEqual(produce_document_diagnostics(doc), []);
  }
});

test("an interrupted Event quote retains a provisional envelope and independent sibling", () => {
  const body = '<div hson:part event:e={<hson:event on:formdata :x:str="^{formdata:get("k${""}ey")}" ..>}'
    + ' event:later={<hson:event on:pointer:move :bad:num=^{pointer.invalid}>}/>';
  const doc = input(body, true);
  const [layout] = structures(source_revision(doc));
  assert.ok(layout);
  const first = layout.events[0]!;
  assert.ok(first.range.end <= doc.text.indexOf('${""}'));
  assert.equal(first.complete, false);
  assert.equal(layout.events[1]?.complete, true);
  assert.ok(layout.pairs.some(pair => pair.evidence === "provisional" && pair.role === "attachment"));
  assert.ok(produce_document_diagnostics(doc).some(issue => issue.code === "HSON_EVENT_REFERENCE_INVALID"));
  assertPairs(source_revision(doc));
});

test("nested alternatives around a host cutoff never become authoritative independent reads", () => {
  for (const body of ['<div hson:part title="?{r OR ?{t OR 3}${""}}"/>',
    '<div hson:part title="?{r OR ${""}?{t OR 3}}"/>']) {
    const doc = input(body, true);
    const [layout] = structures(source_revision(doc));
    assert.ok(layout);
    assert.ok(!layout.references.some(ref => doc.text.slice(ref.start, ref.end) === "?{t OR 3}" && ref.closeEvidence === "reader"));
  }
  const adjacent = input('<div hson:part title="x ${""}?{t OR 3}"/>', true);
  assert.ok(structures(source_revision(adjacent))[0]?.references.some(ref => ref.closeEvidence === "reader"));
});

test("a late Part flag does not turn a malformed choice into a header flag", () => {
  for (const operator of ["BAD", "BAD:OP"]) for (const suffix of ["", " tail"]) for (const tagged of [false, true]) {
    const body = '<div title="?{r ' + operator + ' "abc"}' + suffix + '" hson:part <x/>/>';
    const doc = input(body, tagged);
    assert.ok(structures(source_revision(doc)).every(layout => layout.headers.every(header => header.name !== "abc")));
    assert.ok(produce_document_diagnostics(doc).length > 0);
  }
});

test("late Part custody survives a provisional island that could hide its flag", () => {
  const body = '<div title="?{r BAD" abc hson:part "}" />';
  for (const tagged of [false, true]) {
    const doc = input(body, tagged);
    assert.ok(structures(source_revision(doc)).every(layout => layout.headers.every(header => header.name !== "abc")));
    assert.ok(produce_document_diagnostics(doc).length > 0);
  }
});


test("a replacement Program requalifies host ownership and reuses identical lexical input", () => {
  const file = "/workspace/consumer.ts", owner = "/workspace/owner.ts";
  const text = 'import { Hson } from "hson-live/hson"; import { caption } from "./owner";\r\nconst value = Hson.document`<p title="${caption}" "😀"/>`;';
  let ownerText = 'export const caption = "first";';
  let version = 0;
  const read = (name: string) => name === file ? text : name === owner ? ownerText : ts.sys.readFile(name);
  const host: ts.LanguageServiceHost = {
    ...ts.sys, useCaseSensitiveFileNames: () => ts.sys.useCaseSensitiveFileNames, readFile: read,
    fileExists: name => name === file || name === owner || ts.sys.fileExists(name),
    directoryExists: name => name === "/workspace" || ts.sys.directoryExists(name),
    getCurrentDirectory: () => "/workspace",
    getCompilationSettings: () => ({module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
      types: [], paths: {"hson-live/hson": [resolve(__dirname, "../../../src/hson-authoring.ts")]}}),
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    getScriptFileNames: () => [file, owner],
    getScriptVersion: name => name === owner ? String(version) : "0",
    getScriptSnapshot: name => {
      const value = read(name);
      return value === undefined ? undefined : ts.ScriptSnapshot.fromString(value);
    },
  };
  const service = ts.createLanguageService(host);
  try {
    const project = service.getProgram()!;
    const first = source_revision({fileName: file, text}, project);
    const tag = first.host?.tags.interpolated[0];
    assert.ok(tag);
    const region = source_region(tag.bodyRange, tag.authoringKind, tag.substitutionRanges);
    const layout = first.structure(region);
    assert.ok(layout.pairs.length);
    ownerText += "\n// Dependency-only edit";
    version++;
    const changed = service.getProgram()!;
    assert.notEqual(changed, project);
    assert.equal(changed.getSourceFile(file), project.getSourceFile(file));
    const second = source_revision({fileName: file, text}, changed);
    assert.notEqual(second.host, first.host);
    const next = second.host?.tags.interpolated[0];
    assert.ok(next);
    assert.equal(second.structure(source_region(next.bodyRange, next.authoringKind, next.substitutionRanges)), layout);
    assert.notEqual(second.structure(source_region(next.bodyRange, next.authoringKind)), layout);
    assert.equal(source_revision({fileName: file, text: text + " "}, changed).host, undefined);
  } finally { service.dispose(); }
});

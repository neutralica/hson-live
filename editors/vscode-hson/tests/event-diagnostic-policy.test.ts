import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson } from "../../../src/hson-authoring.js";
import { parse_authored_event, parse_named_document_event } from "../../../src/internal/authored-events.js";
import { produce_document_diagnostics } from "../src/document-diagnostics.js";
import { structural_formatting_edits } from "../src/structural-editing.js";

const move = '<hson:event on:pointer:move\n  throttle=16\n  :x:num=^{pointer.clientX}\n  :y:num=^{pointer.clientY}\n>';
const partialPart = "<hson:part:section\n  event:edit={\n    <hson:event on:input\n      :text:str=^{input.target.value}\n>}";

function source(body: string, kind?: "event" | "part" | "document"): {
  text: string; fileName: string; languageId: "hson" | "typescript"; mixedScratchpad?: true;
} {
  return kind === undefined
    ? { text: body, fileName: "/workspace/scratchpad.hson", languageId: "hson", mixedScratchpad: true }
    : { text: 'import { Hson } from "hson-live";\nHson.' + kind + "`" + body + "`;",
      fileName: "/workspace/event.ts", languageId: "typescript" };
}

test("mixed and tagged Event declarations retain the named policy and specific failures", () => {
  assert.doesNotThrow(() => Hson.event`<hson:event on:pointer:move
  throttle=16
  :x:num=^{pointer.clientX}
  :y:num=^{pointer.clientY}
>`);
  for (const [body, code] of [
    [move, undefined],
    ['<hson:event on:click :v:str="ok">', undefined],
    ["<hson:event on:click preventDefault>", undefined],
    ["<hson:event on:click {local:save()}>", undefined],
    ["<hson:event on:click>", "HSON_EVENT_DECLARATION_INVALID"],
    ["<hson:event on:click once>", "HSON_EVENT_DECLARATION_INVALID"],
    ["<hson:event on:click :v:str=^{click.bad}>", "HSON_EVENT_REFERENCE_INVALID"],
  ] as const) {
    if (code === undefined) assert.doesNotThrow(() => parse_named_document_event(body), body);
    else assert.throws(() => parse_named_document_event(body), { code }, body);
    for (const mode of [undefined, "event"] as const) {
      assert.deepEqual(produce_document_diagnostics(source(body, mode)).map(issue => issue.code),
        code === undefined ? [] : [code], body);
    }
  }
  // A caller using the Action-required reader keeps the stricter contract.
  assert.throws(() => parse_authored_event(move), { code: "HSON_EVENT_DECLARATION_INVALID" });
  assert.doesNotThrow(() => parse_authored_event("<hson:event on:click {local:save()}>"));
  for (const authoringMode of ["canonical", "data", "document"] as const) {
    assert.ok(produce_document_diagnostics({ ...source(move), mixedScratchpad: undefined, authoringMode }).length > 0);
  }
});

test("mixed formatting qualifies informational declarations without changing the layout rules", () => {
  const edits = (body: string, kind?: "event") => {
    const input = source(body, kind);
    return structural_formatting_edits(input.fileName, input.languageId, input.text, { tabSize: 2, insertSpaces: true },
      undefined, kind === undefined ? "mixed" : undefined);
  };
  for (const [badIndent, expected] of [
    [move.replaceAll("\n  ", "\n       "), move],
    ["<hson:event on:click\n     preventDefault\n>", "<hson:event on:click\n  preventDefault\n>"],
    ["<hson:event on:click\n     {local:save()}\n>", "<hson:event on:click\n  {local:save()}\n>"],
  ]) {
    for (const kind of [undefined, "event"] as const) {
      const planned = edits(badIndent, kind);
      assert.ok(planned.length > 0);
      const after = [...planned].sort((a, b) => b.start - a.start).reduce((text, edit) =>
        text.slice(0, edit.start) + edit.text + text.slice(edit.end), source(badIndent, kind).text);
      assert.equal(after, source(expected, kind).text);
      assert.deepEqual(edits(expected, kind), []);
    }
  }
  for (const field of ["once", ":v:str=^{click.bad}"]) {
    assert.deepEqual(edits("<hson:event on:click\n     " + field + "\n>"), []);
  }
});

test("incomplete Part diagnostics preserve independently complete inline Events", () => {
  for (const kind of [undefined, "part", "document"] as const) {
    for (const newline of ["\n", "\r\n"]) {
      const body = partialPart.replaceAll("\n", newline);
      const check = (value: string) => {
        const input = source(value, kind);
        return produce_document_diagnostics(input).map(issue =>
          [issue.code, input.text.slice(issue.range.start, issue.range.end)]);
      };
      assert.deepEqual(check(body), [["HSON_CONTAINER_UNTERMINATED", "<"]]);
      const invalidInner = body.replace("input.target.value", "input.bad");
      assert.deepEqual(check(invalidInner), [
        ["HSON_CONTAINER_UNTERMINATED", "<"],
        ["HSON_EVENT_REFERENCE_INVALID", "^{input.bad}"],
      ]);
      assert.deepEqual(check(body + newline + "/>"), []);
      const completedWithInvalidInner = check(invalidInner + newline + "/>");
      assert.deepEqual(completedWithInvalidInner.map(([code]) => code), ["HSON_EVENT_REFERENCE_INVALID"]);
    }
  }
});

test("a tagged Document reports each invalid inline Event operand once", () => {
  const input = source(partialPart.replace("input.target.value", "input.bad") + "\n/>", "document");
  assert.deepEqual(produce_document_diagnostics(input).map(issue => [issue.code, issue.range.start]), [
    ["HSON_EVENT_REFERENCE_INVALID", input.text.indexOf("^{input.bad}")],
  ]);
  assert.deepEqual(produce_document_diagnostics({
    ...input, text: input.text.replace("\nHson.", "\n// @hson-expect-error HSON_EVENT_REFERENCE_INVALID\nHson."),
  }), []);
});

test("independent outgoing operands and recovered sibling Events retain their own failures", () => {
  const invalid = '<hson:event on:pointer:move :x:num=^{pointer.badX} :y:num=^{pointer.badY}>';
  const sibling = '<hson:event on:input :x:str=^{input.bad}>';
  const complete = invalid.replace("badX", "clientX").replace("badY", "clientY");
  for (const kind of [undefined, "event", "part", "document"] as const) {
    const wrap = (body: string) => kind === "part" || kind === "document"
      ? '<hson:part:article event:one={' + body + '} event:two={' + sibling + '}/>' : body;
    const count = kind === "part" || kind === "document" ? 3 : 2;
    for (const newline of ["\n", "\r\n"]) {
      const input = source(wrap(invalid.replace(" :y", newline + " :y")), kind);
      const errors = produce_document_diagnostics(input);
      assert.deepEqual(errors.map(error => error.code), Array(count).fill("HSON_EVENT_REFERENCE_INVALID"), input.text);
      assert.equal(new Set(errors.map(error => error.range.start)).size, count);
      assert.ok(errors.every(error => input.text[error.range.start] === "^"));
      assert.equal(produce_document_diagnostics(source(wrap(complete), kind)).length, count - 2);
    }
  }
  const damagedLocal = source(invalid.replace(":x:num", "data:arg=^{pointer.badLocal} :blocked:data=^{arg} :x:num"), "event");
  assert.deepEqual(produce_document_diagnostics(damagedLocal).map(issue => damagedLocal.text.slice(issue.range.start, issue.range.end)),
    ["^{pointer.badLocal}", "^{pointer.badX}", "^{pointer.badY}"]);
  const mixed = source(invalid + "\n" + sibling);
  assert.equal(produce_document_diagnostics(mixed).length, 3);
  const unrelated = source(invalid).text;
  const protectedSource = 'import {Hson} from "hson-live";\nconst prose = ' + JSON.stringify(unrelated) + ';';
  assert.deepEqual(produce_document_diagnostics({ ...source("", "part"), text: protectedSource }), []);
});

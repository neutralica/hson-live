import assert from "node:assert/strict";
import test from "node:test";
import { Hson } from "../src/index.js";

function document(source: string) {
  const raw = Object.freeze([source]);
  return Hson.document(Object.freeze(Object.assign([source], {raw})));
}

test("closed system metadata rejects incomplete and unknown names", () => {
  for (const source of ['<span part: optional .unit/>', '<span part:unknown/>', '<span hson:/>', '<span hson:unknown/>']) {
    assert.throws(() => document(source), /metadata/, source);
  }
  for (const source of ['<span metadata:row/>', '<span foo:part:optional/>', '<span particle:optional/>', '<span at="components/subtitle"/>']) {
    assert.doesNotThrow(() => document(source), source);
  }
  assert.doesNotThrow(() => Hson.part`<hson:part:span data:sub=%{sub} <span part:optional .unit "^{sub.unit?}"/>/>`);
});

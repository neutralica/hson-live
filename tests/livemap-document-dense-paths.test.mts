import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonLiveMap } from "../src/index.ts";

const definitions = { page: { document: '<main @:subject <article "sample"/>/>' } };

function malformed_paths(): unknown[] {
  const deleted = [0];
  Reflect.deleteProperty(deleted, 0);
  const inherited = new Array<number>(1);
  Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 0: 0 }));
  const overwrittenEntries = new Array<number>(1);
  Object.defineProperty(overwrittenEntries, "entries", { value: () => [][Symbol.iterator]() });
  return [new Array<number>(1), deleted, inherited, overwrittenEntries, [undefined], [-1], [1.5]];
}

function refuse_paths(select: (path: readonly number[]) => unknown, error: RegExp | { code: string }) {
  for (const malformed of malformed_paths()) {
    assert.throws(() => Reflect.apply(select, undefined, [malformed]), error);
  }
}

test("standalone logical paths reject malformed coordinates before cache access in both orders", () => {
  for (const warm of [false, true]) {
    const map = hsonLiveMap.create(definitions);
    const page = map.doc.must("page");
    const before = page.snap();
    const root = warm ? page.at([]) : undefined;
    refuse_paths(path => page.at(path), /not valid at index 0/);
    assert.match(page.at([]).must.snap(), /^<html/);
    assert.match(page.at([0]).must.snap(), /^<head/);
    assert.equal(page.proxy().$_, page.at([]));
    if (root !== undefined) assert.equal(page.at([]), root);

    const body = page.at([1]);
    const main = warm ? body.at([0]) : undefined;
    refuse_paths(path => body.at(path), /not valid at index 0/);
    refuse_paths(path => page.proxy(path), /not valid at index 0/);
    assert.match(body.at([]).must.snap(), /^<body/);
    assert.match(body.at([0]).must.snap(), /^<main/);
    if (main !== undefined) assert.equal(body.at([0]), main);

    const subject = page.q("subject");
    assert.ok(subject);
    try {
      refuse_paths(path => subject.at(path), /not valid at index 0/);
      assert.match(subject.at([0]).must.snap(), /^<article/);
    } finally { subject.dispose(); }
    assert.equal(page.snap(), before);
    assert.equal(map.rev, 0);

    page.at([0]).asElement()!.attrs.set("data-test", "head");
    assert.equal(page.at([0]).asElement()!.attrs.get("data-test"), "head");
    assert.equal(page.at([]).asElement()!.attrs.get("data-test"), undefined);
    assert.equal(map.rev, 1);
  }
});

test("governed logical paths refuse malformed coordinates before selection or staged mutation", async () => {
  for (const warm of [false, true]) {
    const authority = hsonLiveMap.locus.create(definitions);
    try {
      const page = authority.doc.must("page");
      const before = page.snap();
      if (warm) page.at([]);
      const invalid = { code: "INVALID_DOCUMENT_PATH_INDEX" };
      refuse_paths(path => page.at(path), invalid);
      assert.match(page.at([]).must.snap(), /^<html/);

      const body = page.at([1]);
      if (warm) body.at([0]);
      refuse_paths(path => body.at(path), invalid);
      assert.match(body.at([]).must.snap(), /^<body/);
      assert.match(body.at([0]).must.snap(), /^<main/);
      const sparse = new Array<number>(1);
      await assert.rejects(authority.stage(stage => {
        stage.doc.must("page").at([]).asElement().attrs.set("lang", "pt");
        stage.doc.must("page").at([1]).at(sparse).asElement().attrs.set("data-test", "bad");
      }), invalid);
      assert.equal(page.snap(), before);
      assert.equal(authority.rev, 0);

      await page.at([0]).asElement()!.attrs.set("data-test", "head");
      assert.equal(page.at([0]).asElement()!.attrs.get("data-test"), "head");
      assert.equal(page.at([]).asElement()!.attrs.get("data-test"), undefined);
      assert.equal(authority.rev, 1);
    } finally { authority.dispose(); }
  }
});

// @hson-live-external-test
import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import assert from "node:assert/strict";
import { Hson, encode_ssr_bootstrap, hsonLiveMap } from "../src/index.ts";
import { install_libraries_snapshot } from "../src/api/livemap/index.ts";
import { test } from "node:test";

await test("Document SSR renders and admits bootstrap state", async () => {
  const PageSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "p" attrs <props <data-cut <optional "string">>> content "string">]>>]>>]>>`);
  const pageMap = () => hsonLiveMap.fromLibraries({ page: { document: `<main <p "before"/>/>`, schema: PageSchema } });
  const paragraph = { kind: "path" as const, path: [0, 0, 1, 0, 0, 0, 0] };

  {
    const map = pageMap();
    const result = map.cut({ html: "page" });
    map.doc.must("page").document.attrs.set(paragraph, "data-cut", "after");
    assert.equal(result.libs.revision, 0);
    assert.equal(map.rev, 1);
    assert.doesNotMatch(result.html, /data-cut/);
    assert.match(map.cut({ html: "page" }).html, /data-cut="after"/);
  }

  {
    const map = hsonLiveMap.fromLibraries({ page: { document: '<html <head/> <body/>/>' } });
    const page = map.doc.must("page");
    page.css.sel("body").set.color("blue");
    const captured = map.cut().libs;
    const capturedHtml = page.render();
    const encode = TextEncoder.prototype.encode;
    let mutated = false;
    // The existing aggregate-bound check runs on detached libs after capture and
    // immediately before HTML realization. No production hook is needed.
    TextEncoder.prototype.encode = function (input) {
      if (!mutated && input?.startsWith('{"format":"hson-livemap-libraries-snapshot"')) {
        assert.deepEqual(JSON.parse(input), captured);
        mutated = true;
        TextEncoder.prototype.encode = encode;
        page.at([]).at([1]).asElement()!.attrs.set("data-cut", "after");
        page.css.sel("body").set.color("red");
      }
      return encode.call(this, input);
    };
    try {
      const result = map.cut({ html: "page" });
      assert.equal(mutated, true, "Source mutation must occur between capture and realization.");
      assert.deepEqual(result.libs, captured);
      assert.equal(result.html, capturedHtml);
      const installed = install_libraries_snapshot(result.libs).map.doc.must("page");
      if (installed.mode !== "document") throw new Error("Expected selected document.");
      assert.equal(installed.render(), result.html);
      assert.doesNotMatch(result.html, /data-cut|color:red/);
      assert.match(result.html, /color:blue/);
      assert.match(page.render(), /data-cut="after"/);
      assert.match(page.render(), /color:red/);
      assert.equal(map.rev, captured.revision + 2);
    } finally {
      TextEncoder.prototype.encode = encode;
    }
  }

  {
    const map = pageMap();
    const first = map.cut({ html: "page" });
    const second = map.cut({ html: "page" });
    assert.equal(first.html, second.html);
    assert.deepEqual(first.libs, second.libs);
    assert.equal(first.html, map.doc.must("page").render());
    assert.equal(first.document, "page");
    assert.equal(first.libs.revision, 0);
    assert.equal(typeof encode_ssr_bootstrap(first.libs), "string");
  }

  {
    const FullSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "string">]>>]>>`);
    const full = hsonLiveMap.fromLibraries({ page: { document: `<html <head/> <body <main "whole"/>/>/>`, schema: FullSchema } });
    assert.match(full.doc.must("page").render(), /^<!doctype html><html>/);
    assert.equal(pageMap().doc.must("page").render().startsWith("<!doctype"), true);
  }

  {
    const IncompatibleSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "p" content <sequence [<tag "div" content "string">]>>`);
    assert.throws(() => hsonLiveMap.fromLibraries({ page: { document: `<p <div "direct DOM only"/>/>`, schema: IncompatibleSchema } }), /Browser realization/);
  }

  process.stdout.write("Document SSR acceptance passed.\n");
});

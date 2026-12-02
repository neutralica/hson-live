import assert from "node:assert/strict";
import { hsonLiveMap } from "hson-live/livemap";
import { readFileSync } from "node:fs";
import { definition, page, document, receiver, caught } from "./locus-scoped-hosted-cases.mts";

const [file, baseline] = process.argv.slice(2);
assert.ok(file && baseline);
const source: { rev: number; css: string; incarnation: string } = JSON.parse(baseline);
const locus = hsonLiveMap.locus.create({ ...definition[0], later: { ...page, access: "shared" } }, { ...definition[1], logicalMapId: "h1-restart", restore: JSON.parse(readFileSync(file, "utf8")) });
assert.equal(locus.rev, 0);
assert.notEqual(locus.incarnationId, source.incarnation);
const a = await receiver(locus, "http", ["page", "data", "later", "flat", "bare"]);
const flat = await receiver(locus, "websocket", ["flat"]);
try {
  assert.equal(document(a.echo).at([1, 0]).asElement()!.attrs.get("title"), "saved");
  assert.equal(a.session.now().libs.libraries.find(e => e.name === "page")!.scopes!.occurrences.length, 2);
  assert.equal(a.session.now().libs.libraries.find(e => e.name === "later")!.scopes!.occurrences.length, 4);
  assert.equal(a.session.now().libs.libraries.find(e => e.name === "bare")!.scopes!.occurrences.length, 0);
  assert.equal(a.session.now().libs.libraries.find(e => e.name === "flat")!.scopes, undefined);
  assert.equal(document(a.echo, "flat").at([]).asElement()!.attrs.get("title"), "saved");
  assert.match(document(a.echo, "flat").css.snapshot(), /color:maroon/);
  assert.match(flat.session.now({ html: "flat" }).html, /maroon/);
  assert.match(document(flat.echo, "flat").render(), /<html/);
  assert.throws(() => flat.echo.doc.must("page"));
  assert.match(document(a.echo).css.snapshot(), /color:teal/);
  for (const match of source.css.matchAll(/hson\\:quid="([^"]+)"/g)) assert.ok(!document(a.echo).css.snapshot().includes(match[1]!));
  assert.throws(() => a.echo.parts.must("parts"));
  await locus.stage(w => {
    w.doc.must("page").at([1, 0]).asElement().attrs.set("title", "after-restart");
    w.doc.must("bare").css.sel("main").setProp("color", "blue");
    w.doc.must("flat").at([]).asElement().attrs.set("title", "after-restart");
  });
  await caught(a.echo, locus); await caught(flat.echo, locus);
  assert.equal(document(a.echo).at([1, 0]).asElement()!.attrs.get("title"), "after-restart");
  assert.equal(a.session.now().libs.libraries.find(e => e.name === "bare")!.scopes!.occurrences.length, 0);
  assert.equal(flat.session.now().libs.libraries[0]!.scopes, undefined);
  assert.match(flat.session.now({ html: "flat" }).html, /after-restart/);
} finally { a.dispose(); flat.dispose(); locus.dispose(); }
process.stdout.write("h1-restart-ok\n");

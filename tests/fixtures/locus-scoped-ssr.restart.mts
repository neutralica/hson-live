import assert from "node:assert/strict";
import { hsonLiveMap } from "hson-live/livemap";
import { FileCheckpointAdapter } from "../helpers/file-checkpoint-adapter.mts";
import { definition, assert_cut } from "./locus-scoped-ssr-cases.mts";
const [file, revision] = process.argv.slice(2);
assert.ok(file && revision);
const locus = await hsonLiveMap.locus.resume({ ...definition[0] }, { ...definition[1], logicalMapId: "h2-restart", persistence: new FileCheckpointAdapter(file) });
const restoredRevision = locus.rev;
try {
  const session = await locus.session.create({ libraries: ["page", "flat", "later", "bare"] });
  assert.equal(restoredRevision, Number(revision));
  const page = session.now({ html: "page" }); assert_cut(JSON.parse(JSON.stringify(page)), 3);
  assert.match(page.html, /title="tail"/); assert.match(page.html, /color:purple/);
  assert_cut(JSON.parse(JSON.stringify(session.now({ html: "later" }))), 5);
  assert_cut(JSON.parse(JSON.stringify(session.now({ html: "bare" }))), 0);
  const flat = session.now({ html: "flat" }); assert_cut(JSON.parse(JSON.stringify(flat))); assert.match(flat.html, /title="checkpoint"/);
  assert.equal(flat.libs.libraries.find(e => e.name === "flat")!.scopes, undefined);
  const reconstructed = locus.doc.must("later").q("left")!, label = reconstructed.q("child")!.q("label")!;
  reconstructed.dispose(); assert.equal(label.active, true);
  await label.attrs.set("title", "fresh-process-child");
  assert.match(session.now({ html: "later" }).html, /title="fresh-process-child"/);
  label.at([]).dispose(); assert.equal(label.active, false);
  await locus.stage(w => { w.doc.must("page").at([]).asElement().attrs.set("title", "restart"); });
  assert.match(session.now({ html: "page" }).html, /title="restart"/);
} finally { locus.dispose(); }
await new Promise<void>((resolve, reject) => process.send?.({ revision: restoredRevision, runtime: "fresh-process" }, error => error ? reject(error) : resolve()) ?? resolve());

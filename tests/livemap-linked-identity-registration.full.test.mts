// @hson-live-external-test
import assert from "node:assert/strict";
import { create_test_event_emitter } from "./test-events.mjs";
import { element, path, registry_for_document_library } from "./helpers/mirror-unit6.mts";
import { hsonLiveTree } from "../src/index.ts";
import { set_livemap_document_quid_candidate_source_for_tests } from "../src/api/livemap/livemap.document.registration.ts";
import { livemap_document_identity_overlay_for } from "../src/api/livemap/livemap.document.identity.ts";


const events = create_test_event_emitter("livemap.linked-identity-registration", undefined, import.meta.url);
let checks = 0;
function check(name: string, run: () => void): void {
  events.case_begin(name, name);
  try { run(); events.case_end(name, "pass"); }
  catch (error) {
    events.diagnostic(name, "assertion", error instanceof Error ? error.message : String(error));
    events.case_end(name, "fail"); events.terminal("fail"); throw error;
  }
  process.stdout.write(`ok ${++checks} - ${name}\n`);
}
const Q1 = "000007a01";
const fixture = () => element('<main <item/>/>');
const attached = () => {
  const map = fixture();
  const tree = hsonLiveTree.attach(map);
  return { map, owner: tree };
};

check("linked descendant QUID demand registers one canonical local identity", () => {
  const { map, owner } = attached();
  set_livemap_document_quid_candidate_source_for_tests(map.document, () => Q1);
  const tree = owner.find.byTag("item");
  assert.equal(tree?.quid, Q1);
  assert.deepEqual(livemap_document_identity_overlay_for(map.document).pathForQuid(Q1), [0, 0, 1, 0, 0, 0, 0]);
  assert.equal(map.document.byQuid(Q1)?.$_tag, "item");
  owner.disposeAttachment();
});

check("registration leaves canonical graph and revision unchanged", () => {
  const { map, owner } = attached();
  const before = map.root();
  set_livemap_document_quid_candidate_source_for_tests(map.document, () => Q1);
  owner.find.byTag("item")?.quid;
  assert.deepEqual(map.root(), before);
  assert.equal(map.rev, 0);
  owner.disposeAttachment();
});

check("registration publishes no ordinary map commit", () => {
  const { map, owner } = attached();
  let publications = 0;
  registry_for_document_library(map).commits.observe(() => { publications += 1; });
  owner.find.byTag("item")?.quid;
  assert.equal(publications, 0);
  owner.disposeAttachment();
});

check("attached lookup resolves the exact realized subject", () => {
  const { map, owner } = attached();
  set_livemap_document_quid_candidate_source_for_tests(map.document, () => Q1);
  const tree = owner.find.byTag("item");
  assert.equal(tree?.quid, Q1);
  assert.ok(tree?.dom.el());
  assert.equal(owner.find.byQuid(Q1)?.dom.el(), tree.dom.el());
  owner.disposeAttachment();
});

check("native registration keeps the exact DOM and publishes hson:quid", () => {
  const { map, owner } = attached();
  const item = owner.find.must.byTag("item");
  const dom = item.dom.el();
  assert.ok(dom);
  set_livemap_document_quid_candidate_source_for_tests(map.document, () => Q1);
  assert.equal(owner.find.byTag("item")?.quid, Q1);
  assert.equal(item.dom.el(), dom);
  assert.equal(dom?.getAttribute("hson:quid"), Q1);
  owner.disposeAttachment();
});

check("repeated demand returns the same local QUID without a commit", () => {
  const { map, owner } = attached();
  set_livemap_document_quid_candidate_source_for_tests(map.document, () => Q1);
  const tree = owner.find.byTag("item");
  assert.equal(tree?.quid, Q1);
  assert.equal(tree?.quid, Q1);
  assert.equal(map.rev, 0);
  owner.disposeAttachment();
});

check("portable capture does not carry registered runtime metadata", () => {
  const { map, owner } = attached();
  set_livemap_document_quid_candidate_source_for_tests(map.document, () => Q1);
  owner.find.byTag("item")?.quid;
  const bytes = JSON.stringify(registry_for_document_library(map).capture());
  assert.equal(bytes.includes(Q1), false);
  owner.disposeAttachment();
});

check("diagnostic byQuid lookup is detached and has no acquisition authority", () => {
  const { map, owner } = attached();
  set_livemap_document_quid_candidate_source_for_tests(map.document, () => Q1);
  owner.find.byTag("item")?.quid;
  const diagnostic = map.document.byQuid(Q1);
  if (diagnostic === undefined) throw new Error("Missing diagnostic node");
  diagnostic.$_tag = "other";
  assert.equal(map.document.byQuid(Q1)?.$_tag, "item");
  assert.equal(Reflect.get(map.document, "fromQuid"), undefined);
  owner.disposeAttachment();
});

check("unrelated path attributes remain QUID-free", () => {
  const { map, owner } = attached();
  map.document.attrs.set(path(), "title", "ready");
  assert.equal(livemap_document_identity_overlay_for(map.document).size, 0);
  owner.disposeAttachment();
});

events.terminal("pass");
process.stdout.write(`# ${checks} registry linked registration checks passed\n`);

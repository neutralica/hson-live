import { document_hson_value } from "./helpers/document-hson-value.mts";
import { retained_subject, retained_historic_root } from "./helpers/retained-livetree-subject.mts";
// @hson-live-external-test
import assert from "node:assert/strict";
import { create_test_event_emitter } from "./test-events.mjs";
import {
  element,
  mount,
  path,
  projected_element,
  raw_node,
} from "./helpers/mirror-unit6.mts";
import {
  _create_livetree_runtime_test_handle,
  _lookup_livetree_runtime_test_node,
  _reflect_document_for_runtime_test,
} from "../src/_tests/diagnostics-internal.ts";
import { hsonMirror } from "../src/api/mirror/mirror.facade.ts";
import {
  DOCUMENT_MIRROR_STRUCTURAL_UPDATE_FAILED_ERROR_CODE,
} from "../src/api/mirror/mirror.document.error.ts";
import { create_livetree } from "../src/api/livetree/creation/create-livetree.ts";
import { Hson, hsonLiveMap } from "../src/index.ts";
import { FakeElement } from "./helpers/fake-document.mts";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "mirror.livemap-publication-order",
  title: "LiveMap and Reflection publication ordering",
  category: "Mirror",
  runtime: "node-synthetic-dom",
  tags: Object.freeze(["document", "binding", "publication", "observer", "reentrancy", "failure", "externally-discoverable"]),
});

const testEvents = create_test_event_emitter("mirror.livemap-publication-order");
const observerReports: unknown[] = [];
const reportingGlobal = globalThis as typeof globalThis & { reportError?: (error: unknown) => void };
const originalReportError = reportingGlobal.reportError;
reportingGlobal.reportError = error => { observerReports.push(error); };
process.once("exit", () => {
  if (originalReportError === undefined) Reflect.deleteProperty(reportingGlobal, "reportError");
  else reportingGlobal.reportError = originalReportError;
});
let checks = 0;
function check(name: string, run: () => void): void {

  testEvents.case_begin(name, name);
  try {
    run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

const tag = (value: unknown): string | undefined =>
  typeof value === "object" && value !== null && "$_tag" in value
    ? String(value.$_tag)
    : undefined;

const authoredTree = (binding: ReturnType<typeof hsonMirror>) =>
  create_livetree(raw_node(retained_subject(binding.tree), [])).adoptRoots(retained_historic_root(binding.tree));

check("document watch sees canonical revision n+1 before Reflection revision advances", () => {
  const map = element(`<main <a/>/>`);
  const binding = hsonMirror(map);
  let seen: unknown;
  map.at([1, 0, 0]).watch(() => {
    seen = {
      mapRevision: map.rev,
      canonicalTag: tag(document_hson_value(map.at([1, 0, 0]).hson())),
      reflectionRevision: binding.sourceRevision,
      projectedTag: raw_node(retained_subject(binding.tree), [0, 0]).$_tag,
    };
  });
  map.document.content.replace(path(0), 0, projected_element(`<a title="new"/>`));
  assert.deepEqual(seen, {
    mapRevision: 1,
    canonicalTag: "a",
    reflectionRevision: 1,
    projectedTag: "a",
  });
  assert.equal(binding.sourceRevision, 1);
  assert.equal(raw_node(retained_subject(binding.tree), [0, 0]).$_tag, "a");
  binding.dispose();
});

check("mounted DOM remains at n inside the pre-Reflection watch and converges afterward", () => {
  const map = element(`<main <a/>/>`);
  const binding = hsonMirror(map);
  const rootDom = mount(retained_subject(binding.tree));
  let insideTag: string | undefined;
  map.at([1, 0, 0]).watch(() => {
    insideTag = (rootDom.childNodes[0] as FakeElement | undefined)?.tagName;
  });
  map.document.content.replace(path(0), 0, projected_element(`<a title="new"/>`));
  assert.equal(insideTag, "a");
  assert.equal((rootDom.childNodes[0] as FakeElement | undefined)?.tagName, "a");
  binding.dispose();
});

check("local QUID retirement precedes Mirror runtime correspondence cleanup", () => {
  const oldQuid = "000008101";
  const nextQuid = "000008102";
  const map = element(`<main <a @${oldQuid}/>/` + `>`);
  const runtime = _create_livetree_runtime_test_handle();
  const binding = _reflect_document_for_runtime_test(runtime, map);
  const oldProjected = raw_node(retained_subject(binding.tree), [0, 0]);
  let seam: unknown;
  map.at([1, 0, 0]).watch(() => {
    seam = {
      canonicalOld: map.document.byQuid(oldQuid)?.$_tag,
      canonicalNext: map.document.byQuid(nextQuid)?.$_tag,
      runtimeOld: _lookup_livetree_runtime_test_node(runtime, oldQuid) === oldProjected,
      runtimeNext: _lookup_livetree_runtime_test_node(runtime, nextQuid),
    };
  });
  map.document.content.replace(path(0), 0, projected_element('<a title="new"/>'));
  assert.deepEqual(seam, {
    canonicalOld: undefined,
    canonicalNext: undefined,
    runtimeOld: false,
    runtimeNext: undefined,
  });
  assert.equal(_lookup_livetree_runtime_test_node(runtime, oldQuid), undefined);
  assert.equal(_lookup_livetree_runtime_test_node(runtime, nextQuid), undefined);
  assert.equal(raw_node(retained_subject(binding.tree), [0, 0]).$_tag, "a");
  binding.dispose();
});

check("an ordinary observer registered before Reflection sees the same seam", () => {
  const map = element(`<main <a/>/>`);
  let binding: ReturnType<typeof hsonMirror>;
  let seen: unknown;
  map.commits.observe(() => {
    seen = {
      mapRevision: map.rev,
      canonicalTag: tag(document_hson_value(map.at([1, 0, 0]).hson())),
      reflectionRevision: binding.sourceRevision,
      projectedTag: raw_node(retained_subject(binding.tree), [0, 0]).$_tag,
    };
  });
  binding = hsonMirror(map);
  map.document.content.replace(path(0), 0, projected_element(`<a title="new"/>`));
  assert.deepEqual(seen, {
    mapRevision: 1,
    canonicalTag: "a",
    reflectionRevision: 0,
    projectedTag: "a",
  });
  binding.dispose();
});

check("an ordinary observer registered after Reflection sees converged projection", () => {
  const map = element(`<main <a/>/>`);
  const binding = hsonMirror(map);
  let seen: unknown;
  map.commits.observe(() => {
    seen = {
      mapRevision: map.rev,
      reflectionRevision: binding.sourceRevision,
      projectedTag: raw_node(retained_subject(binding.tree), [0, 0]).$_tag,
    };
  });
  map.document.content.replace(path(0), 0, projected_element(`<a title="new"/>`));
  assert.deepEqual(seen, { mapRevision: 1, reflectionRevision: 1, projectedTag: "a" });
  binding.dispose();
});

check("document watches precede Reflection even when registered after the binding", () => {
  const map = element(`<main/>`);
  const binding = hsonMirror(map);
  let reflectionRevision = -1;
  map.at([]).watch(() => { reflectionRevision = binding.sourceRevision; });
  map.document.attrs.set(path(), "title", "next");
  assert.equal(reflectionRevision, 1);
  assert.equal(binding.sourceRevision, 1);
  binding.dispose();
});

check("registry observers surround Reflection before library watch delivery", () => {
  const map = element(`<main/>`);
  const order: string[] = [];
  let binding: ReturnType<typeof hsonMirror>;
  map.commits.observe(() => order.push(`before:${binding.sourceRevision}`));
  binding = hsonMirror(map);
  map.commits.observe(() => order.push(`after:${binding.sourceRevision}`));
  map.at([]).watch(() => order.push(`watch:${binding.sourceRevision}`));
  map.document.attrs.set(path(), "title", "next");
  assert.deepEqual(order, ["before:0", "after:1", "watch:1"]);
  binding.dispose();
});

check("a linked LiveTree read after registry publication sees the converged handle", () => {
  const map = element(`<main <a title="old"/>/>`);
  const binding = hsonMirror(map);
  const childNode = raw_node(retained_subject(binding.tree), [0, 0]);
  const linked = create_livetree(childNode).adoptRoots(retained_historic_root(binding.tree));
  let inside: unknown;
  map.at([1, 0, 0]).watch(() => {
    inside = { exact: retained_subject(linked) === childNode, title: linked.attrs.get("title") };
  });
  map.document.attrs.set(path(0, 0), "title", "new");
  assert.deepEqual(inside, { exact: true, title: "new" });
  assert.equal(retained_subject(linked), childNode);
  assert.equal(linked.attrs.get("title"), "new");
  binding.dispose();
});

check("binding disposal from a watch follows the completed Reflection delivery", () => {
  const map = element(`<main <a/>/>`);
  const binding = hsonMirror(map);
  const retained = retained_subject(binding.tree);
  map.at([1, 0, 0]).watch(() => binding.dispose());
  map.document.content.replace(path(0), 0, projected_element(`<a title="new"/>`));
  assert.equal(binding.status, "disposed");
  assert.equal(binding.sourceRevision, 1);
  assert.equal(raw_node(retained, [0, 0]).$_tag, "a");
  assert.equal(tag(document_hson_value(map.at([1, 0, 0]).hson())), "a");
});

check("a watch added during watch dispatch starts with the next commit", () => {
  const map = element(`<main/>`);
  const seen: string[] = [];
  let added = false;
  map.at([]).watch(() => {
    seen.push("first");
    if (!added) {
      added = true;
      map.at([]).watch(() => seen.push("late"));
    }
  });
  map.document.attrs.set(path(), "one", true);
  assert.deepEqual(seen, ["first"]);
  map.document.attrs.set(path(), "two", true);
  assert.deepEqual(seen, ["first", "first", "late"]);
});

check("an observer added during observer dispatch starts with the next commit", () => {
  const map = element(`<main/>`);
  const seen: string[] = [];
  let added = false;
  map.commits.observe(() => {
    seen.push("first");
    if (!added) {
      added = true;
      map.commits.observe(() => seen.push("late"));
    }
  });
  map.document.attrs.set(path(), "one", true);
  assert.deepEqual(seen, ["first"]);
  map.document.attrs.set(path(), "two", true);
  assert.deepEqual(seen, ["first", "first", "late"]);
});

check("nested library watch mutations converge through the queued revisions", () => {
  const map = element(`<main/>`);
  const binding = hsonMirror(map);
  let nested = false;
  map.at([]).watch(() => {
    if (nested) return;
    nested = true;
    map.document.attrs.set(path(), "nested", true);
  });
  map.document.attrs.set(path(), "outer", true);
  assert.equal(map.rev, 2);
  assert.equal(binding.status, "active");
  assert.equal(binding.sourceRevision, 2);
  assert.equal(authoredTree(binding).attrs.get("outer"), true);
  assert.equal(authoredTree(binding).attrs.get("nested"), true);
  binding.dispose();
});

check("nested pre-Reflection observer mutations converge in revision order", () => {
  const map = element(`<main/>`);
  let nested = false;
  map.commits.observe(() => {
    if (nested) return;
    nested = true;
    map.document.attrs.set(path(), "nested", true);
  });
  const binding = hsonMirror(map);
  map.document.attrs.set(path(), "outer", true);
  assert.equal(map.rev, 2);
  assert.equal(binding.status, "active");
  assert.equal(binding.sourceRevision, 2);
  assert.equal(authoredTree(binding).attrs.get("outer"), true);
  assert.equal(authoredTree(binding).attrs.get("nested"), true);
  binding.dispose();
});

check("queued structural observations consume each accepted document root", () => {
  const map = element(`<main <a/>/>`);
  let nested = false;
  map.commits.observe(() => {
    if (nested) return;
    nested = true;
    map.document.content.replace(path(0), 0, projected_element(`<a title="second"/>`));
  });
  const binding = hsonMirror(map);
  map.document.content.replace(path(0), 0, projected_element(`<a title="first"/>`));
  assert.equal(binding.status, "active");
  assert.equal(binding.sourceRevision, 2);
  assert.equal(raw_node(retained_subject(binding.tree), [0, 0]).$_attrs?.title, "second");
  binding.dispose();
});

check("a throwing document watch does not misreport acceptance or prevent later delivery", () => {
  const map = element(`<main/>`);
  const binding = hsonMirror(map);
  let later = 0;
  map.at([]).watch(() => { throw new Error("watch failure"); });
  map.commits.observe(() => { later += 1; });
  assert.equal(map.document.attrs.set(path(), "title", "next").changed, true);
  assert.equal(map.rev, 1);
  assert.equal(binding.sourceRevision, 1);
  assert.equal(authoredTree(binding).attrs.get("title"), "next");
  assert.equal(later, 1);
  binding.dispose();
});

check("an observer throwing before Reflection cannot escape an accepted commit", () => {
  const map = element(`<main/>`);
  const off = map.commits.observe(() => { throw new Error("early observer failure"); });
  const binding = hsonMirror(map);
  let later = 0;
  map.commits.observe(() => { later += 1; });
  assert.equal(map.document.attrs.set(path(), "one", true).changed, true);
  assert.equal(map.rev, 1);
  assert.equal(binding.status, "active");
  assert.equal(binding.sourceRevision, 1);
  assert.equal(authoredTree(binding).attrs.get("one"), true);
  assert.equal(later, 1);
  off();
  map.document.attrs.set(path(), "two", true);
  assert.equal(binding.status, "active");
  assert.equal(binding.sourceRevision, 2);
  assert.equal(authoredTree(binding).attrs.get("two"), true);
  assert.equal(later, 2);
  binding.dispose();
});

check("an observer throwing after Reflection leaves accepted Reflection current", () => {
  const map = element(`<main/>`);
  const binding = hsonMirror(map);
  map.commits.observe(() => { throw new Error("late observer failure"); });
  assert.equal(map.document.attrs.set(path(), "title", "next").changed, true);
  assert.equal(map.rev, 1);
  assert.equal(binding.status, "active");
  assert.equal(binding.sourceRevision, 1);
  assert.equal(authoredTree(binding).attrs.get("title"), "next");
  binding.dispose();
});

check("Reflection application failure is isolated and later observers still execute", () => {
  const map = element(`<main <a/>/>`);
  const binding = hsonMirror(map);
  const rootDom = mount(retained_subject(binding.tree));
  rootDom.failReplace = true;
  let later = 0;
  map.commits.observe(() => { later += 1; });
  const commit = map.document.content.insert(path(0), 1, projected_element(`<a title="new"/>`));
  assert.equal(commit.changed, true);
  assert.equal(map.rev, 1);
  assert.equal(binding.status, "failed");
  assert.equal(binding.failure?.code, DOCUMENT_MIRROR_STRUCTURAL_UPDATE_FAILED_ERROR_CODE);
  assert.equal(binding.sourceRevision, 0);
  assert.equal(later, 1);
  binding.dispose();
});

check("a failed Reflection binding remains failed while future canonical commits continue", () => {
  const map = element(`<main <a/>/>`);
  const binding = hsonMirror(map);
  const rootDom = mount(retained_subject(binding.tree));
  rootDom.failReplace = true;
  map.document.content.insert(path(0), 1, projected_element(`<a title="new"/>`));
  rootDom.failReplace = false;
  map.document.attrs.set(path(), "later", true);
  assert.equal(map.rev, 2);
  assert.equal(binding.status, "failed");
  assert.equal(binding.sourceRevision, 0);
  assert.equal(authoredTree(binding).attrs.get("later"), undefined);
  binding.dispose();
});

check("a fresh binding reconstructs current canonical state after failed binding disposal", () => {
  const map = element(`<main <a/>/>`);
  const failed = hsonMirror(map);
  const rootDom = mount(retained_subject(failed.tree));
  rootDom.failReplace = true;
  map.document.content.insert(path(0), 1, projected_element(`<a title="new"/>`));
  map.document.attrs.set(path(), "later", true);
  assert.throws(() => hsonMirror(map), /already has an active/);
  failed.dispose();
  const fresh = hsonMirror(map);
  assert.equal(fresh.sourceRevision, 2);
  assert.equal(authoredTree(fresh).attrs.get("later"), true);
  assert.equal(raw_node(retained_subject(fresh.tree), [0]).$_content.length, 2);
  fresh.dispose();
});

check("multiple throwing watches all execute without escaping acceptance", () => {
  const map = element(`<main/>`);
  const order: string[] = [];
  map.at([]).watch(() => { order.push("watch-1"); throw new Error("first watch"); });
  map.at([]).watch(() => { order.push("watch-2"); throw new Error("second watch"); });
  map.commits.observe(() => order.push("observer"));
  assert.equal(map.document.attrs.set(path(), "title", "next").changed, true);
  assert.deepEqual(order, ["watch-1", "watch-2", "observer"]);
});

check("multiple ordinary observer failures are isolated from the caller", () => {
  const map = element(`<main/>`);
  const order: string[] = [];
  map.commits.observe(() => { order.push("observer-1"); throw new Error("first observer"); });
  map.commits.observe(() => { order.push("observer-2"); throw new Error("second observer"); });
  assert.equal(map.document.attrs.set(path(), "title", "next").changed, true);
  assert.deepEqual(order, ["observer-1", "observer-2"]);
  assert.equal(map.rev, 1);
});

check("a retained outer observer error stays isolated after queued publication drains", () => {
  const map = element(`<main/>`);
  const order: string[] = [];
  let nested = false;
  map.commits.observe((observation) => {
    if (observation.kind !== "commit") return;
    order.push(`before:${observation.commit.rev}`);
    if (!nested) {
      nested = true;
      map.document.attrs.set(path(), "nested", true);
      throw new Error("outer observer failure");
    }
  });
  const binding = hsonMirror(map);
  map.commits.observe((observation) => {
    if (observation.kind === "commit") order.push(`after:${observation.commit.rev}`);
  });
  assert.equal(map.document.attrs.set(path(), "outer", true).changed, true);
  assert.deepEqual(order, ["before:1", "after:1", "before:2", "after:2"]);
  if (binding.status === "failed") throw binding.failure;
  assert.equal(binding.status, "active");
  assert.equal(binding.sourceRevision, 2);
  assert.equal(authoredTree(binding).attrs.get("outer"), true);
  assert.equal(authoredTree(binding).attrs.get("nested"), true);
  binding.dispose();
});

check("watch and observer failures remain isolated after acceptance", () => {
  const map = element(`<main/>`);
  map.at([]).watch(() => { throw new Error("watch failure"); });
  map.commits.observe(() => { throw new Error("observer failure"); });
  assert.equal(map.document.attrs.set(path(), "title", "next").changed, true);
  assert.equal(map.rev, 1);
});

check("data maps share watch-before-observer publication without a Reflection phase", () => {
  const map = hsonLiveMap.fromLibraries({ state: { json: { value: 0 }, schema: Hson.schema`<hson:schema:data <object <'value' <number>>>>` } });
  const state = map.data.must("state");
  const order: string[] = [];
  state.at(["value"]).watch((value) => order.push(`watch:${String(value)}:${map.rev}`));
  map.commits.observe(() => order.push(`observer:${map.rev}`));
  state.at(["value"]).set(1);
  assert.deepEqual(order, ["watch:1:1", "observer:1"]);
});

assert.equal(checks, 25);
assert.ok(observerReports.length >= 10, "throwing observer coverage must exercise the reporting seam");
process.stdout.write(`1..${checks}\n`);
testEvents.terminal("pass");

import { retained_subject } from "./helpers/retained-livetree-subject.mts";
// @hson-live-external-test
import assert from "node:assert/strict";
import { create_test_event_emitter } from "./test-events.mjs";
import { projected_element, raw_node } from "./helpers/mirror-unit6.mts";
import {
  _create_livetree_for_runtime_test,
  _create_livetree_runtime_test_handle,
  _dispose_livetree_runtime_test_handle,
  _livetree_runtime_test_claim_count,
  _project_livetree_for_runtime_test,
} from "../src/_tests/diagnostics-internal.ts";
import { graft } from "../src/api/livetree/creation/graft.ts";
import { FakeElement } from "./helpers/fake-document.mts";

const syntheticDocument = globalThis.document;
const syntheticHead = new FakeElement("head");
syntheticHead.isConnected = true;
Reflect.set(syntheticDocument, "head", syntheticHead);
Reflect.set(syntheticDocument, "documentElement", syntheticHead);
Reflect.set(syntheticDocument, "querySelector", () => undefined);
Reflect.set(FakeElement.prototype, "querySelector", () => undefined);


const testEvents = create_test_event_emitter("livetree.standalone-identity-boundaries", undefined, import.meta.url);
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

const runtime = _create_livetree_runtime_test_handle();
const SUPPLIED = "000001101";

check("standalone LiveTree construction still mints root identity", () => {
  const tree = _create_livetree_for_runtime_test(runtime, projected_element(`<main/>`));
  assert.equal(typeof tree.quid, "string");
  assert.equal(tree.node.$_meta?.quid, tree.quid);
  tree.remove();
});

check("standalone LiveTree construction preserves supplied identity", () => {
  const tree = _create_livetree_for_runtime_test(runtime, projected_element(`<main @${SUPPLIED}/>`));
  assert.equal(tree.quid, SUPPLIED);
  tree.remove();
});

check("standalone projection still mints descendant identity", () => {
  const tree = _create_livetree_for_runtime_test(runtime, projected_element(`<main <span/>/>`));
  _project_livetree_for_runtime_test(runtime, tree, syntheticDocument);
  const child = raw_node(retained_subject(tree), [0, 0]);
  assert.equal(typeof child.$_meta?.quid, "string");
  tree.remove();
});

check("standalone find still materializes descendant identity", () => {
  const tree = _create_livetree_for_runtime_test(runtime, projected_element(`<main <span/>/>`));
  const before = _livetree_runtime_test_claim_count(runtime);
  const child = tree.find.byTag("span");
  assert.equal(typeof child?.quid, "string");
  assert.equal(_livetree_runtime_test_claim_count(runtime), before + 1);
  tree.remove();
});

check("standalone DOM projection still emits hson:quid", () => {
  const tree = _create_livetree_for_runtime_test(runtime, projected_element(`<main/>`));
  const dom = _project_livetree_for_runtime_test(runtime, tree, syntheticDocument) as unknown as FakeElement;
  assert.equal(dom.getAttribute("hson:quid"), tree.quid);
  tree.remove();
});

check("standalone graft of an existing projection retains identity", () => {
  const tree = _create_livetree_for_runtime_test(runtime, projected_element(`<main/>`));
  const dom = _project_livetree_for_runtime_test(runtime, tree, syntheticDocument);
  const grafted = graft(dom as HTMLElement);
  assert.equal(retained_subject(grafted), retained_subject(tree));
  assert.equal(grafted.quid, tree.quid);
  tree.remove();
});

_dispose_livetree_runtime_test_handle(runtime);
testEvents.terminal("pass");

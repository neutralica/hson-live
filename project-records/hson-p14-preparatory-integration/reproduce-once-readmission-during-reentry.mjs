import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [worktree = process.cwd(), route = "two-library", probeRoot = worktree, rounds = "1"] = process.argv.slice(2);
const driver = resolve(probeRoot, "project-records/hson-p14-0a/chrome-probe.mjs");
process.chdir(resolve(probeRoot));
const { runChromeProbe } = await import(pathToFileURL(driver).href);
const observed = await runChromeProbe(`
  import { add_interaction, hsonLiveMap, hsonLiveTree, remove_interaction } from "./src/index.ts";
  import { internal_livemap_aggregate_authority } from "./src/api/livemap/livemap.internal.ts";

  const route = ${JSON.stringify(route)};
  const rounds = ${JSON.stringify(Number(rounds))};
  const descriptor = (id, library, once = false) => ({
    id, subject: { kind: "document", library }, kind: "browser", key: id,
    listener: { event: "readmission-probe", target: "document", capture: false, once, passive: false,
      missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
  });

  function run(reentrant) {
    const twoLibraries = route === "two-library";
    const map = hsonLiveMap.create(twoLibraries
      ? { watch: { document: "<aside/>" }, panel: { document: "<main/>" } }
      : { panel: { document: "<main/>" } });
    const page = map.doc.must("panel");
    const onetime = descriptor("once", "panel", true);
    const calls = { once: 0, persistent: 0 };
    const accepted = [], failures = [], observedErrors = [];
    for (const key of Object.keys(calls)) map.actions.define(key, () => { calls[key] += 1; });
    map.actions.define("trigger", () => {});
    add_interaction(map, onetime);
    add_interaction(map, descriptor("persistent", "panel"));
    const authority = internal_livemap_aggregate_authority(map);
    const watcher = authority.libraryBindings().find(binding => binding.name === "watch");
    const doc = new DOMParser().parseFromString(page.render(), "text/html");
    const readmit = () => {
      for (let round = 0; round < rounds; round += 1) {
        remove_interaction(map, "once"); accepted.push(map.rev);
        add_interaction(map, onetime); accepted.push(map.rev);
      }
    };
    let entered = false;
    const reenter = () => { if (!entered) { entered = true; readmit(); } };
    const stop = reentrant && (twoLibraries ? authority.observeLocalDocument(watcher.identity, reenter)
      : authority.observe(reenter));
    const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement,
      interactions: { onFailure: error => failures.push(String(error.cause)) } });
    const previousReporter = globalThis.reportError;
    globalThis.reportError = error => observedErrors.push(String(error.cause ?? error));
    try {
      const emit = () => doc.dispatchEvent(new Event("readmission-probe"));
      emit();
      const before = { ...calls };
      if (reentrant) add_interaction(map, descriptor("trigger", twoLibraries ? "watch" : "panel"));
      else readmit();
      emit();
      const after = { ...calls };
      emit();
      return { before, after, repeated: calls, accepted, failures, observedErrors, mapRevision: map.rev,
        status: tree.realization.status, realizedRevision: tree.realization.realizedRevision };
    } finally {
      globalThis.reportError = previousReporter;
      if (stop) stop();
      tree.disposeAttachment();
    }
  }

  try {
    document.querySelector("pre").textContent = JSON.stringify({ serial: run(false), reentrant: run(true) });
  } catch (error) {
    document.querySelector("pre").textContent = JSON.stringify({ error: error.stack ?? String(error) });
  }
`);

for (const result of Object.values(observed)) {
  assert.deepEqual(result.before, { once: 1, persistent: 1 });
  assert.equal(result.accepted.length, 2 * Number(rounds));
  assert.deepEqual(result.accepted, result.accepted.map((_, index) => result.accepted[0] + index));
  assert.equal(result.realizedRevision, result.mapRevision);
  assert.equal(result.status, "active");
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.observedErrors, []);
  assert.deepEqual(result.after, { once: 2, persistent: 2 });
  assert.deepEqual(result.repeated, { once: 2, persistent: 3 });
}

const sameName = await runChromeProbe(`
  import { add_interaction, hsonLiveMap, hsonLiveTree } from "./src/index.ts";
  import { internal_livemap_aggregate_authority } from "./src/api/livemap/livemap.internal.ts";

  try {
    const definition = { panel: { document: "<main/>" } };
    const map = hsonLiveMap.create({ watch: { document: "<aside/>" }, ...definition });
    const authority = internal_livemap_aggregate_authority(map);
    const binding = name => authority.libraryBindings().find(entry => entry.name === name);
    const documentRegistration = (id, library) => ({
      id, subject: { kind: "document", library }, kind: "browser", key: id,
      listener: { event: id, target: "document", capture: false, once: id === "once", passive: false,
        missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
    });
    const descriptor = documentRegistration("once", "panel");
    let actions = 0, ownedCallback = 0, independent = 0, entered = false;
    map.actions.define("once", () => { actions += 1; });
    map.actions.define("trigger", () => {});
    add_interaction(map, descriptor);
    const old = map.doc.must("panel"), originalBinding = binding("panel");
    const originalMaterial = old.render();
    const doc = new DOMParser().parseFromString(originalMaterial, "text/html");
    doc.addEventListener("once", () => { independent += 1; });
    const stop = authority.observeLocalDocument(binding("watch").identity, () => {
      if (entered) return;
      entered = true;
      authority.accept(authority.prepareRetirement({ libraries: [originalBinding], queries: [] }));
      map.admit(definition);
      add_interaction(map, descriptor);
    });
    const original = hsonLiveTree.attach(old, { adopt: doc.documentElement, interactions: {} });
    try {
      old.listen.document.onCustom("once", () => { ownedCallback += 1; });
      doc.dispatchEvent(new Event("once"));
      add_interaction(map, documentRegistration("trigger", "watch"));
      doc.dispatchEvent(new Event("once"));
      const before = { actions, ownedCallback, independent, disposed: original.realization.status };
      const next = map.doc.must("panel");
      const newMaterial = next.render();
      const newDoc = new DOMParser().parseFromString(newMaterial, "text/html");
      const readmitted = hsonLiveTree.attach(next, { adopt: newDoc.documentElement, interactions: {} });
      try {
        newDoc.dispatchEvent(new Event("once"));
        newDoc.dispatchEvent(new Event("once"));
        doc.dispatchEvent(new Event("once"));
        document.querySelector("pre").textContent = JSON.stringify({ before, actions, ownedCallback, independent,
          newBinding: binding("panel").identity !== originalBinding.identity,
          sameMaterial: originalMaterial === newMaterial,
          revision: readmitted.realization.realizedRevision, accepted: map.rev });
      } finally { readmitted.disposeAttachment(); }
    } finally { stop(); original.disposeAttachment(); }
  } catch (error) {
    document.querySelector("pre").textContent = JSON.stringify({ error: error.stack ?? String(error) });
  }
`);

assert.deepEqual(sameName.before, { actions: 1, ownedCallback: 1, independent: 2, disposed: "disposed" });
assert.equal(sameName.actions, 2);
assert.equal(sameName.ownedCallback, 1);
assert.equal(sameName.independent, 3);
assert.equal(sameName.newBinding, true);
assert.equal(sameName.sameMaterial, true);
assert.equal(sameName.revision, sameName.accepted);

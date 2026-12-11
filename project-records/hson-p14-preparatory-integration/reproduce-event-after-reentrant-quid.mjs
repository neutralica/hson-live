import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const worktree = resolve(process.argv[2] ?? process.cwd());
const driver = resolve(worktree, "project-records/hson-p14-0a/chrome-probe.mjs");
process.chdir(worktree);
const { runChromeProbe } = await import(pathToFileURL(driver).href);
const observed = await runChromeProbe(`
  import { add_interaction, hsonLiveMap, hsonLiveTree } from "./src/index.ts";
  import { internal_livemap_aggregate_authority } from "./src/api/livemap/livemap.internal.ts";

  function run(reentrant) {
    const map = hsonLiveMap.create({ watch: { document: "<aside/>" },
      panel: { document: '<main <button id="peer"/>/>' } });
    const panel = map.doc.must("panel");
    const doc = new DOMParser().parseFromString(panel.render(), "text/html");
    let invoked = 0, quid;
    const failures = [];
    map.actions.define("run", () => { invoked += 1; });
    const authority = internal_livemap_aggregate_authority(map);
    const witness = authority.libraryBindings().find(binding => binding.name === "watch");
    const acquire = () => { quid = tree.find.must.byId("peer").quid; };
    const stop = reentrant ? authority.observeLocalDocument(witness.identity, acquire) : undefined;
    const tree = hsonLiveTree.attach(panel, { adopt: doc.documentElement,
      interactions: { onFailure: diagnostic => failures.push(String(diagnostic.cause)) } });
    try {
      if (!reentrant) acquire();
      const before = { mapRevision: map.rev, realizedRevision: tree.realization.realizedRevision };
      add_interaction(map, { id: "run", subject: { kind: "document", library: "panel" }, kind: "browser", key: "run",
        listener: { event: "new-event-probe", target: "document", capture: false, once: false, passive: false,
          missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false } });
      doc.dispatchEvent(new Event("new-event-probe"));
      return { before, mapRevision: map.rev, realizedRevision: tree.realization.realizedRevision,
        status: tree.realization.status, invoked, failures,
        exactQuid: !!quid && doc.querySelector("#peer").getAttribute("hson:quid") === quid };
    } finally { stop?.(); tree.disposeAttachment(); }
  }

  try {
    document.querySelector("pre").textContent = JSON.stringify({ serial: run(false), reentrant: run(true) });
  } catch (error) {
    document.querySelector("pre").textContent = JSON.stringify({ error: error.stack ?? String(error) });
  }
`);

for (const result of Object.values(observed)) {
  assert.equal(result.mapRevision, result.before.mapRevision + 1);
  assert.equal(result.status, "active");
  assert.equal(result.exactQuid, true);
  assert.deepEqual(result.failures, []);
  assert.deepEqual({ realized: result.realizedRevision, invoked: result.invoked }, {
    realized: result.mapRevision, invoked: 1,
  });
}

const qualified = await runChromeProbe(`
  import { add_interaction, hsonLiveMap, hsonLiveTree, remove_interaction, replace_interaction } from "./src/index.ts";
  import { internal_livemap_aggregate_authority } from "./src/api/livemap/livemap.internal.ts";

  function run(fault) {
    const map = hsonLiveMap.create({
      watch: { document: "<aside/>" },
      panel: { document: '<main <button id="before"/> <button id="prepare"/> <button id="repeat"/> <button id="after"/>/>' },
    });
    const panel = map.doc.must("panel");
    const doc = new DOMParser().parseFromString(panel.render(), "text/html");
    const authority = internal_livemap_aggregate_authority(map);
    const watcher = authority.libraryBindings().find(binding => binding.name === "watch");
    const calls = [], failures = [], identity = [], qualifiedAt = [], native = new Map(), retired = new Set();
    const registration = (id, once = false) => ({
      id, subject: { kind: "document", library: "panel" }, kind: "browser", key: id,
      listener: { event: id, target: "document", capture: false, once, passive: false,
        missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
    });
    for (const id of ["once", "keep", "prepare"]) map.actions.define(id, () => { calls.push(id); });
    const once = registration("once", true);
    add_interaction(map, once);
    add_interaction(map, registration("keep"));
    const emit = id => doc.dispatchEvent(new Event(id));
    const acquire = id => {
      const quid = (id === "after" ? tree.currentRoot() : tree).find.must.byId(id).quid;
      identity.push([id, doc.querySelector("#" + id).getAttribute("hson:quid") === quid, map.rev]);
    };
    const revision = () => tree.realization.realizedRevision;
    const stop = authority.observeLocalDocument(watcher.identity, () => {
      if (identity.length === 0) {
        acquire("before");
        emit("keep");
      }
    });
    const append = doc.addEventListener;
    const detach = doc.removeEventListener;
    let entered = false;
    doc.addEventListener = function(type, callback, options) {
      append.call(this, type, callback, options);
      native.set(callback, type);
      if (type === "once" && entered && !fault && !identity.some(([id]) => id === "repeat")) {
        qualifiedAt.push(revision());
        acquire("repeat");
        emit("once");
      }
      if (type !== "prepare" || entered) return;
      entered = true;
      qualifiedAt.push(revision());
      acquire("prepare");
      emit("keep");
      emit("prepare");
      for (let i = 0; i < 3; i += 1) {
        remove_interaction(map, "once");
        add_interaction(map, once);
      }
      if (fault) throw new Error("injected failure after adding native callback");
    };
    doc.removeEventListener = function(type, callback, options) {
      if (native.get(callback) === type) {
        native.delete(callback);
        retired.add(callback);
      }
      detach.call(this, type, callback, options);
    };
    const tree = hsonLiveTree.attach(panel, { adopt: doc.documentElement,
      interactions: { onFailure: diagnostic => failures.push(diagnostic.phase + ": " + diagnostic.cause.message) } });
    try {
      emit("once");
      const start = revision();
      add_interaction(map, registration("prepare"));
      const outcome = { status: tree.realization.status, revision: revision(), failure: !!tree.realization.failure,
        accepted: map.rev, calls: [...calls], remaining: [...native.values()], removed: retired.size };
      if (fault) {
        emit("once");
        emit("keep");
        emit("prepare");
        outcome.fencedAfterFailure = calls.length === 1;
        map.restore(map.capture());
      }
      acquire("after");
      emit("once");
      emit("once");
      emit("keep");
      emit("prepare");
      const final = { status: tree.realization.status, revision: revision(), accepted: map.rev, calls, failures };
      tree.disposeAttachment();
      return { start, qualifiedAt, identity, outcome, final, liveAfterDispose: native.size, retired: retired.size };
    } finally { stop(); tree.disposeAttachment(); }
  }

  function supersededGraph() {
    const map = hsonLiveMap.create({ watch: { document: "<aside/>" },
      panel: { document: '<main <button id="peer"/> <button id="destination"/>/>' } });
    const page = map.doc.must("panel");
    const documentRoot = new DOMParser().parseFromString(page.render(), "text/html");
    const authority = internal_livemap_aggregate_authority(map);
    const watcher = authority.libraryBindings().find(binding => binding.name === "watch");
    let quid, invoked = 0, released = 0, releasedElement = 0, releasedRetarget = 0, oldInvoked = 0, independent = 0;
    let retargeted = 0;
    map.actions.define("run", () => { invoked += 1; });
    map.actions.define("retired", () => { oldInvoked += 1; });
    map.actions.define("retarget", () => { retargeted += 1; });
    const listener = event => ({ event, target: "document", capture: false, once: false, passive: false,
      missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false });
    const subject = { kind: "document", library: "panel" };
    add_interaction(map, { id: "retired", subject, kind: "browser", key: "retired", listener: listener("retired") });
    function buttonPath(node, id, path = []) {
      if (node?.$_attrs?.id === id) return path;
      for (const [index, child] of (node?.$_content ?? []).entries()) {
        const match = buttonPath(child, id, [...path, index]);
        if (match !== undefined) return match;
      }
    }
    const onButton = (id, key, button) => ({
      id, subject: { library: "panel", path: buttonPath(page.root(), button) },
      kind: "browser", key, listener: { ...listener(id), target: "element" },
    });
    add_interaction(map, onButton("retired-element", "retired", "peer"));
    add_interaction(map, onButton("retarget", "retarget", "peer"));
    const button = documentRoot.querySelector("#peer");
    const detachElement = button.removeEventListener;
    button.removeEventListener = function(type, callback, options) {
      if (type === "retired-element") releasedElement += 1;
      if (type === "retarget") releasedRetarget += 1;
      detachElement.call(this, type, callback, options);
    };
    documentRoot.addEventListener("retired", () => { independent += 1; });
    const removeNative = documentRoot.removeEventListener;
    documentRoot.removeEventListener = function(type, callback, options) {
      if (type === "retired") released += 1;
      removeNative.call(this, type, callback, options);
    };
    const stop = authority.observeLocalDocument(watcher.identity, () => {
      if (quid !== undefined) return;
      quid = tree.find.must.byId("peer").quid;
      page.at([]).asElement().attrs.set("title", "successor");
    });
    const tree = hsonLiveTree.attach(page, { adopt: documentRoot.documentElement, interactions: {} });
    try {
      documentRoot.dispatchEvent(new Event("retired"));
      button.dispatchEvent(new Event("retired-element"));
      button.dispatchEvent(new Event("retarget"));
      map.batch(writer => {
        remove_interaction(writer, "retired");
        remove_interaction(writer, "retired-element");
        replace_interaction(writer, onButton("retarget", "retarget", "destination"));
        add_interaction(writer, { id: "run", subject, kind: "browser", key: "run", listener: listener("superseded") });
      });
      const emission = () => documentRoot.dispatchEvent(new Event("superseded"));
      emission();
      documentRoot.dispatchEvent(new Event("retired"));
      button.dispatchEvent(new Event("retired-element"));
      const failed = { status: tree.realization.status, revision: tree.realization.realizedRevision,
        accepted: map.rev, failure: !!tree.realization.failure, invoked, acquired: !!quid,
        released, releasedElement, releasedRetarget, oldInvoked, independent, retargeted };
      map.restore(map.capture());
      emission();
      documentRoot.querySelector("#peer").dispatchEvent(new Event("retarget"));
      documentRoot.querySelector("#destination").dispatchEvent(new Event("retarget"));
      return { failed, status: tree.realization.status, revision: tree.realization.realizedRevision,
        title: tree.currentRoot().dom.el().getAttribute("title"), invoked, retargeted };
    } finally { stop(); tree.disposeAttachment(); }
  }

  function graphThenEvent(fault) {
    const map = hsonLiveMap.create({ watch: { document: "<aside/>" }, panel: { document: "<main/>" },
      peer: { document: "<aside/>" } });
    const page = map.doc.must("panel"), watch = map.doc.must("watch"), peer = map.doc.must("peer");
    const doc = new DOMParser().parseFromString(page.render(), "text/html");
    const peerDoc = new DOMParser().parseFromString(peer.render(), "text/html");
    const authority = internal_livemap_aggregate_authority(map);
    const watcher = authority.libraryBindings().find(binding => binding.name === "watch");
    const descriptor = (id, library) => ({
      id, subject: { kind: "document", library }, kind: "browser", key: id,
      listener: { event: id, target: "document", capture: false, once: false, passive: false,
        missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
    });
    let stage = "unrelated", kept = 0, invoked = 0, peerInvoked = 0;
    map.actions.define("keep", () => { kept += 1; });
    map.actions.define("next", () => { invoked += 1; });
    map.actions.define("peer", () => { peerInvoked += 1; });
    add_interaction(map, descriptor("keep", "panel"));
    add_interaction(map, descriptor("peer", "peer"));
    const installed = [];
    const addNative = doc.addEventListener;
    doc.addEventListener = function(type, callback, options) {
      addNative.call(this, type, callback, options);
      if (type !== "next") return;
      installed.push([tree.realization.realizedRevision, !!doc.querySelector("span")]);
      peerDoc.dispatchEvent(new Event("peer"));
      peer.at([]).asElement().attrs.set("title", "nested");
      if (fault) throw new Error("injected successor registration fault");
    };
    const stop = authority.observeLocalDocument(watcher.identity, () => {
      if (stage === "unrelated") {
        doc.dispatchEvent(new Event("keep"));
        return;
      }
      if (stage !== "queue") return;
      stage = "queued";
      page.at([1, 0]).asElement().insert(0, { $_tag: "span", $_content: [] });
      add_interaction(map, descriptor("next", "panel"));
    });
    const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement, interactions: {} });
    const other = hsonLiveTree.attach(peer, { adopt: peerDoc.documentElement, interactions: {} });
    try {
      add_interaction(map, descriptor("unrelated", "watch"));
      stage = "queue";
      watch.at([]).asElement().attrs.set("title", "trigger");
      doc.dispatchEvent(new Event("next"));
      return { status: tree.realization.status, revision: tree.realization.realizedRevision,
        accepted: map.rev, installed, kept, peerInvoked, invoked,
        peerStatus: other.realization.status, peerRevision: other.realization.realizedRevision,
        peerTitle: peerDoc.documentElement.getAttribute("title") };
    } finally { stop(); tree.disposeAttachment(); other.disposeAttachment(); }
  }

  function qualifiedResources(fencedOnce) {
    const map = hsonLiveMap.create({ watch: { document: "<aside/>" }, panel: { document: "<main/>" } });
    const page = map.doc.must("panel"), watch = map.doc.must("watch");
    const doc = new DOMParser().parseFromString(page.render(), "text/html");
    const authority = internal_livemap_aggregate_authority(map);
    const watcher = authority.libraryBindings().find(binding => binding.name === "watch");
    const descriptor = (id, once = false) => ({
      id, subject: { kind: "document", library: "panel" }, kind: "browser", key: id,
      listener: { event: id, target: "document", capture: false, once, passive: false,
        missingTarget: "throw", preventDefault: once, stopPropagation: false, stopImmediatePropagation: false },
    });
    const calls = [], styles = [];
    const stylesheet = () => doc.querySelector("style[data-hson-managed-document-css]")?.textContent.trim();
    for (const name of ["red", "blue", "armed", "later"]) map.actions.define(name, () => { calls.push(name); });
    if (fencedOnce) add_interaction(map, descriptor("armed", true));
    const addNative = doc.addEventListener;
    doc.addEventListener = function(type, callback, options) {
      if (type === "red" || type === "blue") styles.push([type, stylesheet()]);
      addNative.call(this, type, callback, options);
    };
    let entered = false, beforeQualification, prevented;
    const stop = authority.observeLocalDocument(watcher.identity, () => {
      if (entered) return;
      entered = true;
      if (fencedOnce) {
        const event = new Event("armed", { cancelable: true });
        event.preventDefault = () => {
          add_interaction(map, descriptor("later"));
          Event.prototype.preventDefault.call(event);
        };
        doc.dispatchEvent(event);
        beforeQualification = [...calls];
        prevented = event.defaultPrevented;
      } else {
        for (const color of ["red", "blue"]) {
          map.batch(writer => {
            writer.doc.must("panel").css.sel("main").set.color(color);
            add_interaction(writer, descriptor(color));
          });
        }
      }
    });
    const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement, interactions: {} });
    try {
      watch.at([]).asElement().attrs.set("title", "trigger");
      for (const type of fencedOnce ? ["armed", "armed", "later"] : ["red", "blue"]) {
        doc.dispatchEvent(new Event(type, { cancelable: true }));
      }
      return { status: tree.realization.status, revision: tree.realization.realizedRevision,
        accepted: map.rev, calls, styles, css: stylesheet(), beforeQualification, prevented };
    } finally { stop(); tree.disposeAttachment(); }
  }

  function queuedQuadCss(scoped) {
    const parts = scoped ? { parts: { parts: { leaf: { document: "<span hson:part/>" } } } } : {};
    const content = scoped ? '<hson-part lib="parts" at="leaf"/>' : "";
    const map = hsonLiveMap.create({ watch: { document: "<aside/>" },
      panel: { document: '<main <button @:peer id="peer"/> ' + content + '/>' }, ...parts });
    const page = map.doc.must("panel"), watch = map.doc.must("watch");
    const doc = new DOMParser().parseFromString(page.render(), "text/html");
    const authority = internal_livemap_aggregate_authority(map);
    const watcher = authority.libraryBindings().find(binding => binding.name === "watch");
    const panel = authority.libraryBindings().find(binding => binding.name === "panel");
    const original = authority.currentLocalDocument(panel.identity).document.root;
    const peer = doc.querySelector("#peer");
    let once = false, invoked = 0;
    map.actions.define("run", () => { invoked += 1; });
    const stop = authority.observeLocalDocument(watcher.identity, () => {
      if (once) return;
      once = true;
      add_interaction(map, { id: "run", subject: { kind: "document", library: "panel" }, kind: "browser", key: "run",
        listener: { event: "quad", target: "document", capture: false, once: false, passive: false,
          missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false } });
      map.batch(writer => writer.doc.must("panel").css.sel("main").setMany({ "@:peer": { color: "red" } }));
    });
    const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement, interactions: {} });
    try {
      watch.at([]).asElement().attrs.set("title", "trigger");
      doc.dispatchEvent(new Event("quad"));
      return { status: tree.realization.status, revision: tree.realization.realizedRevision, accepted: map.rev,
        sameGraph: original === authority.currentLocalDocument(panel.identity).document.root,
        sameButton: peer === doc.querySelector("#peer"), invoked,
        css: doc.querySelector("style[data-hson-managed-document-css]")?.textContent };
    } finally { stop(); tree.disposeAttachment(); }
  }

  function replacedDuringExtraction() {
    const map = hsonLiveMap.create({ panel: { document: "<main/>" } });
    const page = map.doc.must("panel");
    const doc = new DOMParser().parseFromString(page.render(), "text/html");
    const successor = hsonLiveMap.create({ panel: { document: "<article/>" } }).doc.must("panel").root();
    let invoked = 0, replaced = false;
    map.actions.define("once", () => { invoked += 1; });
    add_interaction(map, { id: "once", subject: { kind: "document", library: "panel" }, kind: "browser", key: "once",
      listener: { event: "keydown", target: "document", capture: false, once: true, passive: false,
        missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
      eventArgs: [["code", "str", "key", "code"]] });
    const accessor = Object.getOwnPropertyDescriptor(KeyboardEvent.prototype, "code");
    const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement, interactions: {} });
    try {
      Object.defineProperty(KeyboardEvent.prototype, "code", { ...accessor, get() {
        if (!replaced) {
          replaced = true;
          map.batch(writer => writer.doc.must("panel").graph({
            domain: "graph", op: "replace-root", mode: "document", root: successor,
          }));
        }
        return accessor.get.call(this);
      } });
      const emit = () => doc.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
      emit();
      const during = invoked;
      emit();
      emit();
      return { status: tree.realization.status, revision: tree.realization.realizedRevision, accepted: map.rev,
        article: !!doc.querySelector("article"), during, invoked };
    } finally {
      Object.defineProperty(KeyboardEvent.prototype, "code", accessor);
      tree.disposeAttachment();
    }
  }

  try {
    document.querySelector("pre").textContent = JSON.stringify({
      ordered: run(false), recovered: run(true), superseded: supersededGraph(),
      graphThenEvent: graphThenEvent(false), graphThenFault: graphThenEvent(true),
      css: qualifiedResources(false), fencedOnce: qualifiedResources(true),
      stagedQuad: queuedQuadCss(false), stagedScopedQuad: queuedQuadCss(true), rotatedOnce: replacedDuringExtraction(),
    });
  } catch (error) {
    document.querySelector("pre").textContent = JSON.stringify({ error: error.stack ?? String(error) });
  }
`);

assert.deepEqual(qualified.ordered.outcome, {
  status: "active", revision: 9, failure: false, accepted: 9, calls: ["once"],
  remaining: ["keep", "prepare", "once"], removed: 3,
});
assert.deepEqual(qualified.ordered.qualifiedAt, [2, 4]);
assert.deepEqual(qualified.ordered.identity, [["before", true, 3], ["prepare", true, 3], ["repeat", true, 9], ["after", true, 9]]);
assert.deepEqual(qualified.recovered.outcome, {
  status: "failed", revision: 2, failure: true, accepted: 9, calls: ["once"],
  remaining: ["keep"], removed: 2, fencedAfterFailure: true,
});
assert.deepEqual(qualified.recovered.qualifiedAt, [2]);
assert.deepEqual(qualified.recovered.identity, [["before", true, 3], ["prepare", true, 3], ["after", true, 9]]);
assert.deepEqual(qualified.recovered.final.failures, ["listener-installation: injected failure after adding native callback"]);
assert.deepEqual(qualified.ordered.final.failures, []);
for (const result of [qualified.ordered, qualified.recovered]) {
  assert.equal(result.final.status, "active");
  assert.equal(result.final.revision, result.final.accepted);
  assert.deepEqual(result.final.calls, ["once", "once", "keep", "prepare"]);
  assert.equal(result.liveAfterDispose, 0);
}

assert.deepEqual(qualified.superseded, {
  failed: { status: "failed", revision: 3, accepted: 5, failure: true, invoked: 0, acquired: true,
    released: 1, releasedElement: 1, releasedRetarget: 1, oldInvoked: 2, independent: 2, retargeted: 1 },
  status: "active", revision: 5, title: "successor", invoked: 1, retargeted: 2,
});

assert.deepEqual(qualified.graphThenEvent, {
  status: "active", revision: 6, accepted: 7, installed: [[5, true]], kept: 1, peerInvoked: 1, invoked: 1,
  peerStatus: "active", peerRevision: 7, peerTitle: "nested",
});
assert.deepEqual(qualified.graphThenFault, {
  status: "failed", revision: 5, accepted: 7, installed: [[5, true]], kept: 1, peerInvoked: 1, invoked: 0,
  peerStatus: "active", peerRevision: 7, peerTitle: "nested",
});

assert.equal(qualified.css.status, "active");
assert.equal(qualified.css.revision, qualified.css.accepted);
assert.equal(qualified.css.styles.length, 2);
assert.deepEqual(qualified.css.styles.map(([name, style]) => [name, /color:\s*(red|blue)/.exec(style)?.[1]]),
  [["red", "red"], ["blue", "blue"]]);
assert.match(qualified.css.css, /color:\s*blue/);
assert.deepEqual(qualified.css.calls, ["red", "blue"]);
assert.deepEqual(qualified.fencedOnce, {
  status: "active", revision: 3, accepted: 3, calls: ["armed", "later"], styles: [], beforeQualification: [], prevented: true,
});

for (const result of [qualified.stagedQuad, qualified.stagedScopedQuad]) {
  const { css, ...stagedQuad } = result;
  assert.match(css, /color:\s*red/);
  assert.deepEqual(stagedQuad, { status: "active", revision: 3, accepted: 3, sameGraph: true, sameButton: true, invoked: 1 });
}
assert.deepEqual(qualified.rotatedOnce, {
  status: "active", revision: 2, accepted: 2, article: true, during: 0, invoked: 1,
});

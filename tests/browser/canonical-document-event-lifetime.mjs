import { activate_interactions, add_interaction, hsonLiveMap, hsonLiveTree, hsonTransform, remove_interaction, replace_interaction } from "../../dist/index.js";
import { internal_livemap_aggregate_authority } from "../../dist/api/livemap/livemap.internal.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function equal(actual, expected, message) {
  assert(JSON.stringify(actual) === JSON.stringify(expected), `${message} (${JSON.stringify(actual)})`);
}

const descriptor = (id, library, key, once = false, event = "probe") => ({
  id, subject: { kind: "document", library }, kind: "browser", key,
  listener: { event, target: "document", capture: false, once, passive: false,
    missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
});

function replaceRoot(map, library, source) {
  const root = hsonLiveMap.create({ candidate: { document: source } }).doc.must("candidate").root();
  map.batch(stage => stage.doc.must(library).graph({ domain: "graph", op: "replace-root", mode: "document", root }));
}

function watchNativeCallbacks(doc, event, reenter) {
  const add = doc.addEventListener, remove = doc.removeEventListener;
  const active = new Set(), removed = new Set();
  let rejectNext = false;
  doc.addEventListener = function(type, handler, options) {
    add.call(this, type, handler, options);
    if (type === event) {
      active.add(handler);
      if (rejectNext) {
        rejectNext = false;
        throw new Error("Injected native add failure after installation.");
      }
    }
  };
  doc.removeEventListener = function(type, handler, options) {
    if (type === event) reenter?.();
    remove.call(this, type, handler, options);
    if (type === event) {
      active.delete(handler);
      removed.add(handler);
    }
  };
  return {
    active, removed, rejectNext: () => { rejectNext = true; },
    restore() { doc.addEventListener = add; doc.removeEventListener = remove; },
  };
}

export function checkDocumentEventLifetimes() {
  const map = hsonLiveMap.create({ page: { document: '<main <button id="subject"/>/>' } });
  const page = map.doc.must("page");
  const calls = [], failures = [];
  for (const key of ["once", "late", "a", "b", "changed", "element"]) map.actions.define(key, () => { calls.push(key); });
  add_interaction(map, descriptor("once", "page", "once", true));
  add_interaction(map, descriptor("a", "page", "a"));
  add_interaction(map, descriptor("late", "page", "late", true, "late"));
  add_interaction(map, descriptor("b", "page", "b"));
  page.at([1, 0, 0]).asElement().listen.event("<hson:event on:click local:element <> >");

  const doc = new DOMParser().parseFromString(page.render(), "text/html");
  const root = doc.documentElement, button = doc.querySelector("#subject");
  const emit = (type = "probe") => doc.dispatchEvent(new Event(type));
  let replacing = false;
  const native = watchNativeCallbacks(doc, "probe", () => { if (replacing) emit(); });
  let owner;
  try {
    owner = hsonLiveTree.attach(page, { adopt: root, interactions: { onFailure: failure => failures.push(failure) } });
    emit(); emit();
    button.click();
    equal(calls.splice(0), ["once", "a", "b", "a", "b", "element"], "Predecessor Event order");
    const firstInstallations = [...native.active];
    const previous = owner.currentRoot();
    replacing = true;
    replaceRoot(map, "page", '<article <button id="subject"/>/>');
    replacing = false;
    assert(previous.isDisposed && owner.currentRoot().dom.must.el() === root, "Compatible replacement lost native HTML or retained an expired root occurrence.");
    assert(owner.realization.status === "active" && owner.realization.realizedRevision === map.rev, "Compatible successor failed to realize.");
    assert(firstInstallations.length === 2 && firstInstallations.every(handler => native.removed.has(handler) && !native.active.has(handler)),
      "Persistent native callbacks did not retire exactly on compatible replacement.");
    assert(native.active.size === 2, "Replacement rearmed consumed once or misinstalled persistent callbacks.");
    // A callback saved by native reentry must stay inert after the owner is active again.
    firstInstallations.forEach(handler => handler(new Event("probe")));
    emit(); emit("late"); emit("late");
    button.click();
    doc.querySelector("#subject").click();
    equal(calls.splice(0), ["a", "b", "late"], "Replacement changed order, revived a disposed element or mishandled once");

    replaceRoot(map, "page", "<aside/>");
    emit(); emit("late");
    equal(calls.splice(0), ["a", "b"], "Repeated compatible replacement lost once continuity");
    const before = map.rev;
    try {
      map.batch(stage => stage.doc.must("page").graph({ domain: "graph", op: "replace-root", mode: "document",
        root: hsonTransform.fromHson("<main/><aside/>").toNode() }));
      throw new Error("incompatible replacement was accepted");
    } catch (cause) {
      assert(cause.code === "HSON_DOCUMENT_STRUCTURE", `Incompatible replacement: ${cause.message}`);
    }
    assert(map.rev === before && owner.realization.status === "active" && root.querySelector("aside"), "Refused replacement changed the predecessor.");
    emit();
    equal(calls.splice(0), ["a", "b"], "Refused replacement disturbed registrations");

    replace_interaction(map, descriptor("once", "page", "changed", true));
    emit(); emit();
    equal(calls.splice(0), ["changed", "a", "b", "a", "b"], "Changed intent did not start a new once lifetime");

    owner.disposeAttachment();
    emit(); emit("late");
    assert(native.active.size === 0, "Disposal leaked a native callback.");
    equal(calls.splice(0), [], "Disposed owner received an Event");

    owner = hsonLiveTree.attach(page, { mount: doc.body, interactions: {} });
    emit(); emit("late"); emit("late");
    equal(calls, ["changed", "a", "b", "late"], "A fresh attachment inherited consumed state");
  } finally {
    owner?.disposeAttachment();
    native.restore();
  }
}

export function checkDocumentEventRecovery() {
  for (const readmit of [false, true]) exerciseRecovery(readmit);
}

function exerciseRecovery(readmit) {
  const map = hsonLiveMap.create({ page: { document: "<main/>" } });
  const page = map.doc.must("page"), calls = [], failures = [];
  for (const key of ["once", "a", "b"]) map.actions.define(key, () => { calls.push(key); });
  add_interaction(map, descriptor("once", "page", "once", true));
  add_interaction(map, descriptor("a", "page", "a"));
  add_interaction(map, descriptor("b", "page", "b"));
  const once = descriptor("once", "page", "once", true);
  const doc = new DOMParser().parseFromString(page.render(), "text/html"), root = doc.documentElement;
  const emit = () => doc.dispatchEvent(new Event("probe"));
  const native = watchNativeCallbacks(doc, "other-probe");
  let owner;
  try {
    owner = hsonLiveTree.attach(page, { adopt: root, interactions: { onFailure: failure => failures.push(failure) } });
    emit();
    equal(calls.splice(0), ["once", "a", "b"], "Recovery predecessor did not consume once");
    native.rejectNext();
    add_interaction(map, descriptor("fault", "page", "a", false, "other-probe"));
    assert(owner.realization.status === "failed" && failures.some(failure => failure.cause.message.includes("Injected native add failure")),
      "A native install fault did not fence publication.");
    emit();
    equal(calls.splice(0), [], "The failed native installation dispatched");
    assert(native.active.size === 0 && native.removed.size === 1, "Partial installation left an extra wrapper.");
    remove_interaction(map, "fault");
    if (readmit) {
      remove_interaction(map, "once");
      add_interaction(map, once);
    }
    const snapshot = map.capture();
    map.restore(snapshot);
    assert(owner.realization.status === "active" && owner.currentRoot().dom.must.el() === root, "Compatible recovery did not restore realization.");
    emit();
    equal(calls.splice(0), readmit ? ["a", "b", "once"] : ["a", "b"],
      "Recovery lost unchanged continuity or retained state across a real retirement");
    emit();
    equal(calls, ["a", "b"], "Recovery installed an extra once callback");
  } finally {
    owner?.disposeAttachment();
    native.restore();
  }
}

export function checkReentrantDocumentRegistrationRollback() {
  for (const route of ["callback", "canonical"]) {
    for (const reentry of ["add", "rollback"]) exerciseReentrantRollback(route, reentry);
  }
}

function exerciseReentrantRollback(route, reentry) {
  const map = hsonLiveMap.create({ page: { document: "<main/>" } });
  const page = map.doc.must("page"), doc = new DOMParser().parseFromString(page.render(), "text/html");
  const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement });
  const installed = new Set(), removed = [];
  const installFailure = new Error("Injected native install failure.");
  let reentered = false, calls = 0, failure, stop;
  const add = doc.addEventListener, remove = doc.removeEventListener;
  const reenterDisposal = () => {
    reentered = true;
    try { tree.disposeAttachment(); } catch { /* The exact native release is still pending. */ }
  };
  doc.addEventListener = function(type, handler, options) {
    if (reentry === "add") reenterDisposal();
    add.call(this, type, handler, options);
    installed.add(handler);
    throw installFailure;
  };
  doc.removeEventListener = function(type, handler, options) {
    if (removed.length === 0) {
      removed.push(handler);
      if (reentry === "rollback") reenterDisposal();
      throw new Error("Injected native rollback refusal.");
    }
    removed.push(handler);
    remove.call(this, type, handler, options);
    installed.delete(handler);
  };
  try {
    if (route === "callback") {
      try { page.listen.onCustom("probe", () => { calls++; }); }
      catch (cause) { failure = cause; }
    } else {
      map.actions.define("run", () => { calls++; });
      add_interaction(map, descriptor("canonical", "page", "run"));
      stop = activate_interactions({ map, tree, onFailure: diagnostic => { failure = diagnostic.cause; } });
    }
    assert(reentered && failure === installFailure && installed.size === 1, `${route} ${reentry} lost its install error or pending release.`);
    doc.dispatchEvent(new Event("probe"));
    assert(calls === 0, `${route} ${reentry} dispatched a failed installation.`);
    tree.disposeAttachment();
    assert(removed.length === 2 && removed[0] === removed[1] && installed.size === 0,
      `${route} ${reentry} did not retry the exact native rollback.`);
  } finally {
    tree.disposeAttachment();
    stop?.();
    doc.addEventListener = add;
    doc.removeEventListener = remove;
  }
}

export function checkSharedDocumentEventOwners() {
  const map = hsonLiveMap.create({ left: { document: "<main/>" } });
  const peer = hsonLiveMap.create({ right: { document: "<aside/>" } });
  const calls = [];
  map.actions.define("left", () => { calls.push("left"); });
  peer.actions.define("right", () => { calls.push("right"); });
  const once = descriptor("left-once", "left", "left", true, "hson-shared-owner");
  add_interaction(map, once);
  add_interaction(peer, descriptor("right", "right", "right", false, "hson-shared-owner"));
  const emit = () => document.dispatchEvent(new Event("hson-shared-owner"));
  let left = hsonLiveTree.attach(map.doc.must("left"), { interactions: {} });
  const right = hsonLiveTree.attach(peer.doc.must("right"), { interactions: {} });
  try {
    assert(left.dom.must.el().ownerDocument === right.dom.must.el().ownerDocument, "Fixture did not share one native Document.");
    emit();
    replaceRoot(map, "left", "<article/>");
    assert(left.currentRoot().find.byTag("article"), "Left compatible replacement failed.");
    emit();
    equal(calls.splice(0), ["left", "right", "right"], "One Library changed its peer's native lifetime");

    const authority = internal_livemap_aggregate_authority(map);
    const library = authority.libraryBindings().find(binding => binding.name === "left");
    authority.accept(authority.prepareRetirement({ libraries: [library], queries: [] }));
    assert(left.realization.status === "disposed" && right.realization.status === "active", "Retirement did not isolate the selected Library.");
    emit();
    map.admit({ left: { document: "<main/>" } });
    add_interaction(map, once);
    emit();
    left = hsonLiveTree.attach(map.doc.must("left"), { interactions: {} });
    emit(); emit();
    equal(calls, ["right", "right", "right", "left", "right"], "Readmission reused a retired owner or disturbed its peer");
  } finally { left.disposeAttachment(); right.disposeAttachment(); }
}

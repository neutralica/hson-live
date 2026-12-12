import { standaloneNativeCustody } from "./standalone-native-custody.mjs";
import { hson, hsonLiveMap, hsonLiveTree } from "../../src/index.ts";
import { project_livetree } from "../../src/api/livetree/creation/project-live-tree.ts";
import { runtime_for_tree, subject_for_tree } from "../../src/api/livetree/runtime/livetree-runtime.ts";

import { wrap_in_tree } from "../../src/api/livetree/creation/create-livetree.ts";
import { echo_map_internal } from "../../src/internal/governor-maps.ts";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { render_portable_document_stylesheet_carriers } from "../../src/internal/css/portable-document-stylesheet.ts";
import { DOCUMENT_CSS_ANCHOR, document_css_anchor_matches } from "../../src/internal/browser-realization/document-css-anchors.ts";
import { get_el_for_node, get_node_for_dom } from "../../src/api/livetree/utils/node-map-helpers.ts";
import { find_document_node_path } from "../../src/api/livemap/livemap.document.path.ts";
import { parse_authored_document_library } from "../../src/api/livemap/livemap.document.quad-authoring.ts";

const assert = (condition, message) => { if (!condition) throw new Error(message); };

// Dirty editable state selects compound placement. A browser factory may
// reenter while the incoming branch is still detached.
export function compoundStagingDisplacement() {
  const map = hsonLiveMap.create({ page: { document:
    '<main <section id="owner" <span "base"/>/> <aside id="peer" <span "peer"/>/> <div id="editor" contenteditable="true"/>/>' } });
  const page = map.doc.must("page");
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open(); doc.write(page.render()); doc.close();
  const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement });
  const owner = doc.querySelector("#owner"), peer = doc.querySelector("#peer"), editor = doc.querySelector("#editor");
  const aggregate = internal_livemap_aggregate_authority(map);
  const identity = aggregate.libraryBindings().find(binding => binding.name === "page").identity;
  const root = aggregate.currentLocalDocument(identity).document.root;
  const ownerPath = find_document_node_path(root, "document", get_node_for_dom(owner));
  const create = doc.createElement, insert = owner.insertBefore;
  const peerChild = peer.firstChild;
  let connectedWrites = 0;
  editor.textContent = "user draft";
  doc.createElement = function (tag, ...args) {
    const native = create.call(this, tag, ...args);
    if (tag === "strong" && peer.firstChild === peerChild) peer.replaceChild(peerChild.cloneNode(true), peerChild);
    return native;
  };
  owner.insertBefore = function (...args) {
    connectedWrites++;
    return insert.apply(this, args);
  };
  try {
    const initial = map.rev;
    const incoming = parse_authored_document_library('<strong id="incoming" "new"/>').root.$_content[0];
    page.document.content.insert({ kind: "path", path: [...ownerPath, 0] }, 1, incoming);
    assert(map.rev === initial + 1 && page.render().includes('id="incoming"'), "Semantic insertion was accepted");
    assert(tree.realization.status === "failed" && tree.realization.realizedRevision === initial,
      "Unrelated displacement leaves the preceding native revision");
    assert(peer.firstChild !== peerChild && connectedWrites === 0 && !doc.querySelector("#incoming"),
      "Compound staging verified the whole predecessor before a connected write");
    assert(editor.textContent === "user draft", "Failed staging retains the browser-owned draft");
    return true;
  } finally {
    doc.createElement = create;
    owner.insertBefore = insert;
    try { tree.disposeAttachment(); } finally { frame.remove(); }
  }
}

export function wrappedDocumentEditableOverlap() {
  for (const edit of ["attrs", "css"]) {
    const map = hsonLiveMap.create({ page: { document:
      '<main <p id="target"/> <table <tr <td "peer"/>/>/> <div id="editor" contenteditable="true"/>/>' } });
    const page = map.doc.must("page");
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open(); doc.write(page.render()); doc.close();
    const tree = hsonLiveTree.attach(page, { adopt: doc.documentElement });
    const foreign = tree.find.must.byId("target").cloneBranch();
    foreign.id.set("foreign");
    const native = project_livetree(subject_for_tree(foreign), "html", runtime_for_tree(foreign), doc);
    const editor = doc.getElementById("editor");
    editor.appendChild(native);
    try {
      const initial = map.rev;
      if (edit === "attrs") page.at([1, 0, 0]).asElement().attrs.set("title", "accepted");
      else page.css.sel("#target").setProp("color", "blue");
      const realized = tree.realization;
      assert(map.rev === initial + 1, "Wrapped Document edit was accepted");
      assert(realized.status === "failed" && realized.realizedRevision === initial,
        "Wrapped Document edit qualified independently mapped editable content");
      assert(doc.getElementById("target").title === "" && !doc.querySelector("style[data-hson-managed-document-css]"),
        "Native attributes and managed styles remained at the preceding revision");
      assert(foreign.dom.el() === native && native.parentNode === editor, "Independent branch retained exact ownership");
    } finally {
      foreign.remove();
      try { tree.disposeAttachment(); } finally { frame.remove(); }
    }
  }
  return true;
}

// This observes the receiving map behind the same SSR mount exercised below.
// Retain borrow handles only to check expiration, and record scalar observations.
export function observeReceivingPlacement() {
  const mount = globalThis.nativePlacementMount;
  const aggregate = internal_livemap_aggregate_authority(echo_map_internal(mount.echo));
  const library = aggregate.libraryBindings().find(binding => binding.name === "page").identity;
  const version = () => ({ root: aggregate.root(library), overlay: aggregate.documentOverlay(library),
    scopes: aggregate.documentScopes(library), css: aggregate.stylesheet(library) });
  let prior = version(), failure, disconnectOnRead = false;
  const samples = [], borrows = [], later = [], listeners = [];

  const add = EventTarget.prototype.addEventListener;
  function observeAdd(type, ...args) {
    const result = add.call(this, type, ...args);
    if (type === "click" && this instanceof Element && this.matches(".column h1")) {
      listeners.push([this.isConnected, mount.tree.realization.realizedRevision]);
    }
    return result;
  }
  EventTarget.prototype.addEventListener = observeAdd;

  function assertVersion(actual, expected) {
    assert(actual.binding.identity === library, "Consequence belongs to another Library binding");
    for (const field of ["root", "overlay", "scopes", "css"]) {
      assert(actual[field] === expected[field], "Consequence version does not match exact " + field);
    }
  }
  function checkStyles(css) {
    const carriers = [...document.querySelectorAll("style[data-hson-managed-document-css]")];
    const runtime = runtime_for_tree(mount.tree.currentRoot());
    const rendered = render_portable_document_stylesheet_carriers(css, subject => {
      const element = get_el_for_node(runtime.quidToNode.get(subject.name));
      assert(element?.isConnected && document_css_anchor_matches(element), "Accepted CSS subject has no qualified native anchor");
      const name = DOCUMENT_CSS_ANCHOR.replace(":", "\\:");
      return "[" + name + '="' + element.getAttribute(DOCUMENT_CSS_ANCHOR) + '"]';
    });
    assert(rendered.length === carriers.length && carriers.every((style, index) => style.textContent === rendered[index]
      && (index === 0 || carriers[index - 1].nextSibling === style)), "Native CSS order differs from the accepted consequence");
  }

  const stop = aggregate.observeReceivingConsequences(borrow => {
    borrows.push(borrow);
    try {
      const value = borrow.read();
      const projection = aggregate.clientProjection();
      assert(value.owner === aggregate && value.after.authority === projection.authority
        && value.after.revision === projection.revision && value.after.registryDigest === projection.registry.digest
        && value.after.mapRevision === aggregate.revision(), "Consequence does not describe the installed receiving position");
      assert(value.delivery?.after.digest && Number.isSafeInteger(value.delivery.after.sequence), "Missing Echo delivery fence");
      const change = value.documents.find(entry => (entry.after ?? entry.before).binding.identity === library);
      assert(value.documents.length === (change === undefined ? 0 : 1), "Unselected Document escaped the consequence");
      if (value.kind === "update" && change) {
        assert(change.before && change.after, "Document update lost a verified endpoint");
      }
      if (change?.before) assertVersion(change.before, prior);
      if (change?.after) {
        const installed = version();
        assertVersion(change.after, installed);
        prior = installed;
        if (mount.tree.realization.status === "active" && (change.graph.length > 0 || value.kind === "cut")) checkStyles(change.after.css);
      }
      const sample = {
        kind: value.kind, revision: value.after.revision, mapRevision: value.after.mapRevision,
        realized: mount.tree.realization.realizedRevision, status: mount.tree.realization.status,
        graph: change?.graph.length ?? 0, css: change?.css.length ?? 0,
        events: value.events?.operations?.length ?? 0, retired: !!change?.before && !change.after,
        listeners: listeners.splice(0),
      };
      assert(borrow.read() === value, "Synchronous read lost the current consequence during native observation");
      if (disconnectOnRead) {
        mount.echo.disconnect();
        let invalidated = false;
        try { borrow.read(); } catch { invalidated = true; }
        assert(invalidated, "Borrow remained readable after its Echo delivery was superseded");
      }
      samples.push(sample);
    } catch (cause) { failure = cause; }
  });
  const stopLater = aggregate.observeReceivingConsequences(borrow => {
    try { later.push(borrow.read().after.revision); } catch (cause) { failure = cause; }
  });

  return {
    disconnectOnRead() { disconnectOnRead = true; },
    take() {
      if (failure !== undefined) throw failure;
      for (const borrow of borrows.splice(0)) {
        let reason;
        try { borrow.read(); } catch (cause) { reason = cause; }
        assert(/borrow has ended/.test(reason?.message), "Consequence borrow escaped synchronous publication");
      }
      return { samples: samples.splice(0), later: later.splice(0) };
    },
    stop() {
      EventTarget.prototype.addEventListener = add;
      stopLater();
      stop();
    },
  };
}

export function nativePlacementProbe() {
  const mount = globalThis.nativePlacementMount;
  const page = document.querySelector("#page"), nav = document.querySelector("#navigation");
  const button = document.querySelector("#next"), text = button.firstChild, input = document.querySelector("#draft");
  const tracked = [nav, button, text, input];
  const anchor = mount.echo.doc.must("page").q("navigation");
  const styles = [...document.querySelectorAll("style[data-hson-managed-document-css]")];
  const snapshotCss = () => styles.every((style, i) => style === document.querySelectorAll("style[data-hson-managed-document-css]")[i])
    && getComputedStyle(nav).marginLeft === "7px";
  let records = [], events = [], callbacks = [], selectedRange;
  const id = node => node === text ? "next-text" : node?.id || node?.className || node?.nodeName || null;
  const observer = new MutationObserver(batch => records.push(...batch));
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  for (const type of ["blur", "focusout", "compositionstart", "compositionupdate", "compositionend", "input"]) {
    document.addEventListener(type, event => {
      if (event.target === button || event.target === input) events.push([type, event.isTrusted, event.data ?? null]);
    }, true);
  }
  anchor.listen.on("placement-witness", () => callbacks.push("bound"));
  mount.tree.currentRoot().find.must.byId("navigation").listen.on("placement-witness", () => callbacks.push("tree"));
  nav.addEventListener("placement-witness", () => callbacks.push("independent"));

  return {
    arm(mode) {
      if (mode === "range") {
        button.focus();
        getSelection().setBaseAndExtent(text, 3, text, 1);
        selectedRange = getSelection().getRangeAt(0);
      } else selectedRange = undefined;
      observer.takeRecords();
      records = [];
      events = [];
      callbacks = [];
    },
    fire() {
      const prior = callbacks.length;
      nav.dispatchEvent(new Event("placement-witness"));
      return callbacks.slice(prior);
    },
    takeMutations() {
      records.push(...observer.takeRecords());
      const count = records.length;
      records = [];
      return count;
    },
    snapshot() {
      records.push(...observer.takeRecords());
      return {
        cursors: [mount.echo.sync.appliedRev, mount.tree.realization.status, mount.tree.realization.realizedRevision],
        same: [nav === document.querySelector("#navigation"), button === document.querySelector("#next"),
          text === button.firstChild, input === document.querySelector("#draft")],
        attached: tracked.every(node => node.isConnected),
        removedTracked: records.some(r => [...r.removedNodes].some(node => tracked.some(subject => node === subject || node.contains(subject)))),
        children: records.filter(r => r.type === "childList" && (r.target === page || r.target === nav))
          .map(r => [[...r.removedNodes].map(id), [...r.addedNodes].map(id)]),
        char: records.filter(r => r.type === "characterData" && r.target.parentNode === nav).length,
        attrs: records.filter(r => r.type === "attributes" && r.target === nav).map(r => r.attributeName),
        events: events.slice(),
        focus: id(document.activeElement),
        range: selectedRange && [selectedRange.startContainer === text, selectedRange.startOffset,
          selectedRange.endContainer === text, selectedRange.endOffset,
          getSelection().anchorNode === text, getSelection().anchorOffset,
          getSelection().focusNode === text, getSelection().focusOffset, getSelection().direction],
        form: [input.value, input.defaultValue, input.selectionStart, input.selectionEnd, input.selectionDirection],
        css: snapshotCss(), order: [...page.children].map(id),
        hidden: getComputedStyle(document.documentElement).display === "none",
        title: page.querySelector(".slide h1")?.textContent,
      };
    },
    fault(kind) {
      const replace = Node.prototype.replaceChild;
      if (kind === "displaced") {
        const parking = document.createElement("div");
        parking.id = "parking";
        document.body.append(parking);
        parking.append(nav);
      }
      let calls = 0, inverse = 0, hostileCallbackCalls;
      page.replaceChild = function (fresh, retired) {
        calls++;
        if (kind !== "before") replace.call(page, fresh, retired);
        if (kind === "disposal") { mount.tree.disposeAttachment(); return retired; }
        if (kind === "reentrant") {
          const saved = callbacks.length;
          nav.dispatchEvent(new Event("placement-witness"));
          button.click();
          hostileCallbackCalls = callbacks.slice(saved);
        }
        throw new Error("native primary " + kind);
      };
      if (kind === "inverse") Node.prototype.replaceChild = function (fresh, retired) {
        if (this === page) { inverse++; throw new Error("native inverse refused"); }
        return replace.call(this, fresh, retired);
      };
      const messages = (error, result = new Set()) => {
        if (error instanceof Error && !result.has(error)) {
          result.add(error);
          messages(error.cause, result);
          for (const nested of error.errors ?? []) messages(nested, result);
        }
        return [...result].map(entry => entry.message);
      };
      return {
        result: () => ({ calls, inverse, hostileCallbackCalls, errors: messages(mount.tree.realization.failure),
          displaced: nav.parentNode?.id === "parking" }),
        restore() { delete page.replaceChild; Node.prototype.replaceChild = replace; },
      };
    },
    close() { observer.disconnect(); anchor.dispose(); },
  };
}

export function standalonePlacement() {
  standaloneNativeCustody();
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const owner = frame.contentDocument;
  const tree = hson.liveTree.fromHson('<section <input value="default"/> "old"/>');
  const parent = project_livetree(subject_for_tree(tree), "html", runtime_for_tree(tree), owner);
  owner.body.append(parent);
  const input = parent.querySelector("input");
  input.value = "user draft";
  input.focus(); input.setSelectionRange(1, 4, "backward");
  let blurs = 0;
  input.addEventListener("blur", () => blurs++);
  const observer = new MutationObserver(() => {});
  observer.observe(parent, { childList: true });
  try {
    tree.create.b();
    const inserted = parent.lastChild;
    assert(parent.firstChild === input && inserted.localName === "b", "standalone exact children");
    assert(owner.activeElement === input && input.selectionStart === 1 && input.selectionEnd === 4
      && input.selectionDirection === "backward" && input.value === "user draft" && input.defaultValue === "default"
      && blurs === 0, "standalone active draft interrupted");
    const records = observer.takeRecords();
    assert(records.length === 1 && records[0].addedNodes[0] === inserted && records[0].removedNodes.length === 0,
      "standalone insertion wrote unrelated placement");
    tree.text.set("new");
    assert(owner.activeElement === input && parent.firstChild === input && parent.textContent === "new" && blurs === 0,
      "standalone text replacement disturbed its input");
    const text = observer.takeRecords();
    assert(text.length === 1 && text[0].removedNodes[0].data === "old" && text[0].addedNodes[0].data === "new",
      "standalone text replacement wrote unrelated placement");
    parent.removeChild = () => { throw new Error("before native removal"); };
    try { tree.find.must.byTag("b").remove(); assert(false, "expected standalone removal fault"); }
    catch (error) { assert(error.message === "before native removal", "unexpected standalone fault"); }
    finally { delete parent.removeChild; }
    assert(observer.takeRecords().length === 0 && parent.lastChild === inserted,
      "a before-write standalone removal fault rewrote siblings");
    tree.find.must.byTag("b").remove();
    assert(owner.activeElement === input && !inserted.isConnected && blurs === 0, "standalone retirement disturbed its input");
    return true;
  } finally { observer.disconnect(); tree.remove(); frame.remove(); }
}

export function counterCorrespondence() {
  const mount = globalThis.nativePlacementMount;
  const aggregate = internal_livemap_aggregate_authority(echo_map_internal(mount.echo));
  const version = () => aggregate.currentReceivingDocument("page").document;
  const previous = new WeakRef(version().root);
  const handle = mount.tree.currentRoot().dom.must.treeFromEl(document.querySelector("#inc"));
  const text = wrap_in_tree(mount.tree.currentRoot(), get_node_for_dom(document.querySelector("#count").firstChild));
  const findNodes = root => {
    const nodes = [root];
    for (const node of nodes) for (const child of node.$_content) {
      if (typeof child === "object" && child !== null) nodes.push(child);
    }
    return new Set(nodes);
  };
  return {
    snapshot() {
      const { root, overlay } = version();
      const canonical = findNodes(root);
      const native = [document.documentElement];
      for (const node of native) native.push(...node.childNodes);
      const mapped = native.map(get_node_for_dom).filter(node => node !== undefined);
      return { nodes: canonical.size, native: mapped.length, exact: mapped.filter(node => canonical.has(node)).length,
        identity: overlay.size, libraries: aggregate.libraryBindings().map(binding => binding.name),
        handleCurrent: subject_for_tree(handle) === get_node_for_dom(document.querySelector("#inc"))
          && canonical.has(subject_for_tree(handle)) };
    },
    independentBranch() {
      const clone = handle.cloneBranch();
      clone.id.set("independent-branch");
      const subject = subject_for_tree(handle), original = get_el_for_node(subject);
      const parent = original.parentNode, following = original.nextSibling;
      original.remove();
      let rejected = false;
      try { clone.append(handle); } catch { rejected = true; }
      finally { parent.insertBefore(original, following); }
      if (!rejected) throw new Error("Attached native subject was transferable while physically detached.");
      const independent = project_livetree(subject_for_tree(clone), "html", runtime_for_tree(clone), document);
      document.documentElement.appendChild(independent);
      globalThis.independentBranch = clone;
      return get_el_for_node(subject) === original && clone.dom.el() === independent;
    },
    previousCollected() { return previous.deref() === undefined; },
    oldTextRetired() { return text.isDisposed; },
    unauthorizedWrites() {
      let refused = 0;
      for (const write of [() => handle.attrs.set("title", "unauthorized"), () => handle.text.set("unauthorized"),
        () => handle.detach(), () => handle.remove()]) {
        try { write(); } catch { refused++; }
      }
      return refused;
    },
    markHeapRoot() { globalThis.__m3ReceivingRoot = version().root; },
  };
}

// The mounted controls adapt the P13-D exact local continuity probe. The
// fixtures use normal SSR continuation and verified receiving commits.
import { hsonLiveMap, hsonLiveTree } from "../../src/index.ts";
import { parse_authored_document_library } from "../../src/api/livemap/livemap.document.quad-authoring.ts";
import { livemap_document_root_for_realization } from "../../src/api/livemap/livemap.document.registration.ts";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { validate_document_path } from "../../src/api/livemap/livemap.document.path.ts";
import { assign_hson_node_quid } from "../../src/core/hson-node-quid.ts";
import { project_livetree } from "../../src/api/livetree/creation/project-live-tree.ts";
import { subject_for_tree } from "../../src/api/livetree/runtime/livetree-runtime.ts";

const require = (value, message) => { if (!value) throw new Error(message); };
const path = (...indices) => ({ kind: "path", path: validate_document_path(indices) });
const parse = source => parse_authored_document_library(source).root.$_content[0];
const messages = error => error ? [error.message, ...messages(error.cause), ...(error.errors ?? []).flatMap(messages)] : [];

function locate(node, id, indices = []) {
  if (node?.$_attrs?.id === id) return { node, indices };
  for (const [index, child] of (node?.$_content ?? []).entries()) {
    const match = locate(child, id, [...indices, index]);
    if (match) return match;
  }
}

function mounted(source, check, define = () => {}) {
  const map = hsonLiveMap.create({ page: { document: `<html <head/> <body ${source}/> />` } });
  const page = map.doc.must("page");
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  define(doc.defaultView);
  doc.open();
  doc.write(page.render());
  doc.close();
  const mount = hsonLiveTree.attach(page, { adopt: doc.documentElement });
  const id = name => doc.getElementById(name);
  const tree = name => mount.currentRoot().find.must.byId(name);
  const address = name => path(...locate(livemap_document_root_for_realization(page.document), name).indices, 0);
  const cursors = () => [map.rev, mount.realization.status, mount.realization.realizedRevision];
  const assertActive = () => require(map.rev > 0 && mount.realization.status === "active" && map.rev === mount.realization.realizedRevision,
    JSON.stringify({ cursors: cursors(), errors: messages(mount.realization.failure) }));
  const batch = (...operations) => {
    const authority = internal_livemap_aggregate_authority(map);
    const library = authority.libraries()[0];
    authority.commit(operations.map(operation => ({ target: authority.target(library, [0]), kind: "graph",
      operation: { domain: "graph", ...operation } })));
  };
  try { return check({ doc, page, mount, id, tree, address, cursors, assertActive, batch }); }
  finally { mount.disposeAttachment(); frame.remove(); }
}

function observer(doc, target = doc.body) {
  const observation = new doc.defaultView.MutationObserver(() => {});
  observation.observe(target, { childList: true, characterData: true, subtree: true });
  return observation;
}

function focus(field) {
  field.value = "user draft";
  field.focus();
  field.setSelectionRange(1, 4, "backward");
  require(field.ownerDocument.activeElement === field, "fixture did not focus the input");
}

function movement(variant, forceFallback = false) {
  const source = '<main id="main" <section id="source" <input id="field" value="base"/> <span id="peer" "peer"/>/>'
    + ' <section id="target" <span id="stay" "stable"/>/> <aside id="untouched" "extra"/>/>';
  return mounted(source, ({ doc, id, tree, address, batch, assertActive }) => {
    const field = id("field"), left = id("source"), right = id("target"), stay = id("stay"), extra = id("untouched"), peer = id("peer");
    const handle = tree("field");
    let events = 0, retired = 0;
    handle.listen.on("placement-probe", () => events++);
    tree("source").listen.on("retirement-probe", () => retired++);
    const moveAvailable = typeof left.moveBefore === "function";
    if (forceFallback) Object.defineProperty(left, "moveBefore", { value: undefined, configurable: true });
    focus(field);
    const records = observer(doc);
    if (variant === "within") batch({ op: "move-content", target: address("source"), from: 0, to: 1 });
    else {
      const root = parse(variant === "extract"
        ? '<main <article id="introduced" <input id="field" value="new"/>/> <section id="target" <span id="stay" "stable"/>/> <aside id="untouched" "extra"/>/>'
        : '<main <section id="source" <span id="peer" "peer"/>/> <section id="target" <span id="stay" "stable"/> <input id="field" value="new"/>/> <aside id="untouched" "extra"/>/>');
      for (const name of ["source", "target", "stay", "untouched", "field", "peer"]) {
        const successor = locate(root, name);
        if (successor) assign_hson_node_quid(successor.node, tree(name).quid);
      }
      // Preserve exact pre-movement focus after acquiring the local claims.
      const writes = [];
      const insert = doc.defaultView.Node.prototype.insertBefore;
      const remove = doc.defaultView.Node.prototype.removeChild;
      const move = doc.defaultView.Element.prototype.moveBefore;
      const hooks = doc.defaultView;
      hooks.Node.prototype.insertBefore = function(node, anchor) {
        if (node === field || this.id === "main") writes.push(["insert", node.id, field.isConnected, this.isConnected]);
        return insert.call(this, node, anchor);
      };
      hooks.Node.prototype.removeChild = function(node) {
        if (node === left) writes.push(["retire", node.id, field.isConnected, field.parentNode.id]);
        return remove.call(this, node);
      };
      if (move) hooks.Element.prototype.moveBefore = function(node, anchor) {
        if (node === field) writes.push(["move", node.id, field.isConnected, this.isConnected]);
        return move.call(this, node, anchor);
      };
      try {
        batch({ op: "replace-content", target: path(...address("main").path.slice(0, -1)), index: 0, replacement: root.$_content[0] });
      } finally {
        hooks.Node.prototype.insertBefore = insert;
        hooks.Node.prototype.removeChild = remove;
        if (move) hooks.Element.prototype.moveBefore = move;
      }
      const fieldWrite = writes.find(([, name]) => name === "field");
      require(fieldWrite?.[2] && fieldWrite?.[3], "retained field moved through a detached owner");
      if (variant === "extract") {
        const withdrawal = writes.find(([, name]) => name === "source");
        require(withdrawal?.[2] && withdrawal?.[3] === "introduced", "old owner retired before extraction");
        require(left.parentNode === null, "old owner remained mounted");
        left.dispatchEvent(new doc.defaultView.Event("retirement-probe"));
        require(retired === 0, "retired owner kept its runtime listener");
      }
    }
    assertActive();
    field.dispatchEvent(new doc.defaultView.Event("placement-probe"));
    require(id("field") === field && handle.dom.el() === field && events === 1, "moved identity or listener was lost");
    require(field.parentElement.id === ({ within: "source", between: "target", extract: "introduced" })[variant], "wrong receiving owner");
    if (variant === "within") require(left.lastElementChild === field, "moved subject did not reach the requested sibling slot");
    require(field.value === "user draft" && field.defaultValue === (variant === "within" ? "base" : "new"), "native dirty value/default changed incorrectly");
    const removed = records.takeRecords().flatMap(record => [...record.removedNodes]);
    require(!removed.includes(stay) && !removed.includes(extra) && !removed.includes(right)
      && (variant !== "within" || !removed.includes(peer)), "unrelated subject moved");
    const focused = doc.activeElement === field;
    require(focused === (moveAvailable && !forceFallback), "unexpected native focus behavior");
    if (focused) require(field.selectionStart === 1 && field.selectionEnd === 4 && field.selectionDirection === "backward",
      "state-preserving move lost active caret");
    return { moveAvailable, focused, events, retired };
  });
}

function derived() {
  return mounted('<main <table id="table" <tr id="one" <td <span id="drop" "D"/> <input id="keep"/>/>/>'
    + ' <tr id="two" <td "B"/>/>/> <template id="template" <p id="inert" "T"/>/>'
    + ' <svg <foreignObject id="foreign" <div id="html" "H"/>/> <g id="group" <circle id="circle"/>/>/>'
    + ' <p id="text" "first" "" "last"/>/>', ({ doc, id, address, batch, assertActive }) => {
    const table = id("table"), one = id("one"), two = id("two"), implicit = one.parentNode;
    const keep = id("keep"), drop = id("drop");
    const cell = one.firstElementChild;
    // Move and remove inside the retained row in the same accepted operation.
    const cellAddress = path(...address("one").path, 0, 0);
    batch({ op: "remove-content", target: cellAddress, index: 0 },
      { op: "move-content", target: address("table"), from: 0, to: 1 });
    assertActive();
    require(implicit.firstElementChild === two && implicit.lastElementChild === one && drop.parentNode === null
      && cell.firstElementChild === keep, "compound row removal and movement did not settle");
    batch({ op: "insert-content", target: address("table"), index: 1, content: parse('<caption id="divider" "caption"/>') });
    assertActive();
    const secondWrapper = one.parentElement;
    require(two.parentElement === implicit && secondWrapper !== implicit && table.children.length === 3, "derived split lost retained rows");
    batch({ op: "remove-content", target: address("table"), index: 1 });
    assertActive();
    require(one.parentNode === implicit && two.parentNode === implicit && !secondWrapper.isConnected, "derived merge lost retained wrapper or rows");

    const template = id("template"), inert = template.content.firstChild;
    const originalHTML = id("html"), circle = id("circle");
    const text = id("text"), [first, separator, empty, , last] = text.childNodes;
    const records = observer(doc);
    batch({ op: "insert-content", target: address("template"), index: 0, content: parse('<p id="fresh-inert" "I"/>') },
      { op: "insert-content", target: address("foreign"), index: 1, content: parse('<p id="fresh-html" "F"/>') },
      { op: "insert-content", target: address("group"), index: 0, content: parse('<rect id="fresh-svg"/>') },
      { op: "move-content", target: address("text"), from: 2, to: 0 });
    assertActive();
    require(template.childNodes.length === 0 && template.content.lastChild === inert && !inert.isConnected
      && template.content.firstChild.ownerDocument === inert.ownerDocument && inert.ownerDocument !== doc, "wrong template receiver or document");
    require(id("fresh-html").namespaceURI === originalHTML.namespaceURI && id("html") === originalHTML
      && id("fresh-svg").namespaceURI === circle.namespaceURI && id("circle") === circle, "wrong SVG/HTML lowering or retained identity");
    require(text.firstChild === last && [...text.childNodes].includes(first) && [...text.childNodes].includes(empty)
      && [...text.childNodes].includes(separator) && text.textContent === "lastfirst", "Text/empty/boundary marker correspondence was lost");
    require(!records.takeRecords().some(record => [...record.removedNodes].includes(originalHTML)), "stable foreignObject child was removed");
    return { split: true, merge: true, compound: true, template: true, svg: true, text: true };
  });
}

function fault(kind) {
  return mounted('<main id="main" <input id="field" value="base"/> <aside id="anchor"/> <p id="unrelated" "U"/>/>',
    ({ doc, id, mount, address, batch, cursors }) => {
      const main = id("main"), field = id("field"), anchor = id("anchor"), unrelated = id("unrelated");
      const view = doc.defaultView, original = view.Element.prototype.moveBefore;
      let writes = 0, nested = false;
      if (kind === "owner") doc.body.appendChild(field);
      if (kind === "anchor") main.insertBefore(doc.createComment("external anchor"), anchor);
      if (kind === "realm") {
        const foreign = doc.implementation.createHTMLDocument();
        foreign.body.appendChild(field);
      }
      // Feature detection is independent of the fault. In browsers without the
      // primitive the positive fallback controls still run.
      if (original && ["before", "after", "inverse", "callback"].includes(kind)) {
        main.moveBefore = function(node, next) {
          writes++;
          if (kind === "before") throw Error("move before write");
          original.call(this, node, next);
          if (kind === "callback" && !nested) {
            nested = true;
            batch({ op: "set-attr", target: path(...address("anchor").path.slice(0, -1)), name: "title", value: "reentered" });
          } else throw Error("move after write");
        };
        if (kind === "inverse") view.Element.prototype.moveBefore = () => { throw Error("move inverse refused"); };
      }
      const records = observer(doc);
      const before = [...main.childNodes];
      try {
        batch({ op: "move-content", target: address("main"), from: 0, to: 1 });
        const mutations = records.takeRecords();
        const [accepted, status, realized] = cursors();
        require(accepted >= 1 && status === "failed" && realized === 0,
          "semantic acceptance and native failure lost their separate positions " + JSON.stringify(cursors()));
        if (["before", "owner", "anchor", "realm"].includes(kind)) {
          require(mutations.length === 0 && before.every((node, i) => main.childNodes[i] === node), "refused predecessor caused DOM churn");
        } else if (kind !== "inverse") {
          require(before.every((node, i) => main.childNodes[i] === node), "qualified inverse did not restore exact sibling order");
        }
        require(!mutations.some(record => [...record.removedNodes].includes(unrelated)), "failure touched unrelated subject");
        const errors = messages(mount.realization.failure);
        if (kind === "before" || kind === "after") require(errors.includes("move " + kind + " write") && writes === 1, "unexpected native fallback or lost error");
        if (kind === "inverse") require(errors.includes("move after write") && errors.includes("move inverse refused"), "both write and inverse errors are required");
        if (kind === "callback") require(accepted === 2 && writes === 1, "reentrant acceptance was lost or re-applied " + JSON.stringify({ accepted, writes, errors }));
        return { accepted, status, realized, writes, mutations: mutations.length };
      } finally {
        if (original) view.Element.prototype.moveBefore = original;
        delete main.moveBefore;
      }
    });
}

function templateTransfer(failAfter) {
  return mounted('<main id="main" <section id="source" <input id="field" value="base"/>/>'
    + ' <template id="target" <p id="inert" "inert"/>/>/>', ({ doc, id, tree, address, batch, cursors, assertActive }) => {
    const field = id("field"), original = id("source"), template = id("target"), receiver = template.content;
    const inert = receiver.firstChild, handle = tree("field");
    const root = parse('<main <section id="source"/> <template id="target" <p id="inert" "inert"/> <input id="field" value="base"/>/>/>');
    for (const name of ["source", "target", "field", "inert"]) {
      assign_hson_node_quid(locate(root, name).node, tree(name).quid);
    }
    focus(field);
    let calls = 0, insertions = 0, moves = 0;
    handle.listen.on("template-probe", () => calls++);
    const insert = receiver.insertBefore;
    receiver.insertBefore = function(node, anchor) {
      insertions++;
      const result = insert.call(this, node, anchor);
      if (failAfter) throw Error("template after insert");
      return result;
    };
    receiver.moveBefore = () => { moves++; throw Error("cross-document moveBefore is inapplicable"); };
    try {
      batch({ op: "replace-content", target: path(...address("main").path.slice(0, -1)), index: 0, replacement: root.$_content[0] });
      if (failAfter) {
        require(cursors().join("/") === "1/failed/0" && field.parentNode === original && field.ownerDocument === doc,
          "template insertion compensation did not restore the active-document owner");
      } else {
        assertActive();
        require(field.parentNode === receiver && field.ownerDocument === receiver.ownerDocument && !field.isConnected,
          "retained template transfer did not use its inert document");
      }
      field.dispatchEvent(new doc.defaultView.Event("template-probe"));
      if (failAfter) {
        let fenced = false;
        try { handle.dom.el(); } catch { fenced = true; }
        require(fenced && calls === 0, "A failed realization continued to authorize native operations.");
      } else {
        require(calls === 1 && handle.dom.el() === field, "Retained template handle lost its native peer.");
      }
      require(insertions === 1 && moves === 0 && field.value === "user draft" && receiver.firstChild === inert,
        JSON.stringify({ insertions, moves, calls, value: field.value, first: receiver.firstChild?.id, cursors: cursors() }));
      return { insertions, moves, calls, accepted: cursors()[0], realized: cursors()[2] };
    } finally {
      delete receiver.insertBefore;
      delete receiver.moveBefore;
    }
  });
}

function nativeReaction() {
  let connected, source, field;
  return mounted('<main id="main" <section id="source" <span id="field" "retained"/>/> <input id="independent"/>/>',
    ({ doc, id, tree, address, batch, cursors, mount }) => {
      source = id("source");
      field = id("field");
      const independent = id("independent");
      const replacement = parse('<main <placement-receiver id="new" <strong "fresh"/> <span id="field" "retained"/>/> <input id="independent"/>/>');
      for (const name of ["field", "independent"]) {
        assign_hson_node_quid(locate(replacement, name).node, tree(name).quid);
      }
      focus(independent);
      const records = observer(doc);
      batch({ op: "replace-content", target: path(...address("main").path.slice(0, -1)), index: 0,
        replacement: replacement.$_content[0] });
      require(cursors().join("/") === "1/failed/0" && field.parentNode === source && id("new") === null,
        "custom-element reaction did not fence and compensate the introduction");
      const mutations = records.takeRecords();
      require(connected && doc.activeElement === independent
        && mutations.filter(record => record.type === "characterData").length === 1
        && messages(mount.realization.failure).some(message => message.includes("changed during placement")),
        "custom-element data was normalized over the callback or disturbed unrelated state");
      return { connected, characterWrites: 1 };
    }, view => view.customElements.define("placement-receiver", class extends view.HTMLElement {
      connectedCallback() {
        connected = field.isConnected && field.parentNode === source;
        this.firstChild.firstChild.data = "native callback";
      }
    }));
}

function movedRange() {
  return mounted('<main id="main" <span id="moved" "unaddressed"/> <span id="fixed" "fixed"/>/>',
    ({ doc, id, address, batch, assertActive }) => {
      const node = id("moved").firstChild, range = doc.createRange();
      range.setStart(node, 1);
      range.setEnd(node, 5);
      const selection = doc.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      batch({ op: "move-content", target: address("main"), from: 0, to: 1 });
      assertActive();
      require(id("moved").firstChild === node && id("main").lastElementChild.id === "moved", "Range fixture did not move the exact Text subtree");
      const preserved = range.startContainer === node && range.endContainer === node && range.startOffset === 1 && range.endOffset === 5;
      return { preserved, collapsed: range.collapsed };
    });
}

function standalone() {
  const root = hsonLiveTree.fromHson('<main id="root" <table id="table" <tr id="first" <td "A"/>/>/>'
    + ' <template id="template" <span "inert"/>/> <input id="unrelated" value="base"/>/>');
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const native = project_livetree(subject_for_tree(root), "html", undefined, doc);
  doc.body.appendChild(native);
  try {
    const target = root.find.must.byId("table"), template = root.find.must.byId("template");
    const input = root.find.must.byId("unrelated").dom.el();
    focus(input);
    const wrapper = target.dom.el().firstChild;
    const fresh = hsonLiveTree.fromHson('<tr id="new" <td "B"/>/>');
    const detached = project_livetree(subject_for_tree(fresh), "html", undefined, doc);
    const row = detached.nodeType === 11 ? detached.firstChild : detached;
    target.append(fresh);
    require(target.dom.el().firstChild === wrapper && wrapper.lastChild === row, "standalone derived append did not keep the exact wrapper and pre-materialized row");
    target.find.must.byId("first").remove();
    require(wrapper.firstChild === row && wrapper.parentNode === target.dom.el(), "standalone row removal lost its derived receiver");
    const held = target.find.must.byId("new");
    require(held.detach() === 1 && row.parentNode === null && target.dom.el().childNodes.length === 0,
      "detaching the last row did not retire its derived wrapper");
    target.append(held);
    require(target.dom.el().firstChild.firstChild === row && held.dom.el() === row, "detached row did not retain native identity on reattachment");
    template.append(hsonLiveTree.fromHson('<p id="added" "A"/>'));
    require(template.dom.el().content.lastChild.id === "added", "standalone template append used the wrong receiver");
    require(doc.activeElement === input, "standalone edits detached the unrelated input");
    const foreign = document.implementation.createHTMLDocument();
    const another = hsonLiveTree.fromHson('<tr id="wrong-realm" <td "B"/>/>');
    const outside = project_livetree(subject_for_tree(another), "html", undefined, foreign);
    const before = [...wrapper.childNodes];
    let error;
    try { target.append(another); } catch (cause) { error = cause; }
    require(error && before.every((node, index) => wrapper.childNodes[index] === node)
      && (outside.firstChild ?? outside).ownerDocument === foreign, "standalone append adopted an unqualified native branch");
    return true;
  } finally { root.remove(); frame.remove(); }
}

export function retainedPlacement() {
  const positives = { within: movement("within"), between: movement("between"), extract: movement("extract"),
    fallback: movement("within", true), boundaries: derived(), standalone: standalone(), range: movedRange(),
    templateTransfer: templateTransfer(false), templateCompensation: templateTransfer(true) };
  const negativeNames = positives.within.moveAvailable
    ? ["owner", "anchor", "realm", "before", "after", "inverse", "callback"]
    : ["owner", "anchor", "realm"];
  return { positives, negatives: { ...Object.fromEntries(negativeNames.map(kind => [kind, fault(kind)])), reaction: nativeReaction() } };
}

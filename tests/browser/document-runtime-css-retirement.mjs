import { hsonLiveMap, hsonLiveTree, hsonTransform } from "../../dist/index.js";
import { make_livemap_from_authored_libraries_internal } from "../../dist/api/livemap/livemap.authored-libraries.js";
import { internal_livemap_aggregate_authority } from "../../dist/api/livemap/livemap.internal.js";
import { runtime_for_tree } from "../../dist/api/livetree/runtime/livetree-runtime.js";
import { CssRuntimeManager } from "../../dist/api/livetree/managers/css-manager.js";
import { assign_hson_node_quid } from "../../dist/core/hson-node-quid.js";

const managedSelector = "style[data-hson-managed-document-css]";
const runtimeSelector = "hson-_style#css-manager style";
const main = { kind: "path", path: [0, 0, 1, 0, 0, 0] };

function frameFor(html = "<!doctype html><html><head></head><body></body></html>") {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open(); doc.write(html); doc.close();
  return { frame, doc };
}

export function runtimeCssRules(doc) {
  return [...doc.querySelectorAll(runtimeSelector)].flatMap(style =>
    Array.from(style.sheet?.cssRules ?? [], rule => rule.cssText)).join("\n");
}

function declarationIs(manager, doc, quid, color) {
  const stored = manager.getForQuid(quid, "color");
  const native = runtimeCssRules(doc).split("\n").some(rule => rule.includes(quid) && rule.includes(`color: ${color};`));
  return color === undefined ? stored === undefined && !runtimeCssRules(doc).includes(quid) : stored === color && native;
}

function isRejected(operation) {
  try { operation(); return false; } catch { return true; }
}

export async function checkDocumentRuntimeCssRetirement(check) {
  await checkCorrespondence(check);
  await checkStructuralFailure(check);
  await checkNativeReleaseRetry(check);
}

async function checkCorrespondence(check) {
  const map = make_livemap_from_authored_libraries_internal({ page: { document:
    '<html <head/> <body <main <p @:peer id="peer"/> <section id="branch" <span id="child"/> <b id="unheld"/>/> <p @:origin id="origin"/>/>/>/>' } });
  const page = map.doc.must("page");
  page.css.sel("#origin").set.color("blue");
  const { frame, doc } = frameFor(page.render());
  const owner = hsonLiveTree.attach(page, { adopt: doc.documentElement });
  try {
    await Promise.resolve();
    const runtime = runtime_for_tree(owner), manager = CssRuntimeManager.forRuntime(runtime);
    const origin = owner.find.must.byId("origin"), originNative = origin.dom.must.el(), originId = origin.quid;
    const peer = owner.find.must.byId("peer"), peerNative = peer.dom.must.el(), peerId = peer.quid;
    const branch = owner.find.must.byId("branch"), branchId = branch.quid;
    const child = owner.find.must.byId("child"), childId = child.quid;
    const managed = doc.querySelector(managedSelector);
    const saved = origin.css.selector("&:first-child"), savedAnimation = origin.css.anim;
    origin.css.set.color("red");
    saved.set.borderTopWidth("7px");
    origin.css.media("(min-width: 1px)").set.letterSpacing("2px");
    origin.css.setMany({ "@:peer": { backgroundColor: "gold" } });
    peer.css.setMany({ "@:origin": { lineHeight: "11px" } });
    peer.css.set.color("green");
    branch.css.set.color("purple");
    child.css.set.color("navy");
    const unheld = (() => {
      const node = owner.find.must.byId("unheld");
      node.css.set.color("orange");
      return node.quid;
    })();
    const global = CssRuntimeManager.apiForRuntime(runtime);
    global.sel(`${manager.selectorForQuid(originId)}, #peer`).set.paddingLeft("8px");
    const steps = { from: { opacity: "0" }, to: { opacity: "1" } };
    manager.setOwnedKeyframesForQuid(originId, { name: "origin-pulse", steps });
    global.keyframes.set({ name: "global-pulse", steps });
    manager.syncNow();
    const ownership = () => [manager.renderCss(), runtimeCssRules(doc)];
    const retainsOriginRules = () => ownership().every(css => ["7px", "2px", "gold", "origin-pulse"].every(value => css.includes(value)));
    check("runtime effects are installed before retirement", declarationIs(manager, doc, originId, "red")
      && retainsOriginRules() && declarationIs(manager, doc, peerId, "green") && manager.keyframes.has("origin-pulse")
      && frame.contentWindow.getComputedStyle(peerNative).backgroundColor === "rgb(255, 215, 0)");

    page.document.content.move(main, 2, 0);
    check("retained movement preserves exact native and runtime CSS ownership", owner.realization.status === "active"
      && origin.dom.must.el() === originNative && originNative.parentElement.firstElementChild === originNative
      && origin.quid === originId && declarationIs(manager, doc, originId, "red") && retainsOriginRules());

    const authority = internal_livemap_aggregate_authority(map), library = authority.libraries()[0];
    const replacement = hsonTransform.fromHson('<p id="origin" data-replacement="qualified"/>').toNode().$_content[0];
    assign_hson_node_quid(replacement, originId);
    const accepted = authority.commit([{ target: authority.target(library, main.path), kind: "graph", operation: {
      domain: "graph", op: "replace-content", target: main, index: 0, replacement,
    } }]);
    check("qualified continuing correspondence preserves QUID CSS and the exact Element",
      accepted.operations[0]?.operation.lineage?.length === 1 && owner.realization.status === "active"
        && origin.dom.must.el() === originNative && originNative.getAttribute("data-replacement") === "qualified"
        && origin.quid === originId && declarationIs(manager, doc, originId, "red") && retainsOriginRules());

    page.document.content.replace(main, 0, hsonTransform.fromHson('<p id="origin"/>').toNode().$_content[0]);
    const fresh = owner.find.must.byId("origin"), freshNative = fresh.dom.must.el(), freshId = fresh.quid;
    check("replacement without lineage releases only the displaced subject's runtime CSS",
      owner.realization.status === "active" && origin.isDisposed && !originNative.isConnected
        && manager.getAllForQuid(originId) === undefined && !manager.keyframes.has("origin-pulse")
        && ownership().every(css => ["7px", "2px", "gold", "origin-pulse", "color: red"].every(value => !css.includes(value)))
        && ownership().every(css => ["11px", "8px", "global-pulse"].every(value => css.includes(value)))
        && declarationIs(manager, doc, peerId, "green") && peer.dom.must.el() === peerNative
        && frame.contentWindow.getComputedStyle(peerNative).backgroundColor === "rgba(0, 0, 0, 0)"
        && doc.querySelector(managedSelector) === managed && managed.sheet.cssRules.length === 1);
    check("a fresh replacement identity does not inherit retired runtime CSS",
      freshId !== originId && freshNative !== originNative && declarationIs(manager, doc, freshId, undefined)
        && frame.contentWindow.getComputedStyle(freshNative).color === "rgb(0, 0, 255)"
        && isRejected(() => origin.css.set.color("black")) && isRejected(() => saved.set.color("black"))
        && isRejected(() => savedAnimation.beginName("global-pulse")) && manager.getAllForQuid(originId) === undefined);
    fresh.css.set.color("teal");
    manager.syncNow();

    const subtrees = [branchId, childId, unheld];
    check("subtree controls each have installed manager and native CSS",
      subtrees.every((id, index) => declarationIs(manager, doc, id, ["purple", "navy", "orange"][index])));
    page.document.content.remove(main, 2);
    check("subtree retirement releases descendants without requiring retained handles", owner.realization.status === "active"
      && branch.isDisposed && child.isDisposed && doc.querySelector("#unheld") === null
      && subtrees.every(id => declarationIs(manager, doc, id, undefined))
      && declarationIs(manager, doc, freshId, "teal") && declarationIs(manager, doc, peerId, "green"));
  } finally { owner.disposeAttachment(); frame.remove(); }
}

async function checkStructuralFailure(check) {
  const map = hsonLiveMap.create({ page: { document: '<main <p id="retired"/> <p id="continuing"/>/>' } });
  const page = map.doc.must("page"), { frame, doc } = frameFor(page.render());
  const owner = hsonLiveTree.attach(page, { adopt: doc.documentElement });
  try {
    await Promise.resolve();
    const manager = CssRuntimeManager.forRuntime(runtime_for_tree(owner));
    const retired = owner.find.must.byId("retired"), retiredId = retired.quid, native = retired.dom.must.el();
    const continuing = owner.find.must.byId("continuing"), continuingId = continuing.quid;
    retired.css.set.color("red");
    continuing.css.set.color("green");
    CssRuntimeManager.apiForRuntime(runtime_for_tree(owner)).sel("main").set.paddingLeft("13px");
    manager.syncNow();
    const style = doc.querySelector(runtimeSelector);
    const parent = native.parentElement, remove = parent.removeChild;
    parent.removeChild = function(node) {
      const result = remove.call(this, node);
      delete this.removeChild;
      if (node === native) throw new Error("Native removal failed after the exact effect.");
      return result;
    };
    page.document.content.remove(main, 0);
    check("accepted retirement cleans CSS even when native rollback preserves the Element",
      owner.realization.status === "failed" && native.parentNode === parent && doc.querySelector("#retired") === native
        && declarationIs(manager, doc, retiredId, undefined) && declarationIs(manager, doc, continuingId, "green"));
    const beforeRecovery = map.capture();
    map.restore(beforeRecovery);
    if (owner.realization.status !== "active") throw owner.realization.failure;
    check("compatible recovery retires CSS of occurrences replaced by the fresh cut", owner.realization.status === "active"
      && continuing.isDisposed && owner.currentRoot().find.byId("retired") === undefined
      && declarationIs(manager, doc, continuingId, undefined)
      && doc.querySelector(runtimeSelector) === style && style.sheet.cssRules[0].style.paddingLeft === "13px"
      && manager.renderCss().includes("13px"));
  } finally { owner.disposeAttachment(); frame.remove(); }
}

async function checkNativeReleaseRetry(check) {
  const { frame, doc } = frameFor();
  doc.head.remove();
  const leftMap = hsonLiveMap.create({ left: { document: '<main <p id="left"/>/>' } });
  const rightMap = hsonLiveMap.create({ right: { document: '<aside <p id="right"/>/>' } });
  const left = hsonLiveTree.attach(leftMap.doc.must("left"), { mount: doc.body });
  const rightPage = rightMap.doc.must("right");
  rightPage.css.sel("#right").set.color("blue");
  const right = hsonLiveTree.attach(rightPage, { mount: doc.body });
  await Promise.resolve();
  const manager = CssRuntimeManager.forRuntime(runtime_for_tree(left));
  const leftSubject = left.find.must.byId("left"), leftId = leftSubject.quid;
  const rightSubject = right.find.must.byId("right"), rightId = rightSubject.quid;
  leftSubject.css.set.color("red");
  rightSubject.css.set.color("green");
  manager.syncNow();
  const style = doc.querySelector(runtimeSelector), rightManaged = right.dom.must.el().querySelector(managedSelector);
  const head = doc.documentElement.insertBefore(doc.createElement("head"), doc.body);
  const independent = head.appendChild(doc.createElement("style"));
  independent.textContent = "#right { font-weight: 700; }";
  rightSubject.css.set.color("teal");
  manager.syncNow();
  check("adding an independent head preserves the exact fallback runtime host",
    doc.querySelector(runtimeSelector) === style && style.parentElement.parentElement === doc.body
      && declarationIs(manager, doc, rightId, "teal"));
  const content = Object.getOwnPropertyDescriptor(frame.contentWindow.Node.prototype, "textContent");
  let faults = 0;
  Object.defineProperty(style, "textContent", {
    configurable: true, get() { return content.get.call(this); },
    set() {
      faults++;
      // One ineffective write followed by a thrown native fault. Both must
      // leave the same owned release pending.
      if (faults === 2) throw new Error("Native CSS carrier refused retirement publication.");
    },
  });
  try {
    check("failed CSS cleanup remains retryable over the exact live stylesheet", isRejected(() => left.disposeAttachment())
      && faults === 1 && left.realization.status === "disposed" && manager.getAllForQuid(leftId) === undefined
      && runtimeCssRules(doc).includes(leftId) && declarationIs(manager, doc, rightId, "teal"));
    check("a thrown native cleanup retry leaves the release pending", isRejected(() => left.disposeAttachment())
      && faults === 2 && runtimeCssRules(doc).includes(leftId) && declarationIs(manager, doc, rightId, "teal"));
    delete style.textContent;
    left.disposeAttachment();
    check("disposal retry removes only the owned CSS from the shared native CSSOM",
      doc.querySelector(runtimeSelector) === style && declarationIs(manager, doc, leftId, undefined)
        && right.realization.status === "active" && declarationIs(manager, doc, rightId, "teal")
        && right.dom.must.el().querySelector(managedSelector) === rightManaged && rightManaged.sheet.cssRules.length === 1
        && independent.isConnected && independent.sheet.cssRules[0].style.fontWeight === "700");
  } finally { delete style.textContent; left.disposeAttachment(); right.disposeAttachment(); frame.remove(); }
}

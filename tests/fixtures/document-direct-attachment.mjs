import { hsonLiveMap, hsonLiveTree, LiveTree } from "../../src/index.ts";

import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { runtime_for_tree } from "../../src/api/livetree/runtime/livetree-runtime.ts";
import { get_node_for_el } from "../../src/api/livetree/utils/node-map-helpers.ts";
import { find_document_node_path, validate_document_path } from "../../src/api/livemap/livemap.document.path.ts";

const assert = (condition, message) => { if (!condition) throw new Error(message); };

export function exerciseDirectAttachment() {
  const content = '<main id="panel" <button id="edit" "Ready"/>/>';
  const create = () => hsonLiveMap.create({ page: { document: content } }).doc.must("page");
  const detachedPage = create();
  const detached = hsonLiveTree.attach(detachedPage);
  const detachedElement = detached.dom.must.el();
  assert(detached instanceof LiveTree && Object.getPrototypeOf(detached) === LiveTree.prototype, "Attachment diverged from LiveTree.");
  assert(!detachedElement.isConnected && detachedElement.localName === "html" && detachedElement.querySelector("main") !== null, "Fresh realization was not detached.");
  const button = detached.find.must.byId("edit");
  const alias = new LiveTree(detached);
  button.disposeAttachment();
  alias.disposeAttachment();
  assert(button.realization === undefined && alias.realization === undefined && detached.realization.status === "active", "An alias obtained disposal authority.");
  const activeRuntime = runtime_for_tree(button), nativeSubject = button.dom.must.el();
  const priorClaims = activeRuntime.issuedQuids.size;
  let semanticPublications = 0;
  const stopObserving = detachedPage.commits.observe(() => semanticPublications++);
  let clicks = 0;
  button.listen.onClick(() => clicks++);
  assert(activeRuntime.issuedQuids.size === priorClaims && !nativeSubject.hasAttribute("hson:quid"),
    "An observation or native listener minted a canonical identity.");
  const quid = button.quid;
  assert(button.quid === quid && activeRuntime.issuedQuids.size === priorClaims + 1 && semanticPublications === 0
    && nativeSubject.getAttribute("hson:quid") === quid
    && activeRuntime.quidToNode.get(quid) === get_node_for_el(nativeSubject),
    "Sparse acquisition did not preserve exact native correspondence without a semantic publication.");
  nativeSubject.click();
  assert(clicks === 1, "Identity demand lost a listener on the same native subject.");
  stopObserving();
  button.attrs.set("title", "Accepted");
  assert(detachedPage.hson().includes("Accepted") && button.dom.must.el().title === "Accepted", "Local linked edit did not publish.");
  const independent = button.cloneBranch();
  detached.disposeAttachment();
  assert(button.isDisposed && alias.isDisposed && detached.currentRoot() === undefined, "Disposed subjects still resolved.");
  independent.attrs.set("title", "Independent");
  assert(independent.attrs.get("title") === "Independent", "Attached disposal retired a clone.");

  const container = document.createElement("section"), unrelated = document.createElement("em");
  container.append(unrelated);
  document.body.append(container);
  const mounted = hsonLiveTree.attach(create(), { mount: container });
  const native = mounted.dom.must.el();
  assert(native.parentNode === container && unrelated.parentNode === container, "Mount lost exact placement.");
  const removeChild = container.removeChild;
  let refused = 0;
  container.removeChild = function (element) {
    if (element === native && refused++ === 0) throw new Error("Injected release refusal.");
    return removeChild.call(this, element);
  };
  try { mounted.disposeAttachment(); } catch (error) { assert(error instanceof AggregateError, "Release refusal escaped classification."); }
  mounted.disposeAttachment();
  assert(refused === 2 && native.parentNode === null && unrelated.parentNode === container, "Repeated disposal failed exact release.");

  const adoptedPage = create();
  const frame = document.createElement("iframe");
  container.append(frame);
  const doc = frame.contentDocument;
  doc.open(); doc.write(String(adoptedPage.render())); doc.close();
  const root = doc.documentElement, nativeButton = root.querySelector("button");
  const adopted = hsonLiveTree.attach(adoptedPage, { adopt: root });
  const held = adopted.find.must.byId("edit");
  assert(adopted.dom.must.el() === root && held.dom.must.el() === nativeButton, "Exact adoption changed native peers.");
  nativeButton.setAttribute("title", "foreign");
  const wrong = create();
  let rejected = false;
  try { hsonLiveTree.attach(wrong, { adopt: root }); } catch { rejected = true; }
  assert(rejected, "Another owner acquired an already claimed root.");
  nativeButton.removeAttribute("title");
  adopted.disposeAttachment();
  assert(root.parentNode === doc && root.querySelector("button") === nativeButton && nativeButton.textContent === "Ready",
    "Normal disposal disturbed the adopted static presentation.");
  const pair = hsonLiveMap.create({
    left: { document: content }, right: { document: content }, draft: { json: { count: 0 } },
  });
  const left = hsonLiveTree.attach(pair.doc.must("left"), { mount: container });
  const right = hsonLiveTree.attach(pair.doc.must("right"), { mount: container });
  const leftNative = left.dom.must.el();
  const set = leftNative.setAttribute;
  let accepted = false;
  leftNative.setAttribute = function (name, value) {
    set.call(this, name, value);
    if (!accepted && name === "title") {
      accepted = true;
      pair.data.must("draft").at(["count"]).set(1);
    }
  };
  const owner = internal_livemap_aggregate_authority(pair);
  owner.commit(owner.libraryBindings().filter(binding => binding.mode === "document").map(binding => ({
    kind: "graph",
    target: owner.target(binding.identity, [0]),
    operation: { domain: "graph", op: "set-attr", target: { kind: "path", path: validate_document_path([0]) },
      name: "title", value: binding.name },
  })));
  assert(accepted && pair.rev === 2 && left.realization.status === "active" && right.realization.status === "active"
    && leftNative.title === "left" && right.dom.must.el().title === "right",
    "An independent reentrant Data commit invalidated an accepted Document realization.");
  const leftSubject = left.find.must.byId("edit"), identity = leftSubject.quid;
  left.disposeAttachment();
  const reopened = hsonLiveTree.attach(pair.doc.must("left"), { mount: container });
  assert(leftSubject.isDisposed && reopened.find.must.byId("edit").quid === identity && right.realization.status === "active",
    "Reattachment lost an accepted sparse identity or revived the prior subject.");
  reopened.disposeAttachment(); right.disposeAttachment();

  for (const retire of [false, true]) {
    const map = hsonLiveMap.create({state: {json: {count: 0, unrelated: 0}},
      page: {document: '<main id="panel" <button id="target"/> <button id="neighbor"/>/>'}});
    const page = map.doc.must("page"), mirror = hsonLiveTree.attach(page, {mount: container});
    const button = mirror.find.must.byId("target"), peer = button.dom.must.el();
    const authority = internal_livemap_aggregate_authority(map);
    const id = authority.libraryBindings().find(binding => binding.name === "page").identity;
    const path = find_document_node_path(authority.root(id), "document", get_node_for_el(peer));
    assert(path !== undefined, "Pending control requires the exact mounted subject.");
    map.data.must("state").at(["unrelated"]).set(1);
    let quid, refusal;
    const stop = map.data.must("state").at(["count"]).watch(count => {
      if (count !== 1) return;
      if (retire) {
        const parent = validate_document_path(path.slice(0, -1));
        authority.commit([{kind: "graph", target: authority.target(id, parent),
          operation: {domain: "graph", op: "remove-content", target: {kind: "path", path: parent}, index: path.at(-1)}}]);
      } else page.at([]).asElement().attrs.set("title", "inner");
      try { quid = button.quid; } catch (cause) { refusal = cause; }
    });
    try {
      map.batch(stage => {
        stage.data.must("state").at(["count"]).set(1);
        stage.doc.must("page").at([]).asElement().attrs.set("title", "outer");
      });
      assert(map.rev === 3 && mirror.realization.realizedRevision === 3 && mirror.realization.status === "active",
        "Pending identity read interrupted ordered realization.");
      if (retire) {
        assert(quid === undefined && refusal instanceof Error && button.isDisposed
          && !mirror.find.must.byId("neighbor").dom.must.el().hasAttribute("hson:quid"),
          "Pending identity demand claimed a different subject at the old path.");
      } else {
        assert(typeof quid === "string" && button.quid === quid && peer.getAttribute("hson:quid") === quid
          && button.dom.must.el() === peer, "Continuing pending identity did not keep the exact native peer.");
      }
    } finally { stop(); mirror.disposeAttachment(); }
  }
  container.remove();
  return true;
}

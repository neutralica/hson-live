import assert from "node:assert/strict";
import { runChromeProbe } from "./chrome-probe.mjs";

const source = `
import { hsonLiveMap, hsonLiveTree } from "./src/index.ts";
import { internal_livemap_aggregate_authority } from "./src/api/livemap/livemap.internal.ts";

try {
  const map = hsonLiveMap.create({ page: { document: "<main/>" } });
  const page = map.doc.must("page");
  let once = 0;
  let persistent = 0;
  map.actions.define("ONCE", () => { once++; });
  map.actions.define("PERSISTENT", () => { persistent++; });
  page.listen.event("<hson:event on:click document once local:ONCE <> >");
  page.listen.event("<hson:event on:click document local:PERSISTENT <> >");

  const authority = internal_livemap_aggregate_authority(map);
  const system = authority.systemState("@hson/canonical-interactions");
  if (system === undefined) throw new Error("Missing canonical Event system.");
  const eventsBefore = JSON.stringify(authority.systemRoot(system));

  const doc = new DOMParser().parseFromString(page.render(), "text/html");
  const root = doc.documentElement;
  const tree = hsonLiveTree.attach(page, { adopt: root, interactions: {} });
  const emit = () => doc.dispatchEvent(new MouseEvent("click"));
  try {
    emit();
    const first = { once, persistent, revision: tree.realization.realizedRevision };
    emit();
    const second = { once, persistent };

    const next = hsonLiveMap.create({ page: { document: "<article/>" } }).doc.must("page").root();
    map.batch(stage => stage.doc.must("page").graph({
      domain: "graph", op: "replace-root", mode: "document", root: next,
    }));
    const preDispatch = {
      acceptedRevision: map.rev,
      realizedRevision: tree.realization.realizedRevision,
      status: tree.realization.status,
      sameRoot: tree.currentRoot()?.dom.el() === root && root === doc.documentElement,
      sameDocument: tree.currentRoot()?.dom.el().ownerDocument === doc,
      sameDescriptors: JSON.stringify(authority.systemRoot(system)) === eventsBefore,
      article: doc.querySelector("article") !== null,
    };
    emit();
    const after = { once, persistent };
    document.querySelector("pre").textContent = JSON.stringify({ first, second, preDispatch, after });
  } finally {
    tree.disposeAttachment();
  }
} catch (cause) {
  document.querySelector("pre").textContent = JSON.stringify({ error: String(cause) });
}
`;

const observed = await runChromeProbe(source);
assert.deepEqual(observed.first, { once: 1, persistent: 1, revision: 2 });
assert.deepEqual(observed.second, { once: 1, persistent: 2 });
assert.deepEqual(observed.preDispatch, {
  acceptedRevision: 3, realizedRevision: 3, status: "active",
  sameRoot: true, sameDocument: true, sameDescriptors: true, article: true,
});
assert.deepEqual(observed.after, { once: 1, persistent: 3 });

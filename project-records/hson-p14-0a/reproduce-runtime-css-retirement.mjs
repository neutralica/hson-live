import assert from "node:assert/strict";
import { runChromeProbe } from "./chrome-probe.mjs";

const observed = await runChromeProbe(`
import { hsonLiveMap, hsonLiveTree } from "./src/index.ts";
import { runtime_for_tree } from "./src/api/livetree/runtime/livetree-runtime.ts";
import { CssRuntimeManager } from "./src/api/livetree/managers/css-manager.ts";

async function run() {
  const map = hsonLiveMap.create({ page: { document: '<p id="target" "Target"/>' } });
  const page = map.doc.must("page");
  page.css.sel("p").set.color("blue");
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const doc = frame.contentDocument;
  doc.open(); doc.write(page.render()); doc.close();
  const managedSelector = 'style[data-hson-managed-document-css]';
  const runtimeSelector = 'hson-_style#css-manager style#_hson';
  const managed = doc.querySelector(managedSelector), native = doc.querySelector("#target");
  const owner = hsonLiveTree.attach(page, { adopt: doc.documentElement });
  try {
    const target = owner.find.must.byId("target"), quid = target.quid;
    const manager = CssRuntimeManager.forRuntime(runtime_for_tree(target));
    const footprint = () => ({
      stored: manager.getAllForQuid(quid)?.color ?? null,
      snapshot: owner.css.snapshot().includes(quid),
      native: Array.from(doc.querySelector(runtimeSelector)?.sheet?.cssRules ?? []).some(rule => rule.cssText.includes(quid)),
    });
    target.css.set.color("red");
    await Promise.resolve();
    manager.syncNow();
    const before = { ...footprint(), computed: frame.contentWindow.getComputedStyle(native).color };
    page.document.content.remove({ kind: "path", path: [0, 0, 1] }, 0);
    await Promise.resolve();
    manager.syncNow();
    const successor = {
      active: owner.realization.status === "active" && owner.realization.realizedRevision === map.rev,
      retired: target.isDisposed && !native.isConnected && owner.find.byQuid(quid) === undefined,
      managed: doc.querySelector(managedSelector) === managed && managed.textContent === page.css.snapshot(),
    };
    document.querySelector("pre").textContent = JSON.stringify({ before, successor, after: footprint() });
  } finally { owner.disposeAttachment(); frame.remove(); }
}
run().catch(cause => {
  document.querySelector("pre").textContent = JSON.stringify({ error: String(cause) });
});
`);

assert.deepEqual(observed.before, { stored: "red", snapshot: true, native: true, computed: "rgb(255, 0, 0)" });
assert.deepEqual(observed.successor, { active: true, retired: true, managed: true });
assert.deepEqual(observed.after, { stored: null, snapshot: false, native: false });

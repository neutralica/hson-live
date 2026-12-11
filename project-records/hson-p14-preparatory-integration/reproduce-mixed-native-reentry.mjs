import assert from "node:assert/strict";
import { runChromeProbe } from "../hson-p14-0a/chrome-probe.mjs";

const observed = await runChromeProbe(`
  import { add_interaction, bind_locus_http, hsonLiveMap, hsonLiveTree } from "./src/index.ts";
  import { internal_livemap_aggregate_authority } from "./src/api/livemap/livemap.internal.ts";
  import { CssRuntimeManager } from "./src/api/livetree/managers/css-manager.ts";
  import { runtime_for_tree } from "./src/api/livetree/runtime/livetree-runtime.ts";
  import { local_initializers } from "./tests/helpers/client-projection.mts";
  import { open_test_projected_replica } from "./tests/helpers/authority-current.mts";

  const descriptor = (key, library, once = false) => ({
    id: key, subject: { kind: "document", library }, kind: "browser", key,
    listener: { event: "mixed-probe", target: "document", capture: false, once, passive: false,
      missingTarget: "throw", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
  });
  const until = async condition => {
    for (let i = 0; i < 600; i += 1) {
      if (condition()) return;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("Hosted delivery did not reach the projected revision.");
  };
  const frameFor = () => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    return frame;
  };

  async function run() {
    const locus = hsonLiveMap.locus.create({
      page: { access: "shared", document: '<main <section <p id="retired"/> <p id="kept"/>/>/>' },
    }, { authorizeProjection: ({ requested }) => requested });
    const binding = bind_locus_http(locus, { endpoint: "/mixed" });
    const http = hsonLiveMap.echo.transport.http({ endpoint: "http://witness.test/mixed",
      fetch: (url, options) => binding.handle(new Request(url, options), {}) });
    let echo, replica, projected, panel, other, stop;
    const pageFrame = frameFor(), localFrame = frameFor();
    try {
      await locus.stage(writer => writer.doc.must("page").css.sel("#kept").set.color("blue"));
      const session = await locus.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
      const now = session.now();
      const publications = [];
      echo = await hsonLiveMap.echo.create({ now, credential: session.credential, transport: {
        ...http, synchronization: { open: (request, observer, options) => http.synchronization.open(request, {
          ...observer, onOutput(frame) {
            if (frame.type === "commit") {
              publications.push({ ...frame.commit.commit, format: "hson-portable-aggregate-commit" });
            }
            return observer.onOutput(frame);
          },
        }, options) },
      } });
      await until(() => echo.sync.status === "caught_up");
      await locus.stage(writer => {
        writer.doc.must("page").at([1, 0, 0, 0]).delete();
        add_interaction(writer, descriptor("shared-first", "page"));
      });
      await until(() => echo.sync.appliedRev === locus.rev && publications.length === 1);
      await locus.stage(writer => {
        writer.doc.must("page").at([1, 0, 0, 0]).asElement().attrs.set("title", "ordered");
        add_interaction(writer, descriptor("shared-second", "page"));
      });
      await until(() => echo.sync.appliedRev === locus.rev && publications.length === 2);

      replica = open_test_projected_replica(now.libs, local_initializers({
        watch: { document: "<aside/>" }, panel: { document: "<aside/>" }, other: { document: '<nav <p id="peer"/>/>' },
      }));
      const map = replica.map;
      const page = map.doc.must("page"), panelPage = map.doc.must("panel"), otherPage = map.doc.must("other");
      const authority = internal_livemap_aggregate_authority(map);
      const identity = name => authority.libraryBindings().find(binding => binding.name === name).identity;
      const watchId = identity("watch");
      const calls = [], sharedCalls = [], failures = [], positions = [];
      for (const key of ["shared-first", "shared-second"]) map.actions.define(key, () => { sharedCalls.push(key); });
      const interactions = { onFailure: failure => failures.push(String(failure.cause)) };
      for (const key of ["once", "persistent", "peer"]) map.actions.define(key, () => { calls.push(key); });
      add_interaction(map, descriptor("once", "panel", true));
      add_interaction(map, descriptor("persistent", "panel"));

      const pageDoc = pageFrame.contentDocument, localDoc = localFrame.contentDocument;
      pageDoc.open(); pageDoc.write(page.render()); pageDoc.close();
      panel = hsonLiveTree.attach(panelPage, { mount: localDoc.body, interactions });
      other = hsonLiveTree.attach(otherPage, { mount: localDoc.body, interactions });
      projected = hsonLiveTree.attach(page, { adopt: pageDoc.documentElement, interactions });
      await Promise.resolve();
      const emit = () => localDoc.dispatchEvent(new localFrame.contentWindow.Event("mixed-probe"));
      emit();
      const panelNative = panel.currentRoot().dom.must.el(), projectedNative = projected.currentRoot().dom.must.el();
      const retired = projected.find.must.byId("retired"), hit = retired.dom.must.el(), quid = retired.quid;
      const kept = projected.find.must.byId("kept").dom.must.el(), peer = other.find.must.byId("peer");
      const managed = pageDoc.querySelector("style[data-hson-managed-document-css]");
      const css = CssRuntimeManager.forRuntime(runtime_for_tree(projected));
      const nativeRules = () => [...pageDoc.querySelectorAll("hson-_style#css-manager style")]
        .flatMap(style => Array.from(style.sheet.cssRules, rule => rule.cssText)).join("\\n");
      retired.css.set.color("red");
      css.syncNow();
      const cssInstalled = css.getForQuid(quid, "color") === "red" && nativeRules().includes(quid);
      const firstMapRevision = map.rev + 1;
      let peerQuid, borrowCurrent;
      stop = authority.observeLocalDocument(watchId, borrow => {
        const position = borrow.read().after;
        if (peerQuid !== undefined) return;
        peerQuid = peer.quid;
        add_interaction(map, descriptor("peer", "other"));
        borrowCurrent = borrow.read().after === position;
      });
      for (const publication of publications) {
        const accepted = replica.replayHosted(publication, publication.prevRev);
        positions.push({
          accepted, projected: replica.clientProjection().revision, realized: projected.realization.realizedRevision,
          status: projected.realization.status, retired: !hit.isConnected, title: kept.title,
          failure: projected.realization.failure?.message,
        });
        emit();
        pageDoc.dispatchEvent(new pageFrame.contentWindow.Event("mixed-probe"));
      }

      const replacement = hsonLiveMap.create({ candidate: { document: "<article/>" } }).doc.must("candidate").root();
      authority.commit([{ target: authority.target(identity("panel"), []), kind: "graph", operation: {
        domain: "graph", op: "replace-root", mode: "document", root: replacement,
      } }]);
      emit();
      return {
        calls, sharedCalls, failures, positions, firstMapRevision, hostedStart: now.libs.revision, borrowCurrent,
        peerQuidContinues: !!peerQuid && peer.quid === peerQuid,
        panelContinues: panel.currentRoot().dom.must.el() === panelNative && !!panel.currentRoot().find.byTag("article"),
        projectedContinues: projected.currentRoot().dom.must.el() === projectedNative && pageDoc.querySelector("#kept") === kept,
        cssInstalled, cssRetired: retired.isDisposed && !hit.isConnected && css.getForQuid(quid, "color") === undefined
          && !nativeRules().includes(quid),
        managedContinues: !!managed && pageDoc.querySelector("style[data-hson-managed-document-css]") === managed
          && managed.sheet.cssRules[0].style.color === "blue",
      };
    } finally {
      stop?.(); panel?.disposeAttachment(); other?.disposeAttachment(); projected?.disposeAttachment();
      replica?.dispose(); echo?.dispose(); http.dispose(); binding.dispose(); locus.dispose();
      pageFrame.remove(); localFrame.remove();
    }
  }

  run().then(value => { document.querySelector("pre").textContent = JSON.stringify(value); },
    error => { document.querySelector("pre").textContent = JSON.stringify({ error: error.stack ?? String(error) }); });
`);

assert.deepEqual(observed.failures, []);
const first = observed.firstMapRevision, start = observed.hostedStart;
assert.deepEqual(observed.positions, [
  { accepted: first, projected: start + 1, realized: first, status: "active", retired: true, title: "" },
  { accepted: first + 2, projected: start + 2, realized: first + 2, status: "active", retired: true, title: "ordered" },
]);
assert.deepEqual(observed.calls, ["once", "persistent", "persistent", "peer", "persistent", "peer", "peer", "persistent"]);
assert.deepEqual(observed.sharedCalls, ["shared-first", "shared-first", "shared-second"]);
for (const name of ["borrowCurrent", "peerQuidContinues", "panelContinues", "projectedContinues",
  "cssInstalled", "cssRetired", "managedContinues"]) assert.equal(observed[name], true, name);

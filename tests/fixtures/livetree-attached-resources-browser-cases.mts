import { hsonLiveMap, hsonLiveTree } from "../../src/index.ts";
import { create_echo_aggregate_replica_capability_internal } from "../../src/api/echo/echo.aggregate-replica.lifecycle.ts";
import { make_portable_aggregate_commit } from "../../src/api/livemap/livemap.hosted.ts";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { runtime_for_tree, subject_for_tree } from "../../src/api/livetree/runtime/livetree-runtime.ts";
import { capture_current_test_snapshot, publish_test_stage } from "../helpers/authority-current.mts";
import { compose_client_portable_aggregate_internal, local_initializers } from "../helpers/client-projection.mts";
import { CSS_CONTAINMENT_UNSUPPORTED, CSS_DECLARATION_ESCAPES } from "./css-declaration-containment-values.mts";

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function refuses(run: () => unknown, message: string): void {
  try { run(); } catch { return; }
  throw new Error(message);
}

export async function attached_css_browser_cases(): Promise<{ name: string; pass: boolean }[]> {
  const checks = [];
  const map = hsonLiveMap.create({
    page: { document: '<main <span id="n21-css" "sparse"/>/>' },
    parts: { parts: { sample: { document: "<p hson:part/>", css: { color: "blue" } } } },
  });
  const page = map.doc.must("page"), frame = document.createElement("iframe");
  document.body.append(frame);
  const doc = frame.contentDocument!, view = frame.contentWindow!;
  doc.open(); doc.write(page.render()); doc.close();
  const attachment = hsonLiveTree.attach(page, { adopt: doc.documentElement });
  const child = attachment.find.must.byTag("span"), runtime = runtime_for_tree(child), native = child.dom.must.el();
  const css = child.css, global = css.global, snapshot = css.snapshot;
  let commits = 0;
  const off = map.commits.observe(() => { commits++; });
  const authority = internal_livemap_aggregate_authority(map);
  const epoch = authority.identityEpoch();
  const framePaint = () => new Promise<void>(resolve => { view.requestAnimationFrame(() => resolve()); });
  const sparse = () => !native.hasAttribute("hson:quid") && child.node.$_meta?.quid === undefined
    && runtime.quidToNode.size === 0 && runtime.pendingQuidClaims.size === 0
    && epoch.issued().size === 0;
  try {
    assert(sparse() && child.css === css && child.css.global === global && snapshot() === "", "Initial CSS read minted identity/state.");
    const selector = global.sel("#n21-css");
    selector.set.color("red");
    await framePaint();
    assert(sparse() && /color:red/.test(snapshot()) && page.css.snapshot() === snapshot()
      && commits === 1 && map.rev === 1, "Global CSS missed its Document authority or acquired identity.");
    assert(view.getComputedStyle(native).color === "rgb(255, 0, 0)", "Runtime global CSS did not reach the exact native subject.");
    const cssBefore = snapshot(), htmlBefore = native.outerHTML, before = JSON.stringify(map.capture());
    for (const value of [...CSS_DECLARATION_ESCAPES, ...CSS_CONTAINMENT_UNSUPPORTED, 'trailing\\\n']) {
      for (const handle of [child.style, css, global.sel(".reject")]) {
        refuses(() => handle.setProp("--tokens", value), "Accepted invalid direct CSS.");
        refuses(() => handle.setMany({ color: "blue", opacity: undefined, "--tokens": value }), "Accepted invalid batched CSS.");
        refuses(() => handle.setProp("--tokens", { value, unit: "_" }), "Accepted invalid wrapped CSS.");
      }
      refuses(() => css.anim.restart({ name: "safe", duration: "1s", playState: value }), "Accepted invalid animation CSS.");
      refuses(() => global.var.set("tokens", value), "Accepted invalid global variable.");
      refuses(() => map.parts.must("parts").at(["sample"]).replace({ document: "<p hson:part/>",
        css: { color: "red", __before: { "--tokens": value } } }), "Accepted an invalid Part CSS replacement.");
      assert(sparse() && snapshot() === cssBefore && native.outerHTML === htmlBefore && JSON.stringify(map.capture()) === before
        && commits === 1 && map.rev === 1, "A rejected CSS operation changed admitted or native state.");
    }
    await framePaint();
    assert(view.getComputedStyle(native).color === "rgb(255, 0, 0)", "Rejected writes produced a later native CSS update.");
    checks.push({ name: "attached CSS rejects malformed writes without identity, acceptance or native effects", pass: true });

    css.set.opacity(".4");
    const quid = native.getAttribute("hson:quid");
    assert(typeof quid === "string" && epoch.issued().has(quid), "A subject CSS write did not acquire its identity.");
    assert(runtime.quidToNode.get(quid) === subject_for_tree(child) && native.getAttribute("hson:quid") === quid,
      "A subject CSS write changed native correspondence.");
    css.selector("& > i").set.color("green");
    css.set.opacity(".7");
    await framePaint();
    assert(child.quid === quid && runtime.issuedQuids.size === 1 && commits === 1 && map.rev === 1
      && view.getComputedStyle(native).opacity === "0.7", "Subject CSS failed to preserve its native and canonical identity.");
    attachment.disposeAttachment();
    assert(child.isDisposed && attachment.currentRoot() === undefined && native.parentNode !== null
      && !native.hasAttribute("hson:quid"), "Disposal failed to retire the alias while retaining the adopted static presentation.");
    refuses(() => snapshot(), "A disposed attachment retained cached CSS access.");
    refuses(() => selector.set.color("green"), "A disposed attachment retained a cached global selector.");
    assert(view.getComputedStyle(native).opacity === "1" && view.getComputedStyle(native).color === "rgb(255, 0, 0)",
      "Disposal failed to release runtime CSS independently of the accepted Document stylesheet.");
    checks.push({ name: "attached CSS acquires once and disposes cached capabilities and native styles", pass: true });

    const restored = hsonLiveMap.create({ page: { document: "<main <span/>/>" } });
    const fresh = hsonLiveTree.attach(restored.doc.must("page")), alias = fresh.find.must.byTag("span");
    const cached = alias.css, rule = cached.global.sel(".stale");
    try {
      restored.restore(restored.capture());
      assert(alias.isDisposed && fresh.realization?.status === "active", "Restoration failed to retire the prior alias.");
      refuses(() => cached.snapshot(), "A restored attachment retained an old CSS snapshot closure.");
      refuses(() => rule.set.color("red"), "A restored attachment retained an old selector closure.");
      const live = fresh.currentRoot()!.find.must.byTag("span");
      live.css.global.sel(".fresh").set.color("blue");
      assert(!live.dom.must.el().hasAttribute("hson:quid") && runtime_for_tree(live).issuedQuids.size === 0
        && restored.doc.must("page").css.snapshot() === ".fresh{color:blue;}",
        "Direct attachment missed Document CSS authority or minted a subject identity.");
    } finally { fresh.disposeAttachment(); }
    checks.push({ name: "attachment reset retires cached CSS aliases and leaves fresh global access sparse", pass: true });
  } finally {
    off();
    try { attachment.disposeAttachment(); } finally { frame.remove(); }
  }
  return checks;
}

export function mixed_document_browser_cases(): { name: string; pass: boolean }[] {
  const server = hsonLiveMap.create({ page: { document: '<main id="projected"/>' } });
  const engine = internal_livemap_aggregate_authority(server), snapshot = capture_current_test_snapshot(engine);
  const client = compose_client_portable_aggregate_internal(snapshot, local_initializers({
    panel: { document: '<aside id="local"/>' },
  }));
  const replica = create_echo_aggregate_replica_capability_internal(client);
  const page = client.doc.must("page"), panel = client.doc.must("panel");
  const projected = hsonLiveTree.attach(page), local = hsonLiveTree.attach(panel);
  const observed = new MutationObserver(() => {});
  try {
    const projectedElement = projected.find.must.byTag("main").dom.must.el();
    const localElement = local.find.must.byTag("aside").dom.must.el();
    panel.at([1, 0]).asElement()!.attrs.set("title", "offline");
    assert(localElement.getAttribute("title") === "offline", "The local Document write missed its native subject.");
    const { hosted } = publish_test_stage(server, writer =>
      writer.doc.must("page").at([1, 0]).asElement().attrs.set("title", "replayed"));
    assert(hosted, "Missing projected graph operation.");
    const replay = make_portable_aggregate_commit(hosted);
    assert(replay, "Missing projected replay wire operation.");
    replica.replayHosted(replay, 0);
    assert(projectedElement.getAttribute("title") === "replayed" && localElement.getAttribute("title") === "offline",
      "Projected replay failed to preserve both native counterparts.");
    for (const node of [projected.dom.must.el(), local.dom.must.el()]) {
      observed.observe(node, { attributes: true, subtree: true, childList: true, characterData: true });
    }
    replica.advanceHostedProgress({ ...snapshot.authority, registryDigest: snapshot.registryDigest, prevRev: 1, rev: 2 });
    assert(observed.takeRecords().length === 0
      && projected.currentRoot()!.find.must.byTag("main").dom.must.el() === projectedElement
      && local.currentRoot()!.find.must.byTag("aside").dom.must.el() === localElement,
      "Progress-only reception caused a native mutation.");
    server.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "fallback");
    replica.restoreHosted({ ...capture_current_test_snapshot(engine), revision: 3 });
    assert(projected.currentRoot()!.find.must.byTag("main").dom.must.el().getAttribute("title") === "fallback"
      && local.currentRoot()!.find.must.byTag("aside").dom.must.el() === localElement
      && localElement.getAttribute("title") === "offline", "Fallback replaced the local subject or omitted the projected state.");
    return [{ name: "mixed projected and local native counterparts survive replay, progress and fallback", pass: true }];
  } finally {
    observed.disconnect();
    try { local.disposeAttachment(); }
    finally { try { projected.disposeAttachment(); } finally { replica.dispose(); } }
  }
}

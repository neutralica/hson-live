import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { build } from "esbuild";
import { hsonTransform } from "hson-live/transform";
import { normalize_document_root } from "../../dist/api/livemap/livemap.document.js";
import { hsonLiveMap } from "hson-live/livemap";
import { hsonLiveHost } from "hson-live/livehost";
import { start_node_application_host } from "hson-live/livehost/node";
import { hosted_release_approval } from "../../dist/api/livehost/node/livehost.node-hosted-approval.js";
import { load_installed_hosted_generation } from "../../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { withChrome } from "../../scripts/pilot/chrome.mjs";

const cssMarker = "[data-hson-managed-document-css]";
const mainPath = [1, 0];
const sectionPath = [1, 0, 0];
const fieldPath = [1, 0, 0, 0];
const editedInput = 'Input proof';
const eventType = "custody-proof";
const interaction = {
  id: "custody-call", kind: "locus", key: "PROVE",
  subject: { kind: "document", library: "page" },
  listener: { event: eventType, target: "document", once: false, capture: false,
    passive: false, missingTarget: "throw", preventDefault: true,
    stopPropagation: false, stopImmediatePropagation: false,
    timing: { kind: "debounce", milliseconds: 25 } },
};

async function untilAuthority(predicate, description) {
  const until = Date.now() + 5_000;
  while (!predicate()) {
    assert.ok(Date.now() < until, description);
    await delay(25);
  }
}

async function run(closed, operation) {
  const input = operation === "input-control";
  const rich = operation === "ancestor";
  const field = input ? '<input id="draft"/>' : `<div id="draft" contenteditable="${rich ? "true" : "plaintext-only"}"/>`;
  const source = '<html <head/> <body <main <section id="editor" ' + field + '/> <p id="sibling" "owned sibling"/>/>/>/>';
  const locus = hsonLiveMap.locus.create({
    page: { access: "shared", document: source, stylesheet: "main { color: rgb(1, 2, 3) }" },
  }, { authorizeProjection: ({ requested }) => requested, interactions: [interaction] });
  const page = locus.doc.must("page");
  let invocations = 0;
  const app = hsonLiveHost.create({ name: "closed-editable-custody", actions: {
    PROVE: { target: "host", authority: "locus", authorize: () => true, handler() {
      invocations++;
      if (input) throw new Error("private fixture failure");
    } },
  } });
  let host;
  try {
    app.bind(locus);
    app.GET("/custody", page);
    const options = { applications: [app], host: "127.0.0.1", port: 0 };
    if (closed) {
      const installed = load_installed_hosted_generation();
      hosted_release_approval.set(options, { installed, id: installed.id, approvals: new Map([[app,
        [{ path: "/custody", document: "page", events: "authorized", evidence: installed.id }]]]) });
    }
    host = await start_node_application_host(options);
    let observed;
    const chrome = await withChrome(async ({ command, evaluate, until }) => {
      await command("Page.enable");
      await command("Page.navigate", { url: host.httpUrl + "/custody" });
      await until("document.querySelector('#draft') && !document.querySelector('[data-hson-ignition]')",
        "initial Document continuation");
      if (closed) await until("globalThis.__p14?.phase === 'ready'", "closed receipt readiness");
      else assert.equal(await evaluate("typeof globalThis.__p14"), "undefined");
      const live = title => page.at(mainPath).asElement().attrs.set("title", title);
      await live("live");
      await until("document.querySelector('main')?.title === 'live'", "first realized successor");

      await evaluate(`globalThis.draftRef = document.querySelector('#draft');
        globalThis.sectionRef = document.querySelector('#editor');
        globalThis.siblingRef = document.querySelector('#sibling');
        globalThis.inputEvents = [];
        draftRef.addEventListener('input', event => inputEvents.push([event.inputType, event.isTrusted]));
        globalThis.removedRuntimeListeners = 0;
        const nativeRemoveListener = document.removeEventListener.bind(document);
        document.removeEventListener = (name, ...args) => {
          if (name === ${JSON.stringify(eventType)}) removedRuntimeListeners++;
          return nativeRemoveListener(name, ...args);
        };
        draftRef.focus(); true`);
      await command("Input.insertText", { text: editedInput });
      assert.deepEqual(await evaluate("inputEvents"), [["insertText", true]]);
      if (rich) {
        await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
        await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
        assert.deepEqual(await evaluate("inputEvents.at(-1)"), ["insertParagraph", true]);
        assert.ok(await evaluate("Boolean(draftRef.firstElementChild)"), "rich editor wrote an actual native subtree");
      }
      await evaluate("globalThis.firstDraftChild = draftRef.firstChild; true");
      await live("retained");
      await until("document.querySelector('main')?.title === 'retained'", "unrelated realized successor");
      assert.equal(await evaluate("draftRef === document.querySelector('#draft') && draftRef.firstChild === firstDraftChild && (draftRef.value ?? draftRef.textContent)"), editedInput);
      assert.equal(await evaluate(`Boolean(document.querySelector(${JSON.stringify(cssMarker)})?.sheet)`), true);
      if (closed) assert.ok(await evaluate("__p14.metrics.registeredEvents > 0"));
      assert.equal(await evaluate(`Array.from({length: 3}, () =>
        document.dispatchEvent(new Event(${JSON.stringify(eventType)}, { cancelable: true }))).every(result => !result)`), true);
      await untilAuthority(() => invocations === 1, "the burst reaches its authorized Action once");
      if (closed) {
        const expected = input ? "failed" : "succeeded";
        await until("__p14.settlements.length === 1", "closed Event Action receives its direct reply");
        assert.equal(await evaluate("__p14.settlements[0].state"), expected);
        assert.equal(await evaluate("__p14.settlements[0].via"), "reply");
        assert.equal(await evaluate('JSON.stringify(__p14.settlements).includes("private fixture failure")'), false);
      }

      const predecessor = locus.rev;
      assert.equal(locus.activity.snapshot().retainedSessionCount, 1);
      if (operation === "withdraw") {
        const [attached] = locus.session.debug().sessions.filter(session => session.state === "attached");
        const session = locus.session.get(attached.sessionId);
        assert.ok(session);
        const lifecycle = [];
        const unobserve = locus.session.onChange(event => lifecycle.push(event));
        try {
          const change = await session.update({ libraries: [] });
          assert.equal(change.changed, true);
          assert.equal(change.authorityRev, predecessor);
          assert.match(page.hson(), /id="draft"/);
          await until("__p14.phase === 'withdrawn' && __p14.metrics.admittedPeers === 0", "closed withdrawal and release");
          await untilAuthority(() => locus.activity.snapshot().retainedSessionCount === 0, "withdrawal terminated the Session");
          assert.deepEqual(lifecycle.map(event => [
            event.kind, event.reason, event.session?.sessionId, event.session?.activeConnectionEpoch,
          ]), [["revoked", "goodbye", attached.sessionId, attached.activeConnectionEpoch]]);
        } finally {
          unobserve();
        }
        await evaluate(`document.dispatchEvent(new Event(${JSON.stringify(eventType)})); true`);
      } else {
        if (operation === "recover") {
          await evaluate(`(() => {
            const remove = sectionRef.removeChild.bind(sectionRef);
            const insertBefore = Node.prototype.insertBefore;
            globalThis.restoredDraft = false;
            let injected = false;
            Node.prototype.insertBefore = function (child, before) {
              const result = insertBefore.call(this, child, before);
              if (injected && child === draftRef && this === sectionRef)
                restoredDraft = child.firstChild === firstDraftChild && child.textContent === ${JSON.stringify(editedInput)};
              return result;
            };
            sectionRef.removeChild = child => {
              const removed = remove(child);
              if (!injected && child === draftRef) {
                injected = true;
                throw Error("native removal interrupted after write");
              }
              return removed;
            };
            return true;
          })()`);
        }
        await page.at(operation === "ancestor" || input ? sectionPath : fieldPath).delete();
        assert.doesNotMatch(page.hson(), /id="draft"/);
        assert.equal(locus.rev, predecessor + 1);
        if (closed) await until(`(__p14.phase === "ready" && __p14.realizedRev === ${locus.rev})
          || (__p14.phase === "failed" && __p14.metrics.admittedPeers === 0)`, "closed successor or terminal native failure");
        else await until("!draftRef.isConnected", "ordinary native retirement");
      }

      const native = await evaluate(`({
        connected: draftRef.isConnected,
        sectionConnected: sectionRef.isConnected,
        siblingRetained: siblingRef === document.querySelector('#sibling'),
        siblingPresent: Boolean(document.querySelector('#sibling')),
        concealed: getComputedStyle(document.documentElement).display === 'none',
        css: Boolean(document.querySelector(${JSON.stringify(cssMarker)})),
        phase: globalThis.__p14?.phase, accepted: globalThis.__p14?.acceptedRev,
        realized: globalThis.__p14?.realizedRev, peers: globalThis.__p14?.metrics.admittedPeers,
        events: globalThis.__p14?.metrics.registeredEvents,
        releasedListeners: removedRuntimeListeners,
        restoredDraft: globalThis.restoredDraft,
        errors: globalThis.__p14?.errors,
      })`);
      observed = { closed, operation, predecessor, revision: locus.rev, native,
        sessions: locus.activity.snapshot().retainedSessionCount, invocations };
      console.log(JSON.stringify(observed));
      assert.equal(native.connected, false);
      assert.equal(native.concealed, false);
      if (operation === "withdraw") {
        assert.equal(native.sectionConnected, false);
        assert.equal(native.siblingPresent, false);
        assert.equal(native.css, false);
        assert.equal(native.phase, "withdrawn");
        assert.equal(native.realized, null);
        assert.equal(native.peers, 0);
        assert.equal(native.events, 0);
        assert.deepEqual(native.errors, ["LOCUS_SYNC_GRANT_CHANGED"]);
        assert.ok(native.releasedListeners > 0);
        assert.equal(observed.sessions, 0);
        assert.equal(invocations, 1);
      } else {
        assert.equal(native.siblingPresent, true);
        if (operation !== "recover") assert.equal(native.siblingRetained, true);
        if (operation === "direct") assert.equal(native.sectionConnected, true);
        if (operation === "ancestor" || input) assert.equal(native.sectionConnected, false);
        if (operation === "recover") assert.equal(native.restoredDraft, true);
        assert.equal(native.css, true);
        assert.equal(observed.sessions, 1);
        if (closed) {
          assert.equal(native.phase, "ready");
          assert.equal(native.accepted, locus.rev);
          assert.equal(native.realized, locus.rev);
          assert.ok(native.peers > 0 && native.events > 0);
          if (operation === "recover") assert.ok(native.errors.includes("native removal interrupted after write"));
          else assert.deepEqual(native.errors, []);
        }
      }
    });
    return { ...observed, browser: chrome.version };
  } finally {
    try { await host?.dispose(); }
    finally {
      try { await app.dispose(); }
      finally {
        locus.dispose();
      }
    }
  }
}

test("hosted native custody for locally edited leaves", { timeout: 90_000 }, async t => {
  for (const [closed, operation] of [[false, "direct"], [true, "direct"], [true, "ancestor"],
    [true, "input-control"], [true, "recover"], [true, "withdraw"]]) {
    await t.test(`${closed ? "closed" : "ordinary"} ${operation}`, async () => {
      const { browser } = await run(closed, operation);
      console.log(browser);
    });
  }
});

test("closed custody preserves an independently mapped branch inside an editable leaf", { timeout: 15_000 }, async () => {
  const start = '<html <head/> <body <main <div id="editor" contenteditable="true"/> <p id="safe" "owned sibling"/>/>/>/>';
  const end = '<html <head/> <body <main <p id="safe" "owned sibling"/>/>/>/>';
  const transform = source => normalize_document_root(hsonTransform.fromHson(source).toNode());
  const foreignSubject = hsonTransform.fromHson('<span "independent material"/>').toNode().$_content[0];
  const { outputFiles: [bundle] } = await build({
    stdin: { resolveDir: new URL("../..", import.meta.url).pathname, contents: `
      import { nativeOwner } from "./dist/api/livetree/closed/browser-native.js";
      import { get_node_for_dom, link_node_to_dom } from "./dist/api/livetree/utils/node-map-helpers.js";
      import { empty_portable_document_stylesheet } from "./dist/internal/css/portable-document-stylesheet.js";
      globalThis.checkEditableCustody = (initial, successor, foreignSubject) => {
        const state = root => ({ doc: { root, subjects: [], css: empty_portable_document_stylesheet() } });
        const native = nativeOwner(document, {});
        const fence = () => {};
        native.install(state(initial), undefined, fence);
        const editor = document.querySelector("#editor");
        const safe = document.querySelector("#safe");
        const foreign = document.createElement("span");
        foreign.textContent = "independent material";
        editor.appendChild(foreign);
        link_node_to_dom(foreignSubject, foreign);
        let refusedRecovery = false, refusedWithdrawal = false, revealed = false;
        try { native.install(state(successor), undefined, fence, true); }
        catch (cause) { refusedRecovery = (cause.cause?.message ?? cause.message) === "unowned native removal"; }
        const placementPreserved = editor.isConnected && safe.isConnected && foreign.parentNode === editor;
        native.conceal(() => document.documentElement.style.setProperty("display", "none", "important"));
        try { native.withdraw(() => { revealed = true; }); }
        catch (cause) { refusedWithdrawal = cause.errors.some(error => /overlap/.test(error.message)); }
        const result = { refusedRecovery, placementPreserved, refusedWithdrawal, revealed,
          untouched: foreign.isConnected && foreign.parentNode === editor && get_node_for_dom(foreign) === foreignSubject
            && foreign.textContent === "independent material",
          safeRetired: !safe.isConnected,
          concealed: getComputedStyle(document.documentElement).display === "none" };
        native.release();
        return result;
      };
    ` },
    bundle: true, write: false, platform: "browser", format: "iife",
  });
  const browser = await withChrome(async ({ command, evaluate, until }) => {
    const html = '<!doctype html><html><head></head><body><main><div id="editor" contenteditable="true"></div><p id="safe">owned sibling</p></main></body></html>';
    await command("Page.enable");
    await command("Page.navigate", { url: "data:text/html," + encodeURIComponent(html) });
    await until("Boolean(document.querySelector('#editor'))", "mapped editable owner fixture");
    await evaluate(bundle.text + "\ntrue");
    const result = await evaluate(
      `checkEditableCustody(...${JSON.stringify([transform(start), transform(end), foreignSubject])})`,
    );
    console.log(JSON.stringify(result));
    assert.deepEqual(result, {
      refusedRecovery: true, placementPreserved: true, refusedWithdrawal: true, revealed: false,
      untouched: true, safeRetired: true, concealed: true,
    });
  });
  console.log(browser.version);
});

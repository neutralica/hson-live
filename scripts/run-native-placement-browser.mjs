import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { Hson, hsonLiveHost, hsonLiveMap } from "../src/index.ts";
import { bind_locus_http } from "../src/api/locus/index.ts";
import { deliver_hosted_document } from "../src/api/ssr/index.ts";
import { start_node_application_host } from "../src/api/livehost/node/index.ts";
import { parse_authored_document_library } from "../src/api/livemap/livemap.document.quad-authoring.ts";
import { deck } from "../tests/fixtures/hson-queries-deck.mts";
import { runParticipationFixture } from "../tests/fixtures/livehost-ordinary-participation.mjs";
import { receivingRetainingPath } from "./receiving-heap-evidence.mjs";
import { withChrome } from "./pilot/chrome.mjs";

// The instrumented browser uses the production ignition and mount. An explicit
// return handle lets these tests inspect correspondence and try public writes.
async function observingBootstrap() {
  const bundled = await build({ stdin: { sourcefile: "observing-hosted-bootstrap.mjs", resolveDir: process.cwd(), contents: `
    import { ignite_hosted_document } from "./src/api/continuation/hosted-bootstrap.common.ts";
    import { prepare_hosted_document_internal } from "./src/api/continuation/continue-hosted-document.ts";
    import { create_echo_http_transport } from "./src/api/echo/echo.http.ts";
    import { release_echo_transport_owner_internal, suspend_echo_transport_internal } from "./src/api/echo/echo.transport-owner.internal.ts";
    import { nativePlacementProbe, observeReceivingPlacement, standalonePlacement, counterCorrespondence, compoundStagingDisplacement, wrappedDocumentEditableOverlap } from "./tests/browser/native-placement.mjs";
    import { exerciseDirectAttachment } from "./tests/fixtures/document-direct-attachment.mjs";
    import { exerciseDenseTextContinuity, exerciseReviewedReassociation } from "./tests/fixtures/rc03-reviewed-placement.mjs";
    import { retainedPlacement } from "./tests/browser/retained-placement.mjs";

    ignite_hosted_document(import.meta.url, async (view, root, state) => {
      const transport = create_echo_http_transport({ endpoint: new URL(state.endpoint, view.location.origin).href });
      try {
        let prepared;
        try {
          prepared = prepare_hosted_document_internal({ ...state, root, transport, interactions: {} },
            { view, suspend: () => suspend_echo_transport_internal(transport) });
        } catch (cause) {
          release_echo_transport_owner_internal(transport);
          throw cause;
        }
        const nativePlacementMount = await prepared.start();
        Object.assign(globalThis, { nativePlacementMount, nativePlacementProbe, observeReceivingPlacement, standalonePlacement,
          retainedPlacement, exerciseDirectAttachment, exerciseDenseTextContinuity, exerciseReviewedReassociation,
          counterCorrespondence, compoundStagingDisplacement, wrappedDocumentEditableOverlap });
      } catch (cause) {
        globalThis.nativePlacementFailure = cause;
        throw cause;
      }
    });
  ` }, bundle: true,
    format: "esm", target: "es2022", platform: "browser", write: false, plugins: [{
      name: "hold-native-recovery-for-withdrawal-observations", setup(builder) {
        builder.onLoad({ filter: /continue-hosted-document\.ts$/ }, async ({ path }) => {
          const source = await readFile(path, "utf8");
          return { loader: "ts", contents: source.replace("      const deadline = new Promise<never>",
            "      await globalThis.nativeRecoveryHold?.();\n      if (closing || withdrawn) return;\n      const deadline = new Promise<never>") };
        });
      },
    }],
  });
  return Buffer.from(bundled.outputFiles[0].contents).toString("base64");
}

const fixture = { ...deck, privateNote: { access: "private", json: { memo: "initial" } }, components: { ...deck.components, parts: { ...deck.components.parts,
  navigation: { ...deck.components.parts.navigation, document: Hson.document`
    <nav @:nav hson:part id="navigation" <button id="next" event:click "Next"/>
      <form <input id="draft" value="base"/>/> "neighbor"/>` },
} }, page: { ...deck.page, document: Hson.document`
  <html <head <title "Deck"/>/> <body <main @:page id="page"
    <hson-part @:current lib:at=components/slide :slide:data=?{presentation/activeSlide}/>
    <hson-part @:navigation lib:at=components/navigation/>
    <aside id="side" "side"/>
  />/>/>` } };

const counter = {
  tally: { access: "private", json: 0 },
  controls: { access: "private", parts: { counter: {
    document: Hson.document`<main hson:part <output id="count" "?{tally}"/> <button id="inc" event:increment "Increment"/>/>`,
    events: { increment: Hson.event`<hson:event on:click {host:INCREMENT()}>` },
  } } },
  page: { access: "shared", document: Hson.document`<html <head <title "Counter"/>/> <body <hson-part lib:at=controls/counter/>/>/>` },
};

async function serve(isCounter, withLocal = false, explicitSession = false) {
  const locus = hsonLiveMap.locus.create(isCounter ? counter : fixture,
    { authorizeProjection: () => ({ libraries: withLocal ? ["page", "local"] : ["page"], systemFeatures: ["interactions"] }),
      ...(withLocal ? { local: [{ name: "local", initializer: { json: { n: 0 } } }] } : {}) });
  let calls = 0, reads = 0, session;
  const action = isCounter ? "INCREMENT" : "NEXT_SLIDE";
  const app = hsonLiveHost.create({ name: isCounter ? "placement-counter" : "placement-deck", actions: {
    [action]: { target: "host", authority: "locus", authorize({ session: current }) { session = current.sessionId; return true; },
      handler({ stage, data }) {
        calls++;
        const name = isCounter ? "tally" : "deckState", key = isCounter ? [] : ["currentSlide"];
        stage.data.must(name).at(key).set(data.must(name).snap(key) + 1);
      } },
    READ_BLOCK: { target: "host", authority: "locus", authorize: () => true, handler() { reads++; } },
    INVALID_SLIDE: { target: "host", authority: "locus", authorize: () => false, handler() {} },
    DENIED_SLIDE: { target: "host", authority: "locus", authorize: () => false, handler() {} },
  } });
  app.bind(locus);
  app.GET("/page", locus.doc.must("page"));
  const host = withLocal || explicitSession ? await serveSession(locus, withLocal)
    : await start_node_application_host({ applications: [app], host: "127.0.0.1", port: 0 });
  return { url: host.httpUrl + "/page", locus, calls: () => calls, reads: () => reads,
    revoke() { assert.equal(locus.session.get(session)?.revoke(), true); },
    async dispose() { await host.dispose(); await app.dispose(); locus.dispose(); } };
}

async function serveSession(locus, withLocal) {
  const endpoint = "/_hson";
  const session = await locus.session.create({ libraries: withLocal ? ["page", "local"] : ["page"], systemFeatures: ["interactions"] });
  const asset = await readFile("dist/hosted-document.js");
  const binding = bind_locus_http(locus, { endpoint });
  const server = createServer(async (request, outgoing) => {
    try {
      let response;
      if (request.url === "/page") {
        response = deliver_hosted_document(session, session.now({ html: "page" }), { endpoint, module: "/bootstrap-mixed.js" });
      } else if (request.url === "/bootstrap-mixed.js") {
        response = new Response(asset, { headers: { "Content-Type": "text/javascript" } });
      } else {
        const abort = new AbortController(), body = [];
        outgoing.on("close", () => abort.abort());
        for await (const chunk of request) body.push(chunk);
        response = await binding.handle(new Request(`http://127.0.0.1:${server.address().port}${request.url}`, {
          method: request.method, headers: request.headers, body: Buffer.concat(body), signal: abort.signal,
        }), {});
      }
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) for await (const chunk of response.body) {
        if (outgoing.destroyed) break;
        outgoing.write(chunk);
      }
      outgoing.end();
    } catch (cause) {
      if (!outgoing.destroyed) outgoing.destroy(cause);
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { httpUrl: `http://127.0.0.1:${server.address().port}`, dispose: async () => {
    binding.dispose();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  } };
}

await test("Native Chrome precise placement, compensation and hosted withdrawal", async () => {
  const asset = await observingBootstrap();
  const completed = [];
  const chrome = await withChrome(async ({ command, evaluate, until, events }) => {
    const requests = [];
    events.set("Fetch.requestPaused", requests);
    await command("Page.enable");
    const mount = async (app, beforeAdoption) => {
      await command("Fetch.enable", { patterns: [{ urlPattern: "*bootstrap-*.js" }] });
      await command("Page.navigate", { url: app.url });
      await until("document.querySelector('[data-hson-ignition]') !== null", "ordinary SSR did not reach bootstrap");
      for (let attempt = 0; !requests.length && attempt < 100; attempt++) {
        await evaluate("new Promise(resolve => setTimeout(resolve, 20))");
      }
      assert.equal(requests.length, 1);
      const requestId = requests.shift().requestId;
      try {
        if (beforeAdoption !== undefined) assert.equal(await evaluate(beforeAdoption), true);
        await command("Fetch.fulfillRequest", { requestId, responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "text/javascript" }], body: asset });
      } finally { await command("Fetch.disable"); }
      if (beforeAdoption === undefined) await until("!!globalThis.nativePlacementMount", "ordinary bootstrap did not publish the mount");
      else await until("globalThis.nativePlacementFailure?.phase === 'adopt' && !globalThis.nativePlacementMount",
        "incorrect SSR was not refused at exact adoption");
    };
    const using = async (isCounter, run, withLocal = false) => {
      const app = await serve(isCounter, withLocal);
      const failures = [];
      try { await mount(app); await run(app); }
      catch (cause) { failures.push(cause); }
      for (const cleanup of [
        () => evaluate(`(() => {
          const mount = globalThis.nativePlacementMount;
          if (mount) {
            try { mount.tree.disposeAttachment(); }
            finally { mount.echo.dispose(); }
          }
          return true;
        })()`),
        () => command("Page.navigate", { url: "about:blank" }),
        () => app.dispose(),
      ]) {
        try { await cleanup(); } catch (cause) { failures.push(cause); }
      }
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) throw new AggregateError(failures, failures.map(cause => cause.message).join(" / "));
    };
    const settle = revision => until(`nativePlacementMount.echo.sync.appliedRev === ${revision}`, "receiver did not settle");
    const observe = () => evaluate("globalThis.receiving = observeReceivingPlacement(); true");
    const take = (revision, delivered = true) => evaluate("receiving.take()").then(result => {
      assert.equal(result.samples.length, 1);
      const state = result.samples[0];
      assert.equal(state.revision, revision);
      assert.deepEqual(result.later, delivered ? [revision] : []);
      return state;
    });
    await using(true, async app => {
      assert.equal(await evaluate("standalonePlacement()"), true);
      completed.push("standalone");
      const retained = await evaluate("retainedPlacement()");
      assert.equal(Object.keys(retained.positives).length, 9);
      assert.equal(retained.positives.within.moveAvailable, true);
      assert.equal(Object.keys(retained.negatives).length, 8);
      assert.deepEqual(retained.directIdentity, { collisionRetry: 3, collisionAttempts: 32, malformedAttempts: 32,
        foreignAttribute: true, displaced: true, staleReattachment: true });
      assert.equal(retained.identityResources, true);
      completed.push("retained movement, derived owners and failures");
      await observe();
      await evaluate(`globalThis.inc = document.querySelector('#inc'); globalThis.countText = document.querySelector('#count').firstChild;
        inc.focus(); globalThis.tallyMutations = []; globalThis.tallyObserver = new MutationObserver(batch => tallyMutations.push(...batch));
        tallyObserver.observe(inc.parentNode, { subtree: true, childList: true, characterData: true }); true`);
      const { x, y } = await evaluate("(() => { const r = inc.getBoundingClientRect(); return { x: r.x+r.width/2, y: r.y+r.height/2 }; })()");
      for (const type of ["mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      await settle(1);
      assert.equal(await evaluate(`document.activeElement === inc && inc === document.querySelector('#inc')
        && countText === document.querySelector('#count').firstChild && countText.data === '1'
        && nativePlacementMount.tree.realization.realizedRevision === 1
        && tallyMutations.some(record => record.type === 'characterData')
        && tallyMutations.every(record => record.type !== 'childList')`), true);
      assert.equal(app.calls(), 1);
      const state = await take(1);
      assert.equal(state.kind, "update");
      assert.equal(state.realized, state.mapRevision);
      assert.equal(state.graph, 1);
      await evaluate("receiving.stop(); true");
      completed.push("counter");
    });

    await using(false, async app => {
      await observe();
      await evaluate(`globalThis.probe = nativePlacementProbe(); const draft = document.querySelector('#draft');
        draft.focus(); draft.select(); true`);
      await command("Input.insertText", { text: "user draft" });
      const prepareCaret = () => evaluate(`document.querySelector('#draft').setSelectionRange(1,4,'backward'); probe.arm('caret'); true`);
      const insert = id => parse_authored_document_library(`<aside id="${id}" "new"/>`).root.$_content[0];
      const check = async (name, arm, change, verify) => {
        await arm();
        const before = await evaluate("probe.snapshot()");
        await app.locus.stage(change);
        await settle(app.locus.rev);
        const after = await evaluate("probe.snapshot()");
        const failure = after.cursors[1] === "failed" && await evaluate(`(() => {
          const errors = e => !e ? [] : [e.message, ...errors(e.cause), ...(e.errors ?? []).flatMap(errors)];
          return errors(nativePlacementMount.tree.realization.failure);
        })()`);
        assert.deepEqual(after.cursors, [app.locus.rev, "active", app.locus.rev], failure ? JSON.stringify(failure) : name);
        assert.deepEqual(after.same, [true, true, true, true], name);
        assert.equal(after.attached && !after.removedTracked, true, name);
        assert.equal(after.focus, before.focus, name);
        assert.deepEqual(after.range, before.range, name);
        assert.deepEqual(after.form, before.form, name);
        assert.deepEqual(after.events, [], name);
        assert.equal(after.css, true, name);
        assert.deepEqual(await evaluate("probe.fire()"), ["bound", "tree", "independent"], name);
        verify(after);
        const consequence = await take(app.locus.rev);
        assert.equal(consequence.status, "active");
        assert.equal(consequence.kind, "update");
        assert.equal(consequence.realized, consequence.mapRevision);
        assert.ok(consequence.graph > 0);
        if (name === "replacement") {
          assert.ok(consequence.css > 0 && consequence.events > 0, JSON.stringify(consequence));
          assert.deepEqual(consequence.listeners, [[true, consequence.realized - 1], [true, consequence.realized - 1]]);
          await evaluate("document.querySelector('.column h1').click(); true");
          for (let turn = 0; app.reads() === 0 && turn < 100; turn++) await evaluate("new Promise(r => setTimeout(r, 20))");
          assert.equal(app.reads(), 1, "Fresh Event target did not invoke the authorized Action exactly once");
        }
        completed.push(name);
      };
      const doc = writer => writer.doc.must("page");
      await check("before", prepareCaret, writer => doc(writer).at([1,0]).asElement().insert(1, insert("before")),
        after => assert.deepEqual(after.children, [[[], ["before"]]]));
      await check("after", prepareCaret, writer => doc(writer).at([1,0]).asElement().insert(3, insert("after")),
        after => assert.deepEqual(after.children, [[[], ["after"]]]));
      await check("remove", prepareCaret, writer => doc(writer).at([1,0,4]).delete(),
        after => assert.deepEqual(after.children, [[["side"], []]]));
      const prepareRange = () => evaluate("probe.arm('range'); true");
      await check("adjacent text", prepareRange, writer => doc(writer).at([1,0,2,2]).asText().replace("updated neighbor"),
        after => { assert.deepEqual(after.children, []); assert.equal(after.char, 1); });
      await check("attributes", prepareRange, writer => doc(writer).at([1,0,2]).asElement().attrs.set("title", "fresh"),
        after => assert.deepEqual(after.attrs, ["title"]));
      await check("replacement", prepareRange, writer => writer.data.must("deckState").at(["currentSlide"]).set(1),
        after => { assert.equal(after.children.length, 1); assert.equal(after.title, "Hson"); });
      await evaluate(`document.querySelector('#draft').focus(); document.querySelector('#draft').setSelectionRange(1,4,'backward'); probe.arm('caret'); true`);
      await command("Input.imeSetComposition", { text: "かな", selectionStart: 2, selectionEnd: 2 });
      assert.ok((await evaluate("probe.snapshot()")).events.some(([type, trusted]) => type === "compositionstart" && trusted));
      await check("replacement during composition", () => evaluate("probe.arm('caret'); true"),
        writer => writer.data.must("deckState").at(["currentSlide"]).set(2),
        after => assert.equal(after.title, "H.S.O.N"));
      await command("Input.imeSetComposition", { text: "漢字", selectionStart: 2, selectionEnd: 2 });
      await command("Input.insertText", { text: "確" });
      const follow = (await evaluate("probe.snapshot()")).events;
      assert.ok(follow.some(([type, trusted]) => type === "compositionupdate" && trusted));
      assert.ok(follow.every(([type]) => type !== "compositionstart" && type !== "blur"));
      await evaluate(`globalThis.movedNav = document.querySelector('#navigation');
        globalThis.stationarySlide = movedNav.parentNode.firstElementChild;
        globalThis.navMoves = new MutationObserver(() => {});
        navMoves.observe(movedNav.parentNode, { childList: true });
        document.querySelector('#draft').focus(); probe.arm('caret'); true`);
      await command("Input.imeSetComposition", { text: "かな", selectionStart: 2, selectionEnd: 2 });
      assert.ok((await evaluate("probe.snapshot()")).events.some(([type, trusted]) => type === "compositionstart" && trusted));
      await evaluate("probe.arm('caret'); true");
      await app.locus.stage(writer => doc(writer).at([1, 0]).asElement().move(2, 0));
      await settle(app.locus.rev);
      const moved = await take(app.locus.rev);
      assert.equal(moved.realized, moved.mapRevision);
      assert.equal(await evaluate(`movedNav === document.querySelector('#navigation') &&
        movedNav.parentElement.firstElementChild === movedNav && document.activeElement.id === 'draft' &&
        navMoves.takeRecords().every(record => ![...record.removedNodes].includes(stationarySlide))`), true);
      assert.deepEqual(await evaluate("probe.fire()"), ["bound", "tree", "independent"]);
      await command("Input.imeSetComposition", { text: "漢字", selectionStart: 2, selectionEnd: 2 });
      await command("Input.insertText", { text: "確" });
      const moveFollow = (await evaluate("probe.snapshot()")).events;
      assert.ok(moveFollow.some(([type, trusted]) => type === "compositionupdate" && trusted));
      assert.ok(moveFollow.every(([type]) => type !== "compositionstart" && type !== "blur"));
      await evaluate("navMoves.disconnect(); true");
      completed.push("hosted genuine movement");
      const beforeProgress = await evaluate("probe.snapshot()");
      await evaluate("probe.takeMutations()");
      await app.locus.stage(writer => {
        writer.doc.must("page").at([1,0]).asElement();
        writer.data.must("privateNote").at(["memo"]).set("new");
      });
      assert.equal(app.locus.data.must("privateNote").snap(["memo"]), "new");
      await settle(app.locus.rev);
      const progress = await take(app.locus.rev);
      assert.equal(progress.kind, "progress");
      assert.deepEqual([progress.graph, progress.css, progress.events, progress.listeners.length], [0, 0, 0, 0]);
      assert.equal(progress.status, "active");
      assert.equal(progress.realized, beforeProgress.cursors[2]);
      assert.equal(progress.mapRevision, beforeProgress.cursors[2]);
      assert.equal(await evaluate("probe.takeMutations()"), 0, "Private progress caused a native mutation");
      await evaluate("receiving.stop(); probe.close(); true");
      completed.push("CR01 private progress");
    });

    await using(false, async app => {
      await evaluate("globalThis.probe = nativePlacementProbe(); globalThis.fault = probe.fault('disposal'); true");
      await app.locus.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(1));
      await until("nativePlacementMount.tree.realization.status === 'disposed'", "native callback disposal did not close the mount");
      const state = await evaluate("probe.snapshot()");
      assert.equal(app.locus.rev, 1);
      assert.equal(state.cursors[2], 0);
      assert.equal(state.hidden, true);
      assert.deepEqual(await evaluate("probe.fire()"), ["independent"]);
      await evaluate("fault.restore(); true");
      completed.push("disposal during placement");
    });
    await using(true, async app => {
      assert.equal(await evaluate("compoundStagingDisplacement()"), true);
      completed.push("compound staging detects unrelated displacement before a connected write");
      assert.equal(await evaluate("wrappedDocumentEditableOverlap()"), true);
      completed.push("wrapped Document rejects independently mapped editable content");
      await observe();
      await evaluate("receiving.disconnectOnRead(); true");
      await app.locus.stage(writer => writer.data.must("tally").at([]).set(1));
      await until("document.querySelector('#count').textContent === '1' && nativePlacementMount.echo.sync.status !== 'caught_up'",
        "Reentrant disconnect did not follow the accepted counter installation");
      const state = await take(1, false);
      assert.equal(state.kind, "update");
      assert.equal(state.realized, state.mapRevision);
      assert.equal(app.locus.rev, 1);
      await evaluate("receiving.stop(); true");
      completed.push("reentrant consequence expiration");
    });
    for (const [name, mutation] of [
      ["structure", "document.querySelector('#count').append(document.createElement('b')); true"],
      ["namespace", `document.querySelector('#inc').replaceWith(
        Object.assign(document.createElementNS('http://www.w3.org/2000/svg', 'button'), { id: 'inc', textContent: 'Increment' })); true`],
    ]) {
      const app = await serve(true, false, true);
      let failure;
      try { await mount(app, mutation); completed.push("SSR refusal " + name); }
      catch (cause) { failure = new Error("Exact SSR refusal " + name + " did not qualify. " + cause.message, { cause }); }
      finally {
        await command("Page.navigate", { url: "about:blank" });
        await until("location.href === 'about:blank'", "invalid SSR page did not close");
        try { await app.dispose(); }
        catch (cause) { failure = new AggregateError([failure, cause].filter(Boolean), "Invalid SSR trial failed."); }
      }
      if (failure !== undefined) throw failure;
    }

    await using(false, async app => {
      await evaluate(`globalThis.probe = nativePlacementProbe();
        globalThis.ssrHtml = document.documentElement;
        globalThis.retiredNav = nativePlacementMount.tree.currentRoot().dom.must.treeFromEl(document.querySelector('#navigation'));
        globalThis.fault = probe.fault('before'); true`);
      await observe();
      const acknowledgement = await evaluate("nativePlacementMount.echo.action('NEXT_SLIDE').then(r => [r.type, r.completionRev])");
      assert.deepEqual(acknowledgement, ["ack", 1]);
      await until("nativePlacementMount.echo.sync.status === 'caught_up' && retiredNav.isDisposed && nativePlacementMount.tree.realization.status === 'active'",
        "Accepted native failure did not establish a fresh authorized cut");
      const recovered = await evaluate(`(() => {
        const nav = document.querySelector('#navigation');
        const next = nativePlacementMount.tree.currentRoot().dom.must.treeFromEl(nav);
        return { sameHtml: ssrHtml === document.documentElement, title: document.querySelector('.column h1')?.textContent,
          current: next.dom.el() === nav, connected: nav.isConnected, hidden: getComputedStyle(ssrHtml).display === 'none',
          css: getComputedStyle(nav).marginLeft,
          sourceRevision: nativePlacementMount.tree.realization.realizedRevision, mapRevision: nativePlacementMount.echo.doc.must("page").rev };
      })()`);
      assert.deepEqual(recovered, { sameHtml: true, title: "Hson", current: true, connected: true, hidden: false,
        css: "7px", sourceRevision: recovered.mapRevision, mapRevision: recovered.mapRevision });
      const { samples } = await evaluate("receiving.take()");
      assert.deepEqual(samples.map(row => [row.kind, row.revision, row.status, row.realized]),
        [["update", 1, "failed", 0], ["cut", 1, "active", recovered.mapRevision]]);
      await evaluate("document.querySelector('#next').click(); true");
      await settle(2);
      assert.equal(app.calls(), 2);
      await evaluate("receiving.stop(); probe.close(); true");
      completed.push("fresh authorized cut after native refusal");
    });

    for (const resource of ["CSS", "Event", "joint CSS and Event"]) await using(false, async app => {
      await observe();
      await evaluate(resource === "CSS" ? `(() => {
        const descriptor = Object.getOwnPropertyDescriptor(Node.prototype, 'nodeValue');
        Object.defineProperty(Node.prototype, 'nodeValue', { ...descriptor, set(value) {
          descriptor.set.call(this, value);
          if (this.parentElement?.hasAttribute('data-hson-managed-document-css')) {
            Object.defineProperty(Node.prototype, 'nodeValue', descriptor);
            throw new Error('CSS resource refused after write');
          }
        }}); return true;
      })()` : `(() => {
        const add = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function(type, ...args) {
          const result = add.call(this, type, ...args);
          if (type === 'click' && this instanceof Element && this.matches('.column h1')) {
            EventTarget.prototype.addEventListener = add;
            if (${JSON.stringify(resource)} === 'Event') throw new Error('Event resource refused after install');
            document.querySelector('style[data-hson-managed-document-css]').remove();
          }
          return result;
        };
        return true;
      })()`);
      assert.deepEqual(await evaluate("nativePlacementMount.echo.action('NEXT_SLIDE').then(r => [r.type, r.completionRev])"), ["ack", 1]);
      await until("nativePlacementMount.echo.sync.status === 'caught_up' && nativePlacementMount.tree.realization.realizedRevision > 1",
        resource + " failure did not complete through a fresh authorized cut");
      const { samples } = await evaluate("receiving.take()");
      assert.deepEqual(samples.map(({ kind, revision, status, realized }) => [kind, revision, status, realized]),
        [["update", 1, "failed", 0], ["cut", 1, "active", 2]]);
      await evaluate("document.querySelector('.column h1').click(); true");
      for (let spin = 0; spin < 100 && app.reads() === 0; spin++) await evaluate("new Promise(resolve => setTimeout(resolve, 25))");
      assert.equal(app.reads(), 1);
      assert.equal(app.calls(), 1);
      await evaluate("receiving.stop(); true");
      completed.push(resource + " failure fenced until authorized recovery");
    });

    await using(false, async app => {
      await evaluate(`globalThis.retiring = nativePlacementMount.tree.currentRoot().dom.must.treeFromEl(document.querySelector('#side'));
        globalThis.oldSide = retiring.dom.el();
        globalThis.continuing = nativePlacementMount.tree.currentRoot().dom.must.treeFromEl(document.querySelector('#next')); true`);
      await app.locus.stage(writer => {
        const document = writer.doc.must("page");
        const owner = document.at([1, 0]).asElement();
        document.at([1, 0, 2]).delete();
        owner.insert(2, parse_authored_document_library('<aside id="side" "side"/>').root.$_content[0]);
        owner.attrs.set("title", "transaction accepted");
      });
      await settle(1);
      assert.equal(await evaluate(`retiring.isDisposed && oldSide !== document.querySelector('#side')
        && oldSide.outerHTML === document.querySelector('#side').outerHTML
        && continuing.dom.el() === document.querySelector('#next') && nativePlacementMount.tree.realization.status === 'active'`), true);
      completed.push("identical same-path markup receives a new subject");
    });
    await using(true, async app => {
      assert.deepEqual(await evaluate("nativePlacementMount.echo.action('INCREMENT').then(r => [r.type, r.completionRev])"), ["ack", 1]);
      await settle(1);
      await app.locus.stage(writer => writer.doc.must("page").at([]).asElement().attrs.set("title", "revised owned root attribute"));
      await settle(2);
      assert.equal(await evaluate(`document.documentElement.title === 'revised owned root attribute' &&
        globalThis.counterCorrespondence().independentBranch()`), true);
      app.revoke();
      await until("nativePlacementMount.tree.realization.status === 'disposed'", "known read withdrawal did not terminate the receiver");
      assert.equal(await evaluate(`!document.documentElement.hasAttribute('title') && !document.querySelector('#inc')
        && independentBranch.dom.el().parentNode === document.documentElement && !independentBranch.isDisposed`), true);
      await evaluate("independentBranch.remove(); true");
      completed.push("withdraw revised owned attrs and keep same-runtime independent branch");
    });
    await using(true, async app => {
      assert.equal(await evaluate(`(() => {
        const mount = nativePlacementMount, button = document.querySelector('#inc');
        const handle = mount.tree.currentRoot().dom.must.treeFromEl(button), local = mount.echo.data.must('local');
        local.at(['n']).set(11);
        button.click();
        return local.source === 'client-local' && local.snap(['n']) === 11 && handle.dom.el() === button;
      })()`), true);
      await settle(1);
      assert.equal(await evaluate(`nativePlacementMount.tree.realization.status === 'active'
        && document.querySelector('#count').textContent === '1'
        && nativePlacementMount.echo.data.must('local').snap(['n']) === 11`), true);
      assert.equal(app.calls(), 1);
      completed.push("independent client-local Data and continuing hosted Event");
    }, true);
    await using(true, async app => {
      await evaluate(`globalThis.nativeRecoveryHold = () => new Promise(() => {});
        const foreign = document.createElement('iframe'); document.body.append(foreign);
        globalThis.displaced = document.querySelector('#inc');
        foreign.contentDocument.body.appendChild(foreign.contentDocument.adoptNode(displaced)); true`);
      await evaluate("displaced.click(); new Promise(resolve => setTimeout(resolve, 40))");
      assert.equal(app.calls(), 0);
      assert.deepEqual(await evaluate("nativePlacementMount.echo.action('INCREMENT').then(r => [r.type, r.completionRev])"), ["ack", 1]);
      await settle(1);
      assert.equal(await evaluate(`nativePlacementMount.tree.realization.status === 'failed'
        && nativePlacementMount.tree.realization.realizedRevision === 0 && displaced.ownerDocument !== document`), true);
      completed.push("different native realm refuses dispatch and realization");
    });
    const selected = await runParticipationFixture();
    const egress = Promise.withResolvers(), release = Promise.withResolvers();
    try {
      await command("Network.enable");
      await command("Network.setExtraHTTPHeaders", { headers: { "x-witness-role": "writer" } });
      await mount({ url: selected.url + "/counter" }, undefined);
      await until(`nativePlacementMount.echo.sync.status === 'caught_up'
        && document.querySelector('#count').textContent === '10'`, "selected counter did not settle");
      const [retained] = selected.locus.session.debug().sessions;
      const session = selected.locus.session.get(retained.sessionId);
      assert.ok(session);

      const point = await evaluate(`(() => {
        globalThis.nativeRecoveryHold = () => new Promise(resolve => { globalThis.continueRecovery = resolve; });
        globalThis.selectedButton = document.querySelector('#inc');
        globalThis.selectedHandle = nativePlacementMount.tree.currentRoot().dom.must.treeFromEl(selectedButton);
        Object.defineProperty(document.querySelector('#count').firstChild, 'nodeValue', {
          configurable: true, get() { return this.data; }, set() { throw Error('selected Text refused'); }
        });
        selectedButton.addEventListener('click', event => { globalThis.selectedTrusted = event.isTrusted; }, { once: true });
        const rect = selectedButton.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      })()`);
      let authorizations = 0;
      selected.onRouteAuthorization(async context => {
        if (context.headers.get("x-witness-operation") === "failed-realization" && ++authorizations === 2) {
          egress.resolve();
          await release.promise;
        }
        return { ok: true };
      });
      await command("Network.setExtraHTTPHeaders", { headers: {
        "x-witness-role": "writer", "x-witness-operation": "failed-realization",
      } });
      const sent = [], responses = [], failures = [];
      events.set("Network.requestWillBeSent", sent);
      events.set("Network.responseReceived", responses);
      events.set("Network.loadingFailed", failures);
      for (const type of ["mousePressed", "mouseReleased"]) {
        await command("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
      }
      await Promise.race([egress.promise, delay(5_000, undefined, { ref: false }).then(async () => {
        const observed = await evaluate(`[globalThis.selectedTrusted, nativePlacementMount.echo.sync.status,
          nativePlacementMount.echo.sync.appliedRev, nativePlacementMount.tree.realization.status]`);
        assert.fail("trusted Action did not reach finite egress: " + JSON.stringify({ authorizations, runs: selected.runs, observed }));
      })]);
      await settle(1);
      assert.deepEqual(await evaluate(`({
        trusted: selectedTrusted, status: nativePlacementMount.tree.realization.status,
        realized: nativePlacementMount.tree.realization.realizedRevision, text: document.querySelector('#count')?.textContent,
        sameButton: selectedButton === document.querySelector('#inc'), recoveryWaiting: !!continueRecovery
      })`), { trusted: true, status: "failed", realized: 0, text: "10", sameButton: true, recoveryWaiting: true });
      assert.deepEqual(selected.runs, ["counterLeft"]);
      assert.deepEqual(selected.values(), [11, 70]);
      assert.equal(selected.locus.rev, 1);
      assert.equal(selected.locus.actionRequests.debug().retainedTerminalCount, 1);
      const action = sent.find(entry => entry.request.postData?.includes('"type":"action"'));
      assert.ok(action, "trusted Event did not send an Action request");
      assert.ok(!responses.some(entry => entry.requestId === action.requestId), "finite outcome reached Chrome early");

      await evaluate(`globalThis.localComment = document.createComment('independently owned');
        document.documentElement.append(localComment); true`);
      selected.recipients.set("writer", { read: false });
      const scope = { libraries: ["counterLeft"], systemFeatures: ["interactions"] };
      assert.equal((await session.update(scope)).changed, true);
      await until("nativePlacementMount.tree.realization.status === 'disposed' && !document.querySelector('#count')",
        "known read withdrawal did not terminate the failed realization");
      assert.equal(await evaluate(`continueRecovery(); selectedButton.click();
        selectedHandle.isDisposed && !selectedButton.isConnected && localComment.parentNode === document.documentElement`), true);
      assert.deepEqual(selected.runs, ["counterLeft"]);

      release.resolve();
      for (let attempt = 0; !failures.some(entry => entry.requestId === action.requestId) && attempt < 150; attempt++) await delay(40);
      assert.equal(failures.find(entry => entry.requestId === action.requestId)?.canceled, true);
      assert.ok(!responses.some(entry => entry.requestId === action.requestId), "withdrawn Action delivered a finite outcome");
      assert.equal(selected.locus.actionRequests.debug().retainedTerminalCount, 1);
      completed.push("trusted Action receipt and read withdrawal during failed realization");
    } finally {
      release.resolve();
      for (const name of ["Network.requestWillBeSent", "Network.responseReceived", "Network.loadingFailed"]) events.delete(name);
      await command("Network.setExtraHTTPHeaders", { headers: {} });
      await command("Page.navigate", { url: "about:blank" });
      await selected.dispose();
    }

    for (const fault of ["before", "after", "inverse", "displaced", "reentrant"]) await using(false, async app => {
      await observe();
      await evaluate(`globalThis.nativeRecoveryHold = () => new Promise(() => {});
        globalThis.probe = nativePlacementProbe(); globalThis.fault = probe.fault(${JSON.stringify(fault)});
        probe.arm('caret'); true`);
      if (fault === "displaced") {
        await evaluate("document.querySelector('#next').click(); new Promise(resolve => setTimeout(resolve, 40))");
        assert.equal(app.calls(), 0);
      }
      assert.deepEqual(await evaluate("nativePlacementMount.echo.action('NEXT_SLIDE').then(r => [r.type, r.completionRev])"), ["ack", 1]);
      await settle(1);
      const state = await evaluate("probe.snapshot()");
      assert.deepEqual(state.cursors, [1, "failed", 0], fault);
      const consequence = await take(1);
      assert.equal(consequence.kind, "update", fault);
      assert.equal(consequence.status, "failed", fault);
      assert.equal(consequence.realized, 0, fault);
      assert.ok(consequence.graph > 0, fault);
      assert.equal(app.locus.rev, 1);
      assert.equal(state.removedTracked, false);
      const details = await evaluate("fault.result()");
      assert.equal(details.calls, fault === "displaced" ? 0 : 1, fault);
      if (fault === "before" || fault === "displaced") assert.deepEqual(state.children, [], fault);
      if (fault === "after" || fault === "reentrant") { assert.equal(state.children.length, 2); assert.equal(state.title, "view == state"); }
      if (fault === "inverse") {
        assert.equal(details.inverse, 1); assert.equal(state.title, "Hson");
        assert.ok(details.errors.includes("native primary inverse") && details.errors.includes("native inverse refused"));
      }
      if (fault === "displaced") assert.equal(details.displaced, true);
      if (fault === "reentrant") assert.deepEqual(details.hostileCallbackCalls, ["independent"]);
      assert.equal(state.hidden, true);
      assert.deepEqual(await evaluate("probe.fire()"), ["independent"]);
      await evaluate("document.querySelector('#next').click(); fault.restore(); true");
      {
        await evaluate(`globalThis.independent = document.createComment('outside managed ownership');
          document.documentElement.append(independent); true`);
        if (fault === "inverse") await evaluate(`globalThis.failedWithdrawal = 0;
          const root = document.documentElement, remove = root.removeChild;
          root.removeChild = function(child) {
            if (child === document.body && failedWithdrawal++ < 2) throw Error("body withdrawal refused");
            return remove.call(this, child);
          };
          globalThis.reportError = () => {}; true`);
        app.revoke();
        await until("nativePlacementMount.tree.realization.status === 'disposed'", "failed hosted mount did not withdraw");
        if (fault === "inverse") {
          // A persistent refusal exhausts the bounded automatic retry and still permits an explicit release.
          await until("failedWithdrawal >= 2", "bounded native withdrawal retry did not run");
          assert.equal(await evaluate(`failedWithdrawal === 2 && !!document.querySelector('#page')
            && getComputedStyle(document.documentElement).display === 'none'
            && !document.querySelector('style[data-hson-managed-document-css]')`), true);
          await evaluate("delete document.documentElement.removeChild; nativePlacementMount.tree.disposeAttachment(); true");
        }
        assert.equal(await evaluate(`independent.parentNode === document.documentElement
          && !document.querySelector('#page') && !document.querySelector('#navigation')
          && !document.querySelector('style[data-hson-managed-document-css]')`), true);
        assert.deepEqual(await evaluate("probe.fire()"), ["independent"]);
        const withdrawal = await take(1);
        assert.equal(withdrawal.kind, "withdrawal", fault);
        assert.equal(withdrawal.retired, true, fault);
        assert.notEqual(withdrawal.status, "active", fault);
        assert.equal(withdrawal.realized, 0, fault);
      }
      assert.equal(app.calls(), 1);
      await evaluate("receiving.stop(); probe.close(); true");
      completed.push("fault " + fault);
    });
  });
  assert.equal(completed.length, 32);
  console.log(JSON.stringify({ witness: "precise native placement", ...chrome, completed }));
});

await test("Direct receiving Document counter checkpoint", async () => {
  const asset = await observingBootstrap();
  const app = await serve(true);
  try {
    let measured;
    const chrome = await withChrome(async ({ command, evaluate, until, events }) => {
      const requests = [];
      events.set("Fetch.requestPaused", requests);
      await command("Page.enable");
      await command("Fetch.enable", { patterns: [{ urlPattern: "*bootstrap-*.js" }] });
      await command("Page.navigate", { url: app.url });
      await until("document.querySelector('[data-hson-ignition]') !== null && document.querySelector('#count')?.textContent === '0'",
        "Direct checkpoint SSR did not display 0");
      await until("document.querySelector('#inc') !== null", "Direct checkpoint SSR button is missing");
      await evaluate(`globalThis.originalButton = document.querySelector('#inc');
        globalThis.originalText = document.querySelector('#count').firstChild;
        globalThis.counterListeners = 0; globalThis.counterTrusted = [];
        const add = EventTarget.prototype.addEventListener;
        add.call(originalButton, 'click', event => counterTrusted.push(event.isTrusted));
        EventTarget.prototype.addEventListener = function(type, ...args) {
          if (this === originalButton && type === 'click') counterListeners++;
          return add.call(this, type, ...args);
        }; true`);
      for (let attempt = 0; !requests.length && attempt < 100; attempt++) {
        await evaluate("new Promise(resolve => setTimeout(resolve, 20))");
      }
      assert.equal(requests.length, 1);
      await command("Fetch.fulfillRequest", { requestId: requests.shift().requestId, responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "text/javascript" }], body: asset });
      await command("Fetch.disable");
      await until("!!globalThis.nativePlacementMount", "Direct counter bootstrap did not publish the mount");
      const initial = await evaluate(`globalThis.initialCounter = counterCorrespondence();
        initialCounter.snapshot()`);
      assert.deepEqual(initial, { nodes: 18, native: 10, exact: 10, identity: 1, libraries: ["page"], handleCurrent: true });
      assert.equal(await evaluate("exerciseDirectAttachment()"), true);
      assert.equal(await evaluate("exerciseReviewedReassociation()"), true);
      assert.equal(await evaluate("exerciseDenseTextContinuity()"), true);
      assert.equal(await evaluate("nativePlacementMount.tree.currentRoot().dom.el() === document.documentElement && counterListeners === 1"), true);
      const click = async () => {
        const { x, y } = await evaluate(`(() => {
          const r = originalButton.getBoundingClientRect();
          return { x: r.x+r.width/2, y: r.y+r.height/2 };
        })()`);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await command("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
        }
      };
      await click();
      await until("nativePlacementMount.echo.sync.appliedRev === 1", "Direct counter did not accept INCREMENT");
      assert.equal(await evaluate("initialCounter.oldTextRetired() && initialCounter.unauthorizedWrites() === 4"), true);
      const successor = await evaluate("initialCounter.snapshot()");
      assert.deepEqual(successor, initial);
      assert.equal(await evaluate(`document.querySelector('#inc') === originalButton
        && document.querySelector('#count').firstChild === originalText && originalText.data === '1'
        && nativePlacementMount.tree.realization.realizedRevision === 1 && counterListeners === 1
        && counterTrusted.length === 1 && counterTrusted[0]`), true);
      assert.equal(app.calls(), 1);
      await command("HeapProfiler.collectGarbage");
      assert.equal(await evaluate("initialCounter.previousCollected()"), true);
      await evaluate("initialCounter.markHeapRoot(); true");
      const path = await receivingRetainingPath(command, events);
      assert.equal(path.at(-1).key, "root");
      await evaluate("delete globalThis.__m3ReceivingRoot");
      await evaluate(`globalThis.nativeRecoveryHold = () => new Promise(() => {}); Object.defineProperty(originalText, 'nodeValue', {
        get() { return this.data; }, set() { throw new Error('checkpoint CharacterData refusal'); },
      }); true`);
      await click();
      await until("nativePlacementMount.echo.sync.appliedRev === 2", "Direct counter did not accept the faulted update");
      const failure = await evaluate(`({
        status: nativePlacementMount.tree.realization.status, realized: nativePlacementMount.tree.realization.realizedRevision,
        receiver: nativePlacementMount.echo.sync.appliedRev, text: originalText.data,
      })`);
      assert.deepEqual(failure, { status: "failed", realized: 1, receiver: 2, text: "1" });
      assert.equal(app.locus.rev, 2);
      assert.equal(app.calls(), 2);
      measured = { initial, successor, failure, path };
    });
    console.log(JSON.stringify({ witness: "direct receiving counter checkpoint", ...chrome, ...measured }));
  } finally { await app.dispose(); }
});

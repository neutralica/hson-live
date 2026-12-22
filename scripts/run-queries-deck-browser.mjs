import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonLiveHost, hsonLiveMap } from "../src/index.ts";
import { start_node_application_host } from "../src/api/livehost/node/index.ts";
import { deck } from "../tests/fixtures/hson-queries-deck.mts";
import { withChrome } from "./pilot/chrome.mjs";

await test("Native Chrome Deck SSR, Actions and fresh-cut continuation", async () => {
  const locus = hsonLiveMap.locus.create(deck, {
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, systemFeatures: ["interactions"] }),
  });
  const transitions = [];
  let denied = 0, invalid = 0, readBlock = 0;
  const index = () => locus.data.must("deckState").snap(["currentSlide"]);
  const app = hsonLiveHost.create({ name: "queries-deck", actions: {
    NEXT_SLIDE: { target: "host", authority: "locus", authorize: () => true,
      handler({ stage }) {
        const next = index() + 1;
        stage.data.must("deckState").at(["currentSlide"]).set(next);
        transitions.push(next);
      },
    },
    INVALID_SLIDE: { target: "host", authority: "locus", authorize: () => true,
      handler({ stage }) { invalid++; stage.data.must("deckState").at(["currentSlide"]).set(99); },
    },
    DENIED_SLIDE: { target: "host", authority: "locus", authorize() { denied++; return false; },
      handler() { assert.fail("Denied Deck Action executed."); },
    },
    READ_BLOCK: { target: "host", authority: "locus", authorize: () => true, handler() { readBlock++; } },
  } });
  app.bind(locus);
  app.GET("/deck", locus.doc.must("page"));
  const host = await start_node_application_host({ applications: [app], host: "127.0.0.1", port: 0 });
  let chrome;
  try {
    chrome = await withChrome(async ({ command, evaluate, until, events }) => {
      const paused = [], finished = [], responses = [];
      events.set("Fetch.requestPaused", paused);
      events.set("Network.loadingFinished", finished);
      events.set("Network.responseReceived", responses);
      await command("Page.enable");
      await command("Network.enable");
      await command("Fetch.enable", { patterns: [{ urlPattern: "*.js*", requestStage: "Request" }] });
      await command("Page.navigate", { url: host.httpUrl + "/deck" });
      await until("document.querySelector('.slide > h1')?.textContent === 'view == state' && document.querySelector('[data-hson-ignition]')",
        "Deck served completed SSR before browser continuation");
      assert.equal(await evaluate("document.querySelector('.column').children.length"), 2);
      for (let turn = 0; paused.length === 0 && turn < 50; turn++) await evaluate("new Promise(r => setTimeout(r, 25))");
      assert.equal(paused.length, 1);
      await evaluate(`globalThis.stableRoot = document.documentElement;
        globalThis.stableNav = document.querySelector('nav');
        globalThis.firstSlide = document.querySelector('.slide');
        globalThis.firstBlock = document.querySelector('.column h1');
        globalThis.trusted = 0;
        stableNav.addEventListener('click', e => { if (e.isTrusted) trusted++; }); true`);
      await command("Fetch.continueRequest", { requestId: paused[0].requestId });
      await command("Fetch.disable");
      // Bootstrap removes ignition before adoption and Echo recovery finish.
      const continuationActive = "globalThis[Symbol.for('hson-live.continuation-root-reservations.v1')]?.get(document.documentElement) === 'active'";
      await until(continuationActive, "Deck native continuation activated");
      const click = async selector => {
        const point = await evaluate(`(() => {
          const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        })()`);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await command("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
        }
      };
      await click(".column h1");
      for (let turn = 0; readBlock === 0 && turn < 60; turn++) await evaluate("new Promise(r => setTimeout(r, 25))");
      assert.equal(readBlock, 1, "A composed block Event reaches its authorized Action");
      assert.equal(await evaluate("getComputedStyle(firstBlock).color"), "rgb(0, 0, 128)");
      const navStyle = () => evaluate("({ margin: getComputedStyle(stableNav).marginLeft, nav: stableNav.outerHTML.slice(0, 350), styles: Array.from(document.head.querySelectorAll('style'), s => s.textContent) })");
      assert.equal((await navStyle()).margin, "7px", JSON.stringify(await navStyle()));
      for (const [selected, title, blocks, columns] of [[1, "Hson", 4, 1], [2, "H.S.O.N", 1, 1], [3, "HTML <=> Hson", 2, 2]]) {
        await click("#next");
        await until(`document.querySelector('.slide > h1')?.textContent === ${JSON.stringify(title)}
          && document.querySelector('.column').children.length === ${blocks}
          && document.querySelectorAll('.column').length === ${columns}`, "Deck Action installed the expected native slide");
        assert.equal(index(), selected);
        assert.equal(await evaluate("stableRoot === document.documentElement && stableNav === document.querySelector('nav') && !firstSlide.isConnected && !firstBlock.isConnected"), true);
        assert.equal((await navStyle()).margin, "7px", JSON.stringify(await navStyle()));
      }
      assert.deepEqual(transitions, [1, 2, 3]);
      assert.equal(await evaluate("document.querySelector('code').textContent"), "<parent>child</parent>");
      assert.equal(await evaluate("trusted"), 3);
      const rev = locus.rev;
      await click("#invalid");
      await click("#denied");
      for (let turn = 0; (invalid === 0 || denied === 0) && turn < 60; turn++) await evaluate("new Promise(r => setTimeout(r, 25))");
      assert.equal(invalid, 1);
      assert.equal(denied, 1);
      assert.equal(locus.rev, rev);
      assert.equal(index(), 3);
      assert.deepEqual(transitions, [1, 2, 3]);
      const firstResponse = responses.find(({ response }) => response.url.endsWith("/deck"));
      assert.ok(firstResponse && finished.some(entry => entry.requestId === firstResponse.requestId));
      const { body } = await command("Network.getResponseBody", { requestId: firstResponse.requestId });
      assert.match(body, /view == state/);
      assert.doesNotMatch(body, /PRIVATE_(?:DECK|SLIDE)|deckData|deckState|presentation\/activeSlide|hson:query|hson-part|slide:data|for::ix|ix IS current/);

      await command("Page.navigate", { url: "about:blank" });
      await until("location.href === 'about:blank'", "Original native client disconnected");
      await locus.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(2));
      await command("Page.navigate", { url: host.httpUrl + "/deck" });
      await until(`document.querySelector('.slide > h1')?.textContent === 'H.S.O.N' && ${continuationActive}`,
        "Fresh cut reconnect adopted the current slide");
      await click("#next");
      await until("document.querySelectorAll('.column').length === 2", "Reconnected page maintained a further native transition");
      assert.equal(index(), 3);
    });
    console.log(JSON.stringify({ witness: "native Deck", ...chrome, transitions, invalid, denied, readBlock }));
  } finally {
    await host.dispose();
    locus.dispose();
  }
});

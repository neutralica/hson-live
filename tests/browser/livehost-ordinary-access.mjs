import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { withChrome } from "../../scripts/pilot/chrome.mjs";
import { firstCount, runOrdinaryAccessFixture } from "../fixtures/livehost-ordinary-access.mjs";
import { runParticipationFixture } from "../fixtures/livehost-ordinary-participation.mjs";

import { runDynamicFixture, until } from "../fixtures/livehost-ordinary-dynamic.mjs";

const selector = (id) => "document.getElementById(" + JSON.stringify(id) + ")";

async function arrive(browser, fixture, path, role, control) {
  await browser.command("Network.enable");
  await browser.command("Network.setExtraHTTPHeaders", { headers: { "x-witness-role": role } });
  await browser.command("Page.navigate", { url: fixture.url + path });
  await browser.until(`location.pathname === ${JSON.stringify(path)} && ${selector(control)}
    && !document.querySelector("[data-hson-ignition]")`, path + " activation");
}

async function clickListener(browser, id, expected) {
  for (let attempt = 0; attempt < 150; attempt++) {
    const { result } = await browser.command("Runtime.evaluate", { expression: selector(id) });
    if (result.objectId) {
      try {
        const { listeners } = await browser.command("DOMDebugger.getEventListeners", { objectId: result.objectId });
        if (listeners.some(listener => listener.type === "click") === expected) return;
      } finally { await browser.command("Runtime.releaseObject", { objectId: result.objectId }); }
    }
    await delay(40);
  }
  assert.fail("Unexpected native click listener state for " + id);
}

async function trustedClick(browser, id) {
  const point = await browser.evaluate(`(() => {
    const control = ${selector(id)};
    const rect = control.getBoundingClientRect();
    window.clicked = false;
    control.addEventListener("click", event => { window.clicked = event.isTrusted }, { once: true });
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await browser.command("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
  assert.equal(await browser.evaluate("window.clicked"), true);
}

const count = (browser, value) => browser.until(`document.querySelector("#count")?.textContent === "${value}"`, "visible count " + value);
const slide = (browser, title) => browser.until(`document.querySelector(".slide h1")?.textContent === "${title}"`, "visible slide " + title);

await test("real Chrome follows the same resident counter and Deck across separate recipient grants", async () => {
  const fixture = await runOrdinaryAccessFixture();
  const { locus, recipients, executions } = fixture;
  const scope = { libraries: ["counter"], systemFeatures: ["interactions"] };
  try {
    await withChrome(async writer => {
      await arrive(writer, fixture, "/counter", "writer", "inc");
      await clickListener(writer, "inc", true);
      await count(writer, firstCount);
      const [retained] = locus.session.debug().sessions;
      const session = locus.session.get(retained.sessionId);
      assert.ok(session);
      await withChrome(async observer => {
        await arrive(observer, fixture, "/quiet", "observer", "inc");
        await count(observer, firstCount);
        await clickListener(observer, "inc", false);
        await trustedClick(writer, "inc");
        await Promise.all([count(writer, firstCount + 1), count(observer, firstCount + 1)]);
        await trustedClick(observer, "inc");
        assert.deepEqual(executions, ["INCREMENT"]);

        recipients.set("writer", { read: true, discloseEvents: false });
        assert.equal((await session.update(scope)).changed, true);
        await clickListener(writer, "inc", false);
        await count(writer, firstCount + 1);
        recipients.set("writer", { read: false });
        assert.equal((await session.update(scope)).changed, true);
        await writer.until("!document.getElementById('count')", "known counter withdrawal");
        await count(observer, firstCount + 1);

        await arrive(writer, fixture, "/deck", "presenter", "next");
        await arrive(observer, fixture, "/deck", "audience", "next");
        await clickListener(writer, "next", true);
        await clickListener(observer, "next", false);
        await Promise.all([slide(writer, "view == state"), slide(observer, "view == state")]);
        await trustedClick(observer, "next");
        await trustedClick(writer, "next");
        await Promise.all([slide(writer, "Hson"), slide(observer, "Hson")]);
        assert.deepEqual(executions, ["INCREMENT", "NEXT_SLIDE"]);
        assert.equal(locus.data.deckState.snap(["currentSlide"]), 1);
      });
    });
  } finally { await fixture.dispose(); }
});

await test("real Chrome delivers the selected counter while its finite Action response is paused", async () => {
  const fixture = await runParticipationFixture();
  try {
    await withChrome(async left => {
      await arrive(left, fixture, "/counter", "writer", "inc");
      await clickListener(left, "inc", true);
      await count(left, 10);
      await withChrome(async right => {
        await arrive(right, fixture, "/counter", "writer", "inc");
        await clickListener(right, "inc", true);
        await count(right, 70);
        const paused = [];
        left.events.set("Fetch.requestPaused", paused);
        await left.command("Fetch.enable", { patterns: [{ urlPattern: "*/session", requestStage: "Response" }] });
        try {
          await trustedClick(left, "inc");
          await count(left, 11);
          await count(right, 70);
          const ack = paused.find(event => event.request.postData?.includes('"type":"action"'));
          assert.ok(ack, JSON.stringify(paused));
          const response = await left.command("Fetch.getResponseBody", { requestId: ack.requestId });
          const body = response.base64Encoded ? Buffer.from(response.body, "base64").toString() : response.body;
          assert.equal(JSON.parse(body).type, "ack");
          assert.deepEqual(fixture.values(), [11, 70]);
        } finally { await left.command("Fetch.disable"); }

        await trustedClick(right, "inc");
        await count(right, 71);
        await count(left, 11);
        assert.deepEqual(fixture.runs, ["counterLeft", "counterRight"]);
        assert.deepEqual(fixture.values(), [11, 71]);
      });
    });
  } finally { await fixture.dispose(); }
});

await test("real Chrome visits own independent counters, resume the same Session and follow the pinned Deck", { timeout: 45_000 }, async () => {
  const fixture = await runDynamicFixture();
  try {
    assert.equal(fixture.deckLocus.session.debug().activeSessionCount, 0);
    assert.equal((await fixture.advanceDeck()).state, "succeeded");
    assert.equal(fixture.deckLocus.data.deckState.snap(["currentSlide"]), 1);
    assert.equal(fixture.deckLocus.session.debug().activeSessionCount, 0);

    await withChrome(async left => {
      await left.command("Page.enable");
      await left.command("Page.addScriptToEvaluateOnNewDocument", { source: `{
        const fetch = window.fetch.bind(window);
        window.fetch = (url, options) => {
          if (!String(url).endsWith("/session/sync")) return fetch(url, options);
          const connection = new AbortController();
          window.interruptSync = () => connection.abort();
          return fetch(url, { ...options, signal: AbortSignal.any([options.signal, connection.signal]) });
        };
      }` });
      await arrive(left, fixture, "/counter", "writer", "inc");
      await clickListener(left, "inc", true);
      await count(left, 0);
      const [leftInstance] = fixture.created;
      const [firstSession] = leftInstance.locus.session.debug().sessions;

      await withChrome(async right => {
        await arrive(right, fixture, "/counter", "writer", "inc");
        await clickListener(right, "inc", true);
        await count(right, 0);
        const [, rightInstance] = fixture.created;
        assert.notEqual(leftInstance.locus.incarnationId, rightInstance.locus.incarnationId);
        await trustedClick(left, "inc");
        await count(left, 1);
        await count(right, 0);
        assert.deepEqual([fixture.value(leftInstance.locus), fixture.value(rightInstance.locus)], [1, 0]);
        await trustedClick(right, "inc");
        await count(right, 1);
        await count(left, 1);
        assert.deepEqual([fixture.value(leftInstance.locus), fixture.value(rightInstance.locus)], [1, 1]);

        await left.until("typeof interruptSync === 'function'", "browser synchronization request available to interrupt");
        await left.evaluate(`interruptSync();
          dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })); true`);
        await until(() => leftInstance.locus.session.debug().disconnectedSessionCount === 1, "browser detached");
        await leftInstance.locus.stage(stage => stage.data.state.at(["value"]).set(2));
        await left.evaluate('dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); true');
        await count(left, 2);
        await clickListener(left, "inc", true);
        const [resumed] = leftInstance.locus.session.debug().sessions;
        assert.equal(resumed.sessionId, firstSession.sessionId);
        assert.equal(resumed.activeConnectionEpoch, firstSession.activeConnectionEpoch + 1);
        assert.equal(fixture.created.length, 2);
        await count(right, 1);
        await trustedClick(left, "inc");
        await count(left, 3);
        assert.deepEqual([fixture.value(leftInstance.locus), fixture.value(rightInstance.locus)], [3, 1]);

        assert.equal(leftInstance.locus.session.get(resumed.sessionId).revoke(), true);
        await until(() => leftInstance.locus.activity.snapshot().state === "disposed", "retired left authority");
        await left.until("!document.getElementById('count')", "terminal counter withdrawal");
        await count(right, 1);
        await left.command("Page.navigate", { url: fixture.url + "/counter?fresh=1" });
        await left.until('location.search === "?fresh=1" && !document.querySelector("[data-hson-ignition]")', "fresh full visit");
        await clickListener(left, "inc", true);
        await count(left, 0);
        assert.notEqual(fixture.created.at(-1).locus.incarnationId, leftInstance.locus.incarnationId);
        await count(right, 1);
        assert.equal(fixture.value(rightInstance.locus), 1);

        await arrive(left, fixture, "/deck", "presenter", "next");
        await arrive(right, fixture, "/deck", "audience", "next");
        await clickListener(left, "next", true);
        await clickListener(right, "next", false);
        await Promise.all([slide(left, "Hson"), slide(right, "Hson")]);
        await trustedClick(right, "next");
        assert.equal(fixture.deckLocus.data.deckState.snap(["currentSlide"]), 1);
        await trustedClick(left, "next");
        await Promise.all([slide(left, "H.S.O.N"), slide(right, "H.S.O.N")]);
        assert.equal(fixture.deckLocus.data.deckState.snap(["currentSlide"]), 2);
      });
    });
  } finally { await fixture.dispose(); }
});

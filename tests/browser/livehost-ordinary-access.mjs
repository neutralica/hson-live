import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { withChrome } from "../../scripts/pilot/chrome.mjs";
import { firstCount, runOrdinaryAccessFixture } from "../fixtures/livehost-ordinary-access.mjs";
import { runParticipationFixture } from "../fixtures/livehost-ordinary-participation.mjs";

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

import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { withChrome } from "../../scripts/pilot/chrome.mjs";
import { deck } from "../fixtures/hson-queries-deck.mts";
import { retirementFixture, active } from "../fixtures/locus-retirement.mjs";

const css = "'style[data-hson-managed-document-css]'";
const slide = (browser, title) => browser.until(
  "document.querySelector('.slide > h1')?.textContent === " + JSON.stringify(title), title);

async function listener(browser, expected) {
  for (let attempt = 0; attempt < 125; attempt++) {
    const { result } = await browser.command("Runtime.evaluate", { expression: "window.nextButton" });
    if (result.objectId) {
      try {
        const { listeners } = await browser.command("DOMDebugger.getEventListeners", { objectId: result.objectId });
        if (listeners.some(entry => entry.type === "click") === expected) return;
      } finally { await browser.command("Runtime.releaseObject", { objectId: result.objectId }); }
    }
    await delay(20);
  }
  assert.fail("The native click listener did not reach its expected state.");
}

async function arrive(browser, url, name) {
  await browser.command("Page.navigate", { url: url + "/" + name });
  await browser.until("location.pathname === '/" + name + "' && document.getElementById('next')"
    + " && !document.querySelector('[data-hson-ignition]')", name + " bootstrapped");
  await browser.evaluate("window.nextButton = document.getElementById('next'); true");
  await listener(browser, true);
  await slide(browser, "view == state");
  assert.ok(await browser.evaluate("document.querySelectorAll(" + css + ").length > 0"));
}

async function click(browser) {
  const point = await browser.evaluate("(() => { const r = nextButton.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
  for (const type of ["mousePressed", "mouseReleased"]) {
    await browser.command("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  }
}

await test("ordinary M3 withdrawal releases exact Deck CSS and Events after a native failure", async () => {
  const f = retirementFixture();
  const host = await f.listen();
  try {
    await withChrome(async left => {
      await arrive(left, host.url, "page");
      await withChrome(async right => {
        await arrive(right, host.url, "peer");
        await f.locus.stage(stage => stage.doc.must("page").at([]).asElement().attrs.set("data-retired-attribute", "owned"));
        await left.until("document.documentElement.getAttribute('data-retired-attribute') === 'owned'", "managed root attribute");
        await left.evaluate("(" + (() => {
          window.retiringMain = document.getElementById("page");
          window.refusedPlacement = 0;
          const set = retiringMain.setAttribute;
          retiringMain.setAttribute = function (name, value) {
            if (name === "data-retirement-probe") {
              refusedPlacement++;
              throw Error("Deck attribute refused by the native witness.");
            }
            return set.call(this, name, value);
          };
          return true;
        }).toString() + ")()");

        const paused = [], sent = [], responses = [], networkFailures = [];
        await left.command("Network.enable");
        left.events.set("Network.requestWillBeSent", sent);
        left.events.set("Network.responseReceived", responses);
        left.events.set("Network.loadingFailed", networkFailures);
        await left.evaluate("window.witnessErrors = []; addEventListener('error', event => witnessErrors.push(event.message)); true");
        left.events.set("Fetch.requestPaused", paused);
        await left.command("Fetch.enable", { patterns: [{ urlPattern: "*/sync", requestStage: "Request" }] });
        try {
          const page = f.locus.doc.must("page");
          const path = page.q("page").path();
          await f.locus.stage(stage => {
            stage.doc.must("page").at(path).asElement().attrs.set("data-retirement-probe", "accepted");
          });
          await left.until("refusedPlacement > 0", "accepted native placement fault");
          assert.equal(f.locus.rev, 2);
          assert.equal(page.at(path).asElement().attrs.get("data-retirement-probe"), "accepted");
          assert.ok(await left.evaluate("nextButton.isConnected && retiringMain.isConnected"));
          await slide(right, "view == state");
          await left.evaluate("(" + (() => {
            window.independent = document.createComment("independent");
            document.documentElement.append(independent);
            const attr = "data-retired-attribute";
            const root = document.documentElement;
            const independentOwner = new MutationObserver(() => {
              if (root.hasAttribute(attr)) return;
              independentOwner.disconnect();
              root.setAttribute(attr, "independent");
            });
            independentOwner.observe(root, { attributes: true, attributeFilter: [attr] });
            window.refusedWithdrawal = 0;
            const remove = Node.prototype.removeChild;
            Node.prototype.removeChild = function (node) {
              if (refusedWithdrawal === 0 && node.contains(retiringMain)) {
                refusedWithdrawal++;
                throw Error("Deck withdrawal refused once by the native witness.");
              }
              return remove.call(this, node);
            };
            return true;
          }).toString() + ")()");
          for (let attempt = 0; paused.length === 0 && attempt < 125; attempt++) await delay(20);
          assert.ok(paused.length > 0, "Recovery opened after the failed realization.");
          await f.port.retire(f.select(["page", "deckState"], [active]));
        } finally {
          for (const request of paused) {
            try { await left.command("Fetch.continueRequest", { requestId: request.requestId }); }
            catch (error) { if (!String(error).includes("Invalid InterceptionId")) throw error; }
          }
          await left.command("Fetch.disable");
        }
        try {
          await left.until("!retiringMain.isConnected && !nextButton.isConnected && independent.isConnected"
            + " && document.querySelectorAll(" + css + ").length === 0", "exact retirement cleanup after native failure");
        } catch (cause) {
          const state = await left.evaluate("({ page: retiringMain.isConnected, button: nextButton.isConnected,"
            + " local: independent.isConnected, css: document.querySelectorAll(" + css + ").length,"
            + " refusedWithdrawal, hidden: document.documentElement.style.display, witnessErrors })");
          const requests = sent.filter(entry => entry.request.method === "POST").map(entry => ({
            type: JSON.parse(entry.request.postData ?? "{}").type,
            status: responses.find(value => value.requestId === entry.requestId)?.response.status,
            cancelled: networkFailures.find(value => value.requestId === entry.requestId)?.canceled,
          }));
          throw new Error("Native withdrawal did not complete " + JSON.stringify({ state, requests }), { cause });
        }
        assert.equal(await left.evaluate("refusedWithdrawal"), 1);
        assert.equal(await left.evaluate("document.documentElement.getAttribute('data-retired-attribute')"), "independent");
        await listener(left, false);
        await left.evaluate("nextButton.click(); true");
        assert.deepEqual(f.runs, []);

        await click(right);
        await slide(right, "Hson");
        assert.ok(await right.evaluate("nextButton === document.getElementById('next')"));
        assert.equal(await right.evaluate("getComputedStyle(document.getElementById('navigation')).marginLeft"), "7px");
        await listener(right, true);
        assert.deepEqual(f.runs, ["peer"]);

        await f.locus.admit({ deckState: deck.deckState, presentation: deck.presentation, page: deck.page });
        await arrive(left, host.url, "page");
        await slide(right, "Hson");
        assert.deepEqual(f.runs, ["peer"]);
      });
    });
  } finally {
    await host.dispose();
    await f.dispose();
  }
});

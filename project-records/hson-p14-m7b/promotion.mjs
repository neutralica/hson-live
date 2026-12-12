import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { Hson, add_interaction, hsonTransform } from "../../src/index.ts";
import { encode_exact_hson_value } from "../../src/api/livemap/livemap.document.view-state-codec.ts";
import { unpackTerm } from "../../src/api/livemap/closed/document-term.js";
import { canonical_hson_graph_equal } from "../../src/core/canonical-hson-equal.ts";
import { advance, click, poll, setup, withChrome } from "../hson-p14-m7/driver.mjs";
import { hash, host } from "../hson-p14-m7/host.mjs";

const listener = { event: "click", target: "document", missingTarget: "throw", once: false,
  passive: false, capture: false, preventDefault: false, stopPropagation: false, stopImmediatePropagation: false };
const subject = { kind: "document", library: "page" };
const once = { id: "once", key: "ONCE", kind: "locus", subject, listener: { ...listener, once: true, event: "once-proof" } };
let onceCalls = 0;
const large = { id: "large", key: "READ_BLOCK", kind: "locus", subject,
  listener: { ...listener, event: "promotion-proof" }, payload: Hson.data.from("界".repeat(1200)) };
const peer = hsonTransform.fromHson('<small id="promoted-edit" "applied"/>').toNode().$_content[0];
const exactLive = process.env.P14_EXACT_LIVE === "1";
const app = await host("promotion", "canonical", undefined, {
  maxWireBytes: 4096,
  definitions: { tally: { json: 0 }, page: { access: "shared", document:
    '<html <head/> <body <main <button id="inc" "Go"/> <input id="draft" value="base"/>/>/>/>' } },
  interactions: [once, { id: "go", key: "INCREMENT", kind: "locus", subject, listener }],
  actions: { ONCE: { target: "locus", authorize: () => true, handler() { onceCalls++; } } },
  afterAction(stage, next) {
    if (next === 1) add_interaction(stage, large);
    if (next === 2) {
      stage.doc.must("page").at([1, 0]).asElement().insert(2, peer);
    }
  },
});
const wait = async check => {
  for (let i = 0; i < 200; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 25)); }
  assert.fail("Authority observation expired");
};
const witness = {};
try {
  const browser = await withChrome(async c => {
    await setup(c);
    await c.command("Performance.enable", { timeDomain: "threadTicks" });
    await advance(c, app.url, "canonical");
    const fire = () => c.evaluate('document.dispatchEvent(new Event("once-proof"));true');
    await fire();
    await wait(() => onceCalls === 1);
    const base = await c.evaluate("__p14.realizedRev");
    await c.evaluate('globalThis.button = document.querySelector("#inc"); globalThis.draft = document.querySelector("#draft"); draft.value = "dirty"; draft.focus(); draft.setSelectionRange(1,3);true');
    const resource = c.events.get("Network.responseReceived").filter(event => event.type === "Script");
    assert.equal(resource.length, 1);
    const pending = Promise.withResolvers();
    const statusStarted = Promise.withResolvers();
    app.fault.loseAck = true;
    app.fault.beforeStatus = signal => {
      statusStarted.resolve();
      return Promise.race([pending.promise, new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }))]);
    };
    const start = Date.now();
    try {
      await click(c, "#inc");
      await poll(c, `__p14.phase === "ready" && __p14.acceptedRev === ${base + 1} && __p14.realizedRev === ${base + 1}`,
        "Promoted recovery failed");
      witness.promotionWallMs = Date.now() - start;
      await Promise.race([statusStarted.promise, new Promise((_, reject) => setTimeout(() => reject(new Error("Status was not requested")), 3000))]);
      assert.equal(await c.evaluate('__p14.settlements.filter(s => s.name === "INCREMENT").length'), 0);
      const after = await c.evaluate('({button:button===document.querySelector("#inc"),draft:draft===document.querySelector("#draft"),value:draft.value,selection:[draft.selectionStart,draft.selectionEnd]})');
      assert.deepEqual(after, {button:true,draft:true,value:"dirty",selection:[1,3]});
      witness.preserved = after;
    } finally { pending.resolve(); }
    await poll(c, '__p14.settlements.some(s => s.name === "INCREMENT" && s.via === "status" && s.state === "succeeded")',
      "Original Action did not settle during promotion");
    assert.deepEqual(app.calls, [1]);
    assert.equal(app.locus.session.debug().reattachmentCount, 0);
    assert(app.records.some(row => row.code === "LOCUS_SYNC_PROFILE_REQUIRED"));
    assert.deepEqual(app.records.filter(row => row.type === "recovery-plan").map(row => row.profile), ["compact","exact"]);
    await fire();
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(onceCalls, 1, "Promotion rearmed a continuing consumed registration");
    if (exactLive) {
      app.fault.mutate = raw => {
        const frame = JSON.parse(raw);
        const [[type, operation]] = frame[4];
        assert.equal(type, "p");
        assert.equal(operation[0], 4);
        assert(canonical_hson_graph_equal(unpackTerm(operation[3]), peer));
        operation[3] = { exact: encode_exact_hson_value(peer) };
        witness.exactOperand = { representation: "exact", bytes: Buffer.byteLength(operation[3].exact),
          originalSuccessorSeal: frame[6], ingress: "re-encoded the authorized operand on the relay" };
        return JSON.stringify(frame);
      };
    }
    await click(c, "#inc");
    await poll(c, `__p14.realizedRev === ${base + 2}`,"Promoted feed did not apply a subsequent record");
    assert.deepEqual(app.calls,[1,2]);
    assert(await c.evaluate('button === document.querySelector("#inc")'));
    assert.equal(await c.evaluate('document.querySelector("#promoted-edit").textContent'), "applied");
    assert.deepEqual(app.records.filter(row => row.type === "recovery-plan").map(row => row.profile), ["compact", "exact"]);
    assert(app.records.some(row => row.type === "closed-update"));
    assert.equal(Boolean(witness.exactOperand), exactLive);
    witness.followup = { graphOperand: exactLive ? "exact" : "compact", operation: "insert-content applied",
      additionalRecoveryPlans: 0 };
    const scripts = c.events.get("Network.responseReceived").filter(event => event.type === "Script");
    assert.equal(scripts.length, 2);
    const ledger = JSON.parse(await readFile(process.env.P14_ASSET_LEDGER, "utf8"));
    witness.scripts = [];
    for (const [index, script] of scripts.entries()) {
      const {body, base64Encoded} = await c.command("Network.getResponseBody", {requestId: script.requestId});
      const bytes = Buffer.from(body, base64Encoded ? "base64" : "utf8");
      const expected = ledger[index === 0 ? "canonical" : "compatibility"];
      assert.equal(hash(bytes), expected.sha256);
      assert(script.response.url.endsWith("bootstrap-" + expected.sha256 + ".js"));
      witness.scripts.push(expected);
    }
    witness.plans = app.records.filter(row => row.type === "recovery-plan");
    witness.settlements = await c.evaluate("__p14.settlements");
    witness.authorityCalls = app.calls.slice();
    witness.onceCalls = onceCalls;
  });
  witness.browser = browser.version;
} finally { await app.close(); }
await writeFile(process.argv[2], JSON.stringify(witness,null,2)+"\n");

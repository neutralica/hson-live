import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { gzipSync, brotliCompressSync, constants } from "node:zlib";
import { Hson, hsonTransform } from "../../src/index.ts";
import { acceptPackedDocument } from "../../src/api/livemap/closed/semantic-document.js";
import { readResources } from "../../src/api/livemap/closed/interchange.js";
import { admitRules } from "../../src/api/livemap/closed/schema-rules.js";
import { mint_hson_node_quid } from "../../src/core/hson-node-quid.ts";
import { openCanonical } from "../../src/api/livemap/closed/canonical-receiver.js";
import { schemaOffer } from "../../src/api/locus/closed/schema-authority.js";
import { counter } from "../../audit-reports/p14-a-ordinary-recipient/counter.mjs";
import { advance, click, poll, setup, withChrome } from "./driver.mjs";
import { hash, host } from "./host.mjs";

const out = {};
const requested = new Set(process.argv.slice(3));
const run = name => requested.size === 0 || requested.has(name);
const retained = () => ({ peers: __p14.metrics.admittedPeers, accepted: __p14.acceptedRev,
  realized: __p14.realizedRev, visible: getComputedStyle(document.documentElement).display !== "none",
  count: document.querySelector("#count")?.textContent ?? null, phase: __p14.phase });
const inspect = "(" + retained.toString() + ")()";
async function wait(test) {
  const until = Date.now() + 4000;
  while (!test()) {
    assert(Date.now() < until, "Authority transition did not finish");
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}
async function suspend(c, app) {
  await c.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));true");
  await wait(() => app.locus.session.debug().disconnectedSessionCount > 0);
}
async function resume(c) {
  await c.evaluate("dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));true");
}

if (run("disposition")) for (const kind of ["same", "changed", "changed-malformed"]) {
  const app = await host("counter", "canonical");
  try {
    const browser = await withChrome(async c => {
      await setup(c);
      await advance(c, app.url, "canonical");
      await c.evaluate("globalThis.priorButton = document.querySelector('#inc'); true");
      const first = await c.evaluate(inspect);
      await suspend(c, app);
      if (kind === "same") {
        await app.locus.stage(w => w.data.must("tally").at([]).set(2));
        // Corrupt the body of a real authorized replacement cut. The receiver
        // must determine incompatibility through its own rule admission.
        app.fault.cut = source => {
          const term = JSON.parse(source);
          term[3][0] = "unsupported-rule-provision";
          return JSON.stringify(term);
        };
      } else if (kind === "changed") {
        await app.session().update({ libraries: [] });
      } else {
        const narrowed = await app.session().update({ libraries: ["page"], systemFeatures: [] });
        assert(narrowed.changed);
        app.fault.cutEnvelope = row => {
          delete row.cut;
          return row;
        };
      }
      await resume(c);
      const phase = kind === "same" ? "incompatible" : "withdrawn";
      await poll(c, `__p14.phase === "${phase}"`, "incompatible replacement disposition");
      const state = await c.evaluate(inspect);
      const expected = kind === "same"
        ? { ...first, phase: "incompatible" }
        : { peers: 0, accepted: first.accepted, realized: null, visible: true, count: null, phase: "withdrawn" };
      assert.deepEqual(state, expected);
      if (kind === "same") {
        assert(await c.evaluate("priorButton === document.querySelector('#inc')"));
        await click(c, "#inc");
        assert.deepEqual(app.calls, []);
        assert(app.records.some(record => record.type === "closed-cut"));
      } else if (kind === "changed") {
        assert(app.records.some(record => record.type === "closed-incompatible"));
      } else {
        assert(app.records.some(record => record.type === "closed-cut"));
        assert.equal(app.fault.cutEnvelope, undefined);
      }
      const plans = app.records.filter(record => record.type === "recovery-plan");
      assert.equal(plans.at(-1).outcome, "reconcile");
      assert.equal(plans.at(-1).digest === plans[0].digest, kind === "same");
      out[kind] = { state, plans: plans.map(({ outcome, digest, revision }) => ({ outcome, digest, revision })), actionCalls: app.calls };
    });
    out[kind].browser = browser.version;
  } finally { await app.close(); }
}

if (run("changed-native-interruption")) {
  const app = await host("counter", "canonical");
  const gate = Promise.withResolvers();
  try {
    const browser = await withChrome(async c => {
      await setup(c);
      await advance(c, app.url, "canonical");
      app.fault.beforeSync = (_, signal) => Promise.race([gate.promise,
        new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }))]);
      await c.evaluate(`(()=>{
        const text = document.querySelector("#count").firstChild;
        const property = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data");
        Object.defineProperty(text, "data", { get(){return property.get.call(this);},
          set(){throw Error("Native failure before changed grant");} });
        return true;
      })()`);
      await click(c, "#inc");
      await poll(c, '__p14.errors.includes("Native failure before changed grant")', "Failed native predecessor");
      const narrowed = await app.session().update({ libraries: ["page"], systemFeatures: [] });
      assert(narrowed.changed);
      app.fault.endAfterPlan = true;
      gate.resolve();
      await poll(c, '__p14.phase === "withdrawn"', "Interrupted recovery under a changed grant");
      assert.equal(await c.evaluate('document.querySelector("#count")'), null);
      assert.equal(app.records.filter(row => row.type === "recovery-plan").at(-1).digest, narrowed.digest);
    });
    out.changedNativeInterruption = { withdrewSupersededOutput: true, browser: browser.version };
  } finally { gate.resolve(); await app.close(); }
}

if (run("fallback")) {
  const definitions = counter(Hson);
  definitions.page.schema = Hson.schema.fromHson('<schema "hson:schema" type "document" tag "html">');
  const app = await host("counter", "canonical", undefined, { definitions });
  try {
    const browser = await withChrome(async c => {
      await setup(c);
      await advance(c, app.url, "control");
      assert.equal(await c.evaluate("typeof globalThis.__p14"), "undefined");
      const scripts = c.events.get("Network.responseReceived").filter(row => row.type === "Script");
      assert.equal(scripts.length, 1);
      const [script] = scripts;
      const js = await c.command("Network.getResponseBody", { requestId: script.requestId });
      const bytes = Buffer.from(js.body, js.base64Encoded ? "base64" : "utf8");
      const sha256 = hash(bytes);
      assert(new URL(script.response.url).pathname.endsWith("/bootstrap-" + sha256 + ".js"));
      await click(c, "#inc");
      await poll(c, 'document.querySelector("#count").textContent === "1"', "Unfamiliar Schema fallback Action");
      assert.deepEqual(app.calls, [1]);
      out.fallback = { requiredAssets: 1, sha256, raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length,
        brotli: brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length, actionCalls: app.calls };
    });
    out.fallback.browser = browser.version;
  } finally { await app.close(); }
}

if (run("agreement")) {
  const app = await host("custom", "canonical");
  try {
    const html = await (await fetch(app.url)).text();
    const payload = html.match(/data-p14-ignition="([^"]+)"/)?.[1];
    assert(payload);
    const { grant, opening, cut } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const { pins } = JSON.parse(await readFile("dist/hosted-document-closed-pins.json", "utf8"));
    const owner = openCanonical(cut, grant, opening, undefined, undefined, { pins });
    assert.equal(owner.read().revision, 0);
    const alternate = schemaOffer(Hson.schema.fromHson('<schema "hson:schema" type "document" tag "html">'));
    admitRules(alternate.wire, alternate.pin.definition, alternate.pin).validate(owner.read().doc.root);
    owner.withdraw();
    assert.throws(() => openCanonical(cut, grant, opening, undefined, undefined,
      { pins: pins.map(pin => ({ ...pin, document: "unrelated-page" })) }), /Unqualified Schema association/);
    const rejectCut = (edit, test) => {
      const term = JSON.parse(cut);
      edit(term);
      assert.throws(() => openCanonical(JSON.stringify(term), grant, opening, undefined, undefined, { pins }), test);
    };
    rejectCut(row => { row[3][0] = "unmatched-compiler"; }, /unmatched contract compiler/);
    rejectCut(row => { row[3][1] = 0; }, /Mismatched built-in Schema definition/);
    rejectCut(row => { row[3][1][1][0][0] = 12345; }, /rule|Schema|opcode/i);
    rejectCut(row => { row[3][1] = alternate.wire; }, /Unqualified Schema program/);
    const browser = await withChrome(async c => {
      await setup(c);
      await advance(c, app.url, "canonical");
      app.fault.mutate = text => {
        const row = JSON.parse(text);
        assert.equal(row.length, 8);
        const operand = row[4][0][0];
        assert.equal(operand[3], "first");
        operand[3] = "different but legal";
        return JSON.stringify(row);
      };
      await app.locus.stage(w => {
        const main = w.doc.must("page").at([1, 0]).asElement();
        main.attrs.set("title", "first");
        main.attrs.set("lang", "en");
        main.attrs.set("title", "last");
      });
      await poll(c, '__p14.errors.includes("wrong ordered scoped agreement")', "Intermediate changed under the same endpoint");
      await poll(c, '__p14.phase === "ready" && document.querySelector("main").title === "last"', "Current-cut recovery");
    });
    out.agreement = { compilerRefused: true, mismatchedBuiltInRefused: true, malformedRulesRefused: true,
      wrongLibraryRefused: true, validMisassociatedProgramRefused: true,
      intermediateDisagreementRefused: true, recovered: true, browser: browser.version };
  } finally { await app.close(); }
}

if (run("routing")) {
  const app = await host("counter", "canonical");
  try {
    const browser = await withChrome(async c => {
      await setup(c);
      await advance(c, app.url, "canonical");
      await c.evaluate("globalThis.prior = document.querySelector('#inc');true");
      const firstPlan = app.records.find(record => record.type === "recovery-plan");
      const session = app.session();
      const narrowed = await session.update({ libraries: ["page"], systemFeatures: [] });
      assert(narrowed.changed && narrowed.digest !== firstPlan.digest);
      await poll(c, '__p14.phase === "ready" && __p14.metrics.registeredEvents === 0', "Authorized Event narrowing");
      await click(c, "#inc");
      assert.deepEqual(app.calls, []);
      const expanded = await session.update({ libraries: ["page"], systemFeatures: ["interactions"] });
      assert(expanded.changed && expanded.digest === firstPlan.digest);
      await poll(c, '__p14.phase === "ready" && __p14.metrics.registeredEvents > 0', "Authorized Event regrant");
      assert(await c.evaluate("prior === document.querySelector('#inc')"));
      await click(c, "#inc");
      await poll(c, 'document.querySelector("#count").textContent === "1"', "Action after authorized regrant");
      const scripts = c.events.get("Network.responseReceived").filter(row => row.type === "Script");
      assert.equal(scripts.length, 1);
      out.routing = { narrowed: narrowed.sequence, expanded: expanded.sequence,
        sameNativePeer: true, oneAsset: true, authorityCalls: app.calls };
    });
    out.routing.browser = browser.version;
  } finally { await app.close(); }
}

if (run("placement")) {
  const app = await host("counter", "canonical");
  const gate = Promise.withResolvers();
  try {
    const browser = await withChrome(async c => {
      await setup(c);
      await advance(c, app.url, "canonical");
      await c.evaluate(`(()=>{
        const main = document.querySelector("main");
        const insert = main.insertBefore.bind(main);
        globalThis.placementHook = 0;
        main.insertBefore = (child, anchor) => {
          const result = insert(child, anchor);
          if (child.id === "new-peer" && placementHook++ === 0) throw Error("interrupted native placement");
          return result;
        };
        return true;
      })()`);
      app.fault.beforeSync = request => request.type === "recover" ? gate.promise : undefined;
      await app.locus.stage(w => {
        const node = hsonTransform.fromHson('<span id="new-peer" "addition"/>').toNode().$_content[0];
        w.doc.must("page").at([1, 0]).asElement().insert(2, node);
      });
      await poll(c, '__p14.errors.includes("interrupted native placement")', "Native placement fault was not reached");
      assert.equal(await c.evaluate("placementHook"), 1);
      assert.equal(await c.evaluate('document.querySelector("#new-peer") === null'), true, "Inserted peer must be compensated");
      assert.equal(await c.evaluate("__p14.realizedRev"), 0);
      gate.resolve();
      await poll(c, '__p14.phase === "ready" && document.querySelector("#new-peer").textContent === "addition"',
        "Recovery did not replace the compensated placement");
    });
    out.placement = { predecessorRestored: true, recovered: true, browser: browser.version };
  } finally {
    gate.resolve();
    await app.close();
  }
}

if (run("identity")) {
  const app = await host("deck", "canonical");
  try {
    const html = await (await fetch(app.url)).text();
    const payload = html.match(/data-p14-ignition="([^"]+)"/)?.[1];
    assert(payload);
    const { grant, opening, cut } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const first = openCanonical(cut, grant, opening).read();
    const [, , , rule, term, resources] = JSON.parse(cut);
    const validate = admitRules(rule[1], grant.schemaDigest).validate;
    const issued = first.doc.ledger;
    assert(issued.size > 0);
    const used = [...issued][0];
    const material = { term, ...readResources(resources) };
    assert.throws(() => acceptPackedDocument(material, validate, { issued, issue: () => used }),
      /unavailable local identity/);
    let attempts = 0;
    const second = acceptPackedDocument(material, validate, { issued,
      issue: () => ++attempts === 1 ? used : mint_hson_node_quid() });
    assert([...second.ids.values()].every(value => !issued.has(value)));
    assert([...issued].every(value => second.ledger.has(value)));
    out.identity = { collisionExhaustionRefused: true, issuedBefore: issued.size, issuedAfter: second.ledger.size };
  } finally { await app.close(); }
}

await writeFile(process.argv[2] ?? "qualification.json", JSON.stringify(out, null, 2) + "\n");

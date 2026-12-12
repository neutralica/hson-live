import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import { hsonTransform } from "../../src/index.ts";
import { packTerm } from "../../src/api/livemap/closed/document-term.js";
import { normalize_document_root } from "../../src/api/livemap/livemap.document.ts";
import { HOSTED_MAX_SNAPSHOT_BYTES as cutCeiling } from "../../src/api/livemap/livemap.hosted-limits.internal.ts";
import { DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES as liveCeiling } from "../../src/api/locus/locus.aggregate.protocol.ts";
import { encode_downstream_message } from "../../src/api/locus/locus.semantic-codec.internal.ts";
import { advance, setup, withChrome } from "../hson-p14-m7/driver.mjs";
import { host } from "../hson-p14-m7/host.mjs";

const preliminaries = 19;
const blockBytes = 800 * 1024;
const authored = (spans = "") => '<html <head/> <body <main <button id="fixed" "fixed"/>' + spans + '/>/>/>';
const app = await host("ceiling", "canonical", undefined, {
  definitions: { page: { access: "shared", document: authored() } },
});
const evidence = {};

async function awaitRevision(c, revision) {
  const until = Date.now() + 45_000;
  while (Date.now() < until) {
    const state = await c.evaluate("({phase:__p14.phase, revision:__p14.realizedRev, errors:__p14.errors})");
    if (state.phase === "ready" && state.revision === revision) return;
    assert(!["failed", "incompatible", "withdrawn"].includes(state.phase), JSON.stringify(state));
    await pause(40);
  }
  assert.fail("Browser did not realize revision " + revision);
}

try {
  const browser = await withChrome(async c => {
    await setup(c);
    await advance(c, app.url, "canonical");
    const origin = app.records.find(record => record.type === "recovery-plan");
    assert.equal(origin.profile, "compact");
    const doc = c.events.get("Network.responseReceived").find(record => record.type === "Document");
    const { body } = await c.command("Network.getResponseBody", { requestId: doc.requestId });
    const ignition = JSON.parse(Buffer.from(body.match(/data-p14-ignition="([^"]+)"/)[1], "base64url"));
    const template = JSON.parse(ignition.cut);
    const revision = origin.revision + preliminaries + 1;
    template[2] = revision;
    template[4] = packTerm(normalize_document_root(
      hsonTransform.fromHson(authored('<span "x"/>'.repeat(preliminaries + 1))).toNode()));
    const mock = { type: "closed-cut", id: origin.id, cut: JSON.stringify(template),
      grant: { ...ignition.grant, revision } };
    const framing = Buffer.byteLength(encode_downstream_message(mock, cutCeiling)) - (preliminaries + 1);
    // The compact term and its outer record each quote the backslash leaf.
    // The exact codec quotes it once more before those same two wire layers.
    const slashes = Math.floor((cutCeiling - framing) / 4);
    const padding = cutCeiling - framing - slashes * 4;
    const lastBytes = slashes - preliminaries * blockBytes;
    assert(lastBytes * 4 > liveCeiling);
    assert(slashes * 8 > cutCeiling);
    const stage = async (index, size, suffix = "") => {
      const source = '<span ' + JSON.stringify(String.fromCharCode(92).repeat(size) + suffix) + '/>';
      const node = hsonTransform.fromHson(source).toNode().$_content[0];
      await app.locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().insert(index + 1, node));
    };
    for (let i = 0; i < preliminaries; i++) {
      await stage(i, blockBytes);
      await awaitRevision(c, origin.revision + i + 1);
      console.log("Ingested", i + 1, "of", preliminaries, "live blocks");
    }
    const cutsBefore = app.publications.filter(entry => entry.name === "direct authorized cut").length;
    await stage(preliminaries, lastBytes, "x".repeat(padding));
    await awaitRevision(c, revision);
    const cut = app.records.find(record => record.type === "closed-cut");
    assert.equal(cut?.bytes, cutCeiling);
    assert(app.records.some(record => record.code === "LOCUS_SYNC_PROFILE_REQUIRED"));
    const plans = app.records.filter(record => record.type === "recovery-plan");
    assert.deepEqual(plans.map(record => record.profile), ["compact", "compact"]);
    assert.equal(plans[1].outcome, "reconcile");
    assert.equal(plans[1].id, cut.id);
    assert.equal(app.publications.filter(entry => entry.name === "direct authorized cut").length - cutsBefore, 2);
    assert.equal(app.locus.session.debug().reattachmentCount, 0);
    const native = await c.evaluate('(()=>{const peers=[...document.querySelectorAll("main>span")];return ' +
      '{count:peers.length,size:peers.at(-1).textContent.length,exactRootCharge:__p14.metrics.exactRootBytes,' +
      'connected:peers.every(peer=>peer.isConnected)};})()');
    assert.equal(native.count, preliminaries + 1);
    assert.equal(native.size, lastBytes + padding);
    assert(native.connected && native.exactRootCharge < cutCeiling);
    await app.locus.stage(writer => writer.doc.must("page").at([1, 0, 0]).asElement().attrs.set("title", "continued"));
    await awaitRevision(c, revision + 1);
    assert.equal(await c.evaluate('document.querySelector("#fixed").title'), "continued");
    assert.equal(app.records.filter(record => record.type === "recovery-plan").length, 2);
    assert.equal(c.events.get("Network.responseReceived").filter(record => record.type === "Script").length, 1);
    Object.assign(evidence, { liveCeiling, cutCeiling, acceptedCutBytes: cut.bytes, exactCutLowerBound: slashes * 8,
      qualifyingLiveRecords: app.records.filter(record => record.type === "closed-update").map(record => record.bytes),
      native, retainedSession: true, subsequentLiveEdit: true, compatibilityDownloads: 0, plans });
  });
  evidence.browser = browser.version;
} finally {
  await app.close();
}
await writeFile(process.argv[2], JSON.stringify(evidence, null, 2) + "\n");

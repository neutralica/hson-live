import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonTransform } from "hson-live/transform";
import { decode_ignition } from "../dist/api/continuation/hosted-ignition.js";
import { decode_hosted_root } from "../dist/api/livemap/livemap.hosted.js";
import { decode_document_scoped_operation } from "../dist/api/livemap/livemap.document.scoped-effects.js";
import { decode_livemap_replay_payload, materialize_livemap_projected_op } from "../dist/api/livemap/livemap.transport.js";
import { firstCount, runOrdinaryAccessFixture } from "./fixtures/livehost-ordinary-access.mjs";

const privateMaterial = /PRIVATE_|90976317|counterParts|tally|privateAudit|deckData|deckState|components\/|activeSlide|hson:query|READ_BLOCK|DENIED_SLIDE|INVALID_SLIDE/;
const assertPrivate = value => assert.doesNotMatch(JSON.stringify(value), privateMaterial);

function assertCut(snapshot, name, events, publicValue) {
  assert.deepEqual(snapshot.libraries.map(({ name }) => name), name === undefined ? [] : [name]);
  assert.deepEqual(snapshot.writableDocuments, []);
  const root = snapshot.libraries[0]?.root;
  const decoded = root && decode_hosted_root(root);
  const system = snapshot.system?.interactions;
  const descriptorState = system && decode_hosted_root(system);
  const descriptors = descriptorState
    ? JSON.parse(hsonTransform.fromNode(descriptorState.$_content[0]).toJson().serialize()).descriptors : [];
  assert.deepEqual(descriptors.map(event => event.key), events);
  for (const event of descriptors) {
    assert.equal(event.kind, "locus");
    assert.equal(Object.hasOwn(event, "payload"), false);
    assert.deepEqual(event.eventArgs, [["@apply", []]]);
  }
  if (publicValue !== undefined) assert.ok(JSON.stringify(decoded).includes(String(publicValue)));
  assertPrivate([snapshot, decoded, descriptorState]);
}

function assertSuccessor(frame, document, ...values) {
  const fields = frame.commit.commit.operations;
  assert.deepEqual([...new Set(fields.map(operation => operation.library))], [document]);
  const decoded = fields.map(op => op.effect === undefined
    ? decode_livemap_replay_payload(op.payload).map(materialize_livemap_projected_op)
    : decode_document_scoped_operation(op.effect.graph));
  const serialized = JSON.stringify(decoded);
  for (const value of values) assert.ok(serialized.includes(String(value)), serialized);
  assertPrivate([frame, decoded]);
}

function requests(url) {
  function request(path, principal, body, capability) {
    const headers = { "x-witness-role": principal };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (capability !== undefined) headers["x-hson-attachment"] = capability;
    return fetch(url + path, { headers, signal: AbortSignal.timeout(10_000),
      ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }) });
  }
  async function page(path, principal) {
    const response = await request(path, principal);
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assertPrivate(html);
    const cut = decode_ignition(html.match(/data-hson-ignition="([^"]+)"/)?.[1]);
    assert.deepEqual(cut.now.local, []);
    return { ...cut, principal };
  }
  async function attach(cut) {
    const response = await request(cut.endpoint, cut.principal, { type: "session-attach", id: "attach", credential: cut.credential });
    const capability = response.headers.get("x-hson-attachment");
    assert.ok(capability);
    assert.equal((await response.json()).type, "session-attached");
    return {
      request: (body) => request(cut.endpoint, cut.principal, body, capability),
      async feed(id) {
        const response = await request(cut.endpoint + "/sync", cut.principal,
          { type: "recover", id, logicalMapId: cut.now.libs.authority.logicalMapId }, capability);
        assert.equal(response.status, 200);
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        return {
          async until(type) {
            const frames = [];
            for (;;) {
              const newline = buffer.indexOf("\n");
              if (newline === -1) {
                const next = await reader.read();
                assert.equal(next.done, false, JSON.stringify(frames));
                buffer += next.value;
                continue;
              }
              const frame = JSON.parse(buffer.slice(0, newline));
              buffer = buffer.slice(newline + 1);
              frames.push(frame);
              if (frame.type === type) return frames;
              assert.notEqual(frame.type, "error", JSON.stringify(frame));
            }
          },
          close: () => reader.cancel(),
        };
      },
    };
  }
  return { request, page, attach };
}

async function initial(feed) {
  const frames = await feed.until("recovery-caught-up");
  const transfer = frames.find(frame => frame.type === "recovery-snapshot");
  assert.ok(transfer, JSON.stringify(frames.map(frame => frame.type)));
  assert.deepEqual(transfer.local, []);
  return transfer.snapshot;
}

async function action(client, name, id, code) {
  const outcome = await (await client.request({ type: "action", id, name })).json();
  if (code === undefined) assert.equal(outcome.type, "ack", JSON.stringify(outcome));
  else assert.equal(outcome.error?.code, code, JSON.stringify(outcome));
}

await test("ordinary recipient decisions fence selected Documents, Events and named Actions on the actual wire", async () => {
  const leases = new Set();
  const fixture = await runOrdinaryAccessFixture({ sessions: { schedule(_delay, expire) {
    leases.add(expire);
    return () => leases.delete(expire);
  } } });
  const { locus, diagnostics, executions } = fixture;
  const { request, page, attach } = requests(fixture.url);
  const feeds = [];
  const open = async (client, id) => { const feed = await client.feed(id); feeds.push(feed); return feed; };
  try {
    assert.equal((await request("/counter", "outsider")).status, 403);
    assert.equal((await request("/private", "writer")).status, 403);
    assert.equal((await request("/broken", "writer")).status, 500);
    assert.equal(locus.session.debug().activeSessionCount, 0);
    const abandoned = await page("/counter", "writer");
    assert.equal(leases.size, 1);
    [...leases][0]();
    assert.equal(locus.session.debug().activeSessionCount, 0);
    const gone = await request(abandoned.endpoint, abandoned.principal,
      { type: "session-attach", id: "gone", credential: abandoned.credential });
    assert.equal(gone.headers.get("x-hson-attachment"), null);
    assert.equal((await gone.json()).code, "LOCUS_SESSION_ALREADY_GONE");

    const writerCut = await page("/counter", "writer");
    assertCut(writerCut.now.libs, "counter", ["INCREMENT"], firstCount);
    const observerCut = await page("/quiet", "observer");
    assertCut(observerCut.now.libs, "counter", [], firstCount);
    assert.deepEqual(diagnostics, []);
    const omittedCut = await page("/omitted", "omitted");
    assertCut(omittedCut.now.libs, "counter", [], firstCount);
    assert.deepEqual(diagnostics.map(({ code, route }) => [code, route]), [["LIVEHOST_EVENT_DISCLOSURE_OMITTED", "GET /omitted"]]);
    assertPrivate(diagnostics);
    const disclosureOnly = await page("/counter", "disclosure-only");
    assertCut(disclosureOnly.now.libs, "counter", ["INCREMENT"], firstCount);
    await action(await attach(disclosureOnly), "INCREMENT", "disclosure-only", "LOCUS_ACTION_FORBIDDEN");
    const writer = await attach(writerCut), observer = await attach(observerCut);
    await action(observer, "INCREMENT", "read-only", "LOCUS_ACTION_FORBIDDEN");
    await action(writer, "UNAPPROVED", "unlisted", "LOCUS_ACTION_FORBIDDEN");
    assert.deepEqual(executions, []);
    const writeFeed = await open(writer, "writer-initial");
    const readFeed = await open(observer, "observer-initial");
    assertCut(await initial(writeFeed), "counter", ["INCREMENT"], firstCount);
    assertCut(await initial(readFeed), "counter", [], firstCount);

    await action(writer, "INCREMENT", "writer-1");
    for (const feed of [writeFeed, readFeed]) {
      assertSuccessor((await feed.until("commit")).at(-1), "counter", firstCount + 1);
    }
    await locus.doc.counter.listen.event("<hson:event on:click str:argument_secret=\"PRIVATE_LIVE_OPERAND\" {host:INCREMENT(<'secret' ^{argument_secret}>)}>");
    for (const feed of [writeFeed, readFeed]) {
      const frames = await feed.until("progress");
      assert.deepEqual(frames.map(frame => frame.type), ["progress"]);
      assertPrivate(frames);
    }
    await locus.doc.counter.listen.event("<hson:event on:key:down {host:INCREMENT()}>");
    const added = (await writeFeed.until("commit")).at(-1).commit.commit.operations;
    assert.equal(added.length, 1);
    const [replacement] = decode_livemap_replay_payload(added[0].payload).map(materialize_livemap_projected_op);
    assert.deepEqual(replacement.prev.descriptors.map(event => event.listener.event), ["click"]);
    assert.deepEqual(replacement.next.descriptors.map(event => event.listener.event), ["click", "keydown"]);
    assertPrivate(replacement);
    assertPrivate(await readFeed.until("progress"));
    await locus.stage(stage => stage.data.privateAudit.at([]).set("PRIVATE_PROGRESS_SUCCESSOR"));
    const frames = await readFeed.until("progress");
    assert.deepEqual(Object.keys(frames.at(-1).progress).sort(), ["incarnationId", "logicalMapId", "prevRev", "registryDigest", "rev"]);
    assertPrivate(frames);

    const entered = Promise.withResolvers(), resume = Promise.withResolvers();
    fixture.onCounterDecision(async principal => {
      if (principal === "writer") {
        entered.resolve();
        await resume.promise;
      }
    });
    const narrowed = await open(writer, "narrowed");
    try {
      assert.deepEqual((await narrowed.until("ready")).map(frame => frame.type), ["ready"]);
      await entered.promise;
      fixture.recipients.set("writer", { read: true, discloseEvents: false });
    } finally {
      fixture.onCounterDecision(undefined);
      resume.resolve();
    }
    assertCut(await initial(narrowed), "counter", [], firstCount + 1);
    await action(writer, "INCREMENT", "after-narrowing", "LOCUS_ACTION_FORBIDDEN");
    fixture.recipients.set("writer", { read: false, discloseEvents: true, execute: ["INCREMENT"] });
    const withdrawn = await open(writer, "withdrawn");
    assertCut(await initial(withdrawn), undefined, []);
    await action(writer, "INCREMENT", "after-withdrawal", "LOCUS_ACTION_FORBIDDEN");
    await locus.stage(stage => stage.data.tally.at(["displayed"]).set(firstCount + 2));
    assertSuccessor((await readFeed.until("commit")).at(-1), "counter", firstCount + 2);

    const presenterCut = await page("/deck", "presenter"), audienceCut = await page("/deck", "audience");
    assertCut(presenterCut.now.libs, "page", ["NEXT_SLIDE"], "view == state");
    assertCut(audienceCut.now.libs, "page", [], "view == state");
    const presenter = await attach(presenterCut), audience = await attach(audienceCut);
    const presenterFeed = await open(presenter, "presenter-initial"), audienceFeed = await open(audience, "audience-initial");
    assertCut(await initial(presenterFeed), "page", ["NEXT_SLIDE"], "view == state");
    assertCut(await initial(audienceFeed), "page", [], "view == state");
    await action(audience, "NEXT_SLIDE", "view-only", "LOCUS_ACTION_FORBIDDEN");
    await action(presenter, "NEXT_SLIDE", "presenter-next");
    for (const feed of [presenterFeed, audienceFeed]) {
      assertSuccessor((await feed.until("commit")).at(-1), "page", "Hson");
    }
    assertCut(await initial(await open(audience, "audience-recovery")), "page", [], "Hson");
    assert.deepEqual(executions, ["INCREMENT", "NEXT_SLIDE"]);
  } finally {
    await Promise.all(feeds.map(feed => feed.close()));
    await fixture.dispose();
  }
});

await test("the configured Locus projection authorizer can narrow an ordinary grant and still serves explicit clients", async () => {
  let locusAllowsWriter = true;
  const fixture = await runOrdinaryAccessFixture({
    authorizeProjection({ requested, connection }) {
      if (connection?.principalId === "outsider" || connection?.principalId === "writer" && !locusAllowsWriter) {
        return { libraries: [] };
      }
      return { libraries: ["counter", "tally"], writableDocuments: ["counter"],
        systemFeatures: connection?.principalId === "explicit" ? requested.systemFeatures : [] };
    },
  });
  const { request, page, attach } = requests(fixture.url);
  try {
    fixture.recipients.set("outsider", { read: true, discloseEvents: true, execute: ["INCREMENT"] });
    assert.equal((await request("/counter", "outsider")).status, 403);
    const ordinary = await page("/counter", "writer");
    assertCut(ordinary.now.libs, "counter", [], firstCount);
    assert.equal(fixture.diagnostics[0]?.code, "LIVEHOST_EVENT_DISCLOSURE_OMITTED");
    const writer = await attach(ordinary);
    await action(writer, "INCREMENT", "execution-without-disclosure");
    locusAllowsWriter = false;
    await action(writer, "INCREMENT", "advanced-read-withheld-before-recovery", "LOCUS_ACTION_FORBIDDEN");
    assert.deepEqual(fixture.executions, ["INCREMENT"]);
    const explicit = await fixture.locus.session.create({ libraries: ["counter"], systemFeatures: ["interactions"] },
      { connection: { principalId: "explicit" } });
    const snapshot = explicit.now().libs;
    assert.deepEqual(snapshot.writableDocuments, ["counter"]);
    assert.match(JSON.stringify(decode_hosted_root(snapshot.system.interactions)), /PRIVATE_DESCRIPTOR_VALUE/);
  } finally { await fixture.dispose(); }
});

for (const [label, gatedCall, discloseEvents] of [["admission", 1, false], ["queue head", 2, true]]) {
  await test(`completed ordinary recovery fences pending Action authorization at ${label}`, async () => {
    const entered = Promise.withResolvers(), resume = Promise.withResolvers();
    let calls = 0;
    const fixture = await runOrdinaryAccessFixture({ async authorizeIncrement() {
      calls++;
      if (calls === gatedCall) {
        entered.resolve();
        await resume.promise;
      }
      return true;
    } });
    const { page, attach } = requests(fixture.url);
    const feeds = [];
    let pending;
    try {
      const writer = await attach(await page("/counter", "writer"));
      const first = await writer.feed("ready-before-action");
      feeds.push(first);
      const previous = await initial(first);
      assertCut(previous, "counter", ["INCREMENT"], firstCount);

      pending = writer.request({ type: "action", id: "attempt", name: "INCREMENT",
        clientId: "writer", requestId: "pending-authorization" });
      await Promise.race([entered.promise, pending.then(() => assert.fail("Action settled before its authorization paused"))]);
      fixture.recipients.set("writer", { read: true, discloseEvents });
      const replaced = await writer.feed("recovery-during-authorization");
      feeds.push(replaced);
      const current = await initial(replaced);
      assertCut(current, "counter", discloseEvents ? ["INCREMENT"] : [], firstCount);
      if (discloseEvents) assert.equal(current.projectionDigest, previous.projectionDigest);

      resume.resolve();
      const outcome = await (await pending).json();
      assert.equal(outcome.error?.code, "LOCUS_ACTION_FORBIDDEN", JSON.stringify(outcome));
      assert.equal(outcome.delivery, gatedCall === 1 ? "rejected" : "executed");
      assert.equal(calls, gatedCall);
      assert.deepEqual(fixture.executions, []);
      assert.equal(fixture.locus.rev, 0);
    } finally {
      resume.resolve();
      await Promise.allSettled([pending, ...feeds.map(feed => feed.close())]);
      await fixture.dispose();
    }
  });
}

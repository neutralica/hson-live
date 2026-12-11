import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { decode_ignition } from "../dist/api/continuation/hosted-ignition.js";
import { deliver_livehost_document, ordinary_delivery_custody } from "../dist/api/livehost/livehost.document-delivery.js";
import { select_delivery_document } from "../dist/internal/delivery-document.js";
import { ordinary_hosted_locus } from "../dist/internal/ordinary-hosted-locus.js";
import { encode_locus_client_message } from "../dist/api/locus/locus.protocol.js";
import { attach_locus_semantic_transport_internal } from "../dist/api/locus/locus.transport.internal.js";
import { encode_downstream_message } from "../dist/api/locus/locus.semantic-codec.internal.js";
import { decode_hosted_root } from "../dist/api/livemap/livemap.hosted.js";
import { ordered_projected_value_at } from "../dist/core/ordered-projected-value-mutation.js";
import { validate_interaction_state_internal } from "../dist/api/interactions/interactions.projection.js";
import { deck } from "./fixtures/hson-queries-deck.mts";
import { retirementFixture, active, peerActive } from "./fixtures/locus-retirement.mjs";

function events({ aggregate }, name) {
  return validate_interaction_state_internal(aggregate.systemRoot(aggregate.interactionSystem()))
    .filter(value => ordered_projected_value_at(value, ["subject", "library"]) === name);
}

function until(probe) {
  return (async () => {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (probe()) return;
      await delay(10);
    }
    assert.fail("Timed out waiting for the qualified state.");
  })();
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function client(url) {
  const send = (path, body, token) => fetch(url + path, {
    signal: AbortSignal.timeout(7_000),
    ...(body === undefined ? {} : {
      method: "POST",
      body: encode_locus_client_message(body),
      headers: { "content-type": "application/json", ...(token === undefined ? {} : { "x-hson-attachment": token }) },
    }),
  });
  return {
    async visit(name) {
      const response = await send("/" + name);
      assert.equal(response.status, 200);
      const html = await response.text();
      const ignition = decode_ignition(html.match(/data-hson-ignition="([^"]+)"/)?.[1]);
      const { endpoint, credential } = ignition;
      return {
        ignition,
        async attach() {
          const attached = await send(endpoint, { type: "session-attach", id: "attach", credential });
          const reply = await attached.json();
          const token = attached.headers.get("x-hson-attachment");
          const raw = message => send(endpoint, message, token);
          return { ...reply, raw, async open() {
            const sync = await send(endpoint + "/sync",
              { type: "recover", id: "recover", logicalMapId: reply.logicalMapId }, token);
            assert.equal(sync.status, 200);
            const reader = sync.body.pipeThrough(new TextDecoderStream()).getReader();
            let buffer = "";
            return {
              async next() {
                for (;;) {
                  const index = buffer.indexOf("\n");
                  if (index !== -1) {
                    const frame = JSON.parse(buffer.slice(0, index));
                    buffer = buffer.slice(index + 1);
                    return frame;
                  }
                  const result = await reader.read();
                  if (result.done) return undefined;
                  buffer += result.value;
                }
              },
              close: () => reader.cancel(),
            };
          } };
        },
      };
    },
  };
}

const action = id => ({ type: "action", name: "NEXT_SLIDE", id, requestId: id, clientId: "retirement" });
const names = snapshot => snapshot.libraries.map(library => library.name);
const assertDisclosure = value => assert.doesNotMatch(JSON.stringify(value), /PRIVATE_|deckState|peerState|presentation\/activeSlide|peerSlides\/activeSlide/);

await test("governed canonical retirement selects exact lifetimes and validates a mixed survivor edit", async () => {
  const f = retirementFixture();
  const { locus, map, aggregate, port, select, binding, query } = f;
  const page = locus.doc.must("page");
  const navigation = page.q("navigation");
  const peer = binding("peer"), source = binding("deckData"), parts = binding("components");
  const old = select(["page", "deckState"], [active]);
  const original = map.capture();
  const detached = locus.queries.read(active);
  const originalCss = aggregate.stylesheet(old.libraries[0].identity);
  const peerCss = aggregate.stylesheet(peer.identity);
  const peerEvents = events(f, "peer");
  try {
    assert.ok(originalCss.entries.length > 0);
    assert.ok(events(f, "page").length > 0);
    assert.throws(() => aggregate.prepareRetirement(old), /exclusive Locus authority/);
    const blocker = port.retain(old.queries[0]);
    await assert.rejects(port.retire(old), /retained material/);
    blocker();
    blocker();
    await assert.rejects(port.retire(select(["deckData"])), /required source or path/);
    await assert.rejects(port.retire(select([], [active])), /unknown maintained reference root/i);
    await assert.rejects(port.retire({ libraries: [{ ...old.libraries[0] }], queries: [] }), /current Library binding/);
    await assert.rejects(port.retire({ libraries: [], queries: [{ name: active, lifetime: {} }] }), /stale lifetime/);
    await assert.rejects(port.retire(old, stage => {
      stage.data.must("peerState").at(["currentSlide"]).set(1);
      stage.data.must("deckState").at(["currentSlide"]).set(1);
    }), /targets a selected Library/);
    assert.equal(locus.rev, 0);
    assert.deepEqual(map.capture(), original);
    assert.equal(binding("page"), old.libraries[0]);
    assert.equal(navigation.active, true);

    const first = await port.retire(select(["page"]));
    assert.deepEqual(first.retirement.libraries, [old.libraries[0]]);
    assert.equal(first.rev, 1);
    assert.equal(locus.doc("page"), undefined);
    assert.equal(navigation.active, false);
    assert.throws(() => page.hson(), /no longer|authority|retired/i);
    assert.equal(query(active).lifetime, old.queries[0].lifetime);
    assert.equal(locus.data.must("deckState").snap(["currentSlide"]), 0);
    assert.throws(() => aggregate.stylesheet(old.libraries[0].identity), /another map authority/);
    assert.deepEqual(events(f, "page"), []);
    assert.equal(aggregate.stylesheet(peer.identity), peerCss);
    assert.deepEqual(events(f, "peer"), peerEvents);
    assert.equal(binding("deckData"), source);
    assert.equal(binding("components"), parts);

    const privateOnly = await port.retire(select([], [active]));
    assert.equal(privateOnly.changed, false);
    assert.equal(privateOnly.rev, 1);
    assert.equal(locus.queries.read(active), undefined);
    assert.equal(detached.materialize().id, "title");
    await port.retire(select(["deckState"]));
    await locus.admit({ deckState: deck.deckState, presentation: deck.presentation, page: deck.page });
    assert.notEqual(binding("page"), old.libraries[0]);
    assert.notEqual(query(active).lifetime, old.queries[0].lifetime);
    await assert.rejects(port.retire(old), /current Library binding/);
    assert.throws(() => map.restore(original), /managed|authority/i);
    const successor = locus.doc.must("page");
    assert.notEqual(successor, page);
    const region = successor.q("current");
    const mixed = await port.retire(select(["deckState"], [active]), stage => {
      stage.doc.must("page").at(region.path()).delete();
      stage.data.must("peerState").at(["currentSlide"]).set(2);
    });
    assert.equal(mixed.rev, 4);
    assert.equal(region.active, false);
    assert.equal(successor.q("navigation").active, true);
    assert.equal(binding("peer"), peer);
    assert.match(locus.doc.must("peer").hson(), /H\.S\.O\.N/);
    assert.equal(locus.queries.read(peerActive).materialize().id, "hson");
  } finally { await f.dispose(); }
});

await test("official wire encoding gives an explicit recipient only its surviving authorized current cut", async () => {
  const f = retirementFixture();
  const { locus, port, select } = f;
  const transports = [];
  async function attach(libraries) {
    const transport = attach_locus_semantic_transport_internal(locus, { notice() {} });
    transports.push(transport);
    const response = await transport.operations.submit({ type: "session-create", id: "session", projection: {
      libraries, systemFeatures: ["interactions"],
    } });
    assert.equal(response.type, "session-created");
    return { transport, session: locus.session.get(response.sessionId) };
  }
  function feed(transport, id, refuse = false) {
    const frames = [], endings = [];
    transport.synchronization.open({ type: "recover", id, logicalMapId: locus.logicalMapId }, output => {
      const frame = JSON.parse(encode_downstream_message(output, 8_000_000));
      frames.push(frame);
      if (refuse && (frame.type === "progress" || frame.type === "commit")) throw Error("Witness egress rejected.");
    }, cause => endings.push(cause));
    return { frames, endings };
  }
  try {
    const both = await attach(["page", "peer", "localDraft"]);
    const survivor = await attach(["peer"]);
    const failed = await attach(["peer"]);
    const previouslyNarrowed = await locus.session.create({ libraries: ["page", "peer"] });
    await previouslyNarrowed.update({ libraries: ["peer"] });
    const first = feed(both.transport, "first");
    const peer = feed(survivor.transport, "survivor");
    const bad = feed(failed.transport, "fails");
    await until(() => [first, peer, bad].every(({ frames }) => frames.some(frame => frame.type === "recovery-caught-up")));
    assert.deepEqual(names(first.frames.find(frame => frame.type === "recovery-snapshot").snapshot), ["page", "peer"]);
    assertDisclosure(first.frames);
    const failing = feed(failed.transport, "refusal", true);
    await until(() => failing.frames.some(frame => frame.type === "recovery-caught-up"));

    const commit = await port.retire(select(["page", "deckState"], [active]), stage =>
      stage.data.must("peerState").at(["currentSlide"]).set(1));
    assert.equal(commit.rev, 1);
    assert.equal(first.endings[0]?.code, "LOCUS_SYNC_GRANT_CHANGED");
    assert.equal(failing.endings.length, 1);
    assert.equal(locus.doc("page"), undefined);
    assert.equal(peer.endings.length, 0);
    assert.ok(peer.frames.some(frame => frame.type === "commit" && frame.commit.commit.rev === 1));
    assertDisclosure(peer.frames);

    // Re-admit the name before the existing explicit connection reopens. Its old grant cannot follow.
    await locus.admit({ deckState: deck.deckState, presentation: deck.presentation, page: deck.page });
    const second = feed(both.transport, "reopen");
    await until(() => second.frames.some(frame => frame.type === "recovery-caught-up"));
    const recovered = second.frames.find(frame => frame.type === "recovery-snapshot");
    assert.deepEqual(names(recovered.snapshot), ["peer"]);
    assert.deepEqual(recovered.local.map(entry => entry.name), ["localDraft"]);
    assert.match(JSON.stringify(decode_hosted_root(recovered.snapshot.libraries[0].root)), /Hson/);
    assertDisclosure(second.frames);
    const decoded = decode_hosted_root(recovered.snapshot.system.interactions);
    const eventLibraries = validate_interaction_state_internal(decoded)
      .map(descriptor => ordered_projected_value_at(descriptor, ["subject", "library"]));
    assert.ok(eventLibraries.length > 0);
    assert.deepEqual([...new Set(eventLibraries)], ["peer"]);
    await assert.rejects(both.session.update({ libraries: ["page", "peer", "localDraft"] }), /unavailable/i);
    await assert.rejects(previouslyNarrowed.update({ libraries: ["page", "peer"] }), /unavailable/i);
    assert.deepEqual(names(previouslyNarrowed.now().libs), ["peer"]);
    assert.ok(peer.frames.some(frame => frame.type === "progress" && frame.progress.rev === 2));
  } finally {
    for (const transport of transports) transport.close();
    await f.dispose();
  }
});

await test("ordinary delivery withdraws only the retired selection and fences pending first delivery and old credentials", async () => {
  const f = retirementFixture();
  const server = await f.listen();
  const { port, select, locus } = f;
  let leftFeed, peerFeed;
  try {
    const { visit } = client(server.url);
    const left = await visit("page"), right = await visit("peer"), unclaimed = await visit("page");
    for (const [visit, name] of [[left, "page"], [right, "peer"]]) {
      assert.deepEqual(names(visit.ignition.now.libs), [name]);
      assertDisclosure(visit.ignition.now.libs);
    }
    const joined = await left.attach(), survivor = await right.attach();
    assert.equal(joined.type, "session-attached");
    assert.equal(survivor.type, "session-attached");
    leftFeed = await joined.open();
    peerFeed = await survivor.open();
    for (const [feed, name] of [[leftFeed, "page"], [peerFeed, "peer"]]) {
      const frames = [];
      while (frames.at(-1)?.type !== "recovery-caught-up") frames.push(await feed.next());
      const cut = frames.find(frame => frame.type === "recovery-snapshot");
      assert.deepEqual(names(cut.snapshot), [name]);
      assertDisclosure(frames);
    }
    await port.retire(select(["page", "deckState"], [active]));
    assert.equal((await leftFeed.next()).type, "session-ended");
    assert.equal((await peerFeed.next()).type, "progress");
    assert.equal((await left.attach()).code, "LOCUS_SESSION_ALREADY_GONE");
    assert.equal((await unclaimed.attach()).code, "LOCUS_SESSION_ALREADY_GONE");
    assert.equal(locus.session.debug().sessions.length, 1);
    assert.equal((await (await survivor.raw(action("peer-action"))).json()).type, "ack");
    const next = await peerFeed.next();
    assert.equal(next.type, "commit");
    assertDisclosure(next);
    assert.match(locus.doc.must("peer").hson(), /Hson/);

    await locus.admit({ deckState: deck.deckState, presentation: deck.presentation, page: deck.page });
    assert.equal((await left.attach()).code, "LOCUS_SESSION_ALREADY_GONE");
    const fresh = await visit("page");
    assert.notEqual(fresh.ignition.credential, left.ignition.credential);
    assert.equal((await fresh.attach()).type, "session-attached");
    assert.deepEqual(f.runs, ["peer"]);
  } finally {
    await leftFeed?.close();
    await peerFeed?.close();
    await server.dispose();
    await f.dispose();
  }
});

await test("pending authorization loses its obsolete binding while admitted work keeps its exact hold through receipts", async () => {
  const inPolicy = deferred(), permitPolicy = deferred(), executing = deferred(), finish = deferred();
  let suspendPolicy = false, suspendHandler = false;
  const f = retirementFixture({
    authorizeAction(name) {
      if (name !== "page" || !suspendPolicy) return true;
      inPolicy.resolve();
      return permitPolicy.promise.then(() => true);
    },
    beforeAction(name) {
      if (name !== "page" || !suspendHandler) return;
      executing.resolve();
      return finish.promise;
    },
  });
  const server = await f.listen();
  try {
    const { visit } = client(server.url);
    const page = await (await visit("page")).attach();
    suspendHandler = true;
    const one = page.raw(action("executing"));
    await executing.promise;
    const retirement = assert.rejects(f.port.retire(f.select(["page"])), /admitted work/);
    const two = page.raw(action("queued"));
    await until(() => f.locus.actionRequests.debug().pendingRequestCount === 2);
    const peer = f.port.retire(f.select(["peer"]));
    finish.resolve();
    await retirement;
    assert.equal((await (await one).json()).type, "ack");
    assert.equal((await (await two).json()).type, "ack");
    assert.deepEqual(f.runs, ["page", "page"]);
    assert.equal((await peer).retirement.libraries[0].name, "peer");
    assert.equal(f.locus.actionRequests.debug().retainedTerminalCount, 2);

    suspendPolicy = true;
    const pending = page.raw(action("in-policy"));
    await inPolicy.promise;
    await f.port.retire(f.select(["page", "deckState"], [active]));
    permitPolicy.resolve();
    const refused = await pending;
    assert.notEqual(refused.status === 200 ? (await refused.json()).type : undefined, "ack");
    assert.deepEqual(f.runs, ["page", "page"]);
    assert.equal(f.locus.actionRequests.debug().retainedTerminalCount, 2);
  } finally {
    permitPolicy.resolve();
    finish.resolve();
    await server.dispose();
    await f.dispose();
  }
});

await test("LiveHost's pending first egress loses only the retired ordinary claim", async () => {
  const f = retirementFixture();
  let released = 0;
  const context = { applicationName: f.app.name, correlationId: "pending-first-egress",
    principal: { id: "retirement-writer", anonymous: false, value: () => undefined } };
  const owner = {
    applicationIdentity: {},
    signal: new AbortController().signal,
    prepare: () => ({
      endpoint: "/session",
      module: "/bootstrap",
      deliveryScope: {},
      register(_session, onTermination) { onTermination(() => released++); },
    }),
  };
  let left, right;
  try {
    const request = new Request("https://retirement-witness.test/page");
    const deliver = name => deliver_livehost_document(select_delivery_document(f.locus.doc.must(name)), request, context, owner);
    left = ordinary_delivery_custody(await deliver("page"));
    right = ordinary_delivery_custody(await deliver("peer"));
    assert.ok(left);
    assert.ok(right);
    left.assertCurrent();
    right.assertCurrent();
    await f.port.retire(f.select(["page"]));
    assert.throws(() => left.assertCurrent(), /Unknown LiveMap Library|authority|unavailable|retired/i);
    right.assertCurrent();
    assert.equal(released, 1);
    assert.equal(f.locus.session.debug().sessions.length, 1);
  } finally {
    left?.release();
    right?.release();
    await f.dispose();
  }
});

await test("termination callbacks observe all retiring ordinary Sessions already fenced", async () => {
  const f = retirementFixture();
  const scope = {};
  const transports = [];
  const attach = () => {
    const transport = attach_locus_semantic_transport_internal(f.locus, { notice() {}, deliveryScope: scope });
    transports.push(transport);
    return transport;
  };
  try {
    const input = { selected: select_delivery_document(f.locus.doc.must("page")), requested: { libraries: ["page"] },
      deliveryScope: scope, applicationIdentity: {}, signal: new AbortController().signal };
    const port = ordinary_hosted_locus(f.locus);
    const first = await port.create(input);
    const second = await port.create(input);
    const firstConnection = attach(), secondCredential = second.session.credential;
    assert.equal((await firstConnection.operations.submit({
      type: "session-attach", id: "first", credential: first.session.credential,
    })).type, "session-attached");

    let racing;
    first.onTermination(() => {
      racing = attach().operations.submit({ type: "session-attach", id: "racing", credential: secondCredential });
    });
    await f.port.retire(f.select(["page"]));
    assert.ok(racing);
    const reply = await racing;
    assert.equal(reply.type, "session-rejected");
    assert.equal(reply.code, "LOCUS_SESSION_ALREADY_GONE");
  } finally {
    for (const transport of transports) transport.close();
    await f.dispose();
  }
});

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  Hson, bind_locus_http, hsonLiveHost, hsonLiveMap, decode_ssr_bootstrap,
  encode_ssr_bootstrap,
} from "hson-live";

// Public QUAD handles intentionally hide generated identity. Read the built
// overlay only to compare runtime-local identities across the restart.
import { start_node_application_host } from "hson-live/livehost/node";
import { lookup_document_quad_internal as lookup } from "../../dist/api/livemap/livemap.document.quad.js";
import { internal_livemap_aggregate_authority as authority } from "../../dist/api/livemap/livemap.internal.js";
import { locus_map_internal as mapFor } from "../../dist/internal/governor-maps.js";

const identity = (locus, name) => lookup(mapFor(locus).doc.must("page"), name).quid;

const schema = Hson.schema`<hson:schema:data <object <'value' <number int min="0">>>>`;
const definitions = {
  left: { json: { value: 0 }, schema, access: "shared" },
  right: { json: { value: 0 }, schema, access: "shared" },
  privateState: { json: { password: "private-pilot-sentinel" }, access: "private" },
  page: { document: '<main <b @:moved "keep"/> <i @:displaced "retire"/>/>', access: "shared" },
};
const projection = { libraries: Object.keys(definitions) };
const policy = { logicalMapId: "m07-pilot", authorizeProjection: ({ requested }) => requested };
const connection = { principalId: "pilot-client" };
const value = (owner, library) => owner.data.must(library).snap(["value"]);
const values = owner => ["left", "right"].map(name => value(owner, name));
const parse = value => JSON.parse(JSON.stringify(value));

async function until(predicate, description) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return;
    await delay(20);
  }
  assert.fail(description);
}

async function restoreFromStdin() {
  const { cut, incarnation, oldQuid, session } = JSON.parse(readFileSync(0, "utf8"));
  const restored = hsonLiveMap.locus.create(definitions, { ...policy, restore: cut });
  try {
    assert.deepEqual(values(restored), [8, 4], "fresh process recovered both Data libraries");
    const page = restored.doc.must("page");
    const moved = page.q("moved");
    assert.equal(moved.active, true);
    assert.equal(moved.attrs.get("title"), "moved");
    assert.equal(page.at([1, 0, 1]).asElement().attrs.get("title"), "moved", "restored logical path");
    assert.notEqual(restored.incarnationId, incarnation);
    assert.notEqual(identity(restored, "moved"), oldQuid);
    const freshIssued = authority(mapFor(restored)).identityEpoch().issued();
    assert.equal(freshIssued.has(oldQuid), false);
    assert.equal(mapFor(restored).doc.must("page").document.byQuid(oldQuid), undefined);
    assert.equal(restored.session.get(session), undefined);
    assert.equal(restored.actionRequests.debug().retainedTerminalCount, 0);
    console.log("fresh-process-restore");
  } finally { restored.dispose(); }
}

async function checkState() {
  const locus = hsonLiveMap.locus.create(definitions, policy);
  let notifications = 0, calls = 0, blockedCalls = 0, lost = 0;
  const observer = locus.commits.observe(() => notifications++);
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const blockedHandler = () => { blockedCalls++; };
  const app = hsonLiveHost.create({ name: "pilot-authority", actions: {
    hold: { target: "locus", async handler() { entered.resolve(); await release.promise; } },
    blocked: { target: "locus", authorize: ({ connection }) => connection?.principalId === "pilot-client",
      handler: blockedHandler },
    increment: { target: "locus", authorize: ({ connection }) => connection?.principalId === "pilot-client",
      handler({ stage }) { calls++; stage.data.must("left").at(["value"]).set(value(locus, "left") + 5); } },
  } });
  app.bind(locus);
  const binding = bind_locus_http(locus, { endpoint: "/pilot" });
  for (const path of ["/pilot", "/pilot/sync"]) {
    app.POST(path, request => binding.handle(request, connection));
  }
  const host = await start_node_application_host({ applications: [app], host: "127.0.0.1", port: 0 });
  const endpoint = host.httpUrl + "/pilot";
  const transport = hsonLiveMap.echo.transport.http({ endpoint, async fetch(input, init) {
    const body = JSON.parse(init.body);
    const response = await fetch(input, init);
    if (body.type === "action" && body.name === "increment" && lost === 0) {
      const ack = await response.json();
      assert.equal(ack.type, "ack", JSON.stringify(ack));
      lost++;
      throw Error("deliberately lost successful Action acknowledgement");
    }
    return response;
  } });
  const queueTransport = hsonLiveMap.echo.transport.http({ endpoint });
  let echo, queued, hold;
  try {
    await locus.stage(writer => {
      writer.data.must("left").at(["value"]).set(3);
      writer.data.must("right").at(["value"]).set(4);
    });
    assert.deepEqual([values(locus), locus.rev, notifications], [[3, 4], 1, 1], "atomic cross-Library publication");
    await assert.rejects(locus.stage(writer => {
      writer.data.must("left").at(["value"]).set(5);
      writer.data.must("right").at(["value"]).set(-1);
    }), /schema|certif/i, "late invalid write after a staged valid write");
    assert.deepEqual([values(locus), locus.rev, notifications], [[3, 4], 1, 1], "late invalid write published nothing");

    const page = locus.doc.must("page"), moved = page.q("moved"), displaced = page.q("displaced");
    const identities = [identity(locus, "moved"), identity(locus, "displaced")];
    assert.ok(identities.every(id => typeof id === "string"));
    await page.at([1, 0]).asElement().move(0, 1);
    assert.equal(moved.active, true);
    assert.equal(identity(locus, "moved"), identities[0]);
    await moved.attrs.set("title", "moved");
    assert.equal(page.at([1, 0, 1]).asElement().attrs.get("title"), "moved", "retained handle points at moved child");
    await displaced.replace('<i "replacement"/>');
    assert.equal(displaced.active, false);
    assert.equal(mapFor(locus).doc.must("page").document.byQuid(identities[1]), undefined);
    assert.equal(page.at([1, 0, 1]).asElement().attrs.get("title"), "moved");

    const reader = await locus.session.create(projection, { connection });
    const now = reader.now();
    assert.deepEqual(now.libs.libraries.map(lib => lib.name).sort(), ["left", "page", "right"]);
    assert.doesNotMatch(JSON.stringify(now), /privateState|private-pilot-sentinel/);
    echo = await hsonLiveMap.echo.create({ now, credential: reader.credential, transport, clientId: "m07-stable-client" });
    assert.equal(echo.data("privateState"), undefined);
    const rev = locus.rev, commits = notifications;
    const pending = echo.action("increment");
    await assert.rejects(pending, { delivery: "uncertain" });
    assert.deepEqual([lost, calls, locus.rev, notifications], [1, 1, rev + 1, commits + 1]);
    const cached = await echo.retryAction(pending.request);
    assert.deepEqual([cached.type, cached.delivery, calls, locus.rev], ["ack", "cached", 1, rev + 1]);
    await until(() => echo.sync.status === "caught_up" && value(echo, "left") === 8, "eligible replica did not converge");

    const revocable = await locus.session.create(projection, { connection });
    queued = await hsonLiveMap.echo.create({ now: revocable.now(), credential: revocable.credential, transport: queueTransport });
    hold = app.actions.invokeOn(locus, "hold");
    await entered.promise;
    const attempted = queued.action("blocked");
    void attempted.catch(() => {});
    await until(() => locus.actionRequests.debug().pendingRequestCount === 1, "Action did not reach the held authority queue");
    assert.equal(revocable.revoke(), true);
    release.resolve();
    const outcome = await attempted.catch(error => ({ type: "error", error: error.message }));
    await hold;
    await locus.stage(() => {}); // The revoked Echo can settle before the queued turn drains.
    assert.ok(["error", "uncertain"].includes(outcome.type), JSON.stringify(outcome));
    // Exercise the independent execution check even when transport reports denial.
    if (process.env.HSON_PILOT_CONTROL === "revoked-execution") blockedHandler();
    assert.equal(blockedCalls, 0, "queued Action crossed the revoked execution boundary");
    assert.equal(locus.rev, rev + 1);

    const cut = locus.cut();
    const portable = JSON.stringify(cut);
    for (const id of [...identities, echo.session.sessionId, reader.credential, locus.incarnationId]) {
      assert.ok(id && !portable.includes(id), "portable cut contains a local identity or session");
    }
    assert.doesNotMatch(portable, /identityEpoch|issuedQuids|credential|sessionBinding|retainedTerminalCount/);
    const restored = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--restore"], {
      encoding: "utf8", input: JSON.stringify({ cut, oldQuid: identities[0], incarnation: locus.incarnationId,
        session: echo.session.sessionId }), timeout: 10_000,
    });
    assert.equal(restored.status, 0, restored.stderr || restored.error?.message);
    assert.equal(restored.stdout.trim(), "fresh-process-restore");

    const map = hsonLiveMap.create({ left: { json: { value: 0 }, schema } });
    const bootstrap = map.cut().libs;
    const encoded = encode_ssr_bootstrap(bootstrap);
    assert.deepEqual(parse(decode_ssr_bootstrap(encoded).bootstrap), parse(bootstrap));
    for (const operation of [() => encode_ssr_bootstrap(bootstrap, { maxEncodedBytes: encoded.length - 1 }),
      () => decode_ssr_bootstrap(encoded, { maxEncodedBytes: encoded.length - 1 })]) {
      assert.throws(operation, { code: "SSR_BOOTSTRAP_TOO_LARGE" });
    }
  } finally {
    release.resolve();
    await hold?.catch(() => {});
    queued?.dispose();
    echo?.dispose();
    queueTransport.dispose();
    transport.dispose();
    binding.dispose();
    observer();
    await host.dispose();
    locus.dispose();
  }
}

if (process.argv[2] === "--restore") await restoreFromStdin();
else {
  await checkState();
  process.send?.({ witness: "authority-and-recovery" });
}

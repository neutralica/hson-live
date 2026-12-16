import { select_delivery_document } from "../src/internal/delivery-document.js";
import assert from "node:assert/strict";
import { decode_ignition } from "../src/api/continuation/hosted-ignition.js";
import { start_node_application_host } from "../src/api/livehost/node/index.js";
import { test } from "node:test";
import { hsonLiveHost, hsonLiveMap } from "../src/index.ts";
import { deliver_livehost_document, ordinary_connection, ordinary_delivery_custody,
  type OrdinaryDocumentMount } from "../src/api/livehost/livehost.document-delivery.js";
import type { LiveHostApplicationContext } from "../src/types/livehost.types.js";
import type { LocusSession } from "../src/types/locus.types.js";
import { ordinary_hosted_locus, register_ordinary_hosted_locus } from "../src/internal/ordinary-hosted-locus.js";
import { hosted_presentation_plan, validate_authored_presentation } from "../src/api/livehost/node/livehost.node-presentation.js";
import { browserLocalPlan, isBrowserPresentationPlan } from "../src/internal/browser-local-plan.js";
import { create_node_document_host } from "../src/api/livehost/node/livehost.node-hosted-document.js";
import { load_installed_hosted_generation } from "../src/api/livehost/node/livehost.node-hosted-generation.js";
import { decode_hosted_root } from "../src/api/livemap/livemap.hosted.js";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.js";
import { interaction_descriptors_from_root } from "../src/internal/interaction-partitions.js";
import { is_ordered_projected_object } from "../src/core/ordered-projected-value.js";

const context: LiveHostApplicationContext = { applicationName: "site", correlationId: "request",
  principal: { id: "alice", anonymous: false, value: () => "request-local principal" } };
const request = new Request("https://example.test/view");
const definitions = { home: { document: "<main/>", access: "shared" } } as const;

await test("ordinary Event projection preserves each host registration and omits each local registration", async () => {
  let interactions = true;
  const locus = hsonLiveMap.locus.create({
    home: { document: '<main <hson-part at="pieces/control"/>/>', access: "shared",
      events: { keep: "<hson:event on:click {host:PAGE_HOST}>", omit: "<hson:event on:click {local:PAGE_LOCAL}>" } },
    hidden: { document: "<aside/>", access: "shared", events: { hidden: "<hson:event on:click {local:HIDDEN_LOCAL}>" } },
    pieces: { parts: { control: { document: "<button hson:part event:localClick event:hostClick/>",
      events: { localClick: "<hson:event on:click preventDefault stopImmediateProp {local:PART_LOCAL}>",
        hostClick: "<hson:event on:click {host:PART_HOST}>" } } } },
  }, { authorizeProjection: () => ({ libraries: ["home", "hidden"], systemFeatures: interactions ? ["interactions"] : [] }) });
  function keys(session: LocusSession) {
    const encoded = session.now().libs.system?.interactions;
    if (encoded === undefined) return [];
    return interaction_descriptors_from_root(projected_value_from_hson_node(decode_hosted_root(encoded))).map(descriptor => {
      assert.ok(is_ordered_projected_object(descriptor));
      return descriptor.entries.find(([field]) => field === "key")![1];
    }).sort();
  }
  const report: [string, string][] = [];
  const requested = { libraries: ["home"], systemFeatures: ["interactions"] } as const;
  const input = { selected: select_delivery_document(locus.doc.home), requested, applicationIdentity: {}, deliveryScope: {}, signal: new AbortController().signal };
  try {
    const port = ordinary_hosted_locus(locus);
    const quiet = await port.create(input);
    assert.deepEqual(keys(quiet.session), ["PAGE_HOST", "PART_HOST"]);
    const observed = await port.create({ ...input, onLocalActionOmitted: (page, action) => report.push([page, action]) });
    assert.deepEqual(keys(observed.session), keys(quiet.session));
    assert.deepEqual(report.sort(), [["home", "PAGE_LOCAL"], ["home", "PART_LOCAL"]]);
    interactions = false;
    report.length = 0;
    await observed.session.update(requested);
    assert.deepEqual(keys(observed.session), []);
    assert.deepEqual(report, []);
    interactions = true;
    await observed.session.update(requested);
    assert.deepEqual(keys(observed.session), ["PAGE_HOST", "PART_HOST"]);
    const explicit = await locus.session.create(requested);
    assert.deepEqual(keys(explicit), ["PAGE_HOST", "PAGE_LOCAL", "PART_HOST", "PART_LOCAL"]);
    assert.throws(() => hsonLiveMap.create({ invalid: { document: "<button/>",
      events: { ambiguous: "<hson:event on:click {local:FIRST} {host:SECOND}>" } } }), /Event outcome member/);
  } finally { locus.dispose(); }
});

await test("ordinary HTTP identity carries the application and stable principal into Locus policy", () => {
  assert.deepEqual(ordinary_connection(context), { principalId: "alice",
    attachment: { applicationName: "site", principal: { id: "alice", anonymous: false } } });
  assert.throws(() => ordinary_connection({ ...context, principal: { anonymous: false } }), /unavailable/);
});

for (const boundary of ["registration", "capture", "serialization", "cancellation"] as const) {
  await test(`an undeliverable ordinary Session releases ownership after ${boundary}`, async () => {
    const locus = hsonLiveMap.locus.create(definitions, { authorizeProjection: () => ({ libraries: ["home"] }) });
    const independent = await locus.session.create({ libraries: ["home"] });
    const controller = new AbortController();
    let acquired = false;
    const port = ordinary_hosted_locus(locus);
    register_ordinary_hosted_locus(locus, { ...port, async create(input) {
      const owned = await port.create(input);
      acquired = true;
      if (boundary !== "capture") return owned;
      return { ...owned, session: { ...owned.session, now() { throw new Error("capture interrupted"); } } };
    } });
    const mount: OrdinaryDocumentMount = { applicationIdentity: {}, signal: controller.signal,
      prepare: () => ({
        endpoint: "/session", module: boundary === "serialization" ? "//foreign.example/bootstrap" : "/module",
        deliveryScope: {}, register() {
          if (boundary === "registration") throw new Error("registration interrupted");
          if (boundary === "cancellation") controller.abort();
        },
      }),
    };
    try {
      const pending = deliver_livehost_document(select_delivery_document(locus.doc.must("home")), request, context, mount);
      await assert.rejects(pending);
      assert.equal(acquired, true);
      assert.equal(locus.session.debug().activeSessionCount, 1);
      assert.equal(independent.now({ html: "home" }).document, "home");
    } finally { locus.dispose(); }
  });
}

await test("pre-egress authorization and disposal fence a completed ordinary response", async () => {
  const locus = hsonLiveMap.locus.create(definitions, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  let session!: LocusSession;
  const mount: OrdinaryDocumentMount = { applicationIdentity: {}, signal: new AbortController().signal,
    prepare: () => ({ endpoint: "/session", module: "/module", deliveryScope: {}, register(issued) { session = issued; } }) };
  const handle = locus.doc.must("home");
  try {
    const response = await deliver_livehost_document(select_delivery_document(handle), request, context, mount);
    const custody = ordinary_delivery_custody(response);
    assert.ok(custody);
    custody.assertCurrent();
    await session.update({ libraries: [] });
    assert.throws(() => custody.assertCurrent(), /unavailable/);
    custody.release();
    assert.equal(locus.session.debug().activeSessionCount, 0);
  } finally { locus.dispose(); }
  const app = hsonLiveHost.create({ name: "stale" });
  try {
    assert.throws(() => app.GET("/stale", handle), /Disposed/);
    const dynamic = app.GET("/stale", async () => handle);
    await assert.rejects(Promise.resolve(dynamic.handle(request, context)), /Disposed/);
    assert.throws(() => app.GET("/forged", { mode: "document", render: handle.render }), /original Document/);
  } finally { await app.dispose(); }
});

await test("a failed first dynamic selection leaves its Application available to the intended authority", async () => {
  const app = hsonLiveHost.create({ name: "dynamic" });
  const denied = hsonLiveMap.locus.create(definitions);
  const invalid = hsonLiveMap.locus.create({ home: { document: '<html <head <base href="https://foreign.example/"/>/> <body/>/>', access: "shared" } },
    { authorizeProjection: () => ({ libraries: ["home"] }) });
  const valid = hsonLiveMap.locus.create(definitions, { authorizeProjection: () => ({ libraries: ["home"] }) });
  const route = app.GET("/", () => valid.doc.must("home"));
  const host = create_node_document_host(app, [route], load_installed_hosted_generation(), [], undefined);
  try {
    const mount = host.mounts.get(route)!;
    assert.equal((await deliver_livehost_document(select_delivery_document(denied.doc.must("home")), request, context, mount)).status, 403);
    await assert.rejects(deliver_livehost_document(select_delivery_document(invalid.doc.must("home")), request, context, mount), /base/);
    assert.equal(invalid.session.debug().activeSessionCount, 0);
    assert.equal((await deliver_livehost_document(select_delivery_document(valid.doc.must("home")), request, context, mount)).status, 200);
    await assert.rejects(deliver_livehost_document(select_delivery_document(invalid.doc.must("home")), request, context, mount), /another Application authority/);
  } finally { host.dispose(); await app.dispose(); denied.dispose(); invalid.dispose(); valid.dispose(); }
});

await test("closing an ordinary host releases all owned Sessions and feeds when grace cancellation fails", async () => {
  const failure = new Error("grace cancellation failed"), graceMs = 1234;
  const timers = new Set<() => void>();
  const locus = hsonLiveMap.locus.create(definitions, {
    authorizeProjection: () => ({ libraries: ["home"] }),
    sessions: { graceMs, schedule(delay, callback) {
      timers.add(callback);
      return () => { timers.delete(callback); if (delay === graceMs) throw failure; };
    } },
  });
  const app = hsonLiveHost.create({ name: "closing-site" });
  const route = app.GET("/view", locus.doc.home);
  const host = create_node_document_host(app, [route], load_installed_hosted_generation(), [], undefined);
  const mount = host.mounts.get(route)!;
  const { endpoint } = mount.prepare(locus);
  const resource = host.routes.find(resource => resource.matches(endpoint))!;
  const independent = await locus.session.create({ libraries: ["home"] });
  const post = (message: object, token?: string, sync = false) => resource.handle(
    new Request(new URL(endpoint + (sync ? "/sync" : ""), request.url), { method: "POST",
      headers: { "content-type": "application/json", ...(token && { "x-hson-attachment": token }) },
      body: JSON.stringify(message) }), context, async () => true);
  async function attached() {
    const delivered = await deliver_livehost_document(select_delivery_document(locus.doc.home), request, context, mount);
    ordinary_delivery_custody(delivered)!.transfer();
    const record = locus.session.debug().sessions.at(-1)!;
    const credential = locus.session.get(record.sessionId)!.credential;
    const result = await post({ type: "session-attach", id: "first", credential });
    const token = result.headers.get("x-hson-attachment");
    assert.ok(token);
    return token;
  }
  try {
    const detached = await attached(), connected = await attached();
    assert.equal((await (await post({ type: "session-detach", id: "detach" }, detached)).json()).type, "session-detached");
    const feed = (await post({ type: "observe" }, connected, true)).body!.getReader();
    assert.equal((await feed.read()).done, false);
    assert.equal(locus.activity.snapshot().retainedSessionCount, 3);
    assert.equal(locus.activity.snapshot().connectionCount, 1);
    assert.throws(host.dispose, cause => cause === failure);
    while (!(await feed.read()).done) { /* Drain the terminal feed notice. */ }
    assert.equal((await post({ type: "heartbeat" }, connected)).status, 403);
    assert.equal(locus.activity.snapshot().connectionCount, 0);
    assert.equal(locus.activity.snapshot().retainedSessionCount, 1);
    assert.equal(locus.session.debug().activeSessionCount, 1);
    assert.equal(independent.now({ html: "home" }).document, "home");
    assert.equal(timers.size, 0);
  } finally { host.dispose(); await app.dispose(); locus.dispose(); }
});


await test("a mounted page uses its longest representable directory for ignition", async () => {
  const locus = hsonLiveMap.locus.create(definitions, { authorizeProjection: () => ({ libraries: ["home"] }) });
  const app = hsonLiveHost.create({ name: "books" });
  const route = app.GET("/library/~reader/books", locus.doc.home);
  const host = create_node_document_host(app, [route], load_installed_hosted_generation(), [], undefined);
  try {
    const mount = host.mounts.get(route)!;
    const webRequest = new Request(new URL(route.path, request.url));
    const response = await deliver_livehost_document(select_delivery_document(locus.doc.home), webRequest, context, mount);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /src="\/library\/_hson\//);
    ordinary_delivery_custody(response)!.transfer();
  } finally { host.dispose(); await app.dispose(); locus.dispose(); }
});

await test("a Response handler may have its own call property", async () => {
  const app = hsonLiveHost.create({ name: "reader" });
  function read() { return new Response("read"); }
  Object.defineProperty(read, "call", { get() { throw new Error("Unexpected property read."); } });
  try { assert.equal(await (await app.GET("/", read).handle(request, context)).text(), "read"); }
  finally { await app.dispose(); }
});

for (const owner of ["Application", "Node host"] as const) {
  await test(`closing the ${owner} drains an admitted ordinary Session Action before revocation`, async () => {
    const locus = hsonLiveMap.locus.create(definitions, { authorizeProjection: () => ({ libraries: ["home"] }) });
    const holding = Promise.withResolvers<void>(), resume = Promise.withResolvers<void>(), admitted = Promise.withResolvers<void>();
    let checks = 0, executions = 0;
    const app = hsonLiveHost.create({ name: "drain", actions: {
      block: { target: "locus", async handler() { holding.resolve(); await resume.promise; } },
      change: { target: "locus", authorize() { if (++checks === 1) admitted.resolve(); return true; },
        handler() { executions++; } },
    } });
    app.bind(locus);
    app.GET("/page", locus.doc.home);
    const host = await start_node_application_host({ applications: [app], port: 0 });
    try {
      const html = await (await fetch(host.httpUrl + "/page")).text();
      const { credential, endpoint } = decode_ignition(html.match(/data-hson-ignition="([^"]+)"/)![1]);
      const post = (message: object, token?: string) => fetch(host.httpUrl + endpoint, {
        method: "POST", headers: { "content-type": "application/json", ...(token && { "x-hson-attachment": token }) },
        body: JSON.stringify(message),
      });
      const attachment = await post({ type: "session-attach", id: "attach", credential });
      const token = attachment.headers.get("x-hson-attachment");
      assert.ok(token);
      await attachment.text();
      const blocked = app.actions.invokeOn(locus, "block");
      await holding.promise;
      // Shutdown may close this HTTP attempt. Its authoritative settlement must still drain.
      const attempt = post({ type: "action", id: "change", name: "change", clientId: "client", requestId: "queued" }, token)
        .then(result => result.text()).catch(() => undefined);
      await admitted.promise;
      await new Promise<void>(resolve => setImmediate(resolve));
      assert.equal(locus.actionRequests.debug().pendingRequestCount, 1);
      const closed = owner === "Application" ? app.dispose() : host.dispose();
      resume.resolve();
      await Promise.all([blocked, closed, attempt]);
      assert.equal(checks, 2);
      assert.equal(executions, 1);
      assert.equal(locus.session.debug().activeSessionCount, 0);
    } finally { resume.resolve(); await host.dispose(); locus.dispose(); }
  });
}

await test("hosted attach reports definitive loss only within the original route and principal", async () => {
  const locus = hsonLiveMap.locus.create(definitions, { authorizeProjection: () => ({ libraries: ["home"] }) });
  const app = hsonLiveHost.create({ name: "site" });
  const route = app.GET("/view", () => locus.doc.home);
  const host = create_node_document_host(app, [route], load_installed_hosted_generation(), [], undefined);
  const mount = host.mounts.get(route)!;
  const deliver = async () => {
    const response = await deliver_livehost_document(select_delivery_document(locus.doc.home), request, context, mount);
    ordinary_delivery_custody(response)?.transfer();
    const record = locus.session.debug().sessions.at(-1)!;
    const session = locus.session.get(record.sessionId)!;
    return { session, credential: session.credential };
  };
  try {
    const { endpoint } = mount.prepare(locus);
    const resource = host.routes.find(route => route.matches(endpoint))!;
    const post = (credential: string | undefined, authorizePage: () => Promise<boolean>, caller = context) =>
      resource.handle(new Request(new URL(endpoint, request.url), { method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "session-attach", id: "attach", credential }) }), caller, authorizePage);

    const first = await deliver();
    let begin!: () => void, authorize!: (value: boolean) => void;
    const started = new Promise<void>(resolve => { begin = resolve; });
    const gate = new Promise<boolean>(resolve => { authorize = resolve; });
    const pending = post(first.credential, () => { begin(); return gate; });
    await started;
    assert.equal(first.session.revoke(), true);
    authorize(true);
    assert.equal((await (await pending).json()).code, "LOCUS_SESSION_ALREADY_GONE");
    const other = { ...context, principal: { ...context.principal, id: "bob" } };
    assert.equal((await post(first.credential, async () => true, other)).status, 403);

    const second = await deliver();
    const stopActivity = locus.activity.onChange(snapshot => {
      if (snapshot.connectionCount === 1) second.session.revoke();
    });
    try {
      assert.equal((await (await post(second.credential, async () => true)).json()).code, "LOCUS_SESSION_ALREADY_GONE");
    } finally { stopActivity(); }

    const third = await deliver();
    const stopLifecycle = locus.session.onChange(event => {
      if (event.kind === "attached") queueMicrotask(() => third.session.revoke());
    });
    try {
      assert.equal((await (await post(third.credential, async () => true)).json()).code, "LOCUS_SESSION_ALREADY_GONE");
    } finally { stopLifecycle(); }
    assert.equal(locus.session.debug().sessions.length, 0);
    assert.equal(locus.session.debug().fencingCount, 1);
    assert.equal(locus.activity.snapshot().connectionCount, 0);
  } finally { host.dispose(); await app.dispose(); locus.dispose(); }
});

test("ordinary route links one native executable to distinct roles in authored order", async () => {
  const locus = hsonLiveMap.locus.create({
    home: { access: "shared", document: '<main <h1 id="heading" "Title"/> <p id="caption" "Caption"/>/>' },
  });
  const app = hsonLiveHost.create({ name: "native-roles", presentation: { "/": { caption: "WRITE", heading: "WRITE" } } });
  app.bind(locus);
  app.GET("/", locus.doc.must("home"));
  try {
    const plan = hosted_presentation_plan(app, "/", "a".repeat(64), "b".repeat(64));
    assert.ok(isBrowserPresentationPlan(plan));
    assert.deepEqual(plan.definitions.map(({ name }) => name), ["WRITE"]);
    assert.deepEqual(plan.observations.map(({ name, source }) => {
      assert.ok("id" in source);
      return [name, source.id, source.tag];
    }), [["WRITE", "caption", "p"], ["WRITE", "heading", "h1"]]);
    const bindings = [{ id: "caption", action: "WRITE" }, { id: "heading", action: "WRITE" }];
    validate_authored_presentation(bindings, plan, true);
    assert.throws(() => validate_authored_presentation(bindings.toReversed(), plan, true), /differs/i);
    assert.throws(() => browserLocalPlan({ ...plan, observations: [plan.observations[0], plan.observations[0]] }), /role/i);
    const otherOperation = { ...plan.observations[1], source: { ...plan.observations[1].source, operation: "opacity" } };
    assert.throws(() => browserLocalPlan({ ...plan, observations: [plan.observations[0], otherOperation] }), /role/i);
  } finally {
    await app.dispose();
    locus.dispose();
  }
});

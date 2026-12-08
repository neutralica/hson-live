import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonLiveHost, hsonLiveMap } from "../src/index.ts";
import { deliver_livehost_document, ordinary_connection, ordinary_delivery_custody,
  type OrdinaryDocumentMount } from "../src/api/livehost/livehost.document-delivery.js";
import type { LiveHostApplicationContext } from "../src/types/livehost.types.js";
import type { LocusSession } from "../src/types/locus.types.js";
import { ordinary_hosted_locus, register_ordinary_hosted_locus } from "../src/internal/ordinary-hosted-locus.js";
import { create_node_document_host } from "../src/api/livehost/node/livehost.node-hosted-document.js";

const context: LiveHostApplicationContext = { applicationName: "site", correlationId: "request",
  principal: { id: "alice", anonymous: false, value: () => "request-local principal" } };
const request = new Request("https://example.test/view");
const definitions = { home: { document: "<main/>", access: "shared" } } as const;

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
    register_ordinary_hosted_locus(locus, { async create(input) {
      const owned = await port.create(input);
      acquired = true;
      if (boundary !== "capture") return owned;
      return { ...owned, session: { ...owned.session, now() { throw new Error("capture interrupted"); } } };
    } });
    const mount: OrdinaryDocumentMount = { applicationIdentity: {}, signal: controller.signal, qualify() {},
      prepare: () => ({
        endpoint: "/session", module: boundary === "serialization" ? "//foreign.example/bootstrap" : "/module",
        deliveryScope: {}, register() {
          if (boundary === "registration") throw new Error("registration interrupted");
          if (boundary === "cancellation") controller.abort();
        },
      }),
    };
    try {
      const pending = deliver_livehost_document(locus.doc.must("home"), request, context, mount);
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
  const mount: OrdinaryDocumentMount = { applicationIdentity: {}, signal: new AbortController().signal, qualify() {},
    prepare: () => ({ endpoint: "/session", module: "/module", deliveryScope: {}, register(issued) { session = issued; } }) };
  const handle = locus.doc.must("home");
  try {
    const response = await deliver_livehost_document(handle, request, context, mount);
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
  const host = create_node_document_host(app, [route]);
  try {
    const mount = host.mounts.get(route)!;
    assert.equal((await deliver_livehost_document(denied.doc.must("home"), request, context, mount)).status, 403);
    await assert.rejects(deliver_livehost_document(invalid.doc.must("home"), request, context, mount), /base/);
    assert.equal(invalid.session.debug().activeSessionCount, 0);
    assert.equal((await deliver_livehost_document(valid.doc.must("home"), request, context, mount)).status, 200);
    await assert.rejects(deliver_livehost_document(invalid.doc.must("home"), request, context, mount), /another Application authority/);
  } finally { host.dispose(); await app.dispose(); denied.dispose(); invalid.dispose(); valid.dispose(); }
});

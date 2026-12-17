import type { DataValueInput } from "../src/core/data-value.types.ts";
import { deferred } from "./helpers/deferred.mts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { ANY_DATA, Hson, HsonDataValue, hsonLiveHost, hsonLiveMap, type LiveHostActionAuthorizationContext,
  type LiveHostActionDefinition, type LiveHostGovernedActionDefinition, type LocusActionContext, type LocusActionTerminalOutcome, type LocusInteractionDescriptor } from "../src/index.ts";
import { attach_locus_semantic_transport_internal } from "../src/api/locus/locus.transport.internal.ts";
import { ordinary_hosted_locus } from "../src/internal/ordinary-hosted-locus.ts";
import { select_delivery_document } from "../src/internal/delivery-document.ts";
import { application_admission } from "../src/internal/application-admission.ts";

const Count = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
const definitions = {
  state: { json: { value: 0 }, schema: Count },
  tally: { json: { value: 0 }, schema: Count },
  page: { document: "<main/>", access: "shared" },
} as const;

function failure(outcome: LocusActionTerminalOutcome, code: string) {
  assert.equal(outcome.state, "failed");
  if (outcome.state !== "failed") throw new Error("Expected a failed Action outcome.");
  assert.equal(outcome.error.code, code);
  return outcome.error;
}

const origin = { principalId: "alice" };

await test("ordinary Documents retain attachment, Action owner and receipt isolation", async () => {
  let granted = true, calls = 0;
  const locus = hsonLiveMap.locus.create({
    home: { document: "<main/>", access: "shared" }, other: { document: "<aside/>", access: "shared" },
    state: { json: "unrelated", access: "shared" },
  }, { authorizeProjection: () => ({ libraries: granted ? ["home", "other", "state"] : ["other"],
    writableDocuments: ["other"] }) });
  const app = hsonLiveHost.create({ name: "writer", actions: { count: {
    target: "host", authority: "locus", authorize: () => true, handler: () => ++calls,
  } } });
  const mount = {}, signal = new AbortController().signal;
  const port = ordinary_hosted_locus(locus);
  const issue = (applicationIdentity: object) => port.create({ selected: select_delivery_document(locus.doc.must("home")), connection: origin,
    requested: { libraries: ["home"] }, deliveryScope: mount, applicationIdentity, signal });
  const transport = (deliveryScope?: object, principalId = "alice") => attach_locus_semantic_transport_internal(locus,
    { notice() {}, connection: { principalId }, deliveryScope });
  const connect = (to: ReturnType<typeof transport>, credential: string) =>
    to.operations.submit({ type: "session-attach", id: "attach", credential });
  try {
    const foreign = await issue({});
    const owned = await issue(application_admission(app)!);
    const first = transport(mount), second = transport(mount);
    assert.equal((await connect(first, owned.session.credential!)).type, "session-attached");
    assert.equal((await connect(second, foreign.session.credential!)).type, "session-attached");
    owned.release();
    assert.equal(first.binding.attached, true);
    for (const wrong of [transport(), transport({}), transport(mount, "bob")]) {
      assert.equal((await connect(wrong, owned.session.credential!)).type, "session-rejected");
      assert.equal(first.binding.attached, true);
      wrong.close();
    }
    const unattached = transport(mount);
    assert.equal((await unattached.operations.submit({ type: "session-create", id: "remote" })).type, "session-rejected");
    assert.equal((await unattached.operations.submit(request("unattached", "count"))).type, "session-rejected");
    unattached.close();
    app.bind(locus);
    assert.equal((await second.operations.submit(request("1", "count"))).type, "error");
    assert.equal((await first.operations.submit(request("1", "count"))).type, "ack");
    const status = { type: "action-status" as const, id: "s", clientId: "client", requestId: "1" };
    const hidden = await second.operations.submit(status), visible = await first.operations.submit(status);
    assert.ok(hidden.type === "action-status" && hidden.state === "unknown");
    assert.ok(visible.type === "action-status" && visible.state === "succeeded");
    assert.equal(calls, 1);
    const broad = { libraries: ["other", "state", "home"] };
    await owned.session.update(broad);
    assert.deepEqual(owned.session.now().libs.libraries.map(entry => entry.name), ["home"]);
    assert.deepEqual(owned.session.now().libs.writableDocuments, []);
    granted = false;
    await owned.session.update(broad);
    assert.deepEqual(owned.session.now().libs.libraries, []);
    const sessions = locus.session.debug().sessions.length;
    await assert.rejects(issue({}), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
    assert.equal(locus.session.debug().sessions.length, sessions);
    first.close(); second.close();
  } finally { await app.dispose(); locus.dispose(); }
});
function remote(locus: ReturnType<typeof hsonLiveMap.locus.create<typeof definitions>>) {
  return attach_locus_semantic_transport_internal(locus, { notice() {}, connection: origin });
}
function request(requestId: string, name: string, payload?: HsonDataValue) {
  return { type: "action" as const, id: requestId, name, clientId: "client", requestId,
    ...(payload === undefined ? {} : { payload }) };
}

await test("Application Action destinations reject the retired target and inconsistent authority", () => {
  const handler = () => {};
  for (const definition of [
    { target: "locus", handler },
    { target: "local", authority: "locus", handler },
    { target: "host", authorize: () => true, handler },
  ]) {
    assert.throws(() => Reflect.apply(hsonLiveHost.create, undefined, [
      { name: "invalid", actions: { run: definition } },
    ]), /Invalid Application Action definition "run"/);
  }
});

await test("host Actions qualify explicit positional packets, including absence, zero and false", async () => {
  const expected = { zero: 0, flag: false, shape: { items: [0, false] } };
  const app = hsonLiveHost.create({
    name: "positional",
    actions: {
      TRACK: {
        target: "host",
        signature: { parameters: [
          { name: "zero", type: "num" }, { name: "label", type: "str", optional: true },
          { name: "flag", type: "bool" }, { name: "shape", type: { object: [{ name: "items", type: { array: "data" } }] } },
        ], result: "data", successive: false },
        handler(_context, args) { return (args as HsonDataValue).materialize(); },
      },
    },
  });
  try {
    const invoke = (slots: DataValueInput) => app.actions.invoke("TRACK", Hson.data.from(slots));
    assert.deepEqual(await invoke([[0], [], [false], [{ items: [0, false] }]]), expected);
    await assert.rejects(invoke([[false], [], [false], [{ items: [0, false] }]]), /Invalid Action argument zero/);
    await assert.rejects(invoke([[0], [], [false]]), /Missing Action argument shape/);
    await assert.rejects(invoke([[0], [], [false], [{ items: [] }], [0]]), /Extra Action argument/);
  } finally { await app.dispose(); }
});

await test("Application initialization captures modular host-only Actions and drains their real promises", async () => {
  const gate = deferred();
  const entered = deferred();
  const events: string[] = [];
  const status: LiveHostActionDefinition<typeof ANY_DATA, "host", true, Promise<string>> = {
    target: "host", args: { schema: ANY_DATA, required: true },
    async handler(context, args) {
      assert.equal(context.applicationName, "inventory");
      entered.resolve();
      await gate.promise;
      events.push("handler");
      return String(args.entries()?.[0]?.[1].scalar());
    },
  };
  const original = { ...status };
  const catalog: Readonly<{ status: typeof status }> = { status: original };
  const app = hsonLiveHost.create({ name: "inventory", actions: catalog, dispose() { events.push("resources"); } });
  original.handler = async () => "replaced";
  await assert.rejects(Reflect.apply(app.actions.invoke, undefined, ["status"]), /requires arguments/);
  await assert.rejects(Reflect.apply(app.actions.invoke, undefined, ["status", null]), /Data object/);
  const result: Promise<string> = app.actions.invoke("status", { label: "ready" });
  await entered.promise;
  const close = app.dispose();
  assert.equal(app.dispose(), close);
  await assert.rejects(app.actions.invoke("status", {}), /closed Action admission/);
  assert.deepEqual(events, []);
  gate.resolve();
  assert.equal(await result, "ready");
  await close;
  assert.deepEqual(events, ["handler", "resources"]);
});

await test("one definition serves two borrowed Loci with isolated Applications and one authoritative turn per invocation", async () => {
  const first = hsonLiveMap.locus.create(definitions);
  const second = hsonLiveMap.locus.create(definitions);
  const entered = deferred(), release = deferred();
  const reads: number[] = [];
  const shared: LiveHostGovernedActionDefinition = {
    target: "host", authority: "locus", async handler({ origin, data, stage }) {
      assert.deepEqual(origin, { kind: "direct" });
      const current = data.must("state").snap(["value"]);
      assert.equal(typeof current, "number");
      if (typeof current !== "number") throw new Error("Expected a counter.");
      reads.push(current);
      if (reads.length === 1) { entered.resolve(); await release.promise; }
      stage.data.must("state").at(["value"]).set(current + 1);
      stage.data.must("tally").at(["value"]).set(current + 1);
      return current + 1;
    },
  };
  const app = hsonLiveHost.create({ name: "shared", actions: { advance: shared } });
  const other = hsonLiveHost.create({ name: "other", actions: { advance: { target: "host", authority: "locus", handler: () => "isolated" } } });
  const third = hsonLiveMap.locus.create(definitions);
  try {
    app.bind(first); app.bind(second); other.bind(third);
    assert.throws(() => other.bind(first));
    await assert.rejects(other.actions.invokeOn(first, "advance"), /not bound/);
    const visible: unknown[] = [];
    first.commits.observe(() => visible.push([first.data.must("state").snap(["value"]), first.data.must("tally").snap(["value"])]));
    const one = app.actions.invokeOn(first, "advance");
    const two = app.actions.invokeOn(first, "advance");
    await entered.promise;
    await Promise.resolve();
    assert.deepEqual(reads, [0]);
    assert.deepEqual(visible, []);
    release.resolve();
    assert.deepEqual((await Promise.all([one, two])).map(result => [result.state, result.completionRev]), [["succeeded", 1], ["succeeded", 2]]);
    assert.deepEqual(reads, [0, 1]);
    assert.deepEqual(visible, [[1, 1], [2, 2]]);
    const otherResult = await other.actions.invokeOn(third, "advance");
    assert.ok(otherResult.state === "succeeded" && otherResult.result?.scalar() === "isolated");
    first.dispose();
    assert.equal((await app.actions.invokeOn(second, "advance")).state, "succeeded");
    await app.dispose();
    assert.throws(() => other.bind(second));
    await second.stage(stage => { stage.data.must("state").at(["value"]).set(9); });
    assert.equal(second.data.must("state").snap(["value"]), 9);
  } finally { release.resolve(); await app.dispose(); await other.dispose(); first.dispose(); second.dispose(); third.dispose(); }
});

await test("exact Application arguments preserve omission, null members, Schema checks and payload ownership", async () => {
  const locus = hsonLiveMap.locus.create(definitions);
  const exact = Hson.data.from({ label: null, value: -0 });
  const app = hsonLiveHost.create({ name: "inputs", actions: {
    required: { target: "host", authority: "locus", args: { required: true, schema: ANY_DATA }, handler(_context: LocusActionContext, args: HsonDataValue) { return args; } },
    optional: { target: "host", authority: "locus", handler(_context: LocusActionContext, args: HsonDataValue | undefined) { return args; } },
    count: { target: "host", authority: "locus", args: { required: true, schema: Count }, handler: () => {} },
  } });
  app.bind(locus);
  try {
    const direct = await app.actions.invokeOn(locus, "required", exact);
    assert.ok(direct.state === "succeeded" && direct.result === exact);
    const omitted = await app.actions.invokeOn(locus, "optional");
    assert.ok(omitted.state === "succeeded" && omitted.result === undefined);
    await assert.rejects(Reflect.apply(app.actions.invokeOn, undefined, [locus, "required"]), /requires arguments/);
    await assert.rejects(Reflect.apply(app.actions.invokeOn, undefined, [locus, "optional", null]), /Data object/);
    await assert.rejects(app.actions.invokeOn(locus, "count", { value: "wrong" }));
    assert.equal(locus.actionRequests.debug().retainedTerminalCount, 0);
  } finally { await app.dispose(); locus.dispose(); }
});

await test("queued permission denial is terminal, eligible historical status survives, and default denial is pre-admission", async () => {
  const descriptor: LocusInteractionDescriptor = {
    id: "unavailable-click", kind: "locus", key: "unavailable",
    subject: { library: "page", kind: "document" },
    listener: { event: "click", target: "document", capture: false, once: false, passive: false,
      missingTarget: "ignore", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
  };
  const projection = { libraries: ["page"], systemFeatures: ["interactions"] } as const;
  const locus = hsonLiveMap.locus.create(definitions, {
    interactions: [descriptor], authorizeProjection: () => ({ ...projection, writableDocuments: ["page"] }),
  });
  const blocker = deferred(), entered = deferred(), authorized = deferred();
  const exact = Hson.data.from({ value: 1 });
  let allow = true;
  let checks = 0;
  let runs = 0;
  const inherited: LiveHostGovernedActionDefinition = Object.assign(Object.create({
    authorize: () => true, args: { required: true },
  }), { target: "host", authority: "locus", handler() { runs++; } });
  const app = hsonLiveHost.create({ name: "policy", actions: {
    block: { target: "host", authority: "locus", async handler() { entered.resolve(); await blocker.promise; } },
    write: { target: "host", authority: "locus", args: { required: true, schema: Count },
      authorize(context: LiveHostActionAuthorizationContext, args: HsonDataValue) {
        assert.equal(context.connection?.principalId, "alice");
        assert.equal(args, exact);
        if (++checks === 1) authorized.resolve();
        return allow;
      }, handler() { runs++; } },
    unavailable: { target: "host", authority: "locus", handler() { runs++; } },
    inherited,
    hostOnly: { target: "host", handler() { runs++; } },
  } });
  app.bind(locus);
  const attached = remote(locus);
  try {
    const session = await attached.operations.submit({ type: "session-create", id: "open", projection });
    assert.ok(session.type === "session-created");
    assert.match(locus.session.get(session.sessionId)?.now().libs.system?.interactions.payload ?? "", /unavailable-click/);
    const hidden = await attached.operations.submit(request("host-attempt", "hostOnly"));
    assert.ok(hidden.type === "error" && hidden.error.code === "LOCUS_UNKNOWN_ACTION");
    const unavailable = await attached.operations.submit(request("unavailable", "unavailable"));
    assert.ok(unavailable.type === "error" && unavailable.error.code === "LOCUS_ACTION_FORBIDDEN" && unavailable.delivery === "rejected");
    const documentWrite = await attached.operations.submit({ type: "action", id: "write-document", name: "document.attrs.set",
      payload: { library: "page", target: { kind: "path", path: [0] }, name: "title", value: "written" } });
    assert.equal(documentWrite.type, "ack");
    const inheritedPolicy = await attached.operations.submit(request("inherited", "inherited"));
    assert.ok(inheritedPolicy.type === "error" && inheritedPolicy.error.code === "LOCUS_ACTION_FORBIDDEN");
    const invalid = await attached.operations.submit(request("invalid", "write", Hson.data.from({ value: "wrong" })));
    assert.ok(invalid.type === "error" && invalid.error.code === "LOCUS_SCHEMA_INVALID_PAYLOAD");
    assert.equal(checks, 0);
    const occupied = app.actions.invokeOn(locus, "block");
    await entered.promise;
    const queued = attached.operations.submit(request("queued", "write", exact));
    await authorized.promise;
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(locus.actionRequests.debug().pendingRequestCount, 1);
    allow = false;
    blocker.resolve();
    await occupied;
    const refused = await queued;
    assert.ok(refused.type === "error" && refused.error.code === "LOCUS_ACTION_FORBIDDEN" && refused.delivery === "executed");
    assert.equal(checks, 2);
    assert.equal(runs, 0);
    const status = await attached.operations.submit({ type: "action-status", id: "status", requestId: "queued", clientId: "client" });
    assert.ok(status.type === "action-status" && status.outcome?.state === "failed");
    assert.equal(checks, 2);
  } finally { blocker.resolve(); attached.close(); await app.dispose(); locus.dispose(); }
});

await test("execution rechecks the Session after asynchronous policy and disposal waits for unfinished pre-admission", async () => {
  const locus = hsonLiveMap.locus.create(definitions);
  const entry = deferred(), resume = deferred(), pendingAdmission = deferred(), finishAdmission = deferred();
  let policies = 0;
  let handlers = 0;
  let resourcesDisposed = false;
  const app = hsonLiveHost.create({ name: "drain", actions: {
    revoke: { target: "host", authority: "locus", async authorize() {
      if (++policies === 2) { entry.resolve(); await resume.promise; }
      return true;
    }, handler() { handlers++; } },
    pending: { target: "host", authority: "locus", async authorize() {
      pendingAdmission.resolve(); await finishAdmission.promise;
      assert.equal(resourcesDisposed, false);
      return true;
    }, handler() { handlers++; } },
  }, dispose() { resourcesDisposed = true; } });
  app.bind(locus);
  const revoked = remote(locus), open = remote(locus);
  try {
    const session = await revoked.operations.submit({ type: "session-create", id: "revoke" });
    assert.equal(session.type, "session-created");
    if (session.type !== "session-created") throw new Error("Expected a Session.");
    const started = revoked.operations.submit(request("revoking", "revoke"));
    void started.catch(() => {});
    await entry.promise;
    const actual = locus.session.get(session.sessionId);
    assert.ok(actual?.revoke());
    assert.equal((await open.operations.submit({ type: "session-create", id: "open" })).type, "session-created");
    const preadmission = open.operations.submit(request("preadmission", "pending"));
    await pendingAdmission.promise;
    const disposed = app.dispose();
    assert.equal(app.dispose(), disposed);
    assert.equal(resourcesDisposed, false);
    resume.resolve();
    await locus.stage(() => {});
    assert.equal(handlers, 0);
    assert.equal(resourcesDisposed, false);
    finishAdmission.resolve();
    const result = await preadmission;
    assert.ok(result.type === "error" && result.delivery === "rejected");
    await disposed;
    assert.equal(resourcesDisposed, true);
    assert.equal(handlers, 0);
    const retained = await open.operations.submit({ type: "action-status", id: "status", requestId: "revoking", clientId: "client" });
    assert.ok(retained.type === "action-status" && retained.outcome?.state === "failed");
  } finally { resume.resolve(); finishAdmission.resolve(); revoked.close(); open.close(); await app.dispose(); locus.dispose(); }
});

await test("remote admission handles cross-realm policies and drain waits for accepted execution after disconnection", async () => {
  const locus = hsonLiveMap.locus.create(definitions);
  const held = deferred(), release = deferred();
  let checks = 0;
  let resourcesDisposed = false;
  const app = hsonLiveHost.create({ name: "detached", actions: {
    hold: { target: "host", authority: "locus", authorize() { checks++; return runInNewContext("Promise.resolve(true)"); },
      async handler({ stage }: LocusActionContext) { held.resolve(); await release.promise; stage.data.must("state").at(["value"]).set(2); } },
  }, dispose() { resourcesDisposed = true; } });
  app.bind(locus);
  const client = remote(locus);
  try {
    assert.equal((await client.operations.submit({ type: "session-create", id: "open" })).type, "session-created");
    const result = client.operations.submit(request("hold", "hold"));
    void result.catch(() => {});
    await held.promise;
    client.close();
    const closed = app.dispose();
    await Promise.resolve();
    assert.equal(resourcesDisposed, false);
    assert.equal(checks, 2);
    release.resolve();
    await closed;
    assert.equal(locus.data.must("state").snap(["value"]), 2);
    assert.equal(resourcesDisposed, true);
  } finally { release.resolve(); client.close(); await app.dispose(); locus.dispose(); }
});

await test("graceful close drains queued work on a disconnected Session and leaves historical settlement accessible", async () => {
  const locus = hsonLiveMap.locus.create(definitions);
  const holding = deferred(), release = deferred(), admitted = deferred();
  let checks = 0;
  const app = hsonLiveHost.create({ name: "queued-drain", actions: {
    block: { target: "host", authority: "locus", async handler() { holding.resolve(); await release.promise; } },
    advance: { target: "host", authority: "locus", authorize() { if (++checks === 1) admitted.resolve(); return true; },
      handler({ stage }: LocusActionContext) { stage.data.must("state").at(["value"]).set(3); } },
  } });
  app.bind(locus);
  const original = remote(locus), resumed = remote(locus);
  try {
    const session = await original.operations.submit({ type: "session-create", id: "open" });
    assert.equal(session.type, "session-created");
    if (session.type !== "session-created") throw new Error("Expected a Session.");
    const first = app.actions.invokeOn(locus, "block");
    await holding.promise;
    const queued = original.operations.submit(request("advance", "advance"));
    void queued.catch(() => {});
    await admitted.promise;
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(locus.actionRequests.debug().pendingRequestCount, 1);
    original.close();
    const closed = app.dispose();
    release.resolve();
    await first;
    await closed;
    assert.equal(checks, 2);
    assert.equal(locus.data.must("state").snap(["value"]), 3);
    assert.equal((await resumed.operations.submit({ type: "session-attach", id: "reattach", credential: session.credential })).type,
      "session-attached");
    const status = await resumed.operations.submit({ type: "action-status", id: "outcome", requestId: "advance", clientId: "client" });
    assert.ok(status.type === "action-status" && status.outcome?.state === "succeeded");
  } finally { release.resolve(); original.close(); resumed.close(); await app.dispose(); locus.dispose(); }
});

await test("standalone Document writes recheck their grants once an earlier authority turn changes scope", async () => {
  const projection = { libraries: ["page"] } as const;
  const changing = deferred(), complete = deferred();
  let revoke = false;
  const locus = hsonLiveMap.locus.create(definitions, { async authorizeProjection() {
    if (revoke) { changing.resolve(); await complete.promise; }
    return { ...projection, writableDocuments: revoke ? [] : ["page"] };
  } });
  const attached = remote(locus);
  const command = { type: "action" as const, id: "write", name: "document.attrs.set" as const,
    payload: { library: "page", target: { kind: "path" as const, path: [0] }, name: "title", value: "direct" } };
  try {
    const current = await locus.session.create(projection, { connection: origin });
    assert.equal((await attached.operations.submit({ type: "session-attach", id: "open", credential: current.credential })).type,
      "session-attached");
    revoke = true;
    const transition = current.update(projection);
    await changing.promise;
    const pending = attached.operations.submit({ ...command, clientId: "client", requestId: "write" });
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(locus.actionRequests.debug().pendingRequestCount, 1);
    complete.resolve();
    assert.equal((await transition).changed, true);
    const declined = await pending;
    assert.ok(declined.type === "error" && declined.delivery === "executed");
    assert.equal(locus.rev, 0);
    const direct = await locus.dispatchAction(command);
    assert.equal(direct.type, "ack");
    assert.match(locus.doc.must("page").render(), /title="direct"/);
  } finally { complete.resolve(); attached.close(); locus.dispose(); }
});

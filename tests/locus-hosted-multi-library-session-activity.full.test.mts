import { create_locus_fixture, invoke_fixture_action } from "./helpers/locus-definition-fixture.mts";
import { authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import { test_application_catalog } from "./helpers/hosted-catalog.mts";
import assert from "node:assert/strict";
import { Hson, hsonLiveMap, type HsonSchema } from "../src/index.ts";
import { create_livehost_locus_registry_internal } from "../src/api/livehost/services/livehost.authority-registry.ts";
import { create_locus_hosted_aggregate_authority_internal } from "../src/api/locus/locus.aggregate.authority.ts";
import { make_locus_activity_controller } from "../src/api/locus/locus.activity.ts";
import { ordinary_hosted_locus } from "../src/internal/ordinary-hosted-locus.ts";
import { select_delivery_document } from "../src/internal/delivery-document.ts";
import type { LocusWebSocketLike } from "../src/types/locus.types.ts";
import { create_test_event_emitter } from "./test-events.mjs";

const StateSchema: HsonSchema = Hson.schema`<hson:schema:data <object <'value' <number int min="0">>>>`;


const testEvents = create_test_event_emitter("locus.aggregate-session-activity", undefined, import.meta.url);
let checks = 0;

async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  testEvents.case_begin(name, name);
  try {
    await run();
    testEvents.case_end(name, "pass");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check failed.";
    testEvents.diagnostic(name, "assertion", message.slice(0, 1_000));
    testEvents.case_end(name, "fail");
    testEvents.terminal("fail");
    throw error;
  }
  checks += 1;
  process.stdout.write(`ok ${checks} - ${name}\n`);
}

function deferred(): Readonly<{ promise: Promise<void>; resolve: () => void }> {
  let resolve = (): void => {};
  const promise = new Promise<void>((done) => { resolve = done; });
  return Object.freeze({ promise, resolve });
}

function controlled_schedule(): Readonly<{
  schedule: (delayMs: number, callback: () => void) => () => void;
  advance: (milliseconds: number) => void;
  now: () => number;
}> {
  let time = 1_000;
  let nextId = 0;
  const tasks = new Map<number, Readonly<{ due: number; callback: () => void }>>();
  return Object.freeze({
    schedule(delayMs, callback) {
      nextId += 1;
      const id = nextId;
      tasks.set(id, Object.freeze({ due: time + delayMs, callback }));
      return () => { tasks.delete(id); };
    },
    advance(milliseconds) {
      time += milliseconds;
      while (true) {
        const next = [...tasks.entries()]
          .filter(([, task]) => task.due <= time)
          .sort((left, right) => left[1].due - right[1].due)[0];
        if (next === undefined) return;
        tasks.delete(next[0]);
        next[1].callback();
      }
    },
    now: () => time,
  });
}

function is_record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function socket_fixture(): Readonly<{
  socket: LocusWebSocketLike;
  message: (message: Record<string, unknown>) => void;
  close: () => void;
  sent: readonly Record<string, unknown>[];
  serverCloses: readonly Readonly<{ code: number | undefined; reason: string | undefined }>[];
}> {
  const messages = new Set<(raw: string) => void>();
  const closes = new Set<() => void>();
  const sent: Record<string, unknown>[] = [];
  const serverCloses: { code: number | undefined; reason: string | undefined }[] = [];
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    for (const listener of [...closes]) listener();
  };
  return Object.freeze({
    socket: Object.freeze({
      send(raw: string) {
        const parsed: unknown = JSON.parse(raw);
        if (!is_record(parsed)) throw new Error("Expected an object response.");
        sent.push(parsed);
      },
      close(code?: number, reason?: string) {
        serverCloses.push({ code, reason });
        close();
      },
      onMessage(listener: (raw: string) => void) { messages.add(listener); return () => messages.delete(listener); },
      onClose(listener: () => void) { closes.add(listener); return () => closes.delete(listener); },
    }),
    message(message) {
      const raw = JSON.stringify(message);
      for (const listener of [...messages]) listener(raw);
    },
    close,
    sent,
    serverCloses,
  });
}

function make_map() {
  return hsonLiveMap.create({ state: { json: { value: 0 }, schema: StateSchema } });
}

function created_credential(socket: ReturnType<typeof socket_fixture>): string {
  const created = socket.sent.findLast((message) => message.type === "session-created");
  if (typeof created?.credential !== "string") throw new Error(`Expected a created session credential: ${JSON.stringify(socket.sent)}`);
  return created.credential;
}

async function create_session(socket: ReturnType<typeof socket_fixture>, id = "session-create"): Promise<string> {
  socket.message({ type: "session-create", id });
  await next_turn();
  return created_credential(socket);
}

async function next_turn(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

await check("aggregate recovery activity releases on success", async () => {
  const entered = deferred();
  const release = deferred();
  const activity = make_locus_activity_controller();
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    internal: {
      afterRecoveryCut: async () => { entered.resolve(); await release.promise; },
      acquireRecoveryActivity: () => activity.acquire("recovery"),
    },
  });
  const socket = socket_fixture();
  bind_locus_websocket(server, socket.socket);
  await create_session(socket);
  socket.message({ type: "recover", id: "recover-success", logicalMapId: server.logicalMapId });
  await entered.promise;
  assert.deepEqual(activity.public.snapshot(), {
    state: "active", connectionCount: 0, retainedSessionCount: 0, actionCount: 0,
    recoveryCount: 1, mutationCount: 0, blockerCount: 1, blockers: ["recovery"],
  });
  release.resolve();
  await next_turn();
  assert.equal(activity.public.snapshot().recoveryCount, 0);
  server.dispose();
  activity.dispose();
});

await check("aggregate recovery activity releases on failure", async () => {
  const entered = deferred();
  const release = deferred();
  const activity = make_locus_activity_controller();
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    internal: {
      afterRecoveryCut: async () => { entered.resolve(); await release.promise; throw new Error("forced recovery failure"); },
      acquireRecoveryActivity: () => activity.acquire("recovery"),
    },
  });
  const socket = socket_fixture();
  bind_locus_websocket(server, socket.socket);
  await create_session(socket);
  socket.message({ type: "recover", id: "recover-failure", logicalMapId: server.logicalMapId });
  await entered.promise;
  assert.equal(activity.public.snapshot().recoveryCount, 1);
  release.resolve();
  await next_turn();
  assert.equal(activity.public.snapshot().recoveryCount, 0);
  assert.equal(socket.sent.some(message => message.type === "error" && message.id === "recover-failure"
    && message.code === "LOCUS_SYNC_FAILED"), true);
  server.dispose();
  activity.dispose();
});

await check("aggregate recovery activity releases on disconnect", async () => {
  const entered = deferred();
  const release = deferred();
  const activity = make_locus_activity_controller();
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    internal: {
      afterRecoveryCut: async () => { entered.resolve(); await release.promise; },
      acquireRecoveryActivity: () => activity.acquire("recovery"),
    },
  });
  const socket = socket_fixture();
  bind_locus_websocket(server, socket.socket);
  await create_session(socket);
  socket.message({ type: "recover", id: "recover-disconnect", logicalMapId: server.logicalMapId });
  await entered.promise;
  assert.equal(activity.public.snapshot().recoveryCount, 1);
  socket.close();
  assert.equal(activity.public.snapshot().recoveryCount, 0);
  release.resolve();
  await next_turn();
  assert.equal(activity.public.snapshot().recoveryCount, 0);
  server.dispose();
  activity.dispose();
});

await check("aggregate recovery activity releases when the session attachment is fenced", async () => {
  const entered = deferred();
  const release = deferred();
  const activity = make_locus_activity_controller();
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    sessions: { credential: () => "aggregate-recovery-fence-credential" },
    internal: {
      afterRecoveryCut: async () => { entered.resolve(); await release.promise; },
      acquireRecoveryActivity: () => activity.acquire("recovery"),
    },
  });
  const first = socket_fixture();
  bind_locus_websocket(server, first.socket);
  const credential = await create_session(first);
  first.message({ type: "recover", id: "recover-fenced", logicalMapId: server.logicalMapId });
  await entered.promise;
  assert.equal(activity.public.snapshot().recoveryCount, 1);
  const replacement = socket_fixture();
  bind_locus_websocket(server, replacement.socket);
  replacement.message({ type: "session-attach", id: "attach-replacement", credential });
  assert.equal(activity.public.snapshot().recoveryCount, 0);
  await next_turn();
  assert.deepEqual(first.serverCloses, [{ code: 1012, reason: "LOCUS_SESSION_FENCED" }]);
  assert.equal(replacement.sent.some(message => message.type === "session-attached"), true);
  release.resolve();
  await next_turn();
  assert.equal(activity.public.snapshot().recoveryCount, 0);
  server.dispose();
  activity.dispose();
});

await check("aggregate recovery activity releases idempotently on authority disposal", async () => {
  const entered = deferred();
  const release = deferred();
  const activity = make_locus_activity_controller();
  const server = create_locus_hosted_aggregate_authority_internal({
    libraries: test_application_catalog(make_map()),
    map: make_map(),
    internal: {
      afterRecoveryCut: async () => { entered.resolve(); await release.promise; },
      acquireRecoveryActivity: () => activity.acquire("recovery"),
    },
  });
  const socket = socket_fixture();
  bind_locus_websocket(server, socket.socket);
  await create_session(socket);
  socket.message({ type: "recover", id: "recover-dispose", logicalMapId: server.logicalMapId });
  await entered.promise;
  assert.equal(activity.public.snapshot().recoveryCount, 1);
  server.dispose();
  server.dispose();
  assert.equal(activity.public.snapshot().recoveryCount, 0);
  release.resolve();
  await next_turn();
  assert.equal(activity.public.snapshot().recoveryCount, 0);
  activity.dispose();
});

await check("disconnect retains one resumable session blocker until deterministic grace expiry", async () => {
  const clock = controlled_schedule();
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(make_map(), test_application_catalog(make_map())), sessions: { graceMs: 100, now: clock.now, schedule: clock.schedule, credential: () => "aggregate-credential-0001" } });
  const socket = socket_fixture();
  bind_locus_websocket(locus, socket.socket);
  await create_session(socket);
  assert.deepEqual(
    [locus.activity.snapshot().connectionCount, locus.activity.snapshot().retainedSessionCount],
    [1, 1],
  );
  socket.close();
  assert.deepEqual(
    [locus.activity.snapshot().connectionCount, locus.activity.snapshot().retainedSessionCount],
    [0, 1],
  );
  clock.advance(99);
  assert.equal(locus.activity.snapshot().retainedSessionCount, 1);
  clock.advance(1);
  assert.equal(locus.session.debug().expiredSessionCount, 1);
  assert.equal(locus.activity.snapshot().retainedSessionCount, 0);
  locus.dispose();
});

await check("repeated detach and reattach keeps exactly one logical-session blocker", async () => {
  const clock = controlled_schedule();
  let credentialId = 0;
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(make_map(), test_application_catalog(make_map())), sessions: {
      graceMs: 100,
      now: clock.now,
      schedule: clock.schedule,
      credential: () => `aggregate-credential-${String(++credentialId).padStart(4, "0")}`,
    } });
  const first = socket_fixture();
  bind_locus_websocket(locus, first.socket);
  const credential = await create_session(first);
  first.close();
  assert.equal(locus.activity.snapshot().retainedSessionCount, 1);

  const second = socket_fixture();
  bind_locus_websocket(locus, second.socket);
  second.message({ type: "session-attach", id: "attach-2", credential });
  assert.equal(locus.activity.snapshot().retainedSessionCount, 1);
  second.close();
  assert.equal(locus.activity.snapshot().retainedSessionCount, 1);

  const third = socket_fixture();
  bind_locus_websocket(locus, third.socket);
  third.message({ type: "session-attach", id: "attach-3", credential });
  assert.equal(locus.activity.snapshot().retainedSessionCount, 1);
  third.close();
  assert.equal(locus.activity.snapshot().retainedSessionCount, 1);
  clock.advance(100);
  assert.equal(locus.activity.snapshot().retainedSessionCount, 0);
  locus.dispose();
});

await check("goodbye releases retained session activity exactly once", async () => {
  const clock = controlled_schedule();
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(make_map(), test_application_catalog(make_map())), sessions: { graceMs: 100, now: clock.now, schedule: clock.schedule, credential: () => "aggregate-credential-0002" } });
  const snapshots: number[] = [];
  locus.activity.onChange((snapshot) => snapshots.push(snapshot.retainedSessionCount));
  const socket = socket_fixture();
  bind_locus_websocket(locus, socket.socket);
  await create_session(socket);
  socket.message({ type: "session-goodbye", id: "goodbye-1" });
  assert.equal(locus.session.debug().revokedSessionCount, 1);
  assert.equal(locus.activity.snapshot().retainedSessionCount, 0);
  socket.close();
  locus.dispose();
  assert.equal(locus.activity.snapshot().state, "disposed");
  assert.equal(snapshots.filter((count) => count === 1).length, 1);
});

await check("authority disposal releases a live retained session before activity becomes terminal", async () => {
  const clock = controlled_schedule();
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(make_map(), test_application_catalog(make_map())), sessions: { graceMs: 100, now: clock.now, schedule: clock.schedule, credential: () => "aggregate-credential-0005" } });
  const snapshots: Readonly<{ state: string; sessions: number }>[] = [];
  locus.activity.onChange((snapshot) => snapshots.push(Object.freeze({
    state: snapshot.state,
    sessions: snapshot.retainedSessionCount,
  })));
  const socket = socket_fixture();
  bind_locus_websocket(locus, socket.socket);
  await create_session(socket);
  assert.equal(locus.activity.snapshot().retainedSessionCount, 1);
  locus.dispose();
  assert.equal(locus.activity.snapshot().state, "disposed");
  assert.equal(locus.activity.snapshot().retainedSessionCount, 0);
  assert.ok(snapshots.some((snapshot) => snapshot.state === "idle" && snapshot.sessions === 0));
  socket.close();
  clock.advance(100);
  assert.equal(locus.activity.snapshot().retainedSessionCount, 0);
});

await check("retained session and admitted action own independent activity blockers", async () => {
  const clock = controlled_schedule();
  const entered = deferred();
  const release = deferred();
  const locus = create_locus_fixture({ ...authority_definitions_from_map_fixture(make_map(), test_application_catalog(make_map())), sessions: { graceMs: 100, now: clock.now, schedule: clock.schedule, credential: () => "aggregate-credential-0003" }, actions: { slow: async () => { entered.resolve(); await release.promise; } } });
  const socket = socket_fixture();
  bind_locus_websocket(locus, socket.socket);
  await create_session(socket);
  const action = invoke_fixture_action(locus, "slow");
  await entered.promise;
  socket.close();
  assert.deepEqual(
    [
      locus.activity.snapshot().connectionCount,
      locus.activity.snapshot().retainedSessionCount,
      locus.activity.snapshot().actionCount,
    ],
    [0, 1, 1],
  );
  release.resolve();
  await action;
  assert.deepEqual(
    [locus.activity.snapshot().retainedSessionCount, locus.activity.snapshot().actionCount],
    [1, 0],
  );
  clock.advance(100);
  assert.equal(locus.activity.snapshot().retainedSessionCount, 0);
  locus.dispose();
});

await check("server Session authorization retains registry residency through settlement", async () => {
  for (const outcome of ["create", "reject", "dispose", "closeSessions"] as const) {
    const entered = deferred(), finish = deferred();
    const registry = create_livehost_locus_registry_internal({
      maxLoci: 1, idleMs: 0, automaticSweep: false,
      create: () => create_locus_fixture({
        ...authority_definitions_from_map_fixture(make_map(), test_application_catalog(make_map())),
        async authorizeProjection() {
          entered.resolve();
          await finish.promise;
          if (outcome === "reject") throw new Error("authorization rejected");
          return { libraries: ["state"] };
        },
      }),
    });
    try {
      const acquired = await registry.acquire("pending");
      assert.ok(acquired.ok);
      const { locus, release } = acquired.value;
      const pending = locus.session.create({ libraries: ["state"] });
      void pending.catch(() => {});
      await entered.promise;
      release();
      assert.equal((await registry.evict("pending")).status, "busy");
      if (outcome === "dispose") locus.dispose();
      if (outcome === "closeSessions") locus.session.dispose();
      if (outcome === "create" || outcome === "reject") finish.resolve();
      if (outcome === "create") {
        const session = await pending;
        assert.equal(locus.activity.snapshot().retainedSessionCount, 1);
        assert.equal(session.revoke(), true);
      } else await assert.rejects(pending);
      assert.equal(locus.activity.snapshot().blockerCount, 0);
      if (outcome !== "dispose") assert.equal((await registry.evict("pending")).status, "evicted");
    } finally {
      finish.resolve();
      await registry.dispose();
    }
  }
});

await check("revoking during retained Session activity publication releases both holds", async () => {
  const locus = hsonLiveMap.locus.create({ state: { json: 0 } }, { sessionId: "during-retention" });
  const stop = locus.activity.onChange(snapshot => {
    if (snapshot.retainedSessionCount === 1) locus.session.get("during-retention")?.revoke();
  });
  try {
    await assert.rejects(locus.session.create({ libraries: [] }));
    assert.equal(locus.activity.snapshot().blockerCount, 0);
  } finally { stop(); locus.dispose(); }
});

await check("cancellation releases pending ordinary creation, including late grants and credentials", async () => {
  for (const phase of ["authorization", "credential", "retention"] as const) {
    const abort = new AbortController(), entered = deferred(), finish = deferred();
    const reason = new Error("delivery ended");
    const locus = hsonLiveMap.locus.create({ page: { document: "<main/>", access: "shared" } }, {
      async authorizeProjection() {
        entered.resolve();
        if (phase === "authorization") await finish.promise;
        return { libraries: ["page"] };
      },
      sessions: { credential() {
        if (phase === "credential") abort.abort(reason);
        return "ordinary-cancellation-credential";
      } },
    });
    try {
      locus.activity.onChange(snapshot => {
        if (phase === "retention" && snapshot.retainedSessionCount > 0) abort.abort(reason);
      });
      const pending = ordinary_hosted_locus(locus).create({ selected: select_delivery_document(locus.doc.must("page")), deliveryScope: {},
        requested: { libraries: ["page"] }, applicationIdentity: {}, signal: abort.signal });
      const rejected = assert.rejects(pending, cause => cause === reason);
      await entered.promise;
      if (phase === "authorization") abort.abort(reason);
      await rejected;
      // The authority FIFO and its activity hold settle before a cancelled policy returns.
      await locus.stage(() => {});
      assert.equal(locus.activity.snapshot().blockerCount, 0);
      assert.equal(locus.session.debug().activeSessionCount, 0);
      finish.resolve();
      await next_turn();
      assert.equal(locus.session.debug().activeSessionCount, 0);
    } finally { finish.resolve(); locus.dispose(); }
  }
});

await check("submitted Library admissions retain registry residency through settlement", async () => {
  const registry = create_livehost_locus_registry_internal({
    maxLoci: 1, idleMs: 0, automaticSweep: false,
    create: () => hsonLiveMap.locus.create({ state: { json: { count: 0 } } }),
  });
  try {
    const acquired = await registry.acquire("library");
    assert.ok(acquired.ok);
    const { locus, release } = acquired.value;
    let reentered: Promise<void> | undefined;
    let duringInstall: ReturnType<typeof registry.evict> | undefined;
    const stopCommit = locus.commits.observe(() => { duringInstall ??= registry.evict("library"); });
    const stopActivity = locus.activity.onChange(snapshot => {
      if (snapshot.mutationCount !== 1 || reentered !== undefined) return;
      stopActivity();
      reentered = locus.stage(writer => {
        writer.data.must("added").at([]).set(2);
      });
      void reentered.catch(() => {});
    });

    const admission = locus.admit({ added: { json: 1 } });
    void admission.catch(() => {});
    release();
    assert.deepEqual(await registry.evict("library"), { status: "busy", blockers: ["mutation"] });
    await Promise.all([admission, reentered]);
    assert.deepEqual(await duringInstall, { status: "busy", blockers: ["mutation"] });
    stopCommit();
    assert.equal(locus.rev, 2);
    assert.equal(locus.activity.snapshot().mutationCount, 0);

    const rejected = assert.rejects(locus.admit({ added: { json: 2 } }));
    assert.equal((await registry.evict("library")).status, "busy");
    await rejected;
    assert.equal(locus.rev, 2);
    assert.equal(locus.activity.snapshot().mutationCount, 0);
    assert.equal((await registry.evict("library")).status, "evicted");
  } finally {
    await registry.dispose();
  }
});

await check("cancelling a submitted Library admission releases its hold without a revision", async () => {
  const locus = hsonLiveMap.locus.create({ state: { json: 0 } });
  const cancelled = assert.rejects(locus.admit({ later: { json: 1 } }), /closed or faulted/);
  assert.equal(locus.activity.snapshot().mutationCount, 1);
  locus.dispose();
  await cancelled;
  assert.equal(locus.rev, 0);
  assert.equal(locus.activity.snapshot().mutationCount, 0);
});

await check("registry coalesces pending acquisitions and awaits orderly late disposal once", async () => {
  const ready = Promise.withResolvers<{ activity: ReturnType<typeof make_locus_activity_controller>["public"]; dispose(): void }>();
  const cleaning = deferred(), finish = deferred();
  const activity = make_locus_activity_controller();
  let creations = 0, disposals = 0;
  let joined: Promise<void> | undefined;
  const registry = create_livehost_locus_registry_internal({
    maxLoci: 1, idleMs: 0, automaticSweep: false,
    create() { creations += 1; return ready.promise; },
    async dispose(locus) {
      disposals += 1;
      joined = registry.dispose();
      cleaning.resolve();
      await finish.promise;
      locus.dispose();
    },
  });
  const first = registry.acquire("same"), second = registry.acquire("same");
  const stopping = registry.dispose();
  let settled = false;
  void stopping.then(() => { settled = true; }, () => {});
  ready.resolve({ activity: activity.public, dispose: activity.dispose });
  await cleaning.promise;
  assert.equal(joined, stopping);
  assert.equal(settled, false);
  assert.equal(registry.has("same"), true);
  finish.resolve();
  for (const result of await Promise.all([first, second])) {
    assert.ok(!result.ok);
    assert.equal(result.error.code, "LIVEHOST_LOCUS_REGISTRY_UNAVAILABLE");
  }
  await stopping;
  assert.deepEqual([creations, disposals], [1, 1]);
  assert.deepEqual(registry.diagnostics(), { state: "disposed", entryCount: 0, loadingCount: 0,
    activeCount: 0, idleCount: 0, disposingCount: 0, acquisitionCount: 0 });
});

await check("registry retains genuine pending creation and late disposal failures", async () => {
  for (const phase of ["create", "dispose"] as const) {
    const failure = new Error(phase);
    const activity = make_locus_activity_controller();
    const gate = deferred();
    let disposed = 0;
    const registry = create_livehost_locus_registry_internal({
      maxLoci: 1, idleMs: 0, automaticSweep: false,
      async create() {
        await gate.promise;
        if (phase === "create") throw failure;
        return { activity: activity.public, dispose() { disposed += 1; throw failure; } };
      },
    });
    const pending = registry.acquire("failure");
    const stopping = assert.rejects(registry.dispose(), error =>
      error instanceof AggregateError && error.errors.length === 1 && error.errors[0] === failure);
    gate.resolve();
    const result = await pending;
    assert.ok(!result.ok);
    assert.equal(result.error.cause, failure);
    await stopping;
    assert.equal(disposed, phase === "dispose" ? 1 : 0);
    assert.equal(registry.has("failure"), false);
    assert.equal(registry.diagnostics().acquisitionCount, 0);
  }
});

await check("registry stop during ready publication releases its activity observer and resource once", async () => {
  let subscriptions = 0, disposals = 0;
  let stopping: Promise<void> | undefined;
  const activity = make_locus_activity_controller();
  const registry = create_livehost_locus_registry_internal({
    maxLoci: 1, idleMs: 0, automaticSweep: false,
    create: () => ({
      activity: {
        snapshot: activity.public.snapshot,
        onChange() {
          subscriptions += 1;
          stopping = registry.dispose();
          return () => { subscriptions -= 1; };
        },
      },
      dispose() { disposals += 1; },
    }),
  });
  const acquired = await registry.acquire("observation");
  assert.ok(!acquired.ok);
  assert.equal(acquired.error.code, "LIVEHOST_LOCUS_REGISTRY_UNAVAILABLE");
  await stopping;
  assert.deepEqual([subscriptions, disposals, registry.diagnostics().entryCount], [0, 1, 0]);
});

await check("failed ready initialization releases the resource and subscription before retry", async () => {
  let subscriptions = 0, disposals = 0;
  const fault = new Error("initial activity snapshot failed");
  const activity = make_locus_activity_controller();
  const registry = create_livehost_locus_registry_internal({
    maxLoci: 1, idleMs: 0, automaticSweep: false,
    create: () => ({
      activity: {
        snapshot() {
          if (disposals === 0) throw fault;
          return activity.public.snapshot();
        },
        onChange() { subscriptions += 1; return () => { subscriptions -= 1; }; },
      },
      dispose() { disposals += 1; },
    }),
  });
  const failed = await registry.acquire("retry");
  assert.ok(!failed.ok);
  assert.equal(failed.error.cause, fault);
  assert.deepEqual([subscriptions, disposals, registry.diagnostics().entryCount], [0, 1, 0]);
  const retry = await registry.acquire("retry");
  assert.ok(retry.ok);
  retry.value.release();
  await registry.dispose();
  assert.deepEqual([subscriptions, disposals, registry.diagnostics().entryCount], [0, 2, 0]);
});

await check("registry shutdown joins a reentrant eviction and cancels capacity admission", async () => {
  const activity = make_locus_activity_controller();
  const entered = deferred(), finish = deferred();
  const failure = new Error("eviction failed during shutdown");
  let stopping: Promise<void> | undefined;
  let created = 0, disposed = 0;
  const registry = create_livehost_locus_registry_internal({
    maxLoci: 1, idleMs: 0, automaticSweep: false,
    create() {
      created += 1;
      return { activity: activity.public, dispose() {} };
    },
    async dispose() {
      disposed += 1;
      stopping = registry.dispose();
      void stopping.catch(() => {});
      entered.resolve();
      await finish.promise;
      throw failure;
    },
  });
  const first = await registry.acquire("resident");
  assert.ok(first.ok);
  first.value.release();
  const next = registry.acquire("capacity");
  await entered.promise;
  finish.resolve();
  const result = await next;
  assert.ok(!result.ok);
  assert.equal(result.error.code, "LIVEHOST_LOCUS_REGISTRY_DISPOSED");
  assert.ok(stopping);
  await assert.rejects(stopping, error =>
    error instanceof AggregateError && error.errors.length === 1 && error.errors[0] === failure);
  assert.deepEqual([created, disposed, registry.diagnostics().entryCount], [1, 1, 0]);
});

await check("failed observation release still disposes the resource during reentrant shutdown", async () => {
  const activity = make_locus_activity_controller(), failure = new Error("observation release failed");
  let stopping: Promise<void> | undefined;
  let disposed = 0;
  const registry = create_livehost_locus_registry_internal({
    maxLoci: 1, idleMs: 0, automaticSweep: false,
    create: () => ({
      activity: {
        snapshot: activity.public.snapshot,
        onChange: () => () => {
          stopping = registry.dispose();
          void stopping.catch(() => {});
          throw failure;
        },
      },
      dispose() { disposed += 1; activity.dispose(); },
    }),
  });
  const acquisition = await registry.acquire("reentrant-release");
  assert.ok(acquisition.ok);
  acquisition.value.release();
  const result = await registry.evict("reentrant-release");
  assert.equal(result.status, "failed");
  assert.ok(stopping);
  await assert.rejects(stopping, error =>
    error instanceof AggregateError && error.errors.length === 1 && error.errors[0] === failure);
  assert.deepEqual([disposed, activity.public.snapshot().state, registry.diagnostics().entryCount], [1, "disposed", 0]);
});

await check("retained aggregate session blocks registry eviction until expiry", async () => {
  const clock = controlled_schedule();
  const registry = create_livehost_locus_registry_internal({
    maxLoci: 1,
    idleMs: 100,
    create(key: string) {
      return create_locus_fixture({ ...authority_definitions_from_map_fixture(make_map(), test_application_catalog(make_map())), logicalMapId: key, sessions: { graceMs: 100, now: clock.now, schedule: clock.schedule, credential: () => "aggregate-credential-0004" } });
    },
  }, {
    now: clock.now,
    schedule: () => () => {},
  });
  const acquired = await registry.acquire("aggregate-session");
  assert.equal(acquired.ok, true);
  if (!acquired.ok) throw new Error("Expected aggregate authority acquisition.");
  const socket = socket_fixture();
  bind_locus_websocket(acquired.value.locus, socket.socket);
  await create_session(socket);
  acquired.value.release();
  socket.close();
  const busy = await registry.evict("aggregate-session");
  assert.equal(busy.status, "busy");
  if (busy.status === "busy") assert.ok(busy.blockers.includes("session"));
  clock.advance(100);
  assert.equal((await registry.evict("aggregate-session")).status, "evicted");
  await registry.dispose();
});

testEvents.terminal("pass");
process.stdout.write(`Hosted multi-library retained session activity checks passed (${checks}).\n`);

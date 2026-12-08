import { create_locus_fixture } from "./helpers/locus-definition-fixture.mts";
import { authority_definitions_from_map_fixture } from "./helpers/locus-definition-fixture.mts";
import { attach_locus_semantic_transport_internal } from "../src/api/locus/locus.transport.internal.ts";
import { bind_locus_websocket } from "../src/api/locus/locus.websocket.ts";
import assert from "node:assert/strict";
import { make_locus_session_manager, qualify_locus_session_options } from "../src/api/locus/locus.session.ts";
import { hsonLiveMap } from "../src/index.ts";
import { normalize_locus_effective_projection, make_locus_hosted_projection_policy } from "../src/api/locus/locus.projection.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { test } from "node:test";

await test("Session reentrancy preserves publication and authority boundaries", async () => {
  const map = hsonLiveMap.create({ state: { json: { value: "visible" } } });
  const aggregate = internal_livemap_aggregate_authority(map);
  const effective = await normalize_locus_effective_projection(make_locus_hosted_projection_policy(
    aggregate.hostedRegistry(), aggregate.hostedPosition().authority,
    [{ name: "state", ownership: "shared" }], undefined, () => ({ libraries: ["state"] })), { libraries: ["state"] });

  for (const terminal of ["revoke", "dispose", "goodbye", "expire"] as const) {
    let expire: (() => void) | undefined;
    const manager = make_locus_session_manager(qualify_locus_session_options({ credential: () => "reentrancy-credential-0001", schedule: (_delay, callback) => {
      expire = callback; return () => {};
    } }));
    const first = manager.create("one", true, { fence: () => {
      if (terminal === "revoke") manager.revoke("one");
      if (terminal === "dispose") manager.dispose();
      if (terminal === "goodbye") manager.goodbye("one", 1);
      if (terminal === "expire") { manager.detach("one", 1); expire?.(); }
    } }, undefined, effective);
    assert.ok(first.ok);
    const attached = manager.reattach("reentrancy-credential-0001", { fence: () => {} });
    assert.equal(attached.ok, false, terminal);
    assert.equal(manager.projection("one"), undefined, terminal);
    assert.equal(manager.is_active("one", 2), false, terminal);
    assert.equal(manager.debug().reattachmentCount, 0, terminal);
    manager.dispose();
  }
  {
    const manager = make_locus_session_manager(qualify_locus_session_options());
    const checks: string[] = [];
    manager.create("one", false, { fence: () => { checks.push("fence"); assert.equal(manager.projection("one"), undefined); } },
      undefined, effective);
    manager.onChange(event => { checks.push(event.kind); assert.equal(manager.projection("one"), undefined); });
    assert.equal(manager.revoke("one"), true);
    assert.deepEqual(checks, ["fence", "fenced", "revoked"]);
  }

  // Public capture and HTML cut are unavailable even inside the first fence
  // callback, before the revoked lifecycle notification is delivered.
  for (const transition of ["revoke", "dispose-manager", "dispose-locus"] as const) {
    const host = create_locus_fixture({ ...authority_definitions_from_map_fixture(hsonLiveMap.create({ page: { document: "<main/>" } }), [{ name: "page", ownership: "shared" }]), defaultProjection: { libraries: ["page"] }, authorizeProjection: () => ({ libraries: ["page"] }) });
    let retained: import("../src/types/locus.types.ts").LocusSession | undefined;
    let fences = 0;
    let callbackCaptureUnavailable = false;
    const first = attach_locus_semantic_transport_internal(host, { notice(frame) {
      if (frame.type !== "session-fenced" && frame.type !== "session-ended") return;
      fences += 1;
      if (transition === "revoke") {
        const unavailable = (capture: () => unknown) => {
          try { capture(); return false; }
          catch (cause) { return (cause as { code?: string }).code === "LOCUS_PROJECTION_UNAVAILABLE"; }
        };
        callbackCaptureUnavailable = frame.type === "session-ended" && unavailable(() => retained!.now())
          && unavailable(() => retained!.now({ html: "page" }));
      } else if (transition === "dispose-manager") host.session.dispose();
      else host.dispose();
    } });
    const created = await first.operations.submit({ type: "session-create", id: "first" });
    if (created.type !== "session-created") throw new Error("Expected a session.");
    retained = host.session.get(created.sessionId)!;
    let events = 0;
    const observerAvailability: boolean[] = [];
    host.session.onChange(event => {
      if (event.kind !== "fenced" && event.kind !== "revoked") return;
      events += 1;
      try { retained!.now(); observerAvailability.push(true); }
      catch { observerAvailability.push(false); }
    });
    if (transition === "revoke") {
      assert.equal(retained.revoke(), true);
      assert.equal(callbackCaptureUnavailable, true);
    } else {
      const replacement = attach_locus_semantic_transport_internal(host, { notice() {} });
      const pending = replacement.operations.submit({ type: "session-attach", id: "replacement", credential: created.credential });
      if (transition === "dispose-locus") await assert.rejects(pending, /closed/i);
      else assert.equal((await pending).type, "session-rejected");
      assert.equal(host.session.debug().reattachmentCount, 0);
      replacement.close();
    }
    assert.equal(fences, 1);
    assert.ok(events >= 1);
    assert.deepEqual(observerAvailability, Array(events).fill(false));
    assert.throws(() => retained.now(), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
    first.close(); host.dispose();
  }

  // Transport listener cleanup is externally callable before manager disposal.
  // Locus disposal must already fence every capability operation at that point.
  {
    const host = create_locus_fixture({ ...authority_definitions_from_map_fixture(hsonLiveMap.create({ state: { json: {} } }), [{ name: "state", ownership: "shared" }]), authorizeProjection: () => ({ libraries: ["state"] }) });
    const retained = await host.session.create({ libraries: ["state"] });
    let revoked: boolean | undefined;
    bind_locus_websocket(host, { send() {}, close() {},
      onMessage() { return () => { revoked = retained.revoke(); }; }, onClose() { return () => {}; } });
    host.dispose();
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(revoked, false);
    assert.throws(() => retained.now(), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
  }

  // A destination closed synchronously by an old fence or lifecycle observer
  // cannot become the manager's new live attachment.
  for (const closeAt of ["fence-notice", "fenced-listener", "attached-listener"] as const) {
    const scheduled: (() => void)[] = [];
    const host = create_locus_fixture({ ...authority_definitions_from_map_fixture(hsonLiveMap.create({ page: { document: "<main/>" } }), [{ name: "page", ownership: "shared" }]), defaultProjection: { libraries: ["page"] }, authorizeProjection: () => ({ libraries: ["page"] }), sessions: { schedule: (_delay, callback) => { scheduled.push(callback); return () => {}; } } });
    let closeDestination: (() => void) | undefined;
    let armed = true;
    const first = attach_locus_semantic_transport_internal(host, { notice(event) {
      if (event.type === "session-fenced" && closeAt === "fence-notice" && armed) closeDestination?.();
    } });
    const created = await first.operations.submit({ type: "session-create", id: "first" });
    if (created.type !== "session-created") throw new Error("Expected a session.");
    const { sessionId, credential } = created;
    const retained = host.session.get(sessionId)!;
    host.session.onChange(event => {
      if (!armed) return;
      if (closeAt === "fenced-listener" && event.kind === "fenced") closeDestination?.();
      if (closeAt === "attached-listener" && event.kind === "attached" && event.attachment === "reattached") {
        closeDestination?.();
      }
    });
    const destination = attach_locus_semantic_transport_internal(host, { notice() {} });
    closeDestination = destination.close;
    await assert.rejects(destination.operations.submit({ type: "session-attach", id: "closed-destination", credential }), /closed/i, closeAt);
    armed = false;
    const disconnected = host.session.debug().sessions.find(session => session.sessionId === sessionId);
    assert.equal(disconnected?.state, "disconnected", closeAt);
    assert.equal(disconnected.transportAttached, false, closeAt);
    assert.ok(disconnected.expiresAt !== undefined, closeAt);
    assert.equal(scheduled.length, 1, closeAt);
    assert.deepEqual(retained.now().libs.libraries.map(entry => entry.name), ["page"]);

    const valid = attach_locus_semantic_transport_internal(host, { notice() {} });
    const attached = await valid.operations.submit({ type: "session-attach", id: "valid-destination", credential });
    assert.equal(attached.type, "session-attached", closeAt);
    assert.equal(host.session.get(sessionId), retained);
    valid.close();
    scheduled.at(-1)?.();
    assert.equal(host.session.debug().sessions.some(session => session.sessionId === sessionId), false);
    assert.equal(host.session.debug().expiredSessionCount, 1);
    assert.throws(() => retained.now(), { code: "LOCUS_PROJECTION_UNAVAILABLE" });
    first.close(); host.dispose();
  }

  console.log("Session reentrancy checks passed.");
});

await test("a cancelled first lease and a forgotten credential cannot affect another attachment", async () => {
  const map = hsonLiveMap.create({ state: { json: {} } });
  const aggregate = internal_livemap_aggregate_authority(map);
  const effective = await normalize_locus_effective_projection(make_locus_hosted_projection_policy(
    aggregate.hostedRegistry(), aggregate.hostedPosition().authority,
    [{ name: "state", ownership: "shared" }], undefined, () => ({ libraries: ["state"] })), { libraries: ["state"] });
  const scheduled: (() => void)[] = [];
  const manager = make_locus_session_manager(qualify_locus_session_options({ schedule(_delay, callback) {
    scheduled.push(callback);
    return () => {};
  } }));
  const context = { principalId: "owner" };
  const first = manager.create("first", true, undefined, context, effective);
  assert.ok(first.ok && first.value.credential);
  const key = manager.key("first");
  assert.ok(key);
  manager.lease_initial("first", key);
  assert.equal(manager.debug().sessions[0]?.state, "issued");
  assert.equal(manager.debug().sessions[0]?.transportAttached, false);
  const events: string[] = [];
  manager.onChange(event => events.push(event.kind));
  const attached = manager.reattach(first.value.credential, { fence() {} }, context);
  assert.ok(attached.ok);
  assert.equal(attached.value.epoch, 1);
  assert.deepEqual(events, ["attached"]);
  assert.equal(manager.debug().reattachmentCount, 0);
  scheduled[0]?.();
  assert.equal(manager.is_active("first", 1), true);
  manager.detach("first", 1);
  scheduled[1]?.();
  assert.equal(manager.debug().sessions.length, 0);

  const next = manager.create("second", true, { fence() { assert.fail("Unrelated attachment was fenced"); } }, context);
  assert.ok(next.ok && next.value.credential !== first.value.credential);
  assert.equal(manager.credential_gone(first.value.credential, context), true);
  assert.equal(manager.credential_gone(first.value.credential, { principalId: "other" }), false);
  assert.equal(manager.credential_gone(first.value.credential + "a", context), false);
  const unavailable = manager.reattach(first.value.credential, { fence() {} }, context);
  assert.ok(!unavailable.ok);
  assert.equal(unavailable.error.code, "LOCUS_SESSION_ALREADY_GONE");
  assert.equal(manager.is_active("second", 1), true);
  manager.dispose();
  assert.equal(manager.debug().sessions.length, 0);
});

await test("custom credential proof remains qualified after closing Session admission", () => {
  const credential = "configured-stage-iii-credential-\uD800";
  const manager = make_locus_session_manager(qualify_locus_session_options({ credential: () => credential }));
  const owner = { principalId: "owner" };
  const issued = manager.create("one", true, undefined, owner);
  assert.ok(issued.ok);
  assert.equal(issued.value.credential, credential);
  assert.equal(manager.revoke("one"), true);
  assert.throws(() => manager.create("two", true, undefined, owner), /duplicate/);
  manager.dispose();
  assert.equal(manager.debug().sessions.length, 0);
  assert.equal(manager.credential_gone(credential, owner), true);
  assert.equal(manager.credential_gone(credential, { principalId: "other" }), false);
  assert.equal(manager.credential_gone("configured-stage-iii-credential-\uD801", owner), false);
  assert.equal(manager.credential_gone("configured-stage-iii-credential-\uFFFD", owner), false);
});

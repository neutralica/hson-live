import assert from "node:assert/strict";
import { test } from "node:test";
import { activate_interactions, add_interaction, hsonLiveTree } from "../src/index.ts";
import { decode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { ordered_projected_value_at } from "../src/core/ordered-projected-value-mutation.ts";
import type { OrderedProjectedValue } from "../src/core/ordered-projected-value.ts";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.ts";
import { interaction_descriptors_from_root } from "../src/internal/interaction-partitions.ts";
import { open_test_projected_replica } from "./helpers/authority-current.mts";
import { local_initializers } from "./helpers/client-projection.mts";
import { install_fake_document } from "./helpers/fake-document.mts";

import { mixed_publications, registration } from "./fixtures/livemap-mixed-observation-cases.mts";

type Replica = ReturnType<typeof open_test_projected_replica>;
type Commit = Parameters<Replica["replayHosted"]>[0];

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (key, entry) => key === "$_quid" ? undefined : entry));
const descriptors = (root: Parameters<typeof projected_value_from_hson_node>[0]) =>
  interaction_descriptors_from_root(projected_value_from_hson_node(root));

test("mixed projected reception keeps rejection, acceptance and local observation distinct", async t => {
  const { start, first, next, cut, nextCut } = await mixed_publications();
  const local = local_initializers({
    panel: { document: '<aside <button id="panel-button"/>/>' },
    other: { document: '<aside <button id="other-button"/>/>' },
    draft: { json: { text: "independent" } },
  });

  function receiver() {
    const replica = open_test_projected_replica(start, local);
    const map = replica.map!;
    const authority = internal_livemap_aggregate_authority(map);
    const identity = (name: string) => authority.libraryBindings().find(binding => binding.name === name)!.identity;
    const panel = map.doc.must("panel"), other = map.doc.must("other");
    const page = identity("page"), panelId = identity("panel"), otherId = identity("other");
    const entries = () => descriptors(authority.systemRoot(authority.interactionSystem()!));
    add_interaction(map, registration("PANEL", "panel", panel.root()));
    add_interaction(map, registration("OTHER", "other", other.root()));
    add_interaction(map, registration("PANEL_SECOND", "panel", panel.root()));
    let actions = 0;
    map.actions.define("PANEL", () => { actions += 1; });
    const localEvents = entries().slice(1);
    const localRoots = [authority.root(panelId), authority.root(otherId)];
    const predecessor = () => ({
      mapRevision: map.rev, projectedRevision: replica.clientProjection()?.revision,
      page: authority.root(page), overlay: authority.documentOverlay(page),
      epoch: authority.identityEpoch().current(), ledger: authority.identityEpoch().issued(),
      events: entries(), draft: map.data.must("draft").snap([]),
    });
    const accept = (commit: Commit) => replica.replayHosted(commit, commit.prevRev);
    const accepted = async (expected: typeof cut) => {
      assert.equal(replica.clientProjection()?.revision, expected.revision);
      const root = plain(authority.root(page));
      assert.deepEqual(root, plain(decode_hosted_root(expected.libraries.find(entry => entry.name === "page")!.root)));
      const sharedEvents = entries().slice(0, 1);
      assert.deepEqual(sharedEvents, descriptors(decode_hosted_root(expected.system!.interactions)));
      assert.deepEqual(entries().slice(1), localEvents);
      assert.equal(authority.root(panelId), localRoots[0]);
      assert.equal(authority.root(otherId), localRoots[1]);
      assert.deepEqual(map.data.must("draft").snap([]), { text: "independent" });
      const priorActions = actions;
      assert.equal((await map.actions.trigger("PANEL")).ok, true);
      assert.equal(actions, priorActions + 1);
      return { root, sharedEvents };
    };
    return { replica, map, authority, panel, panelId, otherId, accept, accepted, predecessor };
  }

  await t.test("active attachment matches the unobserved control and accepts the next ordered move", async () => {
    let control: Awaited<ReturnType<ReturnType<typeof receiver>["accepted"]>>;
    for (const observing of [false, true]) {
      const r = receiver();
      if (observing) install_fake_document();
      const mount = observing ? hsonLiveTree.attach(r.panel) : undefined;
      const off = mount === undefined ? undefined : activate_interactions({ map: r.map, tree: mount.currentRoot()!, document: "panel" });
      try {
        const predecessor = r.predecessor();
        if (observing) {
          const malformed = { ...first, operations: [...first.operations, { domain: "invalid" }] };
          assert.throws(() => r.accept(malformed as Commit), /missing or unexpected fields/);
          assert.deepEqual(r.predecessor(), predecessor);
          assert.equal(r.predecessor().page, predecessor.page);
          assert.equal(r.predecessor().overlay, predecessor.overlay);
        }
        assert.equal(r.accept(first), predecessor.mapRevision + 1);
        const successor = await r.accepted(cut);
        if (observing) assert.deepEqual(successor, control!);
        else control = successor;
        assert.equal(r.accept(next), predecessor.mapRevision + 2);
        await r.accepted(nextCut);
        if (mount !== undefined) {
          assert.equal(mount.realization?.status, "active");
          assert.equal(mount.realization?.realizedRevision, r.map.rev);
        }
      } finally {
        off?.();
        mount?.disposeAttachment();
        r.replica.dispose();
      }
    }
  });

  await t.test("a successor consequence preparation failure leaves an exact retryable predecessor", async sub => {
    const r = receiver();
    let callbacks = 0;
    const projectedPositions: number[] = [];
    const stop = r.authority.observeLocalDocument(r.panelId, () => { callbacks += 1; });
    const stopReceiving = r.authority.observeReceivingConsequences(borrow => {
      projectedPositions.push(borrow.read().after.revision);
    });
    const initial = r.predecessor();
    const freeze = Object.freeze;
    try {
      for (const phase of ["local Document version", "projected publication"]) {
        const fault = new Error(`injected ${phase} preparation failure`);
        let versionCount = 0;
        const injection = sub.mock.method(Object, "freeze", (value: unknown) => {
          if (typeof value === "object" && value !== null) {
            if (phase === "local Document version" && "binding" in value && "overlay" in value
              && (value.binding as { identity?: object }).identity === r.panelId && ++versionCount === 2) throw fault;
            if (phase === "projected publication" && "kind" in value && value.kind === "update"
              && "owner" in value && value.owner === r.authority && "delivery" in value) throw fault;
          }
          return freeze(value);
        });
        try {
          assert.throws(() => r.accept(first), { code: "LIVEMAP_TRANSITION_INVALID", cause: fault });
        } finally { injection.mock.restore(); }
        assert.equal(callbacks, 0);
        assert.deepEqual(projectedPositions, []);
        const after = r.predecessor();
        assert.deepEqual(after, initial);
        assert.equal(after.page, initial.page);
        assert.equal(after.overlay, initial.overlay);
        assert.equal(after.epoch, initial.epoch);
        assert.equal(after.ledger, initial.ledger);
      }
      assert.equal(r.accept(first), initial.mapRevision + 1);
      await r.accepted(cut);
      assert.equal(callbacks, 1);
      assert.deepEqual(projectedPositions, [cut.revision]);
    } finally {
      stopReceiving();
      stop();
      r.replica.dispose();
    }
  });

  await t.test("callback failure is reported after acceptance, and reentrant local registration stays partitioned", async () => {
    const r = receiver();
    install_fake_document();
    const projected = hsonLiveTree.attach(r.map.doc.must("page"));
    const previousReporter = Object.getOwnPropertyDescriptor(globalThis, "reportError");
    const reports: unknown[] = [];
    Object.defineProperty(globalThis, "reportError", { configurable: true, value: (error: unknown) => { reports.push(error); } });
    const calls: unknown[] = [];
    const ids = (values: readonly OrderedProjectedValue[]) =>
      values.map(value => ordered_projected_value_at(value, ["id"]));
    const fault = new Error("local observer threw after observing the accepted successor");
    let reentered = false;
    const stopPanel = r.authority.observeLocalDocument(r.panelId, borrow => {
      const { events, after } = borrow.read();
      calls.push(["panel", after.mapRevision, ids(events!.before), ids(events!.after)]);
      if (reentered) return;
      reentered = true;
      assert.equal(r.replica.clientProjection()?.revision, cut.revision);
      add_interaction(r.map, registration("OTHER_SECOND", "other", r.map.doc.must("other").root()));
      assert.equal(borrow.read().after, after, "another local partition may advance during this borrow");
      throw fault;
    });
    const stopOther = r.authority.observeLocalDocument(r.otherId, borrow => {
      const { events, after } = borrow.read();
      calls.push(["other", after.mapRevision, ids(events!.before), ids(events!.after)]);
    });
    const projectedPositions: number[][] = [];
    const stopReceiving = r.authority.observeReceivingConsequences(borrow => {
      const { before, after } = borrow.read();
      projectedPositions.push([before.revision, after.revision]);
    });
    try {
      const prior = r.map.rev;
      assert.equal(r.accept(first), prior + 1);
      assert.deepEqual(calls, [
        ["panel", prior + 1, ["PANEL", "PANEL_SECOND"], ["PANEL", "PANEL_SECOND"]],
        ["panel", prior + 2, ["PANEL", "PANEL_SECOND"], ["PANEL", "PANEL_SECOND"]],
        ["other", prior + 2, ["OTHER"], ["OTHER", "OTHER_SECOND"]],
      ]);
      assert.deepEqual(projectedPositions, [[start.revision, cut.revision]]);
      assert.equal(projected.realization?.status, "active");
      assert.equal(projected.realization?.realizedRevision, prior + 1);
      assert.equal(reports.length, 1);
      assert.match((reports[0] as Error).message, /observer failed after state acceptance/);
      assert.equal((reports[0] as Error).cause, fault);
      assert.equal(r.accept(next), prior + 3);
      assert.equal(r.replica.clientProjection()?.revision, nextCut.revision);
      assert.deepEqual(calls.slice(3), [
        ["panel", prior + 3, ["PANEL", "PANEL_SECOND"], ["PANEL", "PANEL_SECOND"]],
        ["other", prior + 3, ["OTHER", "OTHER_SECOND"], ["OTHER", "OTHER_SECOND"]],
      ]);
      assert.deepEqual(projectedPositions, [[start.revision, cut.revision], [cut.revision, nextCut.revision]]);
      assert.equal(projected.realization?.status, "active");
      assert.equal(projected.realization?.realizedRevision, prior + 3);
      assert.equal(reports.length, 1);
    } finally {
      stopReceiving();
      stopOther();
      stopPanel();
      projected.disposeAttachment();
      r.replica.dispose();
      if (previousReporter === undefined) Reflect.deleteProperty(globalThis, "reportError");
      else Object.defineProperty(globalThis, "reportError", previousReporter);
    }
  });

  await t.test("reentrant local identity acquisition preserves the projected attachment's ordered realization", () => {
    const r = receiver();
    install_fake_document();
    const projected = hsonLiveTree.attach(r.map.doc.must("page"));
    const other = hsonLiveTree.attach(r.map.doc.must("other"));
    const button = other.currentRoot()!.find.byId("other-button")!;
    let quid: string | undefined;
    const prior = r.map.rev;
    const stop = r.authority.observeLocalDocument(r.panelId, borrow => {
      const position = borrow.read().after;
      if (quid === undefined) quid = button.quid;
      assert.equal(borrow.read().after, position);
    });
    try {
      for (const [index, commit] of [first, next].entries()) {
        assert.equal(r.accept(commit), prior + index + 1);
        assert.equal(r.replica.clientProjection()?.revision, commit.rev);
        assert.equal(projected.realization?.status, "active");
        assert.equal(projected.realization?.realizedRevision, r.map.rev);
      }
      assert.ok(quid);
      assert.equal(other.currentRoot()!.find.byId("other-button")!.quid, quid);
    } finally {
      stop();
      other.disposeAttachment();
      projected.disposeAttachment();
      r.replica.dispose();
    }
  });
});

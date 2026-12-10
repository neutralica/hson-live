import assert from "node:assert/strict";
import { is_Node, is_ordinary_element_node } from "../../src/core/node-guards.ts";
import type { HsonNode, ReadonlyHsonNode, Primitive } from "../../src/core/types.ts";
import type { LiveMapDocumentPath } from "../../src/types/livemap.types.ts";
import type { InternalLiveMapAggregateAuthority } from "../../src/api/livemap/livemap.internal.ts";
import { map_receiving_subject, type ReceivingConsequence, type ReceivingConsequenceBorrow, type ReceivingDocumentConsequence } from "../../src/api/livemap/livemap.receiving-consequence.ts";
import { clone_livemap_document_exact_view, livemap_document_identity_effects_for } from "../../src/api/livemap/livemap.document.identity.ts";
import { find_document_node_path, resolve_document_path, validate_document_path as path } from "../../src/api/livemap/livemap.document.path.ts";
import type { DocumentGraphOp } from "../../src/api/livemap/livemap.document.lineage.ts";
import { link_node_to_el } from "../../src/api/livetree/utils/node-map-helpers.ts";
import { plan_document_structural_transaction } from "../../src/api/mirror/mirror.document.structure.ts";
import { FakeElement } from "./fake-document.mts";

export function observe_consequences(authority: InternalLiveMapAggregateAuthority) {
  const borrows: ReceivingConsequenceBorrow[] = [];
  let inspect: ((value: ReceivingConsequence) => void) | undefined;
  let failure: unknown;
  const stop = authority.observeReceivingConsequences(borrow => {
    borrows.push(borrow);
    try { inspect?.(borrow.read()); } catch (cause) { failure = cause; }
  });
  return {
    get count() { if (failure !== undefined) throw failure; return borrows.length; },
    inspect(next: (value: ReceivingConsequence) => void) { inspect = next; },
    expired() {
      if (failure !== undefined) throw failure;
      for (const borrow of borrows) assert.throws(() => borrow.read(), /borrow has ended/);
    },
    stop,
  };
}

function visit(root: ReadonlyHsonNode | Primitive, action: (value: ReadonlyHsonNode | Primitive, coordinate: LiveMapDocumentPath) => void,
  coordinate = path([])): void {
  action(root, coordinate);
  if (is_Node(root)) root.$_content.forEach((value, index) => visit(value, action, path([...coordinate, index])));
}

/** Independent expectation enumerated from the exact old/new canonical roots, including every primitive. */
export function assert_correspondence(document: ReceivingDocumentConsequence,
  expected: (coordinate: LiveMapDocumentPath) => LiveMapDocumentPath | undefined): void {
  assert.ok(document.before && document.after);
  const retained = new Map<string, LiveMapDocumentPath>();
  visit(document.before.root, (before, coordinate) => {
    const wanted = expected(coordinate);
    assert.deepEqual(map_receiving_subject(document, coordinate), wanted, `old occurrence ${coordinate}`);
    if (wanted !== undefined) {
      const next = resolve_document_path(document.after!.root, "document", wanted);
      if (is_Node(before)) assert.ok(is_Node(next));
      assert.ok(!retained.has(JSON.stringify(wanted)), "correspondence is injective");
      retained.set(JSON.stringify(wanted), coordinate);
    }
  });
  visit(document.after.root, (_after, coordinate) => {
    assert.deepEqual(map_receiving_subject(document, coordinate, true), retained.get(JSON.stringify(coordinate)),
      `new occurrence ${coordinate}`);
  });
}

/** Compare actual existing planner's mounted owners and direct canonical edges. */
export function compare_planner(authority: InternalLiveMapAggregateAuthority, document: ReceivingDocumentConsequence,
  commit: Parameters<InternalLiveMapAggregateAuthority["documentCommitFor"]>[1], hint: HsonNode, expectedOwners: readonly LiveMapDocumentPath[]): void {
  assert.ok(document.before && document.after);
  const identity = document.before.binding.identity;
  const documentCommit = authority.documentCommitFor(identity, commit);
  assert.ok(documentCommit);
  // The planner receives an independent projected graph, as in Mirror.
  assert.equal(document.before.root, hint);
  const projected = structuredClone(hint);
  const trustedBefore = document.before;
  const quids = new Map<ReadonlyHsonNode, string>();
  visit(projected, (node, coordinate) => {
    if (!is_ordinary_element_node(node)) return;
    link_node_to_el(node, new FakeElement(node.$_tag) as unknown as Element);
    const quid = trustedBefore.overlay.quidAtPath(coordinate);
    if (quid !== undefined) quids.set(node, quid);
  });
  const final = clone_livemap_document_exact_view(authority.root(identity), "document", document.after.overlay);
  const effects = livemap_document_identity_effects_for(documentCommit) ?? [];
  const operations = documentCommit.ops.filter((operation): operation is DocumentGraphOp =>
    operation.op !== "ensure-quid" || !("projected" in operation.target));
  assert.equal(operations.length, documentCommit.ops.length);
  const plan = plan_document_structural_transaction(projected, final, operations, node => quids.get(node),
    new Set(effects.filter(effect => effect.kind === "introduced").map(effect => effect.quid)));
  assert.deepEqual(plan.affectedOwners.map(node => find_document_node_path(projected, "document", node)), expectedOwners);
  const observed = document.graph.flatMap(step => step.owners ?? []).filter(owner =>
    is_ordinary_element_node(resolve_document_path(document.before!.root, "document", owner.before.path)));
  assert.deepEqual(observed.map(owner => owner.before.path), expectedOwners);
  for (const owner of observed) {
    const before: ReadonlyHsonNode | Primitive = resolve_document_path(document.before.root, "document", owner.before.path);
    const after: ReadonlyHsonNode | Primitive = resolve_document_path(document.after.root, "document", owner.after.path);
    assert.ok(is_Node(before) && is_Node(after));
    assert.equal(owner.before.edges, before.$_content);
    assert.equal(owner.after.edges, after.$_content);
  }
}

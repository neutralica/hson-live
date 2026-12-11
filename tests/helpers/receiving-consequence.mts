import assert from "node:assert/strict";
import { is_Node, is_ordinary_element_node } from "../../src/core/node-guards.ts";
import type { HsonNode, ReadonlyHsonNode, Primitive } from "../../src/core/types.ts";
import type { LiveMapDocumentPath } from "../../src/types/livemap.types.ts";
import type { InternalLiveMapAggregateAuthority } from "../../src/api/livemap/livemap.internal.ts";
import { map_receiving_subject, type ReceivingConsequence, type ReceivingConsequenceBorrow, type ReceivingDocumentConsequence } from "../../src/api/livemap/livemap.receiving-consequence.ts";
import { resolve_document_path, validate_document_path as path } from "../../src/api/livemap/livemap.document.path.ts";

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

/** Check the receiving consequence against independently specified canonical owners and edges. */
export function assert_affected_owners(authority: InternalLiveMapAggregateAuthority, document: ReceivingDocumentConsequence,
  commit: Parameters<InternalLiveMapAggregateAuthority["documentCommitFor"]>[1], hint: HsonNode, expectedOwners: readonly LiveMapDocumentPath[]): void {
  assert.ok(document.before && document.after);
  assert.equal(document.before.root, hint);
  assert.ok(authority.documentCommitFor(document.before.binding.identity, commit));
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

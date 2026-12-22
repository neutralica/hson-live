import type { ReceivingConsequence, ReceivingConsequenceBorrow, ReceivingDocumentConsequence,
  ReceivingDocumentVersion, ReceivingPosition } from "./livemap.receiving-consequence.js";
import { LiveMapTransitionError } from "./livemap.authority.js";
import type { HsonNode } from "../../core/types.js";

type Queue = (deliver: () => void, installed?: () => void) => void;
/** Preserve strict delivery and qualified continuity for a composed LiveMap. */
export function make_receiving_data_control(enqueuePublication: Queue) {
  // Cut and progress borrows cover the whole installed position, including
  // local identities. Keep that position reserved through FIFO delivery even
  // when nested inside an earlier observer. Authority may still supersede it.
  let strictPublications = 0;
  function assert_local_publication_allowed(): void {
    if (strictPublications !== 0) throw new LiveMapTransitionError(
      "LIVEMAP_MANAGED_MUTATION_REJECTED", "Local mutation during strict receiving publication.");
  }

  function enqueue_strict_publication(installed: () => void, deliver: () => void): void {
    strictPublications++;
    let pending = true;
    const release = () => { if (pending) strictPublications--; pending = false; };
    try {
      enqueuePublication(() => {
        if (!pending) return;
        try { deliver(); } finally { release(); }
      }, installed);
    } catch (error) { release(); throw error; }
  }

  // A nested installation can displace a notification before a native owner
  // receives it. Keep weak placement evidence only until this FIFO drains.
  // A reset, grant change or missing endpoint always ends this proof.
  let missed: Map<object, WeakRef<ReceivingConsequence>> | undefined;
  function requalify(borrow: ReceivingConsequenceBorrow, previous: ReceivingPosition, prior: HsonNode | undefined,
    current: ReceivingDocumentVersion,
    observe: (events: NonNullable<ReceivingConsequence["events"]>, change?: ReceivingDocumentConsequence) => void,
  ): ReceivingConsequence | undefined {
    const accepted = borrow.read();
    const sameAuthority = ({ authority }: ReceivingPosition) => authority !== undefined
      && authority.logicalMapId === previous.authority?.logicalMapId
      && authority.incarnationId === previous.authority.incarnationId;
    if (!missed || !prior || !sameAuthority(accepted.after)) return;
    const chain = [accepted];
    for (let step = accepted; step.before.generation !== previous.generation;) {
      const earlier = missed.get(step.before.generation)?.deref();
      if (!earlier || !sameAuthority(earlier.after) || earlier.owner !== accepted.owner
        || earlier.delivery?.after.digest !== step.delivery?.before.digest
        || earlier.delivery?.after.sequence !== step.delivery?.before.sequence || chain.length > missed.size) return;
      chain.push(earlier);
      step = earlier;
    }
    const transitions: { item: ReceivingConsequence; change?: ReceivingDocumentConsequence }[] = [];
    let root: ReceivingDocumentVersion["root"] = prior;
    let first: ReceivingDocumentVersion | undefined, last: ReceivingDocumentVersion | undefined;
    for (const item of chain.reverse()) {
      if (item.kind !== "update" && item.kind !== "progress" && item.kind !== "cut") return;
      const change = item.documents.find(c => (c.before ?? c.after)?.binding.identity === current.binding.identity);
      // Only a retained flat cut carries the same subject lifetime. Restored
      // scoped cuts can have the same shape with an entirely new overlay.
      if (item.kind === "cut" && (!change?.before || !change.after || change.before.root !== change.after.root
        || change.before.overlay !== change.after.overlay || change.before.scopes !== change.after.scopes)) return;
      if (change) {
        if (change.before?.root !== root || change.after?.binding.identity !== current.binding.identity
          || change.reset || change.graph.some(s => s.effect?.kind === "replace-root")
          || last && (last.overlay !== change.before.overlay || last.css !== change.before.css
            || last.scopes !== change.before.scopes)) return;
        first ??= change.before;
        last = change.after;
        root = last.root;
      }
      transitions.push({ item, change });
    }
    if (root !== current.root || last && (last.overlay !== current.overlay || last.css !== current.css
      || last.scopes !== current.scopes)) return;
    // Qualify Event lifetime in order, including removals followed by adds.
    // Only the current graph and resources can be installed by the attachment.
    let events: ReceivingConsequence["events"];
    for (const { item, change } of transitions) if (item.events) {
      borrow.read();
      observe(item.events, change);
      events = { before: [], after: item.events.after };
    }
    borrow.read();
    // Replay canonical path effects and explicit lineage. Do not transfer
    // intermediate child edges or use an intermediate placement optimization.
    const graph = transitions.flatMap(({ change }) => change?.graph.map(({ index, effect, lineage }) =>
      ({ index, effect, lineage })) ?? []);
    const css = transitions.flatMap(({ item, change }) =>
      item.kind === "cut" && change?.before && change.after && change.before.css !== change.after.css
        ? [{ before: change.before.css, after: change.after.css }] : change?.css ?? []);
    return { ...accepted, before: previous, kind: "update", events,
      documents: first === undefined ? [] : [{ before: first, after: current, graph, css }] };
  }

  return {
    requalify,
    displaced(value: ReceivingConsequence) {
      if (value.kind === "progress" || value.kind === "update" || value.kind === "cut") {
        (missed ??= new Map()).set(value.after.generation, new WeakRef(value));
      }
    },
    endTurn() { missed = undefined; },
    assertLocal: assert_local_publication_allowed,
    publish: enqueue_strict_publication,
  };
}

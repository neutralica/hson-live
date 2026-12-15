import type { ReceivingConsequence, ReceivingConsequenceBorrow, ReceivingDocumentConsequence,
  ReceivingDocumentVersion, ReceivingPosition } from "./livemap.receiving-consequence.js";
import { LiveMapTransitionError } from "./livemap.authority.js";
import { must_live_path } from "./livemap.guard.js";
import { project_live_path } from "./livemap.editor.js";
import { hson_data_from_value, type HsonDataValue } from "../data/hson-data.js";
import type { HsonNode } from "../../core/types.js";
import type { LivePath } from "../../types/livemap.types.js";
import type { LiveMapAggregateCommit, LiveMapLibraryIdentity, LiveMapStructuralTarget } from "./livemap.library.js";

type Queue = (deliver: () => void, installed?: () => void) => void;
type Check = () => void;
type Session = Readonly<{
  grantInvalidated: boolean;
  captureCssActionPosition(): Readonly<{ assertCurrent: Check }>;
  replica: Readonly<{ ready: boolean; onStateChange: (listener: () => void) => () => void }>;
}>;
type Endpoint = Readonly<{ library: LiveMapLibraryIdentity; path: LivePath }>;
type Reading = Readonly<{ kind: "present"; index: number; value: HsonDataValue }>
  | Readonly<{ kind: "invalid"; index: number }> | Readonly<{ kind: "unavailable" }>;

/** Private, already authorized Data operands. No source, evaluator or callback in a plan. */
export type BindReceivingSelection = (owner: object, local: Endpoint, collection: Endpoint, member?: LivePath, session?: Session) => Readonly<{
  read(): Reading;
  capture(qualified?: () => boolean): (index: number) => LiveMapAggregateCommit;
  dispose(): void;
}>;

type Access = {
  operand(endpoint: Endpoint, projected: boolean): LiveMapStructuralTarget;
  root(library: LiveMapLibraryIdentity): HsonNode;
  position(): Check;
  set(target: LiveMapStructuralTarget, index: number, current: Check): LiveMapAggregateCommit;
};

type Active = {
  local: LiveMapStructuralTarget;
  source: LiveMapStructuralTarget;
  validate(root: HsonNode): void;
  retire(): void;
};

function ordinal(root: HsonNode, path: LivePath): number {
  const index = project_live_path(root, path);
  if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0 || Object.is(index, -0)) {
    throw new Error("Receiving selection requires a non-negative ordinal.");
  }
  return index;
}

type Completion = ReturnType<ReturnType<BindReceivingSelection>["capture"]>;
type Slot = { current?: ReturnType<BindReceivingSelection> & { pending: WeakMap<object, Completion> } };

// Keep the externally retained closures outside the scope owning roots. A
// retired handle and even an abandoned completion must release the aggregate.
function one_shot(slot: Slot | undefined, key: object): Completion {
  return index => {
    const pending = slot?.current?.pending;
    const work = pending?.get(key);
    slot = undefined;
    if (!work) throw new Error("Retired or consumed receiving completion.");
    pending!.delete(key);
    return work(index);
  };
}

function handle(slot: Slot): ReturnType<BindReceivingSelection> {
  return Object.freeze({
    read(): Reading { return slot.current?.read() ?? { kind: "unavailable" }; },
    capture(qualified?: () => boolean) {
      const control = slot.current;
      if (!control) throw new Error("Retired receiving selection.");
      const key = {};
      control.pending.set(key, control.capture(qualified));
      return one_shot(slot, key);
    },
    dispose() { slot.current?.dispose(); },
  });
}

/** One control per composed LiveMap. No stored copies of Data or selected results. */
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

  const active = new Set<Active>();
  function bind(access: Access, input: Endpoint, collection: Endpoint, member: LivePath = [], session?: Session) {
    const current = access.position();
    const local = access.operand(input, false), source = access.operand(collection, true);
    const tail = [...must_live_path(member)];
    const slot: Slot = {};
    let unsubscribe: (() => void) | undefined;
    current();
    ordinal(access.root(local.library), local.path);

    // Resolve against the installed roots at read time. A successor cannot
    // be vetoed by a local read, nor can a previous selection remain current.
    function select(index: number) {
      return project_live_path(access.root(source.library), [...source.path, index, ...tail]);
    }
    const dependency: Active = {
      local, source,
      validate(root) {
        const index = ordinal(root, local.path);
        // An unchanged preference may remain out of range after a remote
        // change. Independent local writes and genuine no-ops remain legal.
        if (index !== ordinal(access.root(local.library), local.path) && (session?.grantInvalidated || select(index) === undefined)) {
          throw new Error("Invalid receiving selection.");
        }
      },
      retire() {
        slot.current = undefined;
        active.delete(dependency);
        unsubscribe?.();
      },
    };
    const check = () => {
      if (!active.has(dependency) || session && (!session.replica.ready || session.grantInvalidated)) {
        throw new Error("Receiving selection is not active.");
      }
      assert_local_publication_allowed();
    };
    function read(): Reading {
      if (!active.has(dependency) || session?.grantInvalidated) return { kind: "unavailable" };
      const index = ordinal(access.root(local.library), local.path);
      const value = select(index);
      return value === undefined ? { kind: "invalid", index }
        : { kind: "present", index, value: hson_data_from_value(value) };
    }
    function capture(qualified?: () => boolean) {
      check();
      const position = access.position(), pending = slot.current?.pending;
      // Echo already qualifies session epoch, digest and projection sequence
      // for CSS dispatch. Grant-only changes need not advance either revision.
      const projection = session?.captureCssActionPosition();
      function verify() {
        check();
        position();
        if (qualified !== undefined && qualified() !== true) throw new Error("Unqualified receiving subject.");
        // Native inspection can itself install, retire or dispose.
        projection?.assertCurrent();
        if (slot.current?.pending !== pending) throw new Error("Receiving invocation interrupted.");
        position();
        check();
      }
      verify();
      return (index: number) => {
        if (!Number.isSafeInteger(index) || index < 0 || Object.is(index, -0)) throw new Error("Invalid receiving ordinal.");
        verify();
        return access.set(local, index, verify);
      };
    }
    current();
    assert_local_publication_allowed();
    active.add(dependency);
    slot.current = { read, capture, dispose: dependency.retire, pending: new WeakMap() };
    // A lost or replaced connection ends work even at the same revision.
    // Preserve the independent preference. Echo's current grant controls reads.
    unsubscribe = session?.replica.onStateChange(() => {
      if (slot.current) slot.current.pending = new WeakMap();
    });
    return handle(slot);
  }

  return {
    requalify,
    displaced(value: ReceivingConsequence) {
      if (value.kind === "progress" || value.kind === "update" || value.kind === "cut") {
        (missed ??= new Map()).set(value.after.generation, new WeakRef(value));
      }
    },
    endTurn() { missed = undefined; },
    bind, assertLocal: assert_local_publication_allowed, publish: enqueue_strict_publication,
    validate(candidates: ReadonlyMap<object, { root: HsonNode }>) {
      assert_local_publication_allowed();
      for (const dependency of active) {
        const { library } = dependency.local;
        const candidate = candidates.get(library);
        if (candidate) dependency.validate(candidate.root);
      }
    },
    retire(identity: LiveMapLibraryIdentity) {
      for (const plan of active) if (plan.source.library === identity || plan.local.library === identity) plan.retire();
    },
    release() { missed = undefined; for (const plan of active) plan.retire(); },
  };
}

import { hson_data_value } from "../api/data/hson-data.js";
import { optional_ordered_projected_value_equal, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import type { ExecutableDefinition, ExecutableDestination, ExecutableInvocation } from "./executable-invocation.js";
import { admit_executable_result } from "./executable-invocation.js";

type SiteIdentity = ExecutableDestination | symbol;
type ReadProof<Site extends SiteIdentity> = Readonly<{
  producers: readonly (readonly [Lane<Site>, number])[];
  provenance: readonly object[];
}>;
type Owner<Site extends SiteIdentity> = Readonly<{
  admit(site: Site): ExecutableInvocation;
  ready?(): boolean;
  replacePending?: true;
  fail?(site: Site): void;
  /** An admitted owner validates the complete candidate, then calls installed before notifying observers. */
  publish(site: Site, value: OrderedProjectedValue, assertCurrent: () => void, installed: () => void): void;
  /** Withdraw all result visibility and choose independently authorized fallback material. */
  withdraw?(sites: readonly Site[]): void;
  report(site: Site, cause: unknown): void;
}>;
type Attempt = {
  publish?: (value: unknown) => void | Promise<void>;
  held?: (resume: boolean) => void;
  finish?: (error?: Readonly<{ cause: unknown }>) => void;
  cancel?: () => void;
};
type Lane<Site extends SiteIdentity> = {
  site: Site;
  invocation: ExecutableInvocation;
  prerequisites: Set<Lane<Site>>;
  generation: number;
  accepted: number;
  publication: number;
  inputs?: readonly (OrderedProjectedValue | undefined)[];
  proofs?: readonly ReadProof<Site>[];
  eligible?: boolean;
  attempt?: Attempt;
  demand: boolean;
  failure?: (resume: boolean) => void;
};

/** A private executable receiving graph. It holds proofs and demand, while the receiving owner holds values. */
export function executable_receiving<Site extends SiteIdentity>(sites: readonly Site[], owner: Owner<Site>) {
  const key = (site: SiteIdentity) => typeof site === "symbol" ? site : JSON.stringify([site.library, site.key]);
  let lanes = new Map<string | symbol, Lane<Site>>();
  let order: Lane<Site>[] = [];
  let active = true, scheduled = false, paused = false;

  function reconcile(successor: readonly Site[]) {
    if (!active) return;
    if (successor.length > 256) throw new TypeError("Too many executable receiving fields.");
    const next = new Map<string | symbol, Lane<Site>>();
    for (const site of successor) {
      const address = key(site);
      if (next.has(address)) throw new TypeError(`Duplicate executable destination ${String(address)}.`);
      const previous = lanes.get(address);
      next.set(address, previous?.site === site ? previous : {
        site, invocation: owner.admit(site), prerequisites: new Set(),
        generation: 0, accepted: -1, publication: 0, demand: false,
      });
    }
    const prerequisites = new Map<Lane<Site>, Set<Lane<Site>>>();
    for (const lane of next.values()) {
      const sources = new Set<Lane<Site>>();
      for (const {producers} of lane.invocation.reads) for (const site of producers) {
        const prerequisite = next.get(key(site));
        if (prerequisite === undefined) throw new TypeError("Unknown executable dependency.");
        sources.add(prerequisite);
      }
      prerequisites.set(lane, sources);
    }
    const nextOrder: Lane<Site>[] = [];
    const visiting = new Set<Lane<Site>>(), visited = new Set<Lane<Site>>();
    function visit(lane: Lane<Site>) {
      if (visited.has(lane)) return;
      if (visiting.has(lane)) throw new TypeError(`Executable dependency cycle at ${String(key(lane.site))}.`);
      visiting.add(lane);
      for (const prerequisite of prerequisites.get(lane)!) visit(prerequisite);
      visiting.delete(lane);
      visited.add(lane);
      nextOrder.push(lane);
    }
    for (const lane of next.values()) visit(lane);
    for (const lane of order) if (next.get(key(lane.site)) !== lane) retire(lane);
    for (const [lane, sources] of prerequisites) lane.prerequisites = sources;
    lanes = next;
    order = nextOrder;
    sites = successor;
  }
  reconcile(sites);

  function report(lane: Lane<Site>, cause: unknown) {
    try { owner.report(lane.site, cause); } catch { /* Diagnostics do not own the receiving turn. */ }
  }
  function invalidate(lane: Lane<Site>) {
    lane.generation += 1;
    lane.demand = true;
    lane.failure?.(false);
    const attempt = lane.attempt;
    if (attempt?.publish) {
      attempt.publish = undefined;
      attempt.held?.(false);
      const cancel = attempt.cancel;
      if (cancel !== undefined) queueMicrotask(cancel);
    }
    if (owner.replacePending && attempt !== undefined) {
      attempt.finish = attempt.cancel = undefined;
      lane.attempt = undefined;
    }
  }
  function refresh() {
    if (!active) return;
    for (const lane of order) {
      const sampled = lane.invocation.reads.map(binding => {
        try {
          return "sample" in binding ? binding.sample() : { value: binding.read(), producers: binding.producers };
        } catch (cause) {
          queueMicrotask(() => { if (active) report(lane, cause); });
          return undefined;
        }
      });
      const inputs = sampled.map(sample => sample?.value);
      const proofs: ReadProof<Site>[] = sampled.map(sample => {
        const producers: (readonly [Lane<Site>, number])[] = [];
        for (const producer of sample?.producers ?? []) {
          const source = lanes.get(key(producer));
          if (source !== undefined && lane.prerequisites.has(source)) {
            producers.push([source, source.generation === source.accepted ? source.publication : -1]);
          }
        }
        return { producers, provenance: sample?.provenance ?? [] };
      });
      if (lane.inputs === undefined || inputs.some((value, index) => !optional_ordered_projected_value_equal(value, lane.inputs?.[index]))
        || proofs.some(({producers, provenance}, index) => {
          const previous = lane.proofs?.[index];
          return previous === undefined || provenance.length !== previous.provenance.length
            || provenance.some((token, at) => token !== previous.provenance[at])
            || producers.length !== previous.producers.length
            || producers.some(([source, proof], at) => source !== previous.producers[at]?.[0] || proof !== previous.producers[at]?.[1]);
        })) invalidate(lane);
      lane.inputs = inputs;
      lane.proofs = proofs;
      lane.eligible = proofs.every(proof => proof.producers.every(([, stamp]) => stamp >= 0));
    }
    schedule();
  }
  function schedule() {
    if (!active || paused || scheduled || !order.some(lane => lane.demand && !lane.attempt && lane.eligible)) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      for (const lane of lanes.values()) {
        if (!active || paused || owner.ready?.() === false) return;
        if (lane.demand && !lane.attempt && lane.eligible) start(lane);
      }
    });
  }
  function start(lane: Lane<Site>) {
    lane.demand = false;
    const generation = lane.generation;
    const {name, definition} = lane.invocation;
    let args: readonly unknown[] | undefined;
    try { args = lane.invocation.arguments(lane.inputs!); }
    catch (cause) { report(lane, cause); return; }
    if (args === undefined || !active || generation !== lane.generation) return;
    let ordinal = 0;
    const attempt: Attempt = {};
    lane.attempt = attempt;
    const current = () => active && lane.attempt === attempt && generation === lane.generation;
    const guard = () => { if (!current()) throw new Error("Obsolete executable result."); };
    attempt.publish = input => {
      guard();
      if (++ordinal > 1024) throw new RangeError("Executable result sequence exceeds its bound.");
      const result = admit_executable_result(definition.signature.result, input);
      if (result === undefined) {
        throw new TypeError(`Executable ${name} returned an invalid value.`);
      }
      const value = hson_data_value(result);
      const deliver = () => {
        guard();
        owner.publish(lane.site, value, guard, () => {
          guard();
          lane.accepted = generation;
          lane.publication += 1;
          refresh();
        });
      };
      if (!paused) { deliver(); return; }
      return new Promise<void>((resolve, reject) => {
        attempt.held = resume => {
          attempt.held = undefined;
          try {
            if (resume && current()) deliver();
            resolve();
          } catch (cause) { reject(cause); }
        };
      });
    };
    attempt.finish = error => {
      if (lane.attempt === attempt) lane.attempt = undefined;
      if (active && generation === lane.generation && error !== undefined) {
        const fail = (resume: boolean) => {
          lane.failure = undefined;
          if (!resume || !active || generation !== lane.generation) return;
          if (owner.fail !== undefined && owner.ready?.() !== false) {
            lane.accepted = -1;
            try { owner.fail(lane.site); }
            catch (cause) { report(lane, cause); }
            refresh();
          }
          report(lane, error.cause);
        };
        if (paused) lane.failure = fail;
        else fail(true);
      }
      schedule();
    };
    invoke(definition, args, attempt);
  }
  function retire(lane: Lane<Site>) {
    const attempt = lane.attempt;
    invalidate(lane);
    if (attempt !== undefined) attempt.finish = undefined;
    lanes.delete(key(lane.site));
  }

  return {
    reconcile,
    refresh,
    pause() { paused = true; },
    resume() {
      if (!active || !paused || owner.ready?.() === false) return;
      paused = false;
      for (const lane of order) {
        if (!active || paused) break;
        lane.attempt?.held?.(true);
        lane.failure?.(true);
      }
      schedule();
    },
    dependentSites(select: (site: Site) => boolean) {
      const affected = new Set<Lane<Site>>();
      for (const lane of order) {
        if (select(lane.site) || [...lane.prerequisites].some(source => affected.has(source))) affected.add(lane);
      }
      return [...affected].map(lane => lane.site);
    },
    retire(sites: readonly Site[]) {
      if (!active || !sites.length) return;
      const selection = new Set(sites);
      for (let index = order.length - 1; index >= 0; index -= 1) {
        const lane = order[index]!;
        if (!selection.has(lane.site)) continue;
        retire(lane);
        order.splice(index, 1);
      }
    },
    current(site: SiteIdentity) {
      const lane = lanes.get(key(site));
      return active && lane !== undefined && lane.accepted === lane.generation;
    },
    dispose(withdraw = true) {
      if (!active) return;
      active = false;
      for (const lane of order) retire(lane);
      order.length = 0;
      if (withdraw) owner.withdraw?.(sites);
    },
  };
}

/** Escaped asynchronous returns retain only a severable attempt cell. */
function invoke(definition: ExecutableDefinition, args: readonly unknown[], attempt: Attempt): void {
  const finish = (error?: Readonly<{ cause: unknown }>) => {
    const close = attempt.finish;
    attempt.finish = attempt.publish = attempt.cancel = undefined;
    close?.(error);
  };
  try {
    const result = definition.invoke(...args);
    let then: unknown;
    if (typeof result === "function" || typeof result === "object" && result !== null) then = Reflect.get(result, "then");
    if (definition.signature.successive) {
      const input = typeof then === "function" ? settle_return(result, then) : result;
      void take_successive(input, attempt).then(() => finish(), cause => finish({cause}));
    } else if (typeof then === "function") {
      void settle_return(result, then).then(value => attempt.publish?.(value)).then(() => finish(), cause => finish({cause}));
    } else {
      const held = attempt.publish?.(result);
      if (held !== undefined) void held.then(() => finish(), cause => finish({cause}));
      else finish();
    }
  } catch (cause) { finish({cause}); }
}

function settle_return(value: unknown, then: Function): Promise<unknown> {
  return Promise.resolve({ then(resolve: (value: unknown) => void, reject: (cause: unknown) => void) {
    Reflect.apply(then, value, [resolve, reject]);
  } });
}

async function take_successive(input: unknown, attempt: Attempt): Promise<void> {
  const stream = await input;
  if (!attempt.publish) return;
  if (typeof stream !== "object" || stream === null) throw new TypeError("Expected a successive executable return.");
  const open: unknown = Reflect.get(stream, Symbol.asyncIterator) ?? Reflect.get(stream, Symbol.iterator);
  if (typeof open !== "function") throw new TypeError("Expected a successive executable return.");
  const iterator: unknown = Reflect.apply(open, stream, []);
  if (typeof iterator !== "object" || iterator === null) throw new TypeError("Invalid executable iterator.");
  const next: unknown = Reflect.get(iterator, "next");
  if (typeof next !== "function") throw new TypeError("Invalid executable iterator.");
  let done = false, cancelled = false;
  const cancel = () => {
    if (done || cancelled) return;
    cancelled = true;
    try {
      const close: unknown = Reflect.get(iterator, "return");
      if (typeof close === "function") void Promise.resolve(Reflect.apply(close, iterator, [])).catch(() => {});
    } catch { /* Publication rights are already severed. */ }
  };
  attempt.cancel = cancel;
  try {
    while (attempt.publish) {
      const step: unknown = await Reflect.apply(next, iterator, []);
      if (!attempt.publish) return;
      if (typeof step !== "object" || step === null) throw new TypeError("Invalid executable iterator result.");
      done = Boolean(Reflect.get(step, "done"));
      if (done) break;
      const held = attempt.publish?.(Reflect.get(step, "value"));
      if (held !== undefined) await held;
    }
  } finally { cancel(); }
}

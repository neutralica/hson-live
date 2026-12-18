import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { executable_receiving } from "../../../internal/executable-receiving.js";

/** Each attachment owns its scheduled work and publication proofs. */
export function browserExecutableGraph(plan, handlers, owner) {
  const reads = new WeakMap();
  const originals = new WeakMap();
  const receiving = new WeakMap();
  function lower(site) {
    const previous = receiving.get(site);
    if (previous !== undefined) return previous;
    const receivingSite = {
      library: site.library, key: site.key,
      application: {
        key: site.name, start: 0, end: 0, keyStart: 0, keyEnd: 0, closeArguments: 0,
        operands: site.operands.map((operand, index) => {
          if (typeof operand === "string") {
            return {kind: "value", start: 0, end: 0, value: {shape: parse_ordered_json_text(operand), slots: []}};
          }
          const read = {kind: "maintained", start: 0, end: 0, reference: {library: site.library, path: Array.isArray(operand) ? operand[1] : []}};
          reads.set(read, {operand, type: site.signature.parameters[index].type});
          return read;
        }),
      },
    };
    originals.set(receivingSite, site);
    receiving.set(site, receivingSite);
    return receivingSite;
  }
  const graph = executable_receiving(plan.sites.map(lower), (name, site) => ({signature: originals.get(site).signature, invoke: handlers[name]}), {
    ready: owner.ready,
    replacePending: true,
    resolve(read) {
      const {operand, type} = reads.get(read);
      return {
        sample: () => owner.select(operand, type),
        producers: owner.producers(operand),
      };
    },
    publish(site, value, check, installed) { owner.publish(originals.get(site), value, check, installed); },
    fail(site) { owner.fail(originals.get(site)); },
    report(_site, cause) { owner.report(cause); },
  });
  return {...graph, reconcile(sites) { graph.reconcile(sites.map(lower)); }};
}

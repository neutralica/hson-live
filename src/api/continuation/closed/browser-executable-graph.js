import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { executable_receiving } from "../../../internal/executable-receiving.js";
import { is_executable_data } from "../../../internal/executable-signature.js";

/** The maintained receiver holds values. Each attachment owns its own scheduling proof. */
export function browserExecutableGraph(plan, handlers, owner) {
  const reads = new Map();
  const producers = new Map(plan.sites.map(site => [site.key, {library: plan.library, key: site.key}]));
  const definitions = new Map(plan.sites.map(site => [site.key, {signature: site.signature, invoke: handlers[site.name]}]));
  const sites = plan.sites.map(site => ({
    ...producers.get(site.key),
    application: {
      key: site.name, start: 0, end: 0, keyStart: 0, keyEnd: 0, closeArguments: 0,
      operands: site.operands.map(operand => {
        if (typeof operand === "string") {
          return {kind: "value", start: 0, end: 0, value: {shape: parse_ordered_json_text(operand), slots: []}};
        }
        // The reviewed residual address is private to the binding. No source is parsed in the receiver.
        const read = {kind: "maintained", start: 0, end: 0, reference: {library: plan.library, path: operand[1]}};
        reads.set(read, operand);
        return read;
      }),
    },
  }));
  const receiving = executable_receiving(sites, (_, site) => definitions.get(site.key), {
    ready: owner.ready,
    resolve(read) {
      const operand = reads.get(read);
      const dependency = operand[0] === owner.localSlot ? producers.get(operand[1][0]) : undefined;
      return {read: () => owner.read(operand), producers: dependency === undefined ? [] : [dependency]};
    },
    publish(site, value, check, installed) { owner.publish(site.key, value, check, installed); },
    report(_site, cause) { owner.report(cause); },
  });
  let unavailable = new Set();
  return {
    refresh: receiving.refresh,
    dispose: receiving.dispose,
    withdrawInputs(read) {
      const affected = receiving.dependentSites(site => site.application.operands.some((operand, index) => {
        const reference = reads.get(operand);
        if (reference === undefined || reference[0] === owner.localSlot) return false;
        const value = read(reference);
        return value === undefined || !is_executable_data(definitions.get(site.key).signature.parameters[index].type, value);
      }));
      const withdrawn = affected.filter(site => !unavailable.has(site.key));
      unavailable = new Set(affected.map(site => site.key));
      receiving.withdrawProofs(withdrawn);
      return withdrawn.map(site => site.key);
    },
  };
}

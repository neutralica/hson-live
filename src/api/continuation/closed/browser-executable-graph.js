import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { bind_positional_executable } from "../../../internal/executable-invocation.js";
import { executable_receiving } from "../../../internal/executable-receiving.js";

/** Each attachment supplies the admitted sites and owns their publication. */
export function browserExecutableGraph(sites, handlers, owner) {
  return executable_receiving(sites, {
    ready: owner.ready,
    replacePending: true,
    admit(site) {
      const {name, signature} = site;
      return bind_positional_executable(name, {signature, invoke: handlers[name]}, site.operands.map((operand, index) =>
        typeof operand === "string" ? {value: parse_ordered_json_text(operand)} : {
          producers: owner.producers(operand),
          sample: () => owner.select(site, index, signature.parameters[index].type),
        }));
    },
    publish(site, value, check, installed) { owner.publish(site, value, check, installed); },
    fail: site => owner.fail(site),
    report(_site, cause) { owner.report(cause); },
  });
}

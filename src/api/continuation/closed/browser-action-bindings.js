import { browserLocalArgumentSignature } from "../../../internal/browser-local-plan.js";
import { make_local_actions } from "../../../internal/local-actions.js";

export function browserActionBindings(definitions, extraction) {
  const executor = make_local_actions(source => source.context);
  for (const [name, { definition, handler }] of definitions) {
    const requiresArgs = definition.bindings.length === 0
      || browserLocalArgumentSignature(definition.bindings[0], name, extraction, definition.signature) !== "[]";
    if (definition.signature === undefined) executor.registry.define(name, handler, { args: { required: requiresArgs } });
    else executor.registry.define(name, (_context, data) => {
      const args = definition.signature.parameters.map(parameter => {
        const value = data?.entries()?.find(([key]) => key === parameter.name)?.[1];
        return parameter.exactData ? value : value?.materialize();
      });
      return Reflect.apply(handler, undefined, args);
    }, { signature: definition.signature });
  }
  return executor;
}

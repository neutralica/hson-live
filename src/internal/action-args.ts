import { is_executable_data, qualifyExecutableSignature, type ExecutableSignature } from "./executable-signature.js";
import { hson_data_from_value, type HsonDataInput, type HsonDataValue } from "../api/data/hson-data.js";
import { hson_data_value } from "../api/data/hson-data-state.js";
import { is_ordered_projected_object, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { compiled_hson_schema_of } from "./hson-schema/compiled-handle.js";
import type { HsonSchema } from "../api/transform/transform.types.js";
import { evaluate_canonical_projected_schema } from "./canonical-schema/evaluate.js";
import type { VerifiedCanonicalSchemaGraph } from "./canonical-schema/graph.js";

/** Named arguments may be ordinary Data fields or an exact object carrier. */
export type ActionArgsInput = Readonly<Record<string, Exclude<HsonDataInput, HsonDataValue>>> | HsonDataValue;

export type ActionArgsOptions = Readonly<{
  signature?: ExecutableSignature;
  args?: Readonly<{
    /** Defaults to false, including when a Schema is supplied. */
    required?: boolean;
    /** A public Hson Schema handle compiled in Data mode. */
    schema?: HsonSchema;
  }>;
}>;

export type ActionArgsContract = Readonly<{
  required: boolean;
  schema: VerifiedCanonicalSchemaGraph | undefined;
}>;

/** The own keys accepted at each level of the runtime options record. */
export function action_args_keys_valid(keys: readonly PropertyKey[], record: "options" | "args"): boolean {
  return record === "options" ? keys.every(key => key === "args" || key === "signature") : keys.every(key => key === "required" || key === "schema");
}

export function action_args_required_valid(required: unknown): required is boolean | undefined {
  return required === undefined || typeof required === "boolean";
}

export function action_args_schema_is_data(graph: VerifiedCanonicalSchemaGraph): boolean {
  return graph.capabilities.projectedRoot !== undefined;
}

/** Capture the same immutable Data contract for hosted and local actions. */
export function capture_action_args(
  options: ActionArgsOptions | undefined, label: string, schemaLabel: string,
): ActionArgsContract | undefined {
  if (options !== undefined && (typeof options !== "object" || options === null || Array.isArray(options)
    || !action_args_keys_valid(Reflect.ownKeys(options), "options"))) {
    throw new TypeError(`${label} options may contain only args or signature.`);
  }
  const args = options !== undefined && Object.hasOwn(options, "args") ? options.args : undefined;
  if (args === undefined) return undefined;
  if (typeof args !== "object" || args === null || Array.isArray(args)
    || !action_args_keys_valid(Reflect.ownKeys(args), "args")) {
    throw new TypeError(`${label} args options may contain only required and schema.`);
  }
  const required = Object.hasOwn(args, "required") ? args.required : undefined;
  if (!action_args_required_valid(required)) {
    throw new TypeError(`${label} args.required must be a boolean.`);
  }
  const schema = Object.hasOwn(args, "schema") ? args.schema : undefined;
  const graph = schema === undefined ? undefined : compiled_hson_schema_of(schema).graph;
  if (graph !== undefined && !action_args_schema_is_data(graph)) {
    throw new TypeError(`Configured ${schemaLabel} Hson Schema must compile in data mode.`);
  }
  return Object.freeze({ required: required === true, schema: graph });
}

export function capture_action_signature(signature: ExecutableSignature | undefined): ExecutableSignature | undefined {
  if (signature === undefined) return undefined;
  const copy = structuredClone(signature);
  qualifyExecutableSignature(copy);
  if (new Set(copy.parameters.map(parameter => parameter.name)).size !== copy.parameters.length) {
    throw new TypeError("Action signature requires distinct parameter names.");
  }
  return copy;
}

/** Decode the positional Event packet, retaining an absent optional slot separately from null. */
export function action_event_arguments(data: HsonDataValue | undefined, signature?: Pick<ExecutableSignature, "parameters">, positional = true): HsonDataValue | undefined {
  const value = data === undefined ? undefined : hson_data_value(data);
  if (Array.isArray(value) ? !positional : signature === undefined) return data;
  const slots = Array.isArray(value) ? value.map(slot => {
    if (!Array.isArray(slot) || slot.length > 1) throw new TypeError("Invalid positional Action argument packet.");
    return slot[0];
  }) : undefined;
  if (signature === undefined) {
    if (slots?.length === 1 && is_ordered_projected_object(slots[0])) return hson_data_from_value(slots[0]);
    throw new TypeError("This Action accepts a single named Data object. Register a signature for positional parameters.");
  }
  const fields = is_ordered_projected_object(value) ? new Map(value.entries) : undefined;
  if ((slots?.length ?? fields?.size ?? 0) > signature.parameters.length
    || (fields !== undefined && [...fields.keys()].some(name => !signature.parameters.some(parameter => parameter.name === name)))) {
    throw new TypeError("Extra Action argument.");
  }
  const entries: Array<readonly [string, OrderedProjectedValue]> = [];
  for (const [index, parameter] of signature.parameters.entries()) {
    const selected = slots === undefined ? fields?.get(parameter.name) : slots[index];
    if (selected === undefined) {
      if (!parameter.optional) throw new TypeError(`Missing Action argument ${parameter.name}.`);
    } else {
      if (!is_executable_data(parameter.type, selected)) throw new TypeError(`Invalid Action argument ${parameter.name}.`);
      entries.push([parameter.name, selected]);
    }
  }
  return entries.length === 0 && data === undefined ? undefined : hson_data_from_value(ordered_projected_object(entries));
}

/** Check presence separately from Schema evaluation, using the exact Data carrier. */
export function action_args_error(
  contract: ActionArgsContract | undefined, value: HsonDataValue | undefined, label: string,
): string | undefined {
  if (value === undefined) return contract?.required ? `${label} requires arguments.` : undefined;
  const data = hson_data_value(value);
  if (!is_ordered_projected_object(data)) return `${label} arguments must be a Data object with named fields.`;
  if (contract?.schema === undefined) return undefined;
  const evaluated = evaluate_canonical_projected_schema(contract.schema, data);
  return evaluated.ok ? undefined : evaluated.issues.map(issue => `${issue.code} at ${JSON.stringify(issue.path)}`).join("; ");
}

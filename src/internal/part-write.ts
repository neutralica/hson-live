import { hson_data_text_from_value } from "../api/data/hson-data-hson.js";
import { is_part_scalar_value, part_data_shape_matches } from "./part-scalar.js";
import { record_part_bare_operands, part_string_literal_sigils, record_part_literal_sigils } from "./part-scalar-source.js";
import { serialize_primitive_hson } from "../api/transform/utils/primitive-utils/serialize-primitive.utils.js";
import { analyze_part_definition } from "./part-definition.js";
import type { PartEvents } from "./part-events.js";
import { part_contract_error } from "./part-contract.js";
import type { HsonAuthored } from "../api/transform/transform.types.js";
import { qualify_authored_document_source, serialize_authored_document } from "../api/document/hson-authored.js";
import { is_part_scalar_qualifier, is_part_data_qualifier, is_part_parameter_name } from "./part-placeholder.js";
import { is_public_attr_name } from "../core/public-attrs.js";
import type { HsonNode } from "../core/types.js";
import { admit_data_input, hson_data_value } from "../api/data/hson-data.js";

type Writer = (...input: readonly unknown[]) => HsonAuthored;
const writers = new WeakMap<object, Writer>();

/** @internal Attach before freezing; only governed whole-member owners register. */
export function attach_part_write<T extends object>(target: T, write: Writer): T {
  Object.defineProperty(target, "write", { value: write, enumerable: true });
  writers.set(target, write);
  return target;
}

/** @internal Forward detached authoring, without forwarding mutation authority. */
export function forward_part_write<T extends object>(target: T, raw: object, assertReadable: () => void): T {
  const write = writers.get(raw);
  return write === undefined ? target : attach_part_write(target, (...input) => {
    assertReadable();
    const source = write(...input);
    assertReadable();
    return source;
  });
}

/** @internal Pure connector authoring. The owner encloses caller capture in its fence. */
export function write_part_invocation(library: string, member: string, input: readonly unknown[], definition: HsonNode, events?: PartEvents): HsonAuthored {
  if (input.length > 1) throw new TypeError("Part.write requires at most one argument record.");
  const analysis = analyze_part_definition(definition, undefined, events), receiving = analysis.parameters;
  const selected = `${library}/${member}`, supplied = new Set<string>();
  const attrs: Record<string, string> = Object.create(null);
  const bare = new Set<string>();
  attrs.lib = library;
  attrs.at = member;
  bare.add("lib");
  bare.add("at");
  if (input.length !== 0) {
    const record = input[0];
    if (typeof record !== "object" || record === null || Array.isArray(record)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(record))) {
      throw new TypeError("Part.write requires a plain argument record.");
    }
    for (const name of Reflect.ownKeys(record)) {
      const kind = typeof name === "string" ? receiving.get(name) : undefined;
      // style is decoded as structured CSS; __proto__ cannot round-trip through
      // the established attribute decoder. Neither can be a scalar parameter.
      if (typeof name !== "string" || !is_part_parameter_name(name) || !is_public_attr_name(name)
        || name === "lib" || name === "at" || (kind === undefined || kind === "scalar") && (name === "style" || name === "__proto__")) {
        throw new TypeError("Invalid or reserved Part.write argument name.");
      }
      if (kind === undefined) throw part_contract_error(selected, receiving, "unexpected", name, "scalar");
      const field = Object.getOwnPropertyDescriptor(record, name);
      if (field === undefined || !field.enumerable || !Object.hasOwn(field, "value")) {
        throw new TypeError("Part.write arguments require own enumerable data fields.");
      }
      const value: unknown = field.value;
      if (is_part_data_qualifier(kind)) {
        const data = hson_data_value(admit_data_input(value));
        if (!part_data_shape_matches(kind, data)) throw new TypeError(`Part.write requires ${kind} Data for ${JSON.stringify(name)}.`);
        const raw = `:${name}:${kind}`;
        attrs[raw] = "{" + hson_data_text_from_value(data) + "}";
        bare.add(raw);
      } else if (is_part_scalar_qualifier(kind)) {
        if (!is_part_scalar_value(kind, value)) throw new TypeError(`Part.write ${kind} argument ${JSON.stringify(name)} requires ${kind === "str" ? "a string" : kind === "bool" ? "a Boolean" : "a finite number"}.`);
        const raw = `:${name}:${kind}`;
        attrs[raw] = typeof value === "number" ? serialize_primitive_hson(value) : String(value);
        if (typeof value === "string") record_part_literal_sigils(attrs, raw, part_string_literal_sigils(value));
        else bare.add(raw);
      } else {
        if (value !== null && typeof value !== "string" && typeof value !== "boolean"
          && !(typeof value === "number" && Number.isFinite(value))) {
          throw new TypeError("Part.write arguments require finite scalar values.");
        }
        if (kind !== "scalar" && typeof value !== "string") throw new TypeError(`Part.write ${kind} arguments require serialized strings.`);
        const raw = kind !== "scalar" ? `:${name}:${kind}` : `:${name}:${value === null ? "data" : typeof value === "string" ? "str" : typeof value === "number" ? "num" : "bool"}`;
        attrs[raw] = value === null ? "{null}" : typeof value === "number" ? serialize_primitive_hson(value) : String(value);
        if (value === null || typeof value === "number" || typeof value === "boolean") bare.add(raw);
        if (kind === "scalar" && typeof value === "string") {
          record_part_literal_sigils(attrs, raw, part_string_literal_sigils(value));
        }
      }
      supplied.add(name);
    }
  }
  for (const [name, requiredness] of analysis.requiredness) if (requiredness === "required" && !supplied.has(name)) {
    throw part_contract_error(selected, receiving, "missing", name, receiving.get(name)!);
  }
  record_part_bare_operands(attrs, bare);
  const quads = new Map<HsonNode, string>();
  const source = serialize_authored_document({ $_tag: "hson-part", $_attrs: attrs, $_content: [] }, quads);
  return serialize_authored_document(qualify_authored_document_source(source, quads), quads);
}

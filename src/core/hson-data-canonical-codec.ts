import { serialize_hson_content_string } from "./hson-content-string.js";
import { assemble_hson_source } from "../api/transform/parsers/parse-hson-source.js";
import { tokenize_hson } from "../api/transform/parsers/hson-scanner.js";
import { assert_canonical_hson_data_value, projected_value_from_hson_node } from "./projected-value-graph.js";
import { HSON_META_INDEX, II_TAG } from "./constants.js";
import { is_Node } from "./node-guards.js";
import type { HsonNode } from "./types.js";
import { assert_valid_hson_data_name, serialize_hson_name } from "./hson-name.js";
import { admit_hson_number } from "./hson-number.js";
import {
  is_ordered_projected_object,
  type OrderedProjectedValue,
} from "./ordered-projected-value.js";
import type { HsonSourceProvenanceBuilder } from "../internal/hson-source-provenance/hson-source-provenance.js";

/** Canonical serializer for the data-only Hson grammar. */
export function serialize_canonical_hson_data(
  value: OrderedProjectedValue,
  options: Readonly<{ noBreak?: boolean }> = {},
): string {
  assert_canonical_hson_data_value(value);
  return emit_canonical_hson_data(value, 0, options.noBreak === true);
}

function emit_canonical_hson_data(value: OrderedProjectedValue, depth: number, compact: boolean): string {
  if (value === null) return "null";
  if (typeof value === "string") return serialize_hson_content_string(value, depth, compact);
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number") {
    admit_hson_number(value);
    return Object.is(value, -0) ? "-0" : String(value);
  }
  const pad = "  ".repeat(depth), childPad = "  ".repeat(depth + 1);
  if (Array.isArray(value)) {
    if (value.length === 0) return "«»";
    if (compact) return `«${value.map((child) => emit_canonical_hson_data(child, 0, true)).join(",")}»`;
    const children = value.map((child) => `${childPad}${emit_canonical_hson_data(child, depth + 1, false).trimStart()}`);
    return `«\n${children.join(",\n")}\n${pad}»`;
  }
  if (!is_ordered_projected_object(value)) throw new TypeError("Invalid canonical Hson data carrier.");
  if (value.entries.length === 0) return "<>";
  if (compact) return `<${value.entries.map(([name, child]) => {
    assert_valid_hson_data_name(name);
    return `${serialize_hson_name(name)} ${emit_canonical_hson_data(child, 0, true)}`;
  }).join(" ")}>`;
  const members = value.entries.map(([name, child]) => {
    assert_valid_hson_data_name(name);
    return `${childPad}${serialize_hson_name(name)} ${emit_canonical_hson_data(child, depth + 1, false).trimStart()}`;
  });
  if (members.length === 1 && !members[0]!.includes("\n")) return `<${members[0]!.trimStart()}>`;
  return `<\n${members.join("\n")}\n${pad}>`;
}

/** Admit ordinary Hson syntax without materializing ordered members through JS objects. */
export function parse_canonical_hson_data(source: string): OrderedProjectedValue {
  return canonical_hson_data_from_node(parse_canonical_hson_data_source(source));
}

/** Parse a potential Data source with optional lexical evidence before projecting the value. */
export function parse_canonical_hson_data_source(source: string, provenance?: HsonSourceProvenanceBuilder): HsonNode {
  return assemble_hson_source(tokenize_hson(source, 0, provenance), (raw) => {
    // Attributes cannot belong to canonical data, regardless of their spelling or value.
    // Reject before document-only decoding; generic data never imports the CSS receiver.
    if (raw.length !== 0) throw new TypeError("Hson data cannot carry attributes or authored metadata.");
    return { attrs: {}, meta: {} };
  }, {}, provenance, false);
}

/** Validate a parser-produced Data graph directly, including composed template graphs. */
export function canonical_hson_data_from_node(root: HsonNode): OrderedProjectedValue {
  const inspect = (node: HsonNode): void => {
    if (node.$_attrs !== undefined || node.$_meta !== undefined
      && (node.$_tag !== II_TAG || Object.keys(node.$_meta).some(key => key !== HSON_META_INDEX))) {
      throw new TypeError("Hson data cannot carry attributes or authored metadata.");
    }
    for (const child of node.$_content) if (is_Node(child)) inspect(child);
  };
  inspect(root);
  const value = projected_value_from_hson_node(root);
  assert_canonical_hson_data_value(value);
  return value;
}

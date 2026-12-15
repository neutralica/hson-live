import { assemble_hson_tokens } from "../api/transform/parsers/assemble-hson-tokens.js";
import { reject_portable_quid_tokens } from "../api/transform/parsers/parse-hson-source.js";
import { tokenize_data_construction, type DataConstructionSlot } from "../api/transform/parsers/tokenize-hson.js";
import type { Tokens } from "../api/transform/token.types.js";
import { canonical_hson_data_from_node } from "../core/hson-data-canonical-codec.js";
import { check_data_construction, type DataConstruction } from "./data-construction.js";

export function read_data_construction(
  tokens: Tokens[], slots: readonly DataConstructionSlot[],
): DataConstruction<DataConstructionSlot> {
  if (slots.length > 256) throw new TypeError("Structured Data permits at most 256 reference slots.");
  reject_portable_quid_tokens(tokens);
  const shape = canonical_hson_data_from_node(assemble_hson_tokens(tokens, attrs => {
    if (attrs.length !== 0) throw new TypeError("Hson Data cannot carry attributes or metadata.");
    return { attrs: {}, meta: {} };
  }));
  const result = { shape, slots: slots.map(slot => ({ path: slot.path, operand: slot })) };
  if (slots.length > 0) check_data_construction(result);
  return result;
}

export function read_braced_data_construction(value: string) {
  const { tokens, slots } = tokenize_data_construction(value);
  return read_data_construction(tokens, slots);
}

export function read_part_data_construction(value: unknown, bare: boolean) {
  return bare && typeof value === "string" && value.startsWith("{") ? read_braced_data_construction(value) : undefined;
}

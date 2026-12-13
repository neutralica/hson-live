import { canonical_hson_data_from_node } from "../../core/hson-data-canonical-codec.js";
import { assemble_hson_source } from "../transform/parsers/parse-hson-source.js";
import { tokenize_authored_data_library } from "../transform/parsers/tokenize-hson.js";
import type { AuthoredDataField } from "./livemap.data.maintained.js";

/** Capture trusted Data source as canonical material and separate receiver declarations. */
export function parse_authored_data_library(source: string) {
  const fields: AuthoredDataField[] = [];
  const root = assemble_hson_source(tokenize_authored_data_library(source, (key, reference) => {
    if (reference.member !== undefined) {
      throw new TypeError(`Maintained Data at offset ${reference.start} requires an ordinary Data Library source.`);
    }
    fields.push({ key, reference });
  }), raw => {
    if (raw.length !== 0) throw new TypeError("Hson data cannot carry attributes or authored metadata.");
    return { attrs: {}, meta: {} };
  }, {}, undefined, false);
  return { value: canonical_hson_data_from_node(root), fields };
}

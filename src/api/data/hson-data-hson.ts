import { admit_data_source } from "../../core/data-source-admission.js";
import { assert_canonical_hson_data_value } from "../../core/projected-value-graph.js";
import type { HsonData as PublicHsonData } from "../transform/transform.types.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { parse_canonical_hson_data, serialize_canonical_hson_data } from "../../core/hson-data-canonical-codec.js";
import type { HsonCanonical } from "../transform/transform.types.js";

/** Qualify source through the canonical data parser before creating any carrier or evidence. */
export function admit_canonical_hson_data_value(input: string): OrderedProjectedValue {
  try {
    return parse_canonical_hson_data(input);
  } catch (cause) {
    throw new TypeError("Canonical Data admission requires data-mode Hson; document Hson is not data.", { cause });
  }
}

/** Serialize one canonical data carrier through the existing Hson serializer. */
export function hson_data_value_to_hson(value: OrderedProjectedValue): HsonCanonical {
  return serialize_canonical_hson_data(value) as HsonCanonical;
}

/** @internal Stable source admission shared with encoded authored attributes. */
export function admit_hson_data_source(source: string): OrderedProjectedValue {
  if (typeof source !== "string") throw new TypeError("Hson.data.fromSource requires source text.");
  try { return admit_data_source(source); }
  catch (cause) { throw new TypeError("Hson.data.fromSource requires JSON or Hson Data; Document structure is not Data.", { cause }); }
}

/** @internal Project an exact carrier to the public canonical data string. */
export function hson_data_text_from_value(value: OrderedProjectedValue): PublicHsonData {
  assert_canonical_hson_data_value(value);
  return hson_data_value_to_hson(value) as PublicHsonData;
}

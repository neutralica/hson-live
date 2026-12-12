import { is_Node } from "../../../core/node-guards.js";
import { admit_portable_hson_node } from "../../transform/utils/hson-utils/quid-ingress.js";
import { decode_closed_exact_hson_value } from "../../livemap/livemap.document.view-state-codec.js";
import { HOSTED_MAX_SNAPSHOT_BYTES } from "../../livemap/livemap.hosted-limits.internal.js";

/** Decode the broader graph representation without constructing a second receiver. */
export function decodeCompatibilityValue(value: unknown) {
  if (typeof value !== "string") throw new TypeError("Invalid exact compatibility value.");
  const decoded = decode_closed_exact_hson_value(value, { maxPayloadBytes: HOSTED_MAX_SNAPSHOT_BYTES });
  if (is_Node(decoded)) admit_portable_hson_node(decoded, "Closed compatibility graph");
  return decoded;
}

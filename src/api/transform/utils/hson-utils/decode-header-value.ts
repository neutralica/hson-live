import type { RawAttr } from "../../token.types.js";
import { unescape_hson_string } from "./unescape-hson.js";

/*******
 * Decode an attribute/meta value coming from the Hson tokenizer.
 *
 * Hson rule:
 * - If a value was quoted in source, it is treated as an Hson string literal
 *   and must be unescaped (e.g. \" \\n \\uXXXX, etc.) via `unescape_hson_string`.
 * - If it was not quoted, it is treated as raw text and only trimmed.
 *
 * This function exists as a single, explicit decision point so the parser does
 * not scatter “quoted?” logic across multiple call sites.
 *
 * @param text - Raw value text from the tokenizer (without surrounding quotes).
 * @param quoted - True iff the tokenizer recognized this value as quoted.
 * @returns The decoded string value suitable for storing in `$_attrs` or `$_meta`.
 *******/
function decode_hson_value(text: string, quoted: boolean | undefined): string {
  // single, explicit decision point
  return quoted ? unescape_hson_string(text) : text.trim();
}

export function decode_header_value(value: NonNullable<RawAttr["value"]>): string {
  return value.direct && !value.rawInterpolated ? value.text : decode_hson_value(value.text, value.quoted);
}

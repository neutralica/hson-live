// split-attrs-meta.ts

import { is_css_custom_property } from "../../../../core/css-custom-property.js";
import { with_inline_custom_property } from "../../../../internal/css/inline-custom-property.js";
import { HsonAttrs, HsonMeta } from "../../../../core/types.js";
import { define_materialized_property, materialize_projected_value } from "../../../../core/projected-value-materialization.js";
import type { RawAttr } from "../../token.types.js";
import { unescape_hson_string } from "./unescape-hson.js";
import { canonical_inline_style } from "../../../../core/inline-style.js";
import { parse_canonical_hson_data } from "../../../../core/hson-data-canonical-codec.js";
import { PART_DECLARATION, part_declaration_issue } from "../../../../internal/part-placeholder.js";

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

export function decode_inline_style(value: RawAttr["value"]): NonNullable<HsonAttrs["style"]> {
  if (value?.styleObject) {
    const style = canonical_inline_style(materialize_projected_value(parse_canonical_hson_data(value.text)));
    if (style === undefined) throw new TypeError("Expected a HSON object of inline style declarations.");
    return style;
  }
  if (value === undefined) return {};
  if (!value.quoted) throw new TypeError("Inline CSS text requires a quoted HSON string.");
  return decode_header_value(value);
}

/*******
 * Split raw parsed attributes into `$_attrs` vs `$_meta`, applying Hson-edge decoding.
 *
 * Input:
 * - `RawAttr[]` emitted by the tokenizer for a single open tag.
 * - Each RawAttr includes:
 *   - `name` (attribute key),
 *   - optional `value` as `{ text, quoted }`.
 *
 * Hson metadata uses dedicated grammar (`@<quid>` and structural array order).
 * Attribute tokens are therefore always ordinary `$_attrs`.
 *
 * Value semantics (Hson edge, not HTML):
 * - Quoted values are Hson string literals and are decoded via `decode_hson_value`.
 * - Unquoted values are treated as raw text and trimmed.
 * - No HTML entity decoding is performed at this stage; this path assumes Hson
 *   source, not external HTML.
 *
 * Style accepts quoted CSS text and a Hson object of structured declarations.
 * A bare style attribute retains its meaning as an empty declaration bag.
 * - Flags:
 *   - If the attribute has no value (bare key), it is treated as a boolean-present
 *     flag and stored as `attrs[k] = k`.
 *   - A value equal to its name uses the same flag representation.
 *     Explicit empty values remain empty strings.
 *
 * @param raw - Tokenizer-emitted raw attribute list for one open tag.
 * @returns An object containing:
 *   - `attrs`: normalized `HsonAttrs` (including parsed `style` when present),
 *   - `meta`: empty; retained in the return shape for parser composition.
 *******/
export function split_attrs_meta(raw: RawAttr[]): { attrs: HsonAttrs; meta: HsonMeta } {
  const attrs: HsonAttrs = {};
  const meta:  HsonMeta  = {};

  for (const ra of raw) {
    const k: string = ra.name;
    if (k.toLowerCase() === PART_DECLARATION && (k !== PART_DECLARATION || ra.value !== undefined)) {
      throw new TypeError(part_declaration_issue(undefined, true));
    }

    if (is_css_custom_property(k)) continue;
    if (k === "style") {
      attrs.style = decode_inline_style(ra.value);
      continue;
    }
    if (ra.shorthand && k === "class") {
      attrs.class = typeof attrs.class === "string" ? attrs.class + " " + ra.value!.text : ra.value!.text;
      continue;
    }

    // Flags & normal values (Hson edge — JSON-literal quotes only, no HTML entities)
    if (!ra.value) {
      define_materialized_property(attrs, k, k);
      continue;
    }

    // decode quoted Hson once
    const val: string = decode_header_value(ra.value);

    define_materialized_property(attrs, k, val);
  }

  const properties = raw.filter(({name}) => is_css_custom_property(name));
  if (properties.length && typeof attrs.style === "object" && Object.keys(attrs.style).length === 0) attrs.style = "";
  for (const { name, value, partCss } of properties) {
    if (!partCss) {
      attrs.style = with_inline_custom_property(attrs.style, name, decode_header_value(value!))!;
    }
  }

  return { attrs, meta };
}

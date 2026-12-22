// split-attrs-meta.ts

import { is_css_custom_property } from "../../../../core/css-custom-property.js";
import { assert_inline_custom_property_value, assert_unclaimed_custom_property, with_inline_custom_property } from "../../../../internal/css/inline-custom-property.js";
import { HsonAttrs, HsonMeta } from "../../../../core/types.js";
import { define_materialized_property, materialize_projected_value } from "../../../../core/projected-value-materialization.js";
import type { Position, RawAttr } from "../../token.types.js";
import { decode_header_value } from "./decode-header-value.js";
import { canonical_inline_style } from "../../../../core/inline-style.js";
import { parse_canonical_hson_data } from "../../../../core/hson-data-canonical-codec.js";
import { PART_DECLARATION, has_authored_part_opener, part_declaration_issue, part_scoped_text_references } from "../../../../internal/part-placeholder.js";
import { decode_part_string_sigils } from "../../../../internal/part-scalar-source.js";

function decode_inline_style(value: RawAttr["value"]): NonNullable<HsonAttrs["style"]> {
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
  for (const { name, value, partCss } of properties) {
    if (!partCss) {
      attrs.style = with_inline_custom_property(attrs.style, name, decode_header_value(value!))!;
    }
  }

  return { attrs, meta };
}

/** Qualify CSS associations at the document scanner's completed header. */
export function qualify_element_custom_properties(
  attrs: RawAttr[], governed: boolean, authored: boolean, fail: (message: string, position: Position) => never,
): void {
  const properties = attrs.filter(attr => is_css_custom_property(attr.name));
  if (!properties.length) return;
  // The HTML parser folds attribute names even on SVG elements. Reserve
  // that spelling here so static HTML and direct DOM realization agree.
  const alias = attrs.find(attr => attr.name !== "style" && attr.name.toLowerCase() === "style");
  if (alias !== undefined) {
    fail("CSS custom properties require the canonical spelling of an inline style attribute.",
      alias.start);
  }
  const style = attrs.find(attr => attr.name === "style");
  let inlineStyle: ReturnType<typeof decode_inline_style> | undefined;
  for (const attr of properties) {
    try {
      const value = attr.value!;
      const text = decode_header_value(value);
      const literal = value.literalSigils ?? decode_part_string_sigils(value.text);
      if (style !== undefined) {
        inlineStyle ??= decode_inline_style(style.value);
        assert_unclaimed_custom_property(inlineStyle, attr.name);
      }
      if (has_authored_part_opener(text, literal)) {
        if (!governed || !authored) throw new TypeError("Maintained CSS custom properties require authored Part source.");
        part_scoped_text_references(text, literal);
      } else assert_inline_custom_property_value(attr.name, text);
      if (governed && authored) attr.partCss = true;
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : String(cause), attr.start);
    }
  }
}

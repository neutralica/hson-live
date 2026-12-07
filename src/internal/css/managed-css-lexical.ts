import { assert_css_property_name, css_property } from "../../core/css-property-name.js";
import { trim_css_value_boundary } from "../../core/css-value-boundary.js";
import { assert_css_prelude } from "./relative-selector.js";

export const trim_managed_css = trim_css_value_boundary;

export function managed_css_rule_key(source: string): string {
  if (typeof source !== "string") throw new TypeError("CSS rule key must be a string.");
  return source.startsWith("sel:") ? trim_css_value_boundary(source) : source.trim();
}

export function native_managed_property(source: string): string {
  assert_css_property_name(source);
  return source.startsWith("--") ? source : source.toLowerCase();
}

export const structured_managed_property = css_property;

/** Only admit the block wrappers supported by the structured authoring surface. */
export function managed_css_group_header(source: string): string {
  if (typeof source !== "string") throw new TypeError("CSS group header must be a string.");
  assert_css_prelude(source);
  const text = trim_managed_css(source);
  if (!/^@(?:media|supports|layer|container|scope)(?:[ \t\r\n\f(]|$)/i.test(text)
    && !/^@starting-style$/i.test(text)) throw new TypeError("Expected a CSS block wrapper.");
  return text;
}

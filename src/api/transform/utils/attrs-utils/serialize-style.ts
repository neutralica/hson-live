import { render_css_declaration_value, is_typed_css_value } from "../../../../core/inline-style.js";
import { css_property } from "../../../../core/css-property-name.js";
import { assert_css_declaration_syntax } from "../../../../internal/css/declaration-syntax.js";

/** Lower a stored declaration bag in deterministic native-name and storage-key order. */
export function serialize_style(style: object): string {
  const declarations: Array<{ key: string; property: string; value: string }> = [];
  for (const [key, leaf] of Object.entries(style)) {
    const property = css_property(key);
    const value = render_css_declaration_value(leaf);
    if (value === undefined) throw new TypeError("Invalid inline declaration value.");
    if (typeof leaf === "string") assert_css_declaration_syntax(property, leaf);
    else if (is_typed_css_value(leaf) && typeof leaf.value === "string") assert_css_declaration_syntax(property, leaf.value);
    if (value === null || value === "" && !property.startsWith("--")) continue;
    assert_css_declaration_syntax(property, value);
    declarations.push({ key, property, value });
  }
  const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;
  declarations.sort((a, b) => compare(a.property, b.property) || compare(a.key, b.key));
  return declarations.map(({ property, value }) => property + ": " + value).join("; ");
}

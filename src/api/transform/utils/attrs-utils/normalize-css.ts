import { trim_css_value_boundary } from "../../../../core/css-value-boundary.js";
// normalize-css.ts

import { kebab_to_camel } from "../primitive-utils/kebab-to-camel.util.js";

//  keep this table small and explicit.
const CSS_PROP_ALIASES: Readonly<Record<string, string>> = {
  float: "cssFloat",        // input "float" -> store "cssFloat"
  "css-float": "cssFloat",  // if you ever see this
};

//  vendor prefixes to CSSOM-style names.
const VENDOR_PREFIX_ALIASES: Readonly<Record<string, string>> = {
  "-webkit-": "Webkit",
  "-moz-": "Moz",
  "-ms-": "ms",
  "-o-": "O",
};

/** Lower an authored setter spelling to one native declaration name. */
export function canon_to_css_prop(name: string): string {
  if (name.startsWith("--")) return name;
  if (/^msScrollbar3dlightColor$/.test(name) || name === "MsScrollbar3dlightColor") return "-ms-scrollbar-3dlight-color";
  if (/^(?:cssfloat|css-float)$/i.test(name)) return "float";
  if (name.includes("-") || /^[A-Z0-9_]+$/.test(name)) return name.toLowerCase();
  const vendor = /^(webkit|moz|ms|o)([A-Z].*)$/i.exec(name);
  // The case boundary distinguishes a vendor prefix from properties such as opacity.
  if (vendor && /^[A-Z]/.test(vendor[2])) {
    return '-' + vendor[1].toLowerCase() + '-' + kebab(vendor[2]);
  }
  return kebab(name);
}

function kebab(name: string): string {
  return name.replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/**
 * Normalize a CSS style property key into a canonical form used internally
 * by the style system.
 *
 * This function exists to collapse the many ways a developer might specify
 * a CSS property into a single, predictable representation before it is
 * applied or removed.
 *
 * Accepted input forms:
 * - camelCase (e.g. `backgroundColor`)
 * - kebab-case (e.g. `background-color`)
 * - vendor-prefixed kebab-case (e.g. `-webkit-user-select`)
 * - CSS custom properties (e.g. `--my-var`)
 *
 * Normalization rules:
 * - Custom properties (`--*`) are returned unchanged.
 * - Known CSS aliases (e.g. `"float"`) are mapped explicitly
 *   (e.g. → `"cssFloat"`).
 * - Vendor-prefixed kebab-case properties are converted to their
 *   CSSOM-style camelCase equivalents (e.g. `-webkit-foo-bar` → `WebkitFooBar`).
 * - Standard kebab-case properties are converted to camelCase.
 * - Already-camelCase properties are returned as-is.
 *
 * This canonical form is used consistently across:
 * - Proxy-based setters (`style.set.backgroundColor(...)`)
 * - String-based setters (`setProp("background-color", ...)`)
 * - Bulk setters (`setMany({ backgroundColor: ..., "background-color": ... })`)
 *
 * @param raw
 *   A raw CSS property key in camelCase, kebab-case, vendor-prefixed,
 *   or custom-property form.
 *
 * @returns
 *   A canonicalized property key suitable for internal style application.
 *   Returns an empty string if the input trims to empty.
 */
export function normalize_css_key(raw: string): string {
  const p = trim_css_value_boundary(raw);
  if (p === "") return "";

  // custom properties stay as-is
  if (p.startsWith("--")) return p;

  //  aliases first (treat input case-insensitively)
  const lower = p.toLowerCase();
  const aliased = Object.hasOwn(CSS_PROP_ALIASES, lower) ? CSS_PROP_ALIASES[lower] : undefined;
  if (aliased) return aliased;

  // vendor-ish: -webkit-foo-bar -> WebkitFooBar
  for (const [prefix, head] of Object.entries(VENDOR_PREFIX_ALIASES)) {
    if (lower.startsWith(prefix)) {
      const rest = p.slice(prefix.length);
      return head + kebab_to_camel(rest.toLowerCase()).replace(/^[a-z]/, ch => ch.toUpperCase());
    }
  }

  // already camel-ish (no dashes)
  if (!p.includes("-")) return p;

  // kebab -> camel
  return kebab_to_camel(lower);
}

export function normalize_css_value(prop: string, value: string): string {
  if (prop !== "content") return value;

  const v = trim_css_value_boundary(value);

  // already quoted string
  if (
    (v.startsWith(`"`) && v.endsWith(`"`)) ||
    (v.startsWith(`'`) && v.endsWith(`'`))
  ) return v;

  // raw CSS content forms / keywords
  if (
    v === "none" ||
    v === "normal" ||
    v === "open-quote" ||
    v === "close-quote" ||
    v === "no-open-quote" ||
    v === "no-close-quote" ||
    /^attr\(/.test(v) ||
    /^counter\(/.test(v) ||
    /^counters\(/.test(v) ||
    /^url\(/.test(v)
  ) return v;

  // otherwise treat as literal text content
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

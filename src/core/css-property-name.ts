import { canon_to_css_prop } from "../api/transform/utils/attrs-utils/normalize-css.js";

/** Admit an exact native property spelling suitable for interpolation before a colon. */
export function assert_css_property_name(name: string): void {
  const ordinary = /^-?[_A-Za-z\u0080-\u{10ffff}][\w\u0080-\u{10ffff}-]*$/u;
  const valid = name.startsWith("--")
    ? /^--[\w\u0080-\u{10ffff}-]+$/u.test(name.replace(/\\(?:[0-9a-f]{1,6}(?:\r\n|[ \t\r\n\f])?|[^\r\n\f0-9a-f\x00])/giu, "_"))
    : ordinary.test(name);
  if (!valid) throw new TypeError('Invalid CSS property spelling: ' + name);
}

export function css_property(key: string): string {
  assert_css_property_name(key);
  return canon_to_css_prop(key);
}

/** CSS identifier escapes are decoded for collision checks, never through a browser. */
export function css_property_identity(name: string): string {
  return name.replace(/\\([0-9a-fA-F]{1,6})(?:\r\n|[ \t\r\n\f])?|\\([^\r\n\f])/g, (_match, hex: string | undefined, escaped: string | undefined) => {
    if (hex === undefined) return escaped ?? '';
    const code = parseInt(hex, 16);
    return String.fromCodePoint(code === 0 || code > 0x10ffff || code >= 0xd800 && code <= 0xdfff ? 0xfffd : code);
  });
}

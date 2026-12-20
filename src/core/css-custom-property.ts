/** Literal CSS custom property spelling shared by header admission and receiving. */
export const is_css_custom_property = (name: unknown): name is `--${string}` => typeof name === "string" && !/[\uD800-\uDFFF]/u.test(name) && /^--[\w\u0080-\u{10ffff}-]+$/u.test(name);

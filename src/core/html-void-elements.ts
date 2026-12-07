const HTML_VOID_ELEMENTS = new Set([
  "area", "base", "basefont", "bgsound", "br", "col", "command", "embed", "hr", "img", "input", "link",
  "meta", "param", "source", "track", "wbr",
]);

/** HTML voidness shared by source normalization, planning and serialization. @internal */
export function is_html_void_element(localName: string): boolean {
  return HTML_VOID_ELEMENTS.has(localName);
}

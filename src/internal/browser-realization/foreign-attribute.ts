/** Match the HTML parser's recognized foreign names. Other SVG names stay exact. */
export function svg_foreign_attribute_name(name: string): string | undefined {
  const lower = name.toLowerCase();
  if (/^(?:xml:(?:lang|space)|xlink:(?:actuate|arcrole|href|role|show|title|type)|xmlns(?::xlink)?)$/.test(lower)) return lower;
}

// The realization plan already supplies the adjusted qualified name.
export function foreign_attribute(element: Element, name: string): {namespace: string; local: string} | undefined {
  if (element.namespaceURI !== "http://www.w3.org/2000/svg" || svg_foreign_attribute_name(name) !== name) return;
  if (name.startsWith("xml:")) {
    return {namespace: "http://www.w3.org/XML/1998/namespace", local: name.slice(4)};
  }
  if (name.startsWith("xlink:")) {
    return {namespace: "http://www.w3.org/1999/xlink", local: name.slice(6)};
  }
  return {namespace: "http://www.w3.org/2000/xmlns/", local: name === "xmlns" ? name : "xlink"};
}

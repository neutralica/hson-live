// Match the HTML parser's foreign-attribute adjustment on freshly made SVG
// elements and on incremental additions. Other qualified names stay literal.
export function foreign_attribute(element: Element, name: string): {namespace: string; local: string} | undefined {
  if (element.namespaceURI !== "http://www.w3.org/2000/svg") return;
  if (name === "xml:lang" || name === "xml:space") {
    return {namespace: "http://www.w3.org/XML/1998/namespace", local: name.slice(4)};
  }
  if (/^xlink:(?:actuate|arcrole|href|role|show|title|type)$/.test(name)) {
    return {namespace: "http://www.w3.org/1999/xlink", local: name.slice(6)};
  }
  if (name === "xmlns" || name === "xmlns:xlink") {
    return {namespace: "http://www.w3.org/2000/xmlns/", local: name === "xmlns" ? name : "xlink"};
  }
}

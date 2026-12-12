export type MarkupAttribute = {
  name: string;
  value: string;
  namespaceURI?: string | null;
  localName?: string;
};

export type MarkupNode = { nodeType: number; textContent: string | null };

export type MarkupElement = MarkupNode & {
  tagName: string;
  namespaceURI: string | null;
  attributes: ArrayLike<MarkupAttribute>;
  childNodes: ArrayLike<MarkupNode>;
};

export function is_markup_element(node: MarkupNode): node is MarkupElement {
  return node.nodeType === 1;
}

// XML 1.0 Fifth Edition NameStartChar and NameChar. A QName may use
// one colon as the namespace separator.
const XML_NAME_START = String.raw`A-Z_a-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u02ff\u0370-\u037d\u037f-\u1fff\u200c-\u200d\u2070-\u218f\u2c00-\u2fef\u3001-\ud7ff\uf900-\ufdcf\ufdf0-\ufffd\u{10000}-\u{effff}`;
const XML_NAME = String.raw`[${XML_NAME_START}][${XML_NAME_START}0-9.\u00b7\u0300-\u036f\u203f-\u2040-]*`;
const XML_QNAME = new RegExp(String.raw`^(?:${XML_NAME}:)?${XML_NAME}(?![\s\S])`, "u");

export function is_xml_qname(name: string): boolean {
  return XML_QNAME.test(name);
}

export const HTML_NS = "http://www.w3.org/1999/xhtml";
export const SVG_NS = "http://www.w3.org/2000/svg";
export const SOURCE_ENVELOPE = "hson-source-envelope";

export function markup_element_is_svg(element: MarkupElement, inherited: boolean): boolean {
  return element.tagName.toLowerCase() === "svg"
    || (element.namespaceURI === SVG_NS
      && (element.tagName.includes(":") || Array.from(element.attributes).some(attr => attr.name === "xmlns")))
    || inherited;
}

/** Browser HTMLTemplateElement owns a separate inert child fragment. */
export function markup_children(element: MarkupElement): ArrayLike<MarkupNode> {
  if (element.tagName.toLowerCase() === "template" && "content" in element) {
    const fragment = (element as HTMLTemplateElement).content;
    if (fragment?.nodeType === 11) return fragment.childNodes;
  }
  return element.childNodes;
}

export type HtmlReader = {
  decode(envelope: string): MarkupElement;
  sanitize?(root: MarkupElement): void;
};

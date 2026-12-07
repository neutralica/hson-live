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

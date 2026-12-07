/** Derived native projection. Public attributes and portable graphs cannot supply it. */
export const DOCUMENT_CSS_ANCHOR = "hson:style";
const projected = new WeakMap<Element, string>();

export function document_css_anchor_matches(element: Element): boolean {
  const token = projected.get(element);
  return token !== undefined && element.getAttribute(DOCUMENT_CSS_ANCHOR) === token;
}

export function project_document_css_anchor(element: Element, token: string): void {
  const existing = element.getAttribute(DOCUMENT_CSS_ANCHOR);
  if (existing !== null && projected.get(element) !== existing) throw new Error("Foreign Document CSS anchor.");
  projected.set(element, token);
  if (existing !== token) element.setAttribute(DOCUMENT_CSS_ANCHOR, token);
  if (!document_css_anchor_matches(element)) throw new Error("Document CSS anchor did not realize its subject.");
}

export function release_document_css_anchor(element: Element, token: string): void {
  if (projected.get(element) !== token) return;
  if (element.getAttribute(DOCUMENT_CSS_ANCHOR) === token) element.removeAttribute(DOCUMENT_CSS_ANCHOR);
  if (element.getAttribute(DOCUMENT_CSS_ANCHOR) === token) throw new Error("Document CSS anchor did not retire.");
  if (projected.get(element) === token) projected.delete(element);
}

/** Leave the selector in the static DOM while relinquishing its live ownership. */
export function keep_static_document_css_anchor(element: Element, token: string): void {
  if (projected.get(element) === token) projected.delete(element);
}

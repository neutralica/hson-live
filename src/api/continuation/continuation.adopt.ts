import {
  release_runtime_document_claim, dispose_livetree_runtime, type LiveTreeRuntime,
} from "../livetree/runtime/livetree-runtime.js";
import { MANAGED_DOCUMENT_CSS_MARKER } from "../../internal/browser-realization/managed-document-css.js";

const DOCUMENT_ADOPTIONS = new WeakMap<Document, Readonly<{
  runtime: LiveTreeRuntime;
  owned: boolean;
  roots: Set<WeakRef<Element>>;
}>>();

export function retain_adoption_root(runtime: LiveTreeRuntime, root: Element, owned: boolean): () => void {
  const document = root.ownerDocument;
  const previous = DOCUMENT_ADOPTIONS.get(document);
  const group = previous?.runtime === runtime ? previous : { runtime, owned, roots: new Set<WeakRef<Element>>() };
  DOCUMENT_ADOPTIONS.set(document, group);
  const reference = new WeakRef(root);
  group.roots.add(reference);
  return () => {
    group.roots.delete(reference);
    for (const entry of group.roots) {
      if (entry.deref() === undefined) group.roots.delete(entry);
    }
    if (group.roots.size !== 0 || DOCUMENT_ADOPTIONS.get(document) !== group) return;
    DOCUMENT_ADOPTIONS.delete(document);
    if (!group.owned) return;
    release_runtime_document_claim(runtime, document);
    if (runtime.quidToNode.size === 0 && runtime.pendingQuidClaims.size === 0
      && runtime.ownerDisposables.size === 0 && runtime.ownerDisposableKinds.size === 0
      && runtime.styleDocuments.size === 0 && runtime.silentStyleDocuments.size === 0) dispose_livetree_runtime(runtime);
  };
}

export function exact_managed_styles(root: Element, css: readonly string[]): readonly HTMLStyleElement[] {
  const marked: Element[] = [];
  const visit = (element: Element): void => {
    if (element.hasAttribute(MANAGED_DOCUMENT_CSS_MARKER)) marked.push(element);
    for (const child of Array.from(element.childNodes)) if (child.nodeType === 1) visit(child as Element);
    if (element.localName === "template") {
      for (const child of Array.from((element as HTMLTemplateElement).content?.children ?? [])) visit(child);
    }
  };
  visit(root);
  if (marked.length !== css.length) throw new Error(`Expected ${css.length} managed document styles; found ${marked.length}.`);
  return marked.map((style, index) => {
    if (style.localName !== "style" || style.namespaceURI !== "http://www.w3.org/1999/xhtml"
      || style.getAttribute(MANAGED_DOCUMENT_CSS_MARKER) !== "managed") throw new Error("Managed document style marker is invalid.");
    if (style.textContent !== css[index]) throw new Error("Managed document style text does not match the selected document Library.");
    return style as HTMLStyleElement;
  });
}

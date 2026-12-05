/// <reference path="../../types/css-tree-browser.d.ts" />
import { generate, ident, parse, walk } from "css-tree/dist/csstree.esm";
import { parse_style_selector } from "./relative-selector.js";
import type { DocumentCssRecord, DocumentCssOrderEntry } from "../../types/document-css.types.js";
import { decode_portable_document_stylesheet, encode_portable_document_stylesheet } from "./portable-document-stylesheet.js";

/** Scope inclusive descendants, retaining normal inheritance/cascade through nested Parts. @internal */
export function scope_part_stylesheet(css: DocumentCssRecord, rootName: string): DocumentCssRecord {
  const owner = `[hson\\:quad="${rootName}"]`, header = `@scope (${owner})`;
  const inclusive = (source: string): string => {
    const selectors = parse_style_selector(source);
    selectors.children.forEach(selector => {
      if (selector.type !== "Selector") throw new SyntaxError("Invalid Part selector.");
      let scoped = false;
      walk(selector, node => {
        if (node.type === "PseudoClassSelector" && ident.decode(node.name).toLowerCase() === "scope") scoped = true;
      });
      if (scoped) return; // Explicit &/:scope already determines its root relationship.
      // A scope-containing zero-specificity constraint disables native implicit
      // descendant anchoring. Constrain the first compound to the inclusive
      // subtree, allowing it to describe either the root or an ordinary descendant.
      const constraint = parse(":where(:scope,:scope *)", { context: "selector" });
      if (constraint.type !== "Selector" || constraint.children.first === null) throw new SyntaxError("Invalid inclusive Part scope.");
      const node = constraint.children.first;
      const boundary = selector.children.toArray().find(node => node.type === "Combinator" || node.type === "PseudoElementSelector");
      if (boundary === undefined) selector.children.appendData(node);
      else selector.children.forEach((part, item) => { if (part === boundary) selector.children.insertData(node, item); });
    });
    return generate(selectors);
  };
  const descend = (entries: readonly DocumentCssOrderEntry[]): DocumentCssOrderEntry[] => entries.map(entry => {
    if (entry.kind === "rule") return { ...entry, scopes: [header, ...entry.scopes] };
    if (entry.kind === "group") return { ...entry, entries: descend(entry.entries) };
    throw new Error("Part global definitions cannot be nested in a condition.");
  });
  return encode_portable_document_stylesheet(decode_portable_document_stylesheet({ ...css,
    rules: css.rules.map(rule => ({ ...rule, selector: inclusive(rule.selector), scopes: [header, ...rule.scopes] })),
    order: css.order.map(entry => entry.kind === "text" || entry.kind === "property" || entry.kind === "keyframes" ? { ...entry, owner }
      : { kind: "group", header, owner, entries: descend([entry]) }),
  }));
}

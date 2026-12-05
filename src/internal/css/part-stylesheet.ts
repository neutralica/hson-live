import type { DocumentCssRecord, DocumentCssOrderEntry } from "../../types/document-css.types.js";
import { css_entry_identity, decode_portable_document_stylesheet, encode_portable_document_stylesheet, stylesheet_order_leaves, type PortableDocumentStylesheet } from "./portable-document-stylesheet.js";

/** Remove only explicitly owned contributions whose root retired in this candidate. @internal */
export function retire_part_styles(stylesheet: PortableDocumentStylesheet, active: ReadonlySet<string>): PortableDocumentStylesheet {
  return retire_part_styles_by_owner(stylesheet, owner => {
    const root = /^\[hson\\:quid="([^"\\]+)"\]$/.exec(owner)?.[1];
    if (root === undefined) throw new Error("Runtime Part CSS requires an exact root QUID owner.");
    return active.has(root);
  });
}

/** Same ownership pruning for a validated portable candidate; no identity issuance. @internal */
export function retire_part_styles_by_owner(stylesheet: PortableDocumentStylesheet,
  active: (owner: string) => boolean): PortableDocumentStylesheet {
  const record = encode_portable_document_stylesheet(stylesheet);
  const keep = (entries: readonly DocumentCssOrderEntry[]): DocumentCssOrderEntry[] => entries.flatMap(entry => {
    if (entry.owner !== undefined) {
      if (!active(entry.owner)) return [];
    }
    return [entry.kind === "group" ? { ...entry, entries: keep(entry.entries) } : entry];
  });
  const order = keep(record.order), leaves = new Set(stylesheet_order_leaves(order).filter(entry => entry.kind !== "text").map(css_entry_identity));
  return decode_portable_document_stylesheet({ ...record, order,
    rules: record.rules.filter(rule => leaves.has(css_entry_identity({ kind: "rule", ruleKey: rule.ruleKey, scopes: rule.scopes }))),
    properties: record.properties.filter(item => leaves.has(css_entry_identity({ kind: "property", name: item.name }))),
    keyframes: record.keyframes.filter(item => leaves.has(css_entry_identity({ kind: "keyframes", name: item.name }))),
  });
}

/** Append contributions without losing structural ownership or merging equal groups. @internal */
export function merge_part_stylesheets(records: readonly DocumentCssRecord[]): PortableDocumentStylesheet {
  const rules: DocumentCssRecord["rules"][number][] = [], properties: DocumentCssRecord["properties"][number][] = [],
    keyframes: DocumentCssRecord["keyframes"][number][] = [], order: DocumentCssOrderEntry[] = [];
  const used = new Set<string>(); let next = 0;
  for (const record of records) {
    const keys = new Map<string, string>();
    for (const rule of record.rules) {
      let key = rule.ruleKey;
      while (used.has(JSON.stringify([rule.scopes, key]))) key = `stylesheet:${++next}`;
      keys.set(JSON.stringify([rule.scopes, rule.ruleKey]), key); used.add(JSON.stringify([rule.scopes, key]));
      rules.push({ ...rule, ruleKey: key });
    }
    const remap = (entries: readonly DocumentCssOrderEntry[]): DocumentCssOrderEntry[] => entries.map(entry => entry.kind === "group"
      ? { ...entry, entries: remap(entry.entries) } : entry.kind === "rule"
        ? { ...entry, ruleKey: keys.get(JSON.stringify([entry.scopes, entry.ruleKey]))! } : entry);
    properties.push(...record.properties); keyframes.push(...record.keyframes); order.push(...remap(record.order));
  }
  return decode_portable_document_stylesheet({ rules, properties, keyframes, order });
}

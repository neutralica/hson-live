import { ELEM_TAG, ROOT_TAG, STR_TAG } from "../../core/constants.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import type { LiveMapDocumentPath } from "../../types/livemap.types.js";
import { is_complete_livemap_document } from "./livemap.node-admission.js";

// Ordinary HTML only. In this context changing a sole nonempty string
// cannot change insertion mode, text boundaries, raw text or derived markers.
const owners = [ROOT_TAG, "html", ELEM_TAG, "body", ELEM_TAG, "main", ELEM_TAG, "output", ELEM_TAG];
export type MaintainedDisplayChange = Readonly<{
  before: readonly HsonNode[];
  after: readonly HsonNode[];
  replacement: HsonNode;
}>;

/** Compare one private path copy with its exact qualified predecessor.
 * The slot has already been admitted, owned, reconciled with its lineage and
 * stripped of QUIDs. Beyond the slot only a fresh unary display is eligible.
 * The two lists are transient, in physical path order including carriers. */
export function maintained_display_change(prior: HsonNode, next: HsonNode, parent: LiveMapDocumentPath,
  index: number): MaintainedDisplayChange | undefined {
  const region = parent.length === owners.length - 3;
  if (!is_complete_livemap_document(prior) || !region && parent.length !== owners.length - 1) return;
  const tags = region ? [...owners, "span", ELEM_TAG, STR_TAG] : [...owners, STR_TAG];
  const before: HsonNode[] = [], after: HsonNode[] = [];
  for (let depth = 0; depth < tags.length; depth++) {
    if (prior === next || prior.$_tag !== tags[depth] || next.$_tag !== prior.$_tag
      || prior.$_attrs !== next.$_attrs || prior.$_meta !== next.$_meta
      || prior.$_content.length !== next.$_content.length) return;
    if (depth > parent.length && (next.$_attrs !== undefined || next.$_meta !== undefined)) return;
    before.push(prior);
    after.push(next);
    if (depth >= owners.length - 2 && next.$_content.length !== 1) return;
    if (next.$_tag === STR_TAG) {
      const oldText = prior.$_content[0], text = next.$_content[0];
      if (typeof oldText !== "string" || !oldText || typeof text !== "string" || !text || /[^ -~]/.test(text)) return;
      return Object.freeze({ before: Object.freeze(before), after: Object.freeze(after), replacement: after[parent.length + 1]! });
    }
    const edge = depth < parent.length ? parent[depth]! : depth === parent.length ? index : 0;
    for (let i = 0; i < prior.$_content.length; i++) {
      if (i !== edge && prior.$_content[i] !== next.$_content[i]) return;
    }
    const from = prior.$_content[edge], to = next.$_content[edge];
    if (!is_Node(from) || !is_Node(to)) return;
    prior = from;
    next = to;
  }
}

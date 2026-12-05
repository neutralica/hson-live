import { classify_ordinary_hson_structure } from "../../core/hson-structural-mode.js";
import { AUTHORED_EVENT_TAG, event_attachment_position } from "../../core/authored-event-names.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import { PART_DECLARATION, PART_OPTIONAL, is_part_iterator_attribute } from "../../internal/part-placeholder.js";

/** Construction marker check (connectors and optional flags), without source reads or identity issuance. @internal */
export function has_part_connector(root: HsonNode): boolean {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    const tag = node.$_tag.toLowerCase();
    if (tag === AUTHORED_EVENT_TAG) {
      const { kind } = classify_ordinary_hson_structure(node);
      if (kind === "empty-element" || kind === "element" || kind === "legacy-empty-element-wrapper") return true;
    }
    if (tag === "hson-part" || Object.hasOwn(node.$_attrs ?? {}, PART_OPTIONAL)
      || Object.hasOwn(node.$_attrs ?? {}, PART_DECLARATION)
      || Object.keys(node.$_attrs ?? {}).some(name => is_part_iterator_attribute(name) || event_attachment_position(node, name) !== undefined)) return true;
    for (const child of node.$_content) if (is_Node(child)) stack.push(child);
  }
  return false;
}

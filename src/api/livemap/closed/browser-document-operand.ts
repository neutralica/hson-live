import { ELEM_TAG, STR_TAG } from "../../../core/constants.js";
import { is_Node } from "../../../core/node-guards.js";
import type { HsonNode } from "../../../core/types.js";
import { packTerm, unpackTerm } from "./document-term.js";
import type { MaintainedRole } from "../../../internal/browser-maintained-program.types.js";

const limits = {maxDepth: 64, maxNodes: 1024};
const tags = new Set(["article", "aside", "div", "em", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ol",
  "output", "p", "section", "small", "span", "strong", "ul"]);
const attributes = new Set(["aria-label", "dir", "lang", "title"]);

export function documentRoleNode(root: HsonNode, [path, tag, id]: MaintainedRole): HsonNode | undefined {
  let node = root;
  for (const index of path) {
    const child = node.$_content[index];
    if (!is_Node(child)) return undefined;
    node = child;
  }
  return node.$_tag === tag && node.$_attrs?.id === id ? node : undefined;
}

export function documentRoleChild(root: HsonNode, role: MaintainedRole): HsonNode | undefined {
  const parent = documentRoleNode(root, role);
  const content = parent?.$_content.length === 1 ? parent.$_content[0] : undefined;
  if (!is_Node(content) || content.$_tag !== ELEM_TAG || content.$_content.length !== 1) return undefined;
  const child = content.$_content[0];
  return is_Node(child) && tags.has(child.$_tag) ? child : undefined;
}

export function browserDocumentResult(input: unknown): HsonNode {
  if (typeof input !== "string" || input.length > 65536) throw new TypeError("Expected a bounded portable Document result.");
  const child = unpackTerm(JSON.parse(input), undefined, limits);
  if (!is_Node(child) || !tags.has(child.$_tag) || JSON.stringify(packTerm(child, undefined, limits)) !== input) {
    throw new TypeError("Executable Document result requires one ordinary presentation element.");
  }
  qualifyPresentation(child);
  return child;
}

export function qualifyPresentation(root: HsonNode): void {
  let remaining = 1024;
  let bytes = 0;
  function bounded(text: string) {
    bytes += text.length;
    if (bytes > 65536) throw new TypeError("Executable Document material exceeds its bound.");
  }
  function qualify(node: HsonNode): void {
    if (--remaining < 0 || node.$_tag !== ELEM_TAG && node.$_tag !== STR_TAG && !tags.has(node.$_tag)) {
      throw new TypeError("Executable Document result exceeds its presentation contract.");
    }
    for (const [name, value] of Object.entries(node.$_attrs ?? {})) {
      if (!attributes.has(name) || typeof value !== "string") throw new TypeError("Executable Document attribute is unavailable.");
      bounded(value);
    }
    for (const item of node.$_content) {
      if (is_Node(item)) qualify(item);
      else if (typeof item === "string") bounded(item);
    }
  }
  qualify(root);
}

export function browserDocumentSnapshot(root: HsonNode, role: MaintainedRole): string | undefined {
  const child = documentRoleChild(root, role);
  if (child === undefined) return;
  qualifyPresentation(child);
  const snapshot = JSON.stringify(packTerm(child, undefined, limits));
  if (snapshot.length > 65536) throw new TypeError("Executable Document input exceeds its bound.");
  return snapshot;
}

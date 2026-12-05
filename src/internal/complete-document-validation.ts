import { ROOT_TAG } from "../core/constants.js";
import { is_ordinary_element_node } from "../core/node-guards.js";
import type { HsonNode } from "../core/types.js";
import { plan_browser_realization } from "./browser-realization/browser-realization-plan.js";
import { plan_managed_document_css } from "./browser-realization/managed-document-css.js";

/** Structural diagnostics use canonical paths, never invented source offsets. */
export class CompleteDocumentError extends TypeError {
  readonly code = "HSON_DOCUMENT_STRUCTURE";
  constructor(message: string, readonly path: readonly number[] = []) {
    super(`Document structure at ${JSON.stringify(path)}: ${message}`);
    this.name = "CompleteDocumentError";
  }
}

export function single_document_element(root: HsonNode): HsonNode {
  const element = root.$_content[0];
  if (root.$_tag !== ROOT_TAG || root.$_content.length !== 1 || !is_ordinary_element_node(element)) {
    throw new CompleteDocumentError("expected exactly one authored element or root Part invocation; empty, text-only, and multiple roots are unsupported");
  }
  return element;
}

/** Non-repairing canonical boundary for admission, atomic commits and restore.
 * CSS uses the same derived style planner as HTML capture, including raw text
 * and reserved marker checks. No graph mutation or identity issuance occurs.
 */
export function assert_complete_document(root: HsonNode, css: readonly string[] = []): void {
  const html = single_document_element(root);
  if (html.$_tag.toLowerCase() !== "html") {
    throw new CompleteDocumentError("canonical state requires complete html/head/body; re-admit historical source as an authored Document", [0]);
  }
  plan_managed_document_css(plan_browser_realization(root), css);
}

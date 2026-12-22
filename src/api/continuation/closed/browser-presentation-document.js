import { is_css_custom_property } from "../../../core/css-custom-property.js";
import { custom_property_at, custom_property_operation } from "../../../internal/css/inline-custom-property.js";
import { STR_TAG } from "../../../core/constants.js";
import { is_Node, is_ordinary_element_node } from "../../../core/node-guards.js";
import { prepareDecodedDocument } from "../../livemap/closed/semantic-document.js";

// Translate already qualified text and attribute consequences into the canonical
// Document operations used by both scalar and structural presentation.
export function appendScalarPresentation(ops, predecessor, baseline, presentations) {
  const propertyStyles = new Map();
  for (const {path, value, attribute, remove, authoredStyle} of presentations) {
    let node = predecessor;
    for (const index of path) node = is_Node(node) ? node.$_content[index] : undefined;
    if (attribute !== undefined) {
      if (!is_ordinary_element_node(node)) throw new Error("Hosted attribute no longer owns its element.");
      if (is_css_custom_property(attribute)) {
        const style = propertyStyles.has(node) ? propertyStyles.get(node) : node.$_attrs?.style;
        const replacement = value === undefined && !remove
          ? custom_property_at(path.reduce((node, index) => node.$_content[index], baseline), attribute) : value;
        const operation = custom_property_operation(path, style, attribute, replacement, authoredStyle);
        if (operation !== undefined) {
          propertyStyles.set(node, operation.value);
          ops.push(operation);
        }
        continue;
      }
      const owned = ({$_attrs}) => $_attrs !== undefined && Object.hasOwn($_attrs, attribute) ? $_attrs[attribute] : undefined;
      const replacement = value === undefined && !remove
        ? owned(path.reduce((node, index) => node.$_content[index], baseline)) : value;
      if (owned(node) !== replacement) {
        const target = {kind: "path", path};
        ops.push(replacement === undefined ? {domain: "graph", op: "remove-attr", target, name: attribute}
          : {domain: "graph", op: "set-attr", target, name: attribute, value: replacement});
      }
      continue;
    }
    if (node?.$_tag !== STR_TAG || node.$_content.length !== 1) throw new Error("Part executable text no longer owns its consequence.");
    let replacement = value;
    if (replacement === undefined) {
      let fallback = baseline;
      for (const index of path) fallback = is_Node(fallback) ? fallback.$_content[index] : undefined;
      if (fallback?.$_tag !== STR_TAG || typeof fallback.$_content[0] !== "string") throw new Error("Unavailable Part fallback text.");
      replacement = fallback.$_content[0];
    }
    if (node.$_content[0] !== replacement) ops.push({domain: "graph", op: "replace-content", target: {kind: "path", path}, index: 0, replacement});
  }
}

export function preparePresentationDocument(prior, ops, metrics) {
  if (ops.length === 0) return {state: prior, steps: []};
  const changes = prior.scopes
    ? ops.map(op => ({type: "scoped", op, effect: {added: [], created: [], styles: []}}))
    : [{type: "flat", operations: ops}];
  return prepareDecodedDocument(prior, changes, {metrics, finalRootBudget: true});
}

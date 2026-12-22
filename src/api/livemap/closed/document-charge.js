import { STR_TAG } from "../../../core/constants.js";
import { exact_scalar_atom_bytes } from "../livemap.document.exact-text.js";

// Only consume steps produced by the shared planner against a charged
// predecessor. It path-copies the same edges and admits the new operand in
// context. Same-type scalar slots keep the tagged representation and both
// its graph and expanded text depth, including all bags and node counts.
export function scalarExactByteDelta({ operation, owners }) {
  const { before, after } = owners[0];
  if (operation.op === "replace-content" && operation.index === 0
    && operation.lineage.length === 0 && before.$_tag === STR_TAG
    && before.$_content.length === 1 && after.$_content.length === 1
    && typeof before.$_content[0] === "string" && typeof after.$_content[0] === "string") {
    return atomDelta(before.$_content[0], after.$_content[0]);
  }
  if (operation.op !== "set-attr") return;
  const { name } = operation, oldAttrs = before.$_attrs, newAttrs = after.$_attrs;
  if (!oldAttrs || !newAttrs || !Object.hasOwn(oldAttrs, name) || !Object.hasOwn(newAttrs, name)) return;
  const keys = Object.keys(oldAttrs);
  if (keys.length !== Object.keys(newAttrs).length || keys.some(key => key !== name
    && (!Object.hasOwn(newAttrs, key) || !Object.is(oldAttrs[key], newAttrs[key])))) return;
  const prior = oldAttrs[name], next = newAttrs[name];
  if (typeof prior !== typeof next) return;
  if (typeof next === "string" || typeof next === "boolean"
    || typeof next === "number" && Number.isFinite(next)) return atomDelta(prior, next);
}

function atomDelta(before, after) {
  return Object.is(before, after) ? 0 : exact_scalar_atom_bytes(after) - exact_scalar_atom_bytes(before);
}

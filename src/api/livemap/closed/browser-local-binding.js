import { ELEM_TAG, STR_TAG } from "../../../core/constants.js";
import { is_Node } from "../../../core/node-guards.js";
import { eventFingerprint } from "./events-core.js";

// Occurrence IDs are allocated by the authority. They are never definition IDs.
export function browserLocalBinding(spec) {
  return JSON.stringify([spec.subject.kind === "document" ? null : spec.subject.path, eventFingerprint({...spec, id: ""})]);
}

export function matchBrowserLocal(plan, spec) {
  if (plan === undefined || spec.kind !== "browser" || spec.subject.library !== plan.document
    || Object.hasOwn(spec, "eventOutcomes") || Object.hasOwn(spec, "args")) return undefined;
  const definition = plan.definitions.find(item => item.name === spec.key);
  return definition?.bindings.includes(browserLocalBinding(spec)) ? definition : undefined;
}

function at(root, path) {
  let value = root;
  for (const index of path) value = is_Node(value) ? value.$_content[index] : undefined;
  return value;
}

function content(node) {
  const group = is_Node(node) && node.$_content.length === 1 ? node.$_content[0] : undefined;
  return is_Node(group) && group.$_tag === ELEM_TAG ? group.$_content : undefined;
}

function text(node) {
  const children = content(node);
  const carrier = children?.length === 1 ? children[0] : undefined;
  return is_Node(carrier) && carrier.$_tag === STR_TAG && typeof carrier.$_content[0] === "string"
    && carrier.$_content.length === 1 ? carrier.$_content[0] : undefined;
}

function role(root, declaration) {
  const node = at(root, declaration.path);
  return is_Node(node) && node.$_tag === declaration.tag && node.$_attrs?.id === declaration.id ? node : undefined;
}

export function browserLocalCollection(plan, root) {
  return content(role(root, plan.collection));
}

export function browserLocalLabel(plan, rows, index) {
  return text(at(rows?.[index], plan.collection.member));
}

export function browserLocalOutput(root, output) {
  return text(role(root, output));
}

export function qualifyBrowserLocalRoles(plan, root) {
  if (browserLocalCollection(plan, root) === undefined
    || plan.outputs.some(output => browserLocalOutput(root, output) === undefined)) {
    throw new Error("Unavailable browser-local projected collection or presentation role.");
  }
}

// Bounded experiment. Inputs are decoded immutable data from an admitted outer envelope.
// Each record owns typed semantics and an optional local occurrence token.
import { ordered_projected_object as object, ordered_projected_array as array,
  is_ordered_projected_object } from "../../../core/ordered-projected-value.js";
import { parse_ordered_json_text as parseExact, emit_ordered_json as emitExact } from "../../../core/exact-data-codec.js";
import { read_event_outcomes } from "../../../internal/event-outcome-plan.js";
import { validate_native_placement } from "../../../internal/native-listener-placement.js";
import { event_plan_discloses_operands, read_event_argument_plan, reject_unordered_event_controls, validate_event_application } from "../../../internal/event-argument-plan.js";
import { resolve_document_path, validate_document_path } from "../livemap.document.path.js";
import { is_hson_identifier } from "../../../core/hson-name.js";
import { is_Node } from "../../../core/node-guards.js";

function requireValue(condition, why) { if (!condition) throw Error("Event: " + why); }
function fixedFields(record, keys) {
  requireValue(record && typeof record === "object" && !Array.isArray(record) &&
    Object.keys(record).length === keys.length && keys.every(k => Object.hasOwn(record, k)), "invalid fields");
}
// This order also identifies a reviewed browser-local Event binding.
const listenerFields = ["event", "target", "missingTarget", "capture", "once", "passive",
  "preventDefault", "stopPropagation", "stopImmediatePropagation"];
const bools = listenerFields.slice(3).filter(field => field !== "passive");
// Transport agreement retains envelope order. Registration lifetime uses
// the normalized semantic fields and retains the order of exact operands.
export function eventFingerprint(spec) {
  const timing = spec.listener.timing;
  return JSON.stringify([spec.id, listenerFields.map(field => spec.listener[field]),
    timing === undefined ? null : [timing.kind, timing.milliseconds], spec.kind, spec.key, spec.payload, spec.args, spec.eventArgs, ...(spec.eventOutcomes === undefined ? [] : [spec.eventOutcomes])]);
}
const samePath = (a, b) => a === b || (a && b && a.length === b.length && a.every((x, i) => x === b[i]));
function wireObject(value) {
  requireValue(is_ordered_projected_object(value), "expected ordered object");
  return Object.fromEntries(value.entries);
}

// Nest only exact Data/plan fields as exact text in the trial JSON encoding.
// Preserve descriptor/subject/listener envelope order for existing-wire prev comparison.
export function fromEventCarrier(carrier) {
  const record = wireObject(carrier);
  for (const name of Object.keys(record)) {
    if (name === "subject" || name === "listener") {
      record[name] = wireObject(record[name]);
      if (name === "listener" && Object.hasOwn(record.listener, "timing")) record.listener.timing = wireObject(record.listener.timing);
    }
    else if (["payload", "args", "eventArgs", "eventOutcomes"].includes(name)) record[name] = emitExact(record[name]);
  }
  return record;
}
/** @returns {import("../../../core/ordered-projected-value.js").OrderedProjectedValue} */
export function eventCarrier(record) {
  return object(Object.entries(record.spec).map(([name, value]) => {
    if (name === "subject") return [name, object(Object.entries(value).map(([key, item]) =>
      [key, key === "path" ? array(item) : item]))];
    if (name === "listener") return [name, object(Object.entries(value).map(([key, item]) =>
      [key, key === "timing" ? object(Object.entries(item)) : item]))];
    if (["payload", "args", "eventArgs"].includes(name)) return [name, record.operand];
    if (name === "eventOutcomes") return [name, record.outcomeValue];
    return [name, value];
  }));
}
function resolveTokenPath(root, path) {
  try { return is_Node(resolve_document_path(root, "document", path)); }
  catch (cause) {
    if (cause.code === "DOCUMENT_PATH_OUT_OF_RANGE" || cause.code === "DOCUMENT_PATH_PRIMITIVE_DESCENT") return false;
    throw cause;
  }
}
function freshToken(existing, subject, root) {
  if (subject.kind !== "document" && !resolveTokenPath(root, subject.path)) return undefined;
  const shared = existing.find(record => record.token && record.spec.subject.kind === subject.kind
    && samePath(record.spec.subject.path, subject.path));
  return shared?.token ?? Object.freeze({});
}
/* browser-local:start */
import { authored_event_attachment } from "../../../internal/authored-event-occurrence.js";
export function isBrowserInformationEvent(spec) {
  if (spec.kind !== "browser" || spec.key !== "" || typeof spec.id !== "string"
    || !(Object.hasOwn(spec, "eventArgs") || Object.hasOwn(spec, "args")) || Object.hasOwn(spec, "eventOutcomes")) return false;
  return spec.subject?.kind === "document" ? spec.id.startsWith(`document-event/${spec.subject.library}/`)
    && is_hson_identifier(spec.id.slice(`document-event/${spec.subject.library}/`.length))
    : authored_event_attachment(spec.id) !== undefined;
}
/* browser-local:end */

function admit(spec, grant, root, existing) {
  requireValue(grant.disclose && spec.subject?.library === grant.document, "unauthorized subject or partition");
  requireValue(typeof spec.id === "string" && is_hson_identifier(grant.document) && (is_hson_identifier(spec.key)
    /* browser-local:start */ || grant.eventInformation !== false && isBrowserInformationEvent(spec) && grant.browserLocal?.(spec) === true /* browser-local:end */), "invalid id or Action");
  const operandField = spec.kind === "locus" ? "payload" : "args";
  requireValue(spec.kind === "locus" || (grant.mixed && spec.kind === "browser")/* browser-local:start */ || (spec.kind === "browser" && grant.browserLocal?.(spec) === true)/* browser-local:end */, "unauthorized destination");
  if (grant.allowed) requireValue(grant.allowed.includes(spec.key) && !Object.hasOwn(spec, operandField), "Action or operands outside route disclosure");
  fixedFields(spec, ["id", "subject", "kind", "listener", "key",
    ...(Object.hasOwn(spec, operandField) ? [operandField] : []), ...(Object.hasOwn(spec, "eventArgs") ? ["eventArgs"] : []),
    ...(Object.hasOwn(spec, "eventOutcomes") ? ["eventOutcomes"] : [])]);
  const listener = { ...spec.listener };
  const hasTiming = Object.hasOwn(listener, "timing");
  fixedFields(listener, hasTiming ? [...listenerFields, "timing"] : listenerFields);
  reject_unordered_event_controls(listener.once, listener.preventDefault, listener.stopPropagation,
    listener.stopImmediatePropagation, listener.timing);
  Object.freeze(listener);
  requireValue(typeof listener.event === "string" && (listener.passive === null || typeof listener.passive === "boolean")
    && ["ignore", "warn", "throw"].includes(listener.missingTarget) && bools.every(k => typeof listener[k] === "boolean"), "listener");
  const subject = { ...spec.subject };
  if (subject.kind === "document") {
    fixedFields(subject, ["library", "kind"]);
    requireValue(listener.target !== "element", "document subject with element placement");
  } else {
    fixedFields(subject, ["library", "path"]);
    subject.path = validate_document_path(subject.path);
  }
  Object.freeze(subject);
  const field = Object.hasOwn(spec, "eventArgs") ? "eventArgs" : Object.hasOwn(spec, operandField) ? operandField : undefined;
  requireValue(!(field === "eventArgs" && Object.hasOwn(spec, operandField)), "combined plan and value");
  let operand;
  if (field) {
    requireValue(typeof spec[field] === "string", "invalid exact data encoding");
    operand = parseExact(spec[field]);
    if (field === "eventArgs") {
      requireValue(!grant.allowed || !event_plan_discloses_operands(operand), "Event operands outside route disclosure");
    }
  }
  validate_event_application(field === "eventArgs" ? read_event_argument_plan(listener.event, operand) : undefined, spec.key === "", spec.id);
  validate_native_placement(listener.target, listener.event, listener.missingTarget, subject.kind === "document",
    field === "eventArgs" ? operand : undefined);
  let outcomeValue, outcomes;
  if (Object.hasOwn(spec, "eventOutcomes")) {
    const reviewed = false /* browser-local:start */ || grant.browserLocal?.(spec) === true /* browser-local:end */;
    requireValue(reviewed && (spec.kind === "browser" || grant.standingExecution !== undefined) && typeof spec.eventOutcomes === "string" && !grant.allowed,
      "unauthorized Event outcomes");
    outcomeValue = parseExact(spec.eventOutcomes);
    outcomes = read_event_outcomes(outcomeValue, spec.kind);
  }
  const owned = Object.freeze({ ...spec, subject, listener });
  // The trial retains exact operand text plus its parsed carrier when one is present.
  return Object.freeze({ spec: owned, token: freshToken(existing, subject, root), operand, ...(outcomes === undefined ? {} : {outcomeValue, outcomes}) });
}
function checkIds(records, localIds = []) {
  const ids = new Set(localIds);
  for (const {spec} of records) {
    requireValue(!ids.has(spec.id), "duplicate descriptor ID");
    ids.add(spec.id);
  }
}
/**
 * @param {readonly string[]} [localIds]
 * @param {readonly ReturnType<typeof admit>[]} [continuing]
 */
export function admitEventCut(specs, grant, root, generation, localIds, continuing = []) {
  const records = [];
  for (const spec of specs) {
    const record = admit(spec, grant, root, records);
    const prior = continuing.find(existing => existing.spec.id === spec.id
      && existing.spec.subject.kind === record.spec.subject.kind
      && samePath(existing.spec.subject.path, record.spec.subject.path)
      && eventFingerprint(existing.spec) === eventFingerprint(record.spec));
    records.push(prior?.token && record.token ? Object.freeze({ ...record, token: prior.token }) : record);
  }
  checkIds(records, localIds);
  return Object.freeze({ records: Object.freeze(records), generation });
}

// Reuse records, IDs and option/operand objects on path transport. A local token
// is shared by descriptors of one subject. Missing coordinates do not move until bound.
export function relocateEvents(before, steps, count = {}) {
  let records = before;
  for (const step of steps) {
    if (step.operation && ["set-attr", "remove-attr", "replace-attrs", "ensure-quid"].includes(step.operation.op)) continue;
    const moved = [], pending = [];
    let changed = false;
    for (const record of records) {
      count.scanned = (count.scanned ?? 0) + 1;
      const { subject } = record.spec;
      if (subject.kind === "document") { moved.push(record); continue; }
      if (!record.token) {
        pending.push(moved.length); moved.push(record); continue;
      }
      const path = step.mapPath(subject.path);
      if (path === undefined) { changed = true; count.retired = (count.retired ?? 0) + 1; continue; }
      if (samePath(path, subject.path)) { moved.push(record); continue; }
      changed = true;
      count.moved = (count.moved ?? 0) + 1;
      moved.push(Object.freeze({ ...record, spec: Object.freeze({ ...record.spec,
        subject: Object.freeze({ ...subject, path }) }) }));
    }
    for (const index of pending) {
      const record = moved[index], token = freshToken(moved, record.spec.subject, step.root);
      if (token) { changed = true; moved[index] = Object.freeze({ ...record, token }); }
    }
    if (changed) records = moved;
  }
  return records;
}
export function prepareEventDelta(before, steps, operations, context, count = {}) {
  const { generation, grant, root, localIds = [] } = context;
  requireValue(before.generation === generation, "obsolete generation");
  let records = relocateEvents(before.records, steps, count);
  if (operations.length) records = records.slice();
  for (const op of operations) {
    count.operations = (count.operations ?? 0) + 1;
    requireValue(Array.isArray(op), "invalid operation");
    if (op[0] === "add") {
      const [, index, spec] = op;
      requireValue(op.length === 3 && Number.isSafeInteger(index) && index >= 0 && index <= records.length, "insertion index");
      requireValue(!records.some(r => r.spec.id === spec.id) && !localIds.includes(spec.id), "duplicate descriptor ID");
      records.splice(index, 0, admit(spec, grant, root, records));
    } else {
      requireValue(typeof op[1] === "string", "invalid descriptor ID");
      const index = records.findIndex(r => r.spec.id === op[1]);
      requireValue(index >= 0, "missing descriptor");
      if (op[0] === "remove" && op.length === 2) records.splice(index, 1);
      else if (op[0] === "set" && op.length === 3 && op[2].id === op[1]) {
        records[index] = admit(op[2], grant, root, records);
      } else if (op[0] === "move" && op.length === 3 && Number.isSafeInteger(op[2]) && op[2] >= 0 && op[2] < records.length) {
        const [record] = records.splice(index, 1); records.splice(op[2], 0, record);
      } else throw Error("Event: invalid operation or index");
    }
  }
  if (operations.length) checkIds(records, localIds);
  return Object.freeze({ generation, records: Object.freeze(records) });
}

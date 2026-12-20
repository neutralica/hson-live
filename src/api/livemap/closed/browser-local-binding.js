import { outcome_captures_lexical, read_event_outcomes } from "../../../internal/event-outcome-plan.js";
import { validate_native_placement } from "../../../internal/native-listener-placement.js";
import { parse_ordered_json_text } from "../../../core/exact-data-codec.js";
import { read_event_argument_plan } from "../../../internal/event-argument-plan.js";
import { is_ordered_projected_object } from "../../../core/ordered-projected-value.js";
import { authored_event_attachment, owns_authored_event_occurrence } from "../../../internal/authored-event-occurrence.js";
import { sha256_sync } from "../../../core/sha256-sync.js";
import { prepareBrowserGraph } from "../../../internal/browser-executable-graph.js";
import { maintainedTextProof } from "../../../internal/browser-maintained-proof.js";
import { ELEM_TAG, STR_TAG } from "../../../core/constants.js";
import { is_Node } from "../../../core/node-guards.js";
import { decode_hson_data_internal } from "../../data/hson-data.js";
import { hson_data_value } from "../../data/hson-data-state.js";
import { is_declarative_data_value } from "../../../internal/declarative-data-qualifier.js";
import { evaluateBrowserQueries, invalidBrowserQueryValue } from "../../../internal/browser-maintained-program.js";
import { eventFingerprint } from "./events-core.js";

// Occurrence IDs are allocated by the authority. They are never definition IDs.
export function browserLocalBinding(spec) {
  return JSON.stringify([spec.subject.kind === "document" ? null : spec.subject.path, eventFingerprint({...spec, id: ""})]);
}

export function authoredOccurrenceBinding(spec) {
  const id = wireId.exec(spec.id)?.[2] ?? spec.id;
  const authored = spec.subject.kind === "document" && id.startsWith(`document-event/${spec.subject.library}/`)
    ? sha256_sync(id).slice(0, 32) : authored_event_attachment(id);
  if (authored === undefined) return;
  return JSON.stringify([...JSON.parse(browserLocalBinding(spec)), authored]);
}

/** Seal the reviewed trigger and argument plan shape without disclosing captured Data. */
export function browserOccurrenceBinding(binding, portable = false, extraction) {
  const [subject, normalized, authored] = JSON.parse(binding);
  const fields = JSON.parse(normalized);
  if (subject !== null && !Array.isArray(subject) || typeof authored !== "string" || !/^[a-f0-9]{32}$/u.test(authored) || ![8, 9].includes(fields.length) || fields[3] !== "browser") return;
  let plan;
  try {
    const operand = fields[7] === null ? undefined : parse_ordered_json_text(fields[7]);
    validate_native_placement(fields[1][1], fields[1][0], fields[1][2], subject === null, operand, extraction);
    if (operand !== undefined) plan = read_event_argument_plan(fields[1][0], operand, extraction);
  } catch { return; }
  if (plan !== undefined) {
    const redact = row => row.length === 3 ? row.slice(0, 2)
      : row[2] === "@project" ? [row[0], row[1], row[2], row[4]] : row;
    fields[7] = plan.map(row => {
      switch (row[0]) {
        case "@bind": return [row[0], redact(row[1])];
        case "@data": return [row[0], is_ordered_projected_object(row[1]) ? row[1].entries.map(([name]) => name) : null];
        case "@when": return row.length === 3 ? row : [row[0], ...row.slice(2)];
        case "@effect":
        case "@time":
        case "@native": return row;
        default: return redact(row);
      }
    });
  }
  if (fields[6] !== null) {
    const value = parse_ordered_json_text(fields[6]);
    if (!is_ordered_projected_object(value)) return;
    fields[6] = value.entries.map(([name]) => name);
  }
  if (fields.length === 9) {
    try {
      const operand = value => value.source === "contextual" ? [value.source, value.root, value.path, value.optional]
        : value.source === "projection" ? [value.source, value.construction.shape,
          value.construction.slots.map(slot => [slot.path, operand(slot.operand)])] : [value.source];
      fields[8] = read_event_outcomes(parse_ordered_json_text(fields[8]), "browser")
        .map(outcome => [outcome.name, outcome.key, outcome.fields.map(field => [field.name, field.qualifier, operand(field.operand)])]);
    } catch { return; }
  }
  return sha256_sync(JSON.stringify([portable ? null : subject, authored, fields]));
}

/** A reviewed secondary link does not grant or replace a host Action. */
export function hostedOutcomeContract(spec) {
  if (spec.kind !== "locus" || typeof spec.eventOutcomes !== "string") return;
  const outcomes = read_event_outcomes(parse_ordered_json_text(spec.eventOutcomes), "locus");
  if (outcomes.some(outcome => outcome.fields.some(field => outcome_captures_lexical(field.operand)))) return;
  const listener = JSON.parse(eventFingerprint({...spec, id: ""}))[1];
  return sha256_sync(JSON.stringify([spec.subject.kind === "document", listener, spec.listener.timing?.kind ?? null,
    spec.listener.timing?.milliseconds ?? null, spec.key, spec.eventOutcomes]));
}

export function matchHostedOutcomes(plan, spec) {
  if (!plan?.graph?.hostedOutcomes?.length || plan.document !== spec.subject.library) return;
  const contract = hostedOutcomeContract(spec);
  return plan.graph.hostedOutcomes.find(link => link.contract === contract);
}

const wireId = /^one-shot\/([a-f0-9]{64})\/(.+)$/u;

export function matchBrowserInformation(plan, spec, placements) {
  if (!plan?.query?.events.length || spec.subject.library !== plan.document) return;
  if (plan.query.events[0].subject !== undefined) {
    const placement = placements?.find(([, id]) => id === spec.id);
    if (placement === undefined) return;
    const [recipe, , subject, text, spans] = placement;
    const event = plan.query.events[recipe];
    const output = plan.query.outputs[recipe];
    if (event?.subject === undefined || !output || !samePlacementPath(subject, spec.subject.path)
      || subject[event.row] !== text[event.row] || !samePlacementOffset(subject, event.subject, event.row)
      || !samePlacementOffset(text, output.path, event.row)
      || (spans?.length ?? 0) !== output.fragments.filter(fragment => fragment === null).length) return;
    const attachment = authored_event_attachment(spec.id);
    if (attachment !== undefined && event.proof === sha256_sync(eventFingerprint({...spec, id: attachment}))) return spec.id;
    return;
  }
  const index = plan.query.events.findIndex(event => event.id === spec.id);
  if (index >= 0 && plan.query.events[index].proof === sha256_sync(eventFingerprint(spec))) return plan.query.parts === undefined ? index : spec.id;
}

export function iteratorBrowserBinding(query, spec, placements) {
  const placement = placements?.find(([, id]) => id === spec.id);
  const subject = placement === undefined ? undefined : query.events[placement[0]]?.subject;
  return subject === undefined ? undefined : browserLocalBinding({...spec, subject: {...spec.subject, path: subject}});
}

export function samePlacementPath(a, b) {
  return a === b || a !== undefined && b !== undefined && a.length === b.length && a.every((part, i) => part === b[i]);
}

function samePlacementOffset(actual, reviewed, row) {
  return actual.length === reviewed.length && actual.every((part, index) => index === row || part === reviewed[index]);
}

export function relocateEventPlacements(placements, steps) {
  return placements?.flatMap(([recipe, id, oldSubject, oldText, ...lexicalSpans]) => {
    let subject = oldSubject, text = oldText;
    for (const step of steps) {
      subject = step.mapPath(subject);
      text = step.mapPath(text);
      if (subject === undefined || text === undefined) return [];
    }
    return [[recipe, id, subject, text, ...lexicalSpans]];
  });
}

export function matchBrowserLocal(plan, spec, placements) {
  if (plan === undefined || spec.kind !== "browser" || spec.subject.library !== plan.document) return undefined;
  if (plan.graph?.returns?.length) {
    const wire = wireId.exec(spec.id);
    if (wire !== null) {
      const declaration = authoredOccurrenceBinding(spec);
      const contract = declaration === undefined ? undefined : browserOccurrenceBinding(declaration, true, plan.extraction);
      return plan.graph.returns.find(site => site.name === spec.key && site.binding === wire[1] && site.contract === contract);
    }
  }
  if (Object.hasOwn(spec, "args") || Object.hasOwn(spec, "eventOutcomes")) return undefined;
  const edit = plan.graph?.edit;
  if (edit?.name === spec.key && edit.binding === browserLocalBinding(spec)) return edit;
  const reviewed = plan.query?.events[0]?.subject !== undefined;
  if (reviewed && matchBrowserInformation(plan, spec, placements) === undefined) return;
  const definition = plan.definitions.find(item => item.name === spec.key);
  const binding = reviewed ? iteratorBrowserBinding(plan.query, spec, placements) : browserLocalBinding(spec);
  return definition?.bindings.includes(binding) ? definition : undefined;
}

// The route owns these runtime IDs. Wire IDs carry the reviewed site identity
// and the particular admitted registration, never an input value.
const hostedOccurrenceIds = new WeakMap();

export function pinHostedOccurrences(plan, specs, restoredOrigins, namedDocuments) {
  const active = new Map();
  hostedOccurrenceIds.set(plan, {active, retired: new Set(), namedDocuments});
  selectHostedOccurrences(plan, specs, restoredOrigins);
  if (active.size !== plan.graph.returns.length) throw new Error("Reviewed one-shot Event occurrence is unavailable.");
}

export function selectHostedOccurrences(plan, specs, restoredOrigins) {
  const state = hostedOccurrenceIds.get(plan);
  const selected = new Map();
  if (state === undefined) return selected;
  const {active: table, retired, namedDocuments} = state;
  const claims = new Map();
  const contracts = new Map();
  for (const spec of specs) {
    if (spec.kind !== "browser" || spec.subject.library !== plan.document
      || (spec.subject.kind === "document" ? namedDocuments?.has(eventFingerprint(spec)) !== true
        : !owns_authored_event_occurrence(spec.id, plan.document))) continue;
    const path = restoredOrigins?.get(spec.id);
    const declaration = authoredOccurrenceBinding(path === undefined ? spec : {...spec, subject: {...spec.subject, path}});
    if (declaration === undefined) continue;
    const origin = browserOccurrenceBinding(declaration, false, plan.extraction);
    if (origin === undefined) continue;
    const list = claims.get(origin) ?? [];
    if (!claims.has(origin)) claims.set(origin, list);
    list.push(spec);
    contracts.set(spec.id, browserOccurrenceBinding(declaration, true, plan.extraction));
  }
  const reserved = new Set(table.values());
  for (const site of plan.graph.returns) {
    let id = table.get(site);
    if (id === undefined || contracts.get(id) !== site.contract || retired.has(id)) {
      if (id !== undefined) {
        table.delete(site);
        if (retired.size < 4096) retired.add(id);
      }
      const replacement = claims.get(site.anchor)?.[site.ordinal];
      if (replacement === undefined || retired.size >= 4096 || reserved.has(replacement.id) || retired.has(replacement.id)
        || contracts.get(replacement.id) !== site.contract) continue;
      id = replacement.id;
      table.set(site, id);
      reserved.add(id);
    }
    if (contracts.get(id) === site.contract) selected.set(id, "one-shot/" + site.binding + "/" + id);
  }
  return selected;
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

export function maintainedRole(root, [path, tag, id]) {
  return role(root, {path, tag, id});
}

export function maintainedText(root, site) {
  return text(maintainedRole(root, site));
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

export function maintainedInput(root, [site, exact]) {
  const value = maintainedText(root, site);
  if (value === undefined || !exact) return value;
  if (value.length > 262144) return invalidBrowserQueryValue;
  try { return hson_data_value(decode_hson_data_internal(value)); }
  catch { return invalidBrowserQueryValue; }
}

/** @returns {{previous?: import("../../../core/types.js").CanonicalPublicAttrValue, replacement?: string, name?: string | null, unavailable?: true, invalid?: true}} */
export function maintainedPresentation(root, [site, attr, ref, optional, qualifier, omission], read) {
  const node = maintainedRole(root, site);
  const css = attr?.startsWith("style:") ? attr.slice(6) : undefined;
  const name = css !== undefined ? "style" : attr;
  const previous = name === null ? maintainedText(root, site) : node?.$_attrs?.[name];
  if (node === undefined && optional) return {};
  if (node === undefined || name === null && previous === undefined) throw new Error("Required browser-local presentation role is unavailable.");
  if (css !== undefined && previous !== undefined && !String(previous).match(new RegExp("^" + css + ": [-#a-zA-Z0-9.]+;$", "u"))) {
    throw new Error("Browser-local CSS property does not own the inline style.");
  }
  const {value, invalid: invalidOperand} = read(ref);
  const invalid = () => ({previous, name, replacement: name === null && omission !== "omit" ? "" : undefined,
    unavailable: true, invalid: true});
  if (invalidOperand) return invalid();
  if (value === undefined) {
    if (optional) return {previous, name};
    return {previous, name, replacement: name === null ? "" : undefined, unavailable: true};
  }
  if (!(value === null || ["string", "number", "boolean"].includes(typeof value))
    || qualifier !== null && !is_declarative_data_value(qualifier, value)) {
    return invalid();
  }
  let replacement = Object.is(value, -0) ? "-0" : String(value);
  if (replacement.length > 65536 || /[\u0000\r\uD800-\uDFFF]/u.test(replacement)
    || (name === "fill" || name === "stroke" || css !== undefined) && !/^(?:[a-zA-Z]{1,32}|#[a-fA-F0-9]{3,8}|-?[0-9]{1,8}(?:\.[0-9]{1,6})?)$/u.test(replacement)) {
    return invalid();
  }
  if (css !== undefined) replacement = css + ": " + replacement + ";";
  return {previous, replacement, name};
}

export function qualifyBrowserLocalRoles(plan, root, coordinates, subjects = []) {
  if (plan.abi === 2) {
    const [inputs, , uses, , , proofs] = plan.maintained;
    const projected = inputs.map(input => maintainedInput(root, input));
    const initial = plan.graph === undefined ? undefined : prepareBrowserGraph(plan.graph, inputs.length).sample(projected, new Map()).data;
    const sample = evaluateBrowserQueries(plan.maintained, projected, initial);
    let nextProof = 0;
    for (const use of uses) {
      const [site, name, , , , omission] = use;
      if (name === null) {
        if (omission === "omit" && (maintainedText(root, site) === undefined
          || subjects.some(subject => site[0].every((part, index) => part === subject.path[index])))) {
          throw new Error("Browser-local omission requires a present Part leaf without an external stylesheet subject.");
        }
        const path = JSON.stringify([...site[0], 0, 0]);
        const actual = coordinates?.textProofs?.find(proof => JSON.stringify(proof.path) === path
          && Boolean(proof.optionalLeaf) === (omission === "omit"))?.direct;
        if (actual === undefined || maintainedTextProof(actual, omission === "omit") !== proofs[nextProof++]) {
          throw new Error("Browser-local text no longer owns the reviewed Part consequence.");
        }
      }
      const {previous, replacement, unavailable} = maintainedPresentation(root, use, sample.presentation);
      // The text recipe proves ownership while the authorized alternative can
      // change before a fresh cut.
      if ((plan.graph === undefined || name !== null) && (unavailable || previous !== replacement)) {
        throw new Error("Browser-local initial presentation differs from the authoritative Document.");
      }
    }
    return;
  }
  if (browserLocalCollection(plan, root) === undefined
    || plan.outputs.some(output => browserLocalOutput(root, output) === undefined)) {
    throw new Error("Unavailable browser-local projected collection or presentation role.");
  }
}

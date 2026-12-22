import type { PartSourceFacts, PartSourceLocation, PartDocumentSource } from "../hson-schema/part-source.js";
import type { StaticSchemaDiagnostic } from "../hson-schema/candidate-diagnostics.js";
import { is_part_scalar_qualifier, part_argument_name } from "../part-placeholder.js";
import { part_invocation_occurrences, type PartDataInvocation } from "./part-data-evidence.js";
import { project_maintained_destinations, type MaintainedDestination } from "./maintained-source.js";
import { choice_presence, maintained_presence_reader, type MaintainedPresenceWork } from "./maintained-presence.js";
import { part_presence_reader, same_location } from "./part-presence.js";
import type { PartBindingReference } from "./part-bindings.js";
import { project_action_declarations } from "./project-evidence.js";
import { UNKNOWN, can_be_absent, merge_presence, presence_related, presence_text, presence_via, type Presence } from "./presence.js";

type Presentation = Readonly<{location: PartSourceLocation; proof: Presence; requirement?: string}>;
type Snapshot = Readonly<{
  issues: readonly StaticSchemaDiagnostic[];
  hovers: ReadonlyMap<string, readonly Presentation[]>;
  work: Readonly<MaintainedPresenceWork & {sites: number; projections: number}>;
}>;

const snapshots = new WeakMap<PartSourceFacts, Snapshot>();

function useful_location(use: PartBindingReference, proof: Presence) {
  const steps = proof.origins?.flatMap(origin => origin.step === undefined ? [] : [origin.step]);
  const first = steps?.length ? Math.min(...steps) : undefined;
  return first === undefined ? use.root : use.segments[first] ?? use.location;
}

function requirement(document: PartDocumentSource, use: PartBindingReference, frame: PartDataInvocation,
  children: readonly PartDataInvocation[], facts: PartSourceFacts, proof: Presence): Readonly<{message: string; target?: PartSourceLocation}> | undefined {
  const {reference} = use;
  if (use.conditional || use.withinOptionalStructure || use.iterators.length !== 0 || use.context === "receiving") return;
  const initializer = document.initializedBindings.find(binding => same_location(binding.location, use.attribute));
  if (initializer !== undefined) {
    const expression = initializer.initializer;
    if ("namespace" in expression) return {message: "The Part local initializer requires a present value.", target: initializer.location};
    if (!("operands" in expression) || frame.batch.actionOwner === undefined) return;
    const actions = project_action_declarations(facts, frame.batch.actionOwner, "local:" + expression.key);
    const action = actions.length === 1 ? actions[0] : undefined;
    const ordinal = expression.operands.findIndex(operand => operand.kind === "lexical" && operand.reference === reference);
    const parameter = action?.signature?.parameters[ordinal];
    if (parameter === undefined || action === undefined) return;
    if (parameter.optional && reference.optional) return;
    return {message: parameter.optional
      ? `Action parameter ${parameter.name} admits absence only through an optional lexical read. Add ? to acknowledge it.`
      : `Action parameter ${parameter.name} requires a present value. Establish presence before applying the Action.`, target: action.location};
  }
  if (use.context === "event") {
    if (use.eventArraySlot) return {message: "A structured Event array item requires a present value."};
    if (reference.optional || use.declaration?.optionalReceiving && !proof.origins?.some(origin => origin.step !== undefined)) return;
    return {message: "This Event capture requires a value. Use an optional read to allow omission."};
  }

  if (use.context === "forwarding") {
    const slots = children.flatMap(child => child.connector?.attributes.flatMap(attribute => same_location(attribute.nameLocation, use.attribute)
      ? [{child, attribute}] : []) ?? []);
    if (slots.length !== 1) return;
    const {child, attribute} = slots[0]!;
    const sent = part_argument_name(attribute.name);
    if (!child.reachable || sent === undefined) return;
    const constructed = attribute.construction;
    if (constructed !== undefined) {
      const slot = constructed.slots.find(({operand}) => operand.reference.start === reference.start && operand.reference.end === reference.end);
      if (slot === undefined) return;
      if (typeof slot.path.at(-1) === "number") return {message: "A structured Part array item requires a present value.", target: attribute.nameLocation};
      // An optional object slot may be omitted. Strict lexical selection
      // still requires any selected member of a supplied value.
    } else {
      const contract = child.definition.signature?.requiredness.get(sent.name);
      if (is_part_scalar_qualifier(sent.kind)) {
        return {message: `The scalar Part argument ${sent.name} requires a present value.`, target: attribute.nameLocation};
      }
      if (contract !== "required") return;
      const receiver = child.definition.receivingDeclarations.find(binding => binding.incoming === sent.name);
      return {message: `The receiving Part argument ${sent.name} requires a present value.`, target: receiver?.location};
    }
  }
  if (reference.optional) return;
  // Receiver-only optionality covers a missing input. It does not cover a
  // missing member of a supplied input. The read's own segment evidence
  // distinguishes the two routes, even after renaming and forwarding.
  if (use.declaration?.optionalReceiving && !proof.origins?.some(origin => origin.step !== undefined)) return;
  return {message: "This Part read requires a value. Add ? to acknowledge the missing member."};
}

function maintained_requirement(entry: MaintainedDestination): string | undefined {
  switch (entry.address.terminal) {
    case "data-value": return "The receiving Data field requires a present value. Supply a present OR alternative.";
    case "query-value": return "This Query operand requires a present value. Supply a present OR alternative.";
    case "part-value": return "The maintained Part read requires a present value. Supply a present OR alternative.";
    default: {
      const document = entry.document;
      if (document === undefined) return;
      const initialized = document.initializedBindings.find(binding => same_location(binding.location, entry.address.subject));
      if (initialized !== undefined && initialized.initializer === entry.address.choice) {
        return "The maintained Part initializer requires a present value. Supply a present OR alternative.";
      }
      const argument = document.connectors.some(connector => connector.headerComplete && connector.attributes.some(attribute =>
        attribute.maintainedReference !== undefined && same_location(attribute.nameLocation, entry.address.subject)));
      if (argument && document.optionalStructures.length === 0 && document.iteratorDeclarations.length === 0) {
        return "The maintained Part argument requires a present value. Supply a present OR alternative.";
      }
    }
  }
}

function snapshot(facts: PartSourceFacts): Snapshot {
  const old = snapshots.get(facts);
  if (old !== undefined) return old;
  const work = {reads: 0, evaluations: 0, reuses: 0, limits: 0, sites: 0, projections: 0};
  const maintained = maintained_presence_reader(facts, work);
  const part = part_presence_reader(facts, maintained, work);
  const occurrences = new Map<PartDataInvocation, PartDataInvocation[]>();
  for (const document of facts.documents) for (const frame of part_invocation_occurrences(facts, document)) {
    if (frame.parent === undefined) continue;
    const children = occurrences.get(frame.parent) ?? [];
    children.push(frame);
    occurrences.set(frame.parent, children);
  }
  const hovers = new Map<string, Presentation[]>();
  const seen = new Map<string, {presentation: Presentation; alternatives: Presence[]}>();
  const issues = new Map<string, StaticSchemaDiagnostic & {related: NonNullable<StaticSchemaDiagnostic["related"]>[number][]}>();
  const show = (where: PartSourceLocation, proof: Presence, requirement?: string) => {
    const key = JSON.stringify([where.file, where.start, where.end]);
    const row = seen.get(key);
    if (row === undefined) seen.set(key, {presentation: {location: where, proof, requirement}, alternatives: [proof]});
    else row.alternatives.push(proof);
  };
  function report(where: PartSourceLocation, proof: Presence, message: string, key: string, relatedUse?: PartSourceLocation) {
    if (where.precision !== "exact") return;
    const previous = issues.get(key);
    if (previous !== undefined) {
      if (relatedUse !== undefined && !previous.related.some(site => same_location({...site, precision: "exact"}, relatedUse))) {
        previous.related.push({...relatedUse, message: "Another authored use with the same absence requirement."});
      }
      return;
    }
    const related = presence_related(proof).filter(site => !same_location(site.location, where))
      .map(({location, message}) => ({...location, message}));
    if (relatedUse !== undefined && !same_location(relatedUse, where)) related.unshift({...relatedUse, message: "Authored consuming reference."});
    issues.set(key, {...where, code: "HSON_PRESENCE_REQUIRED", message: (proof.state === "absent" ? "Value is absent. " : "Value may be absent. ") + message, related});
  }

  for (const document of facts.documents) {
    const frames = part_invocation_occurrences(facts, document);
    if (document.signature === undefined) continue;
    for (const use of document.bindingSources?.references ?? []) {
      if (use.resolution !== "resolved" || use.declaration === undefined) continue;
      work.sites++;
      const context = frames.length === 0 ? [undefined] : frames;
      for (const frame of context) {
        const proof = part.lexical(document, use, frame);
        work.projections++;
        const demand = frame === undefined ? undefined : requirement(document, use, frame, occurrences.get(frame) ?? [], facts, proof);
        show(use.root, proof, demand?.message);
        for (const [index, segment] of use.segments.entries()) {
          show(segment, index === use.segments.length - 1 ? proof : part.lexical(document, {...use,
            reference: {...use.reference, path: use.reference.path.slice(0, index + 1)}}, frame), demand?.message);
        }
        if (demand === undefined || frame?.reachable !== true || !can_be_absent(proof)) continue;
        // Detached and conditional callers never supply a positive proof.
        const target = useful_location(use, proof);
        const origin = frame.root.connector?.location ?? frame.root.write?.location;
        const proofWithRequirement = presence_via(proof, demand.target, "Consuming contract.");
        const key = JSON.stringify([origin?.file, origin?.start, frame.connector?.location.start, use.declaration.location,
          use.reference.path, demand.message, use.attachment?.start]);
        report(target, proofWithRequirement, demand.message, key, use.location);
      }
    }
  }

  for (const entries of project_maintained_destinations(facts).values()) {
    const groups = new Map<number, MaintainedDestination[]>();
    for (const entry of entries) {
      const {address} = entry;
      if (address.choice === undefined || address.reference !== address.choice) continue;
      const sites = groups.get(address.library.start) ?? [];
      sites.push(entry);
      groups.set(address.library.start, sites);
    }
    for (const group of groups.values()) {
      const first = group[0]!;
      const choice = first.address.choice!;
      const evaluate = (entry: MaintainedDestination, suffix: readonly (string | number)[], prefix?: number): Presence => {
        if (prefix !== undefined) {
          const address = {...entry.address.reference, path: entry.address.reference.path.slice(0, prefix)};
          return entry.local ? UNKNOWN : maintained(entry.batch, address);
        }
        if (entry.local && entry.document !== undefined) {
          const frames = part_invocation_occurrences(facts, entry.document);
          return merge_presence((frames.length ? frames : [undefined]).map(frame =>
            part.read_maintained(entry.document!, frame, entry.address.choice!, suffix, entry.address.library)));
        }
        return choice_presence(entry.address.choice!, suffix, (reference, rest) => maintained(entry.batch, reference, rest), entry.address.library);
      };
      const proof = merge_presence(group.map(entry => evaluate(entry, [])));
      work.sites++;
      work.projections += group.length;
      const terminal = group.map(maintained_requirement);
      const requirement = terminal.every(message => message === terminal[0]) ? terminal[0] : undefined;
      show(first.address.library, proof, requirement);
      if (first.address.member !== undefined) show(first.address.member, proof, requirement);
      for (const [index, segment] of first.address.segments.entries()) {
        show(segment, index + 1 === choice.path.length ? proof
          : merge_presence(group.map(entry => evaluate(entry, [], index + 1))), requirement);
      }
      if (requirement !== undefined && can_be_absent(proof)) {
        const step = proof.origins?.find(origin => origin.step !== undefined)?.step;
        const where = (step === undefined ? undefined : first.address.segments[step]) ?? first.address.segments.at(-1)
          ?? first.address.member ?? first.address.library;
        report(where, proof, requirement, JSON.stringify([where, requirement]));
      }
    }
  }

  for (const {presentation, alternatives} of seen.values()) {
    const proof = merge_presence(alternatives);
    if (proof.state === "unknown" && !proof.bounded && alternatives.every(alternative => alternative.state === "unknown")) continue;
    const entries = hovers.get(presentation.location.file) ?? [];
    entries.push({...presentation, proof});
    hovers.set(presentation.location.file, entries);
  }
  for (const entries of hovers.values()) entries.sort((left, right) => left.location.start - right.location.start);
  const result = {issues: [...issues.values()], hovers, work};
  snapshots.set(facts, result);
  return result;
}

export function presence_diagnostics(facts: PartSourceFacts) {
  return snapshot(facts).issues;
}

export function presence_work(facts: PartSourceFacts) {
  return snapshot(facts).work;
}

export function presence_hover(facts: PartSourceFacts, file: string, offset: number) {
  const entries = snapshot(facts).hovers.get(file);
  if (entries === undefined) return;
  // Authored root and segment spans are disjoint. Equal spans are merged when
  // constructing the snapshot, including shared declarations and owners.
  let first = 0, last = entries.length;
  while (first < last) {
    const middle = (first + last) >>> 1;
    if (entries[middle]!.location.start <= offset) first = middle + 1;
    else last = middle;
  }
  const match = entries[first - 1];
  if (match === undefined || offset >= match.location.end) return;
  const origin = match.proof.state === "unknown" ? undefined : match.proof.origins?.[0];
  const narrowed = match.proof.through?.find(site => site.message.startsWith("This Event predicate"));
  const description = [presence_text(match.proof), origin?.message, narrowed?.message,
    can_be_absent(match.proof) ? match.requirement : undefined].filter(Boolean).join(" ");
  return {location: match.location, text: description};
}

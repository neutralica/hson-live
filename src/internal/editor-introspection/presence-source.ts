import { event_presence } from "./event-presence.js";
import type { PartSourceFacts, PartSourceLocation, PartDocumentSource, PartConnectorSource } from "../hson-schema/part-source.js";
import type { StaticSchemaDiagnostic } from "../hson-schema/candidate-diagnostics.js";
import { is_part_scalar_qualifier, part_argument_name } from "../part-placeholder.js";
import { part_invocation_occurrences, type PartDataInvocation } from "./part-data-evidence.js";
import { project_maintained_destinations, type MaintainedDestination } from "./maintained-source.js";
import { choice_presence, maintained_presence_reader, receiving_data_choice, type MaintainedPresenceWork } from "./maintained-presence.js";
import { part_presence_qualifies, part_presence_reader, same_location } from "./part-presence.js";
import type { PartBindingReference } from "./part-bindings.js";
import { has_additional_document_owner, project_action_declarations } from "./project-evidence.js";
import { INVALID, UNKNOWN, can_be_absent, merge_presence, presence_related, presence_text, presence_via, qualify_presence, type Presence } from "./presence.js";

type Presentation = Readonly<{location: PartSourceLocation; proof: Presence; requirement?: string}>;
type Snapshot = Readonly<{
  issues: readonly StaticSchemaDiagnostic[];
  hovers: ReadonlyMap<string, readonly Presentation[]>;
  work: Readonly<MaintainedPresenceWork & {sites: number; projections: number; indexedSends: number}>;
}>;

const snapshots = new WeakMap<PartSourceFacts, Snapshot>();

function useful_location(use: PartBindingReference, proof: Presence) {
  const steps = proof.origins?.flatMap(origin => origin.step === undefined ? [] : [origin.step]);
  const first = steps?.length ? Math.min(...steps) : undefined;
  return first === undefined ? use.root : use.segments[first] ?? use.location;
}

type Send = Readonly<{child: PartDataInvocation; attribute: PartConnectorSource["attributes"][number]}>;
type Initializer = PartDocumentSource["initializedBindings"][number];

function requirement(use: PartBindingReference, frame: PartDataInvocation, initializer: Initializer | undefined,
  destinations: readonly Send[], facts: PartSourceFacts, proof: Presence): Readonly<{message: string; target?: PartSourceLocation}> | undefined {
  const {reference} = use;
  if (use.conditional || use.withinOptionalStructure || use.iterators.length !== 0 || use.context === "receiving") return;
  if (initializer !== undefined) {
    const expression = initializer.initializer;
    if ("namespace" in expression) return expression.optional ? undefined
      : {message: "The Part local initializer requires a present value.", target: initializer.location};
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

  const slots = destinations.filter(({attribute}) => use.context === "forwarding" || attribute.construction !== undefined);
  if (slots.length !== 0 || use.context === "forwarding") {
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

function maintained_requirement(entry: MaintainedDestination, initialized: Initializer | undefined, argument: boolean): string | undefined {
  switch (entry.address.terminal) {
    case "data-value":
      return entry.address.choice !== undefined && receiving_data_choice(entry.batch, entry.address.choice) === "ordinary"
        ? "The receiving Data field requires a present value. Supply a present OR alternative." : undefined;
    case "query-value": return "This Query operand requires a present value. Supply a present OR alternative.";
    case "part-value": return "The maintained Part read requires a present value. Supply a present OR alternative.";
    default: {
      const document = entry.document;
      if (document === undefined) return;
      if (initialized !== undefined && initialized.initializer === entry.address.choice) {
        return "The maintained Part initializer requires a present value. Supply a present OR alternative.";
      }
      if (argument && document.optionalStructures.length === 0 && document.iteratorDeclarations.length === 0) {
        return "The maintained Part argument requires a present value. Supply a present OR alternative.";
      }
    }
  }
}

function snapshot(facts: PartSourceFacts): Snapshot {
  const old = snapshots.get(facts);
  if (old !== undefined) return old;
  const work = {reads: 0, evaluations: 0, reuses: 0, limits: 0, queryNodes: 0, sites: 0, projections: 0, indexedSends: 0};
  const maintained = maintained_presence_reader(facts, work);
  const part = part_presence_reader(facts, maintained, work);
  const occurrences = new Map<PartDataInvocation, Map<number, Send[]>>();
  const initializers = new Map<PartDocumentSource, ReadonlyMap<number, Initializer>>();
  const maintainedSends = new Map<PartDocumentSource, ReadonlySet<number>>();
  for (const document of facts.documents) {
    initializers.set(document, new Map(document.initializedBindings.map(binding => [binding.location.start, binding])));
    maintainedSends.set(document, new Set(document.connectors.flatMap(connector => !connector.headerComplete ? []
      : connector.attributes.flatMap(attribute => attribute.maintainedReference === undefined ? [] : [attribute.nameLocation.start]))));
    for (const frame of part_invocation_occurrences(facts, document)) {
      if (frame.parent === undefined || frame.connector === undefined) continue;
      let children = occurrences.get(frame.parent);
      if (children === undefined) occurrences.set(frame.parent, children = new Map());
      for (const attribute of frame.connector.attributes) {
        const site = attribute.nameLocation.start;
        const sends = children.get(site) ?? [];
        sends.push({child: frame, attribute});
        children.set(site, sends);
        work.indexedSends++;
      }
    }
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
    const uncovered = has_additional_document_owner(facts, document);
    for (const use of document.bindingSources?.references ?? []) {
      if (use.declaration === undefined || use.resolution !== "resolved" && use.reference.namespace !== "incoming") continue;
      work.sites++;
      const context = frames.length === 0 ? [undefined] : frames;
      if (uncovered) {
        show(use.root, UNKNOWN);
        for (const segment of use.segments) show(segment, UNKNOWN);
      }
      for (const frame of context) {
        const proof = part.lexical(document, use, frame);
        work.projections++;
        const site = use.attribute?.start;
        const initializer = site === undefined ? undefined : initializers.get(document)?.get(site);
        const sends = site === undefined || frame === undefined ? [] : occurrences.get(frame)?.get(site) ?? [];
        const demand = frame === undefined ? undefined : requirement(use, frame, initializer, sends, facts, proof);
        const root = use.reference.path.length === 0 ? proof
          : part.lexical(document, {...use, reference: {...use.reference, path: []}}, frame);
        show(use.root, root, demand?.message);
        for (const [index, segment] of use.segments.entries()) {
          show(segment, index === use.segments.length - 1 ? proof : part.lexical(document, {...use,
            reference: {...use.reference, path: use.reference.path.slice(0, index + 1)}}, frame), demand?.message);
        }
        if (demand === undefined || frame?.reachable !== true || !can_be_absent(proof)) continue;
        // Detached and conditional callers never supply a positive proof.
        const target = useful_location(use, proof);
        const origin = frame.root.connector?.location ?? frame.root.write?.location;
        const proofWithRequirement = presence_via(presence_via(proof, demand.target, "Consuming contract."),
          use.attachment, "Event attachment for this capture.");
        const key = JSON.stringify([origin?.file, origin?.start, frame.connector?.location.start, use.declaration.location,
          use.reference.path, demand.message, demand.target, use.context === "forwarding" ? use.attribute : undefined, use.attachment?.start]);
        report(target, proofWithRequirement, demand.message, key, use.location);
      }
    }
  }

  for (const [literal, source] of facts.parsedEvents) {
    const owners = facts.eventOwners.get(literal);
    const uncertain = facts.possibleEventOwners.get(literal);
    if (!owners?.size || uncertain !== undefined && [...uncertain].some(owner => !owners.has(owner))) continue;
    const attachments = facts.eventAttachments.get(literal) ?? [];
    for (const {location, proof, requirement} of event_presence(source, source.location).consumers()) {
      show(location, proof, requirement);
      work.sites++;
      work.projections++;
      if (requirement === undefined || !can_be_absent(proof)) continue;
      const traced = attachments.reduce((current, attachment) => presence_via(current, attachment.location, "Event attachment."), proof);
      report(location, traced, requirement, JSON.stringify([location, requirement]));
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
      const init = (entry: MaintainedDestination) => entry.document === undefined || entry.address.subject === undefined
        ? undefined : initializers.get(entry.document)?.get(entry.address.subject.start);
      const initialized = init(first);
      const evaluate = (entry: MaintainedDestination, suffix: readonly (string | number)[], prefix?: number): Presence => {
        if (prefix !== undefined) {
          const address = {...entry.address.reference, path: entry.address.reference.path.slice(0, prefix)};
          return entry.local ? UNKNOWN : maintained(entry.batch, address);
        }
        if (entry.address.terminal === "data-value" && receiving_data_choice(entry.batch, entry.address.choice!) === "invalid") return INVALID;
        if (entry.local && entry.document !== undefined) {
          const frames = part_invocation_occurrences(facts, entry.document);
          return merge_presence((frames.length ? frames : [undefined]).map(frame =>
            part.read_maintained(entry.document!, frame, entry.address.choice!, suffix, entry.address.library, false, initialized?.kind)));
        }
        return qualify_presence(choice_presence(entry.address.choice!, suffix, (reference, rest) => maintained(entry.batch, reference, rest),
          entry.address.library, {qualifies: value => part_presence_qualifies(initialized?.kind, value),
            qualifyAddress: reference => maintained.qualify(entry.batch, reference)}), initialized?.kind === "doc" ? undefined : initialized?.kind);
      };
      const proof = merge_presence(group.map(entry => evaluate(entry, [])));
      work.sites++;
      work.projections += group.length;
      const terminal = group.map(entry => maintained_requirement(entry, init(entry), entry.document !== undefined
        && entry.address.subject !== undefined && maintainedSends.get(entry.document)?.has(entry.address.subject.start) === true));
      const requirement = terminal.every(message => message === terminal[0]) ? terminal[0] : undefined;
      const handledByQuery = first.address.terminal === "query-value" && proof.origins?.every(origin => origin.kind === "sample");
      const occurrence = group.every(entry => entry.address.terminal === "data-value"
        && receiving_data_choice(entry.batch, entry.address.choice!) === "occurrence");
      const description = handledByQuery ? "This Query can remain pending before a packet is available." : occurrence
        ? "This receiving Data field can start absent." : requirement;
      show(first.address.library, proof, description);
      if (first.address.member !== undefined) show(first.address.member, proof, description);
      for (const [index, segment] of first.address.segments.entries()) {
        show(segment, index + 1 === choice.path.length ? proof
          : merge_presence(group.map(entry => evaluate(entry, [], index + 1))), description);
      }
      if (requirement !== undefined && can_be_absent(proof) && !handledByQuery) {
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
  const uniqueIssues = new Map([...issues.values()].map(issue => [JSON.stringify(issue), issue]));
  const result = {issues: [...uniqueIssues.values()], hovers, work};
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
  return {location: match.location, text: description, origin: origin?.location};
}

import type { MaintainedChoice } from "../maintained-choice.js";
import type { OrderedProjectedPath } from "../../core/ordered-projected-value-mutation.js";
import { admit_data_source } from "../../core/data-source-admission.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { is_part_data_qualifier, is_part_scalar_qualifier, part_argument_name, part_argument_matches_receiver, type PartArgumentKind } from "../part-placeholder.js";
import { is_part_scalar_value, part_data_shape_matches } from "../part-scalar.js";
import { optional_schema_member_range } from "../hson-schema/compiler.js";
import { is_executable_data } from "../executable-signature.js";
import type { PartDataSchemaEvidence, PartDocumentSource, PartSourceFacts, PartSourceLocation } from "../hson-schema/part-source.js";
import { project_action_declarations } from "./project-evidence.js";
import { part_data_projection, type PartDataInvocation } from "./part-data-evidence.js";
import type { PartBindingDeclaration, PartBindingReference } from "./part-bindings.js";
import type { AuthoredReference } from "../maintained-reference.js";
import { choice_presence, declared_result_presence, type maintained_presence_reader, type MaintainedPresenceWork } from "./maintained-presence.js";
import { event_presence } from "./event-presence.js";
import {
  BOUNDED, INVALID, PRESENT, UNKNOWN, can_be_absent, constructed_presence, literal_presence, merge_presence,
  presence_after_prefix, presence_origin, presence_via, present_kind, qualify_presence, type Presence,
} from "./presence.js";

export function part_presence_qualifies(kind: PartArgumentKind | undefined, value: OrderedProjectedValue): boolean {
  return is_part_scalar_qualifier(kind) ? is_part_scalar_value(kind, value)
    : is_part_data_qualifier(kind) ? part_data_shape_matches(kind, value) : true;
}

export function same_location(left: PartSourceLocation | undefined, right: PartSourceLocation | undefined): boolean {
  return left !== undefined && right !== undefined && left.file === right.file && left.start === right.start && left.end === right.end;
}

function schema_occurrence(evidence: PartDataSchemaEvidence, path: OrderedProjectedPath): Presence {
  if (evidence.strength !== "validated") return UNKNOWN;
  const schema = part_data_projection(evidence, path);
  const absent = schema.alternatives.flatMap(branch => branch.kind !== "supported" && branch.kind !== "absent" ? [] :
    (branch.omissions ?? []).map(({at, source}) => {
      const range = optional_schema_member_range(source) ?? evidence.schema.semanticRanges.get(source);
      const where = range?.accuracy === "exact" ? evidence.schemaMap?.(range) : undefined;
      return presence_origin("absent", where ?? evidence.schemaLocation, "This Schema member or index can be omitted.", "member", at);
    }));
  if (evidence.values !== undefined) {
    const exact = evidence.values.map(value => literal_presence(value, path, evidence.valueLocation));
    const proof = merge_presence(exact);
    if (!can_be_absent(proof) || absent.length === 0) return proof;
    // Only cite Schema omission sites actually reached by a missing occurrence.
    const missing = new Set(exact.flatMap(branch => branch.origins?.map(origin => origin.step) ?? []));
    const reached = absent.flatMap(branch => branch.origins?.filter(origin => missing.has(origin.step)) ?? []);
    return reached.length === 0 ? proof : {...proof, origins: reached};
  }
  return merge_presence(schema.alternatives.map(branch => {
    if (branch.kind === "budget-exhausted") return BOUNDED;
    if (branch.kind === "unavailable") return UNKNOWN;
    if (branch.kind === "invalid-traversal") return INVALID;
    if (branch.kind === "absent") return presence_origin("absent", evidence.schemaLocation, "This validated Schema omits the selected member.", "member", branch.at);
    if (branch.presence === "required") return PRESENT;
    return {...merge_presence([PRESENT, ...absent]), state: "possible"};
  }));
}

type MaintainedReader = ReturnType<typeof maintained_presence_reader>;

export function part_presence_reader(facts: PartSourceFacts, maintained: MaintainedReader, work: MaintainedPresenceWork) {
  const frames = new WeakMap<PartDataInvocation, Map<string, Presence>>();
  const references = new WeakMap<PartDocumentSource, ReadonlyMap<number, readonly PartBindingReference[]>>();
  const signatures = new WeakMap<PartDocumentSource, Map<string, PartDocumentSource["initializedBindings"][number]>>();
  const active = new Set<string>();
  function source_uses(document: PartDocumentSource, attribute: PartSourceLocation | undefined) {
    if (attribute === undefined) return [];
    let known = references.get(document);
    if (known === undefined) {
      const index = new Map<number, PartBindingReference[]>();
      for (const use of document.bindingSources?.references ?? []) if (use.attribute !== undefined) {
        const group = index.get(use.attribute.start) ?? [];
        group.push(use);
        index.set(use.attribute.start, group);
      }
      references.set(document, known = index);
    }
    return known.get(attribute.start)?.filter(use => same_location(use.attribute, attribute)) ?? [];
  }

  function input(document: PartDocumentSource, incoming: string, use: PartBindingDeclaration,
    path: OrderedProjectedPath, frame: PartDataInvocation | undefined): Presence {
    if (frame === undefined) {
      if (use.optionalReceiving) return path.length !== 0 ? UNKNOWN
        : presence_origin("possible", use.incomingLocation ?? use.location, `Incoming ${incoming} is declared optional.`, "input");
      return UNKNOWN;
    }
    if (frame.depth >= 16 || frame.incomplete.some(reason => reason.includes("cycle") || reason.includes("depth limit"))) {
      work.limits++;
      return BOUNDED;
    }
    let cached = frames.get(frame);
    if (cached === undefined) frames.set(frame, cached = new Map());
    const key = JSON.stringify([incoming, path]);
    const found = cached.get(key);
    work.reads++;
    if (found !== undefined) {
      work.reuses++;
      return found;
    }
    work.evaluations++;
    const proof = input_value();
    if (cached.size < 512) cached.set(key, proof);
    return proof;

    function input_value(): Presence {
      if (frame === undefined || !frame.reachable) return UNKNOWN;
      const write = frame.write?.arguments.find(argument => argument.name === incoming);
      const attributes = frame.connector?.attributes.filter(attribute => part_argument_name(attribute.name)?.name === incoming
        || attribute.maintainedReference !== undefined && attribute.name === ":" + incoming) ?? [];
      if (attributes.length > 1) return UNKNOWN;
      const attribute = attributes[0];
      if (attribute === undefined && write === undefined) {
        return use.optionalReceiving ? presence_origin("absent", use.incomingLocation ?? use.location, `Optional incoming ${incoming} is omitted at this invocation.`, "input") : UNKNOWN;
      }
      const where = attribute?.valueLocation ?? write?.valueLocation;
      if (where === undefined || attribute?.scalarIssue !== undefined) return UNKNOWN;
      if (attribute?.maintainedReference !== undefined) {
        const choice = attribute.maintainedReference;
        const local = [choice, ...choice.alternatives ?? []].some(arm => !("value" in arm) && arm.member === undefined
          && frame.source?.localEventNames.has(arm.library));
        return local ? UNKNOWN : read_maintained(frame.source ?? document, frame, choice, path, where, true, use.kind);
      }
      const declared = part_argument_name(attribute?.name ?? "");
      if (declared !== undefined && !part_argument_matches_receiver(declared.kind, use.kind)) return UNKNOWN;
      if (attribute !== undefined && frame.source !== undefined && frame.parent !== undefined) {
        const parent = frame.parent;
        const source = frame.source;
        const references = source_uses(source, attribute.nameLocation);
        const read = (reference: PartBindingReference, suffix: OrderedProjectedPath) => lexical(source, reference, parent, suffix);
        if (attribute.construction !== undefined) return constructed_presence(attribute.construction, path, where, (slot, suffix) => {
          const reference = references.find(use => use.reference.start === slot.reference.start && use.reference.end === slot.reference.end);
          if (reference === undefined) return UNKNOWN;
          const supplied = read(reference, []);
          if (can_be_absent(supplied) && !reference.reference.optional
            && (!reference.declaration?.optionalReceiving || supplied.origins?.some(origin => origin.step !== undefined))) {
            return supplied.state === "absent" ? INVALID : UNKNOWN;
          }
          return presence_after_prefix(suffix.length === 0 ? supplied : read(reference, suffix), reference.reference.path.length);
        });
        const [forwarded] = references;
        if (references.length === 1 && forwarded?.context === "forwarding") {
          const root = read(forwarded, []);
          if (!use.optionalReceiving && can_be_absent(root)) return UNKNOWN;
          return presence_via(presence_after_prefix(path.length === 0 ? root : read(forwarded, path), forwarded.reference.path.length),
            forwarded.location, `Forwarded to incoming ${incoming}.`);
        }
      }

      const evidence = attribute?.dataEvidence ?? write?.dataEvidence;
      if (evidence !== undefined) {
        const kind = is_part_data_qualifier(use.kind) ? use.kind : undefined;
        const root = qualify_presence(schema_occurrence(evidence, []), kind);
        return path.length === 0 || root.state !== "present" && root.state !== "possible" ? root : schema_occurrence(evidence, path);
      }
      if (attribute?.construction !== undefined && attribute.construction.slots.length === 0) {
        const value = attribute.construction.shape;
        return declared !== undefined && is_part_data_qualifier(declared.kind) && part_data_shape_matches(declared.kind, value)
          ? literal_presence(value, path, where) : INVALID;
      }
      if (attribute?.dynamicValue !== undefined || attribute?.value === undefined) return UNKNOWN;
      if (path.length === 0 && is_part_scalar_qualifier(use.kind)) return present_kind(use.kind);
      if (!is_part_data_qualifier(use.kind)) return UNKNOWN;
      let value: OrderedProjectedValue;
      try { value = attribute.quotedData ? attribute.value : admit_data_source(attribute.value); }
      catch { return UNKNOWN; }
      return part_data_shape_matches(use.kind, value) ? literal_presence(value, path, where) : INVALID;
    }
  }

  function read_maintained(document: PartDocumentSource, frame: PartDataInvocation | undefined,
    choice: MaintainedChoice, path: OrderedProjectedPath, where: PartSourceLocation, relative = false, kind?: PartArgumentKind): Presence {
    const local = (reference: AuthoredReference) => reference.member === undefined && document.localEventNames.has(reference.library);
    const source = (reference: AuthoredReference) => {
      const authored = document.maintainedUses.find(use => use.reference === reference);
      return authored === undefined ? undefined : document.maintainedEventSources?.find(site => same_location(site.sourceLocation, authored.library));
    };
    const project = (path: OrderedProjectedPath) => choice_presence(choice, path, (reference, suffix) => {
      if (local(reference)) {
        const read = source(reference);
        if (read?.outgoing === undefined || read.attachments.length !== 1 || !read.inline) return UNKNOWN;
        const attachment = read.attachments[0]!;
        const packet = event_presence(read.outgoing, attachment, (ref, tail) => {
          const use = document.bindingSources?.references.find(use => use.context === "event"
            && use.reference === ref && same_location(use.attachment, attachment));
          return use === undefined ? UNKNOWN : lexical(document, use, frame, tail);
        });
        const proof = packet.field([...reference.path, ...suffix]);
        if (proof.state === "unknown" || proof.state === "invalid") return proof;
        return presence_via(merge_presence([proof,
          presence_origin("absent", attachment, "This Part Event may have published no packet for this occurrence.", "sample")]),
        attachment, "Occurrence-local Part Event attachment.");
      }
      return maintained(frame?.batch, reference, suffix);
    }, where, {relative, qualifies: value => part_presence_qualifies(kind, value), qualifyAddress: reference => {
      if (!local(reference)) return maintained.qualify(frame?.batch, reference);
      const read = source(reference);
      return read?.outgoing !== undefined && read.proof.kind !== "invalid" && read.proof.kind !== "missing" ? undefined : UNKNOWN;
    }});
    const qualifier = kind === "doc" || kind === "scalar" ? undefined : kind;
    const root = qualify_presence(project([]), qualifier);
    return path.length === 0 || root.state !== "present" && root.state !== "possible" ? root : project(path);
  }

  function lexical(document: PartDocumentSource, use: PartBindingReference,
    frame: PartDataInvocation | undefined, suffix: OrderedProjectedPath = []): Presence {
    if (use.conditional || use.location.precision !== "exact") return UNKNOWN;
    const binding = use.declaration;
    const {reference} = use;
    const path = suffix.length === 0 ? reference.path : [...reference.path, ...suffix];
    if (path.length > 64 || active.size >= 32) {
      work.limits++;
      return BOUNDED;
    }
    if (binding === undefined) return UNKNOWN;
    if (binding.origin === "iteration-index" || binding.origin === "iteration-key") return path.length === 0
      ? present_kind(binding.origin === "iteration-index" ? "num" : "str") : INVALID;
    if (binding.origin === "iteration-value") return path.length === 0 ? PRESENT : UNKNOWN;
    if (binding.origin === "receiving" && binding.incoming !== undefined) {
      const proof = input(document, binding.incoming, binding, path, frame);
      const selector = frame?.connector?.attributes.find(attribute => attribute.name === "lib:at")?.valueLocation;
      return presence_via(presence_via(proof, selector ?? frame?.connector?.location, "Part invocation with this input."),
        binding.location, `Receiving local ${binding.name} from incoming ${binding.incoming}.`);
    }
    let declarations = signatures.get(document);
    if (declarations === undefined) {
      declarations = new Map(document.initializedBindings.map(binding => [binding.name, binding]));
      signatures.set(document, declarations);
    }
    // The declaration's name is inside its attribute. Match the full exact
    // attribute instead of choosing a same-named iterator alias.
    const initializer = declarations.get(binding.name);
    if (initializer === undefined || initializer.location.start > binding.location.start || binding.location.end > initializer.location.end) return UNKNOWN;
    const key = JSON.stringify([initializer.location.file, initializer.location.start]);
    if (active.has(key)) {
      work.limits++;
      return BOUNDED;
    }
    active.add(key);
    let proof: Presence;
    try {
      const value = initializer.initializer;
      if ("literal" in value) {
        proof = literal_presence(value.literal, path, initializer.location);
      } else if ("lexicalFallback" in value) {
        proof = UNKNOWN;
      } else if ("interpolation" in value) {
        proof = UNKNOWN;
      } else if ("namespace" in value) {
        const upstream = source_uses(document, initializer.location).find(use => use.reference === value);
        proof = upstream === undefined ? UNKNOWN : presence_after_prefix(lexical(document, upstream, frame, path), value.path.length);
      } else if ("operands" in value) {
        const owner = frame?.batch.actionOwner;
        const matches = owner === undefined ? [] : project_action_declarations(facts, owner, "local:" + value.key);
        const signature = matches.length === 1 ? matches[0]?.signature : undefined;
        proof = UNKNOWN;
        if (value.fallback !== undefined && signature !== undefined && is_executable_data(signature.result, value.fallback)) {
          const initial = literal_presence(value.fallback, path, initializer.location);
          const output = declared_result_presence(signature.result, path, initializer.location);
          const qualifier = binding.kind === "doc" || binding.kind === "scalar" ? undefined : binding.kind;
          proof = {...qualify_presence(merge_presence([initial, output]), path.length === 0 ? qualifier : undefined), fallback: true};
        }
      } else {
        proof = read_maintained(document, frame, value, path, initializer.location, true, binding.kind);
      }
    } finally { active.delete(key); }
    return presence_via(proof, initializer.location, `Initialized local ${binding.name}.`);
  }

  return {lexical, read_maintained, source_uses};
}

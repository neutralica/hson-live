import { presence_diagnostics } from "../editor-introspection/presence-source.js";
import { report_executable_application_issues } from "../executable-signature.js";
import type ts from "typescript";
import { project_schema_declarations } from "./schema-discovery.js";
import type { CompiledHsonSchema } from "./compiler.js";
import { is_official_hson_package_binding, read_supported_hson_import_symbols } from "../embedded-hson/discover-hson-tagged-templates.js";
import { evaluate_static_schema_candidate, type StaticDocumentLibraryContext, type StaticSchemaFailure } from "./candidate-evaluation.js";
import { resolve_immutable_schema } from "./schema-identity.js";
import { evaluate_canonical_projected_fields, evaluate_canonical_projected_schema } from "../canonical-schema/evaluate.js";
import type { CanonicalGraphIssue } from "../canonical-schema/issues.js";
import { resolve_hson_schema_annotation } from "./schema-annotation.js";
import { library_source_admission } from "./library-source.js";
import { library_json_has_hson_source } from "./library-json-source.js";
import { static_event_parser } from "./static-event-parser.js";
import { PartOwnershipWork, static_source_candidates, type StaticSourceCandidate } from "./source-candidates.js";
import { part_source_coordinates, part_iterator_source_origin, part_data_argument_named, part_inferred_lexical_argument_kind, part_serialized_argument, static_part_collection, type PartSourceBatch, type PartConnectorSource, type PartDocumentSource, type PartSourceFacts, type PartSourceLocation } from "./part-source.js";
import { OBJECT_VALUE, inspect_schema_data, project_ordered_data } from "./data-projection.js";
import { is_ordered_projected_object, ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import { inferred_part_argument_name, is_part_argument_attribute, is_part_data_qualifier, is_part_scalar_qualifier, part_argument_name, part_argument_matches_receiver, part_argument_issue, part_direction_issue, whole_part_reference } from "../part-placeholder.js";
import { qualify_hson_document_root } from "../../api/document/hson-document.js";
import { parse_authored_document_library } from "../../api/livemap/livemap.document.quad-authoring.js";
import { is_ordinary_element_node } from "../../core/node-guards.js";
import { admit_data_source } from "../../core/data-source-admission.js";
import { certain_part_invocations, part_data_contexts, part_data_projection } from "../editor-introspection/part-data-evidence.js";
import type { PartBindingReference } from "../editor-introspection/part-bindings.js";
import { project_action_declarations } from "../editor-introspection/project-evidence.js";
import { maintained_packet_issues, maintained_value_provenance } from "../editor-introspection/maintained-source.js";
import { native_event_lookup_optional } from "../event-argument-plan.js";
import { event_argument_references, type AuthoredEventArgument } from "../authored-events.js";
import { maintained_value_reader, preview_maintained_values } from "../../api/livemap/livemap.queries.js";
import { is_part_scalar_value, part_data_shape_matches } from "../part-scalar.js";
import { is_event_argument_value } from "../event-argument-plan.js";

type StaticSchemaDiagnosticLocation = Readonly<{ file: string; start: number; end: number; message: string }>;
export type StaticSchemaDiagnostic = StaticSchemaDiagnosticLocation & Readonly<{ code: string; related?: readonly StaticSchemaDiagnosticLocation[] }>;
type Schema = Readonly<{ declaration: ts.VariableDeclaration; name: string; compiled: CompiledHsonSchema }>;
type EventArgumentEvidence = "present" | "absent" | "conditional" | "opaque" | Readonly<{ value: OrderedProjectedValue }>;

function initial_maintained_reader(batch: PartSourceBatch) {
  const data = batch.libraries.flatMap(library => library.name !== undefined && library.initialRoot !== undefined
    ? [{ name: library.name, root: library.initialRoot }] : []);
  const roots = new Map(data.map(entry => [entry.name, entry.root]));
  const direct = maintained_value_reader(new Map(), name => roots.get(name));
  let query: ReturnType<typeof preview_maintained_values> | undefined, triedQueries = false;
  return (reference: NonNullable<PartConnectorSource["attributes"][number]["maintainedReference"]>): OrderedProjectedValue | undefined => {
    try {
      if (reference.member === undefined) return direct(reference);
      if (!triedQueries) {
        triedQueries = true;
        query = preview_maintained_values(batch.libraries.flatMap(library => library.initialQueries ?? []), new Map(), data);
      }
      return query?.(reference);
    } catch { return undefined; } // Unavailable static evidence leaves the runtime check in force.
  };
}

function same_part_range(left: PartSourceLocation | undefined, right: PartSourceLocation | undefined): boolean {
  return left?.precision === "exact" && right?.precision === "exact"
    && left.file === right.file && left.start === right.start && left.end === right.end;
}

/** Use the same receiving and lexical identities as Part composition. Only a
 * certain direct connector can refine a conditional read to a concrete result. */
function event_reference_evidence(definition: PartDocumentSource | undefined, use: PartBindingReference | undefined,
  argument: AuthoredEventArgument, connector?: PartConnectorSource): EventArgumentEvidence {
  if (definition === undefined || use === undefined || use.conditional
    || definition.referenceIssues.some(issue => same_part_range(issue.location, use.location))) return "opaque";
  const { reference, declaration } = use;
  const incoming = reference.namespace === "incoming" ? reference.name : declaration?.incoming;
  const requiredness = incoming === undefined ? undefined : definition.signature?.requiredness.get(incoming);
  if (reference.namespace === "local" ? use.resolution !== "resolved" : requiredness === undefined || reference.path.length !== 0) return "opaque";
  const optionalRoot = declaration?.optionalReceiving === true
    || reference.namespace === "incoming" && requiredness === "optional" && (reference.optional || declaration !== undefined);
  if (connector === undefined) return optionalRoot || reference.optional ? "conditional" : "present";
  if (incoming === undefined || use.withinOptionalStructure || use.iterators.length > 0) return "opaque";
  const supplied = connector.attributes.find(attribute => part_argument_name(attribute.name)?.name === incoming);
  if (supplied === undefined) return optionalRoot && requiredness === "optional" ? "absent" : "opaque";
  if (supplied.scalarIssue !== undefined) return "opaque";
  const staticConstruction = supplied.construction?.slots.length === 0 ? supplied.construction.shape : undefined;
  if (staticConstruction === undefined && (supplied.dynamicValue || supplied.value === undefined)) return "opaque";
  const kind = definition.signature?.parameters.get(incoming);
  if (kind === "scalar" || kind === "str" || kind === "num") {
    const qualifier = kind === "num" ? "num" : "str";
    return reference.path.length === 0 && (argument.operand.kind === "interpolation" || argument.qualifier === "data"
      || argument.qualifier === qualifier) ? "present" : "opaque";
  }
  if (!is_part_data_qualifier(kind)) return "opaque";
  let value: OrderedProjectedValue | undefined;
  try { value = staticConstruction !== undefined ? staticConstruction : (supplied.value === undefined ? undefined
    : supplied.quotedData ? supplied.value : admit_data_source(supplied.value)); }
  catch { return "opaque"; }
  if (!part_data_shape_matches(kind, value) || value === undefined) return "opaque";
  for (const selector of reference.path) {
    if (typeof selector === "number" ? !Array.isArray(value) : !is_ordered_projected_object(value)) return "opaque";
    value = ordered_projected_value_at(value, [selector]);
    if (value === undefined) return reference.optional ? "absent" : "opaque";
  }
  if (argument.operand.kind === "interpolation") return value === null || typeof value !== "object" ? "present" : "opaque";
  return is_event_argument_value(argument.qualifier, value) ? { value } : "opaque";
}

/** Editor-only projection of compiler-owned facts. Never included in Schema build/Watch policy. */
export function static_part_reference_diagnostics(facts: PartSourceFacts, typescript?: typeof ts, checker?: ts.TypeChecker): readonly StaticSchemaDiagnostic[] {
  const output: StaticSchemaDiagnostic[] = [];
  const reported = new Set<string>();
  const memberFailures = new Map<object, Map<string, StaticSchemaDiagnosticLocation[]>>();
  const definitions = new Set(facts.batches.flatMap(batch => batch.eligible ? batch.libraries.flatMap(library =>
    library.family === "parts" ? library.members.flatMap(member => member.documents) : []) : []));
  const batches = new Map(facts.batches.map(batch => [batch.call, batch]));
  const report = (where: PartSourceLocation | undefined, code: string, message: string,
    declaration?: PartSourceLocation, attachment?: PartSourceLocation, declarationMessage = "Relevant Part declaration.", attachmentMessage = "Part event attachment.",
    otherAttachments: readonly PartSourceLocation[] = []): void => {
    if (where?.precision !== "exact") return;
    const key = JSON.stringify([where.file, where.start, where.end, code, message, attachment, declaration, otherAttachments]);
    if (reported.has(key)) return;
    reported.add(key);
    const related: StaticSchemaDiagnosticLocation[] = [];
    if (declaration?.precision === "exact") related.push({ file: declaration.file, start: declaration.start, end: declaration.end,
      message: declarationMessage });
    for (const site of [attachment, ...otherAttachments]) if (site?.precision === "exact") {
      related.push({ file: site.file, start: site.start, end: site.end, message: attachmentMessage });
    }
    output.push({ file: where.file, start: where.start, end: where.end, code, message, ...(related.length === 0 ? {} : { related }) });
  };
  for (const {location, message, related} of maintained_packet_issues(facts)) output.push({
    ...location, code: "HSON_EVENT_REFERENCE_INVALID", message,
    related: related.map(({location, message}) => ({...location, message})),
  });
  for (const issue of facts.eventIssues) report(issue.location, issue.code, issue.message, issue.declaration, issue.attachment, "First declaration.", "Document Event metadata.");
  for (const [literal, owners] of facts.eventOwners) for (const owner of owners) {
    const source = facts.parsedEvents.get(literal);
    if (source === undefined) continue;
    const { event, location, map } = source;
    const domain = event.kind === "locus" ? "host" : "local";
    const matches = project_action_declarations(facts, owner, domain + ":" + event.key);
    if (matches.length !== 1) continue;
    const action = matches[0]!;
    if (action.directSite === false) continue;
    const attachments = (facts.eventAttachments.get(literal) ?? []).filter(attachment => attachment.owner === owner);
    const label = JSON.stringify(event.key);
    if (event.kind === "informational") continue;
    const application = event.application;
    const rejectApplication = (attachment: PartSourceLocation, message: string, start = application.start, end = application.end) =>
      report(map({ start, end }) ?? location, "HSON_EVENT_ARGUMENT_INVALID", message,
        action.location, attachment, "Action declaration.", "Event attachment.");
    if (action.signature !== undefined) {
      report_executable_application_issues(application, action.signature, (message, {start, end}) => {
        for (const {location: attachment} of attachments) rejectApplication(attachment, message, start, end);
      });
      continue;
    }
    if (application.operands.length === 0) {
      if (action.required) for (const { location: attachment } of attachments) report(location, "HSON_EVENT_INPUT_REQUIRED",
        `Action ${label} requires an explicit argument.`, action.requiredLocation, attachment,
        "This Action declares required arguments.", "Event attachment.");
      continue;
    }
    if (application.operands.length > 1) {
      for (const { location: attachment } of attachments) rejectApplication(attachment,
        `Action ${label} needs a positional signature for multiple arguments.`);
      continue;
    }
    const selected = event.steps.find(({ step }) => step[0] === "@apply")?.step;
    const byBinding = new Map(event.bindings.map(binding => [binding.name, binding]));
    function sourceFor(binding: AuthoredEventArgument): AuthoredEventArgument {
      const operand = binding.operand;
      const earlier = operand.kind === "binding" && operand.lookup[2].length === 0 ? byBinding.get(operand.lookup[1]) : undefined;
      return earlier === undefined ? binding : sourceFor(earlier);
    }
    const argument = selected?.[0] === "@apply" ? byBinding.get(selected[1][0] ?? "") : undefined;
    if (argument === undefined) continue;
    const object = sourceFor(argument);
    const value = object.operand;
    const shape = value.kind === "literal" ? value.value : value.kind === "projection" ? value.construction.shape : undefined;
    if (shape === undefined) continue;
    if (!is_ordered_projected_object(shape)) {
      for (const { location: attachment } of attachments) rejectApplication(attachment,
        `Action ${label} requires a named Data object.`, argument.start.index, argument.end.index);
      continue;
    }
    if (action.schema === undefined) continue;
    const schema = action.schema;
    const selectedFields = shape.entries.map(([name, child]): AuthoredEventArgument => {
      const slots = value.kind === "projection" ? value.construction.slots.filter(({ path }) => path[0] === name) : [];
      const slot = slots.find(({ path }) => path.length === 1);
      if (slot !== undefined) {
        const member = sourceFor({ ...object, header: slot.operand.site.start, end: slot.operand.site.end, operand: slot.operand });
        return { ...member, name };
      }
      return { ...object, name, operand: slots.length === 0 ? { kind: "literal", value: child }
        : { kind: "projection", construction: { shape: child, slots: slots.map(({ path, operand }) => ({ path: path.slice(1), operand })) } } };
    });
    const argumentsByName = new Map(selectedFields.map(argument => [argument.name, argument]));
    const argumentLocation = (name: string | undefined) => {
      const argument = name === undefined ? undefined : argumentsByName.get(name);
      return argument === undefined ? location : map({ start: argument.header.index, end: argument.end.index });
    };
    const roots = inspect_schema_data(schema.value, []).alternatives;
    const ambiguous = roots.length !== 1 || roots[0]?.kind !== "supported";
    const evaluate = (states: ReadonlyMap<string, EventArgumentEvidence>, attachment: PartSourceLocation): void => {
      const invalid = (name: string | undefined, detail: string) => report(argumentLocation(name), "HSON_EVENT_ARGUMENT_INVALID",
        `Arguments for Action ${label} do not match its Schema. ${detail}.`, schema.location, attachment, "Action argument Schema.", "Event attachment.");
      const missing = (name: string) => report(location, "HSON_EVENT_ARGUMENT_MISSING",
        `Action ${label} requires argument ${JSON.stringify(name)}.`, schema.location, attachment, "Action argument Schema.", "Event attachment.");
      const known: [string, OrderedProjectedValue][] = [];
      const unknown = new Map<string, boolean>();
      for (const [name, state] of states) {
        if (typeof state === "object") known.push([name, state.value]);
        else if (state !== "absent") unknown.set(name, state === "present");
      }
      const fields = ordered_projected_object(known);
      const evaluation = unknown.size === 0 ? evaluate_canonical_projected_schema(schema.value.graph, fields, undefined, true)
        : evaluate_canonical_projected_fields(schema.value.graph, fields, unknown, true);
      const commonMissing = new Set<string>();
      const firstRoot = roots[0];
      if (ambiguous && firstRoot?.kind === "supported" && firstRoot.node.kind === "object") {
        for (const { name, optional } of firstRoot.node.members) {
          if (!optional && (!argumentsByName.has(name) || states.get(name) === "absent") && roots.every(root => root.kind === "supported"
            && root.node.kind === "object" && root.node.members.some(member => member.name === name && !member.optional))) {
            commonMissing.add(name);
            missing(name);
          }
        }
      }
      for (const issue of evaluation.issues) {
        if (issue.evidence.kind === "resource-limit" || issue.evidence.kind === "invalid-graph") continue;
        const first = issue.path[0];
        const name = typeof first === "string" ? first : undefined;
        const missingName = issue.evidence.kind === "missing-required" && issue.path.length === 1 ? name : undefined;
        if (!ambiguous) {
          if (missingName !== undefined) missing(missingName);
          else invalid(name, issue_detail(issue));
        } else if (missingName === undefined || !commonMissing.has(missingName)) invalid(undefined, "No Schema alternative accepts these arguments");
      }
      // Native lookup types are part of the Event grammar. Their actual values
      // remain unknown, so refinements and exact values cannot be checked here.
      for (const { name, operand, qualifier } of selectedFields) {
        if (states.get(name) !== "present" || operand.kind !== "native" && operand.kind !== "alias-member" && operand.kind !== "interpolation" && operand.kind !== "projection") continue;
        const kind = operand.kind === "interpolation" ? "string" : operand.kind === "projection" || operand.valueKind === "data"
          ? { str: "string", num: "number", bool: "boolean", arr: "array", obj: "object", data: "data" }[qualifier] : operand.valueKind;
        if (kind === "data") continue;
        const kinds: readonly string[] = operand.kind === "native" && operand.lookup.length === 5
          && operand.lookup[4] === "entry-or-null" ? [kind, "null"] : kind.split(" or ");
        const choices = inspect_schema_data(schema.value, [name]).alternatives;
        if (choices.some(choice => choice.kind === "supported") && choices.every(choice => {
          if (choice.kind !== "supported") return choice.kind === "absent" || choice.kind === "invalid-traversal";
          const node = choice.node;
          const expected = node.kind === "exact" ? node.value === null ? "null" : typeof node.value : node.kind === "tuple" ? "array" : node.kind;
          return expected !== "any" && !kinds.includes(expected);
        })) invalid(name, `Argument ${JSON.stringify(name)} supplies a value of type ${kinds.join(" or ")}`);
      }
    };
    for (const { location: attachment, part } of attachments) {
      const bindings = new Map<string, readonly (PartBindingReference | undefined)[]>();
      for (const argument of selectedFields) {
        if (argument.operand.kind === "literal" || argument.operand.kind === "native") continue;
        bindings.set(argument.name, event_argument_references(argument).map(site => {
          const where = map({ start: site.start.index, end: site.end.index });
          return part?.bindingSources?.references.find(use => use.context === "event" && same_part_range(use.attachment, attachment)
            && same_part_range(use.location, where));
        }));
      }
      const evidence = (argument: AuthoredEventArgument, connector?: PartConnectorSource): EventArgumentEvidence => {
        if (argument.operand.kind === "literal") return { value: argument.operand.value };
        if (argument.operand.kind === "native") return native_event_lookup_optional(argument.operand.lookup) ? "conditional" : "present";
        if (argument.operand.kind === "binding") return "opaque";
        if (argument.operand.kind === "alias-member") return argument.operand.lookup[3] ? "conditional" : "present";
        if (argument.operand.kind === "projection") return "present";
        const states = bindings.get(argument.name)?.map(use => event_reference_evidence(part, use, argument, connector)) ?? [];
        if (argument.operand.kind === "reference") return states[0] ?? "opaque";
        if (states.includes("opaque")) return "opaque";
        if (states.includes("absent")) return "absent";
        return states.includes("conditional") ? "conditional" : "present";
      };
      const states = new Map(selectedFields.map(argument => [argument.name, evidence(argument)]));
      evaluate(states, attachment);
      if (part === undefined || !selectedFields.some(argument => states.get(argument.name) === "conditional")) continue;
      for (const invocation of certain_part_invocations(facts, part)) {
        if (invocation.batch.call !== owner || invocation.connector === undefined) continue;
        const occurrence = new Map(states);
        for (const argument of selectedFields) {
          if (states.get(argument.name) !== "conditional") continue;
          const refined = evidence(argument, invocation.connector);
          if (refined !== "opaque" && refined !== "conditional") occurrence.set(argument.name, refined);
        }
        if (selectedFields.some(({ name }) => occurrence.get(name) !== states.get(name))) evaluate(occurrence, attachment);
      }
    }
  }
  if (typescript !== undefined && checker !== undefined) for (const write of facts.writes) {
    for (const argument of write.arguments) {
      if (!is_part_scalar_qualifier(argument.kind)) continue;
      const type = checker.getTypeAtLocation(argument.expression);
      const expected = argument.kind === "str" ? typescript.TypeFlags.StringLike
        : argument.kind === "bool" ? typescript.TypeFlags.BooleanLike : typescript.TypeFlags.NumberLike;
      // Structural object types such as {} and String can admit primitives.
      // Only diagnose when every alternative excludes the required primitive.
      const known = typescript.TypeFlags.StringLike | typescript.TypeFlags.NumberLike | typescript.TypeFlags.BooleanLike
        | typescript.TypeFlags.Null | typescript.TypeFlags.Undefined | typescript.TypeFlags.BigIntLike | typescript.TypeFlags.ESSymbolLike | typescript.TypeFlags.NonPrimitive;
      if ((type.isUnion() ? type.types : [type]).every(alternative => (alternative.flags & known) !== 0 && (alternative.flags & expected) === 0)) {
        report(argument.valueLocation, "HSON_PART_ARGUMENT_INVALID", `Part.write argument ${JSON.stringify(argument.name)} requires ${argument.kind === "str" ? "a string" : argument.kind === "bool" ? "a Boolean" : "a finite number"}.`,
          write.definition.bindingSources?.declarations.find(binding => binding.incoming === argument.name)?.location);
      }
    }
  }
  for (const document of facts.documents) {
    // Grammar and declared-name conflicts are local facts; they require no receiver shape.
    const isDefinition = definitions.has(document);
    const ordinaryReceiver = !isDefinition && document.receivers.some(receiver => receiver.library?.family === "document"
      && (receiver.certainty === "certain" || receiver.placementCertain));
    for (const flag of document.partDeclarations) {
      if (flag.issue !== undefined) report(flag.location, "HSON_PART_DECLARATION_INVALID", flag.issue);
      else if (!isDefinition && document.receivers.some(receiver => receiver.certainty === "certain" && receiver.library?.family === "document")) {
        report(flag.location, "HSON_PART_DECLARATION_INVALID", "hson:part is only allowed on a governed Part definition root.");
      }
    }
    if (isDefinition && document.admission === "qualified" && document.librarySourceAdmission === "qualified" && document.partDeclarations.every(flag => !flag.root)) {
      report(document.definitionRoot, "HSON_PART_DECLARATION_MISSING", "Part definition root requires a <hson:part:element …/> declaration.");
    }
    for (const flag of document.optionalStructures) {
      if (flag.issue !== undefined) report(flag.location, "HSON_PART_OPTIONAL_INVALID", flag.issue);
      else if (!isDefinition && document.receivers.some(receiver => receiver.certainty === "certain" && receiver.library?.family === "document")) {
        report(flag.location, "HSON_PART_OPTIONAL_INVALID", "part:optional is only allowed within a governed Part definition.");
      }
    }
    for (const iterator of document.iteratorDeclarations) {
      if (isDefinition && iterator.issue !== undefined || ordinaryReceiver) report(iterator.location, "HSON_PART_REFERENCE_INVALID",
        iterator.issue ?? "Part iteration is only allowed within a governed Part definition.");
    }
    for (const issue of document.referenceIssues) if (isDefinition || issue.code === "HSON_SYSTEM_ATTRIBUTE_INVALID" || issue.code === "HSON_PART_FALLBACK_INVALID") {
      report(issue.location, issue.code ?? "HSON_PART_REFERENCE_INVALID", issue.message, issue.declaration, issue.attachment,
        issue.code === "HSON_ELEMENT_DUPLICATE_ATTRIBUTE" ? "First declaration." : issue.declarationMessage, undefined, issue.otherAttachments);
    }
    if (isDefinition) for (const use of document.bindingSources?.references ?? []) {
      const binding = use.declaration;
      // Initial proof boundary: exact, unconditional reads of a directly
      // received Data alias. Iteration/forwarding/conditional structure supplies
      // no guaranteed execution, and optional ancestors supply no presence proof.
      const event = use.context === "event";
      if ((!event && use.context !== "value") || use.conditional || use.withinOptionalStructure || use.iterators.length !== 0 || use.resolution !== "resolved"
        || binding?.origin !== "receiving" || !is_part_data_qualifier(binding.kind) || binding.incoming === undefined
        || use.reference.path.length === 0) continue;
      for (const context of part_data_contexts(facts, document, binding.incoming)) {
        if (context.receiving !== binding || !context.executionCertain || context.evidence?.strength !== "validated"
          || context.argument === undefined || context.connector === undefined) continue;
        const alternatives = part_data_projection(context.evidence, use.reference.path).alternatives;
        const invalid = alternatives.length > 0 && alternatives.every(alternative => alternative.presence === "required"
          && (alternative.kind === "invalid-traversal" || !use.reference.optional && alternative.kind === "absent"));
        if (!invalid) continue;
        const selector = context.connector.attributes.find(attribute => attribute.name === "lib:at")?.valueLocation;
        const where = selector?.precision === "exact" ? selector : context.argument.nameLocation;
        if (where.precision !== "exact" || use.location.precision !== "exact" || binding.location.precision !== "exact") continue;
        const occurrence = { ...use.location, message: "Authored Part reference." };
        const related = [occurrence, { ...binding.location, message: `Receiving local ${binding.name} from incoming ${binding.incoming}.` },
          { ...context.evidence.schemaLocation, message: "Validated input Schema." },
          ...(use.attachment === undefined ? [] : [{ ...use.attachment, message: "Part event attachment." }])];
        if (!event) {
          let failures = memberFailures.get(context.invocation);
          if (failures === undefined) memberFailures.set(context.invocation, failures = new Map());
          // One failed traversal per receiving identity and path. Keep each
          // authored occurrence, and keep distinct paths independently visible.
          const key = JSON.stringify([binding.location.start, use.reference.path]);
          const group = failures.get(key);
          if (group !== undefined) {
            group.push(occurrence);
            continue;
          }
          failures.set(key, related);
        }
        output.push({ ...where, code: "HSON_PART_DATA_MEMBER_INVALID",
          message: `Part reference ^{${use.reference.reference}} cannot succeed for this invocation's validated Data Schema.`,
          related });
      }
    }
    const receiver = document.receivers.length === 1 ? document.receivers[0] : undefined;
    const owningBatch = receiver === undefined ? undefined : batches.get(receiver.batch);
    const initialBatch = (ordinaryReceiver || isDefinition) && owningBatch?.eligible && owningBatch.receivingInventory === "candidate-only"
      && owningBatch.operation === "create" && owningBatch.inventoryCompleteness === "complete" ? owningBatch : undefined;
    const readInitial = initialBatch === undefined ? undefined : initial_maintained_reader(initialBatch);
    // A known invocation can disprove its own collection input. It never supplies
    // a universal Schema for the reusable definition. Nested value checks also
    // require evidence that every enclosing iterator reaches the checked source.
    if (ordinaryReceiver && document.receivers.length === 1) {
      const batch = owningBatch;
      for (const connector of document.connectors) {
        if (!batch?.eligible || !connector.headerComplete) continue;
        const coordinates = part_source_coordinates(connector);
        if (coordinates === undefined || coordinates.issue !== undefined) continue;
        const { library: lib, member: at } = coordinates;
        const libraries = batch.libraries.filter(library => library.name === lib && library.family === "parts");
        const members = libraries.length === 1 ? libraries[0]!.members.filter(member => member.name === at) : [];
        const definition = members.length === 1 ? members[0]!.contractSource : undefined;
        if (definition?.signature === undefined) continue;
        const inputs = new Map<string, OrderedProjectedValue | undefined>();
        const literalInput = (name: string): OrderedProjectedValue | undefined => {
          if (!inputs.has(name)) {
            const argument = part_data_argument_named(connector, name);
            const source = part_serialized_argument(argument);
            const kind = argument === undefined ? undefined : part_argument_name(argument.name)?.kind;
            const construction = argument?.construction;
            try { inputs.set(name, argument?.maintainedReference !== undefined ? readInitial?.(argument.maintainedReference)
              : construction !== undefined && construction.slots.length === 0
                ? is_part_data_qualifier(kind) && part_data_shape_matches(kind, construction.shape) ? construction.shape : undefined
              : source === undefined ? undefined : argument?.quotedData ? source : admit_data_source(source)); }
            catch { inputs.set(name, undefined); } // Serialized input diagnostics own invalid Data.
          }
          return inputs.get(name);
        };
        for (const iterator of definition.iteratorDeclarations) {
          const origin = part_iterator_source_origin(definition, iterator), kind = iterator.declaration?.kind;
          if (origin === undefined || kind === undefined || iterator.issue !== undefined) continue;
          if (iterator.enclosingIterators === undefined || !iterator.enclosingIterators.every(where => {
            const ancestor = definition.iteratorDeclarations.find(candidate => candidate.location.start === where.start && candidate.location.end === where.end);
            const source = ancestor === undefined ? undefined : part_iterator_source_origin(definition, ancestor);
            const declaration = ancestor?.declaration;
            if (source === undefined || declaration === undefined || ancestor?.issue !== undefined) return false;
            const input = literalInput(source.incoming);
            if (input === undefined) return false;
            const values = project_ordered_data(input, source.path, true);
            // Schema member multiplicity, unknown inputs and empty collections
            // cannot establish execution. Require all projected contexts to run:
            // independently bound sources must not borrow reachability from a
            // different outer element. Runtime owns uncertain correlations.
            return values.length > 0 && values.every(value => declaration.kind === "array"
              ? Array.isArray(value) && value.length > 0
              : is_ordered_projected_object(value) && value.entries.length > 0);
          })) continue;
          const argument = part_data_argument_named(connector, origin.incoming);
          if (argument === undefined) continue;
          let invalid = false;
          const input = literalInput(origin.incoming);
          if (input !== undefined) {
            const values = project_ordered_data(input, origin.path);
            invalid = values.some(value => kind === "array" ? !Array.isArray(value) : !is_ordered_projected_object(value));
          }
          // Unknown member multiplicity can be zero; withhold unconditional errors.
          if (argument.dataSchema !== undefined && !origin.path.some(step => step === null || step === OBJECT_VALUE)) {
            const { alternatives } = inspect_schema_data(argument.dataSchema, origin.path);
            invalid ||= alternatives.length > 0 && alternatives.every(alternative => alternative.kind === "supported"
              && alternative.presence === "required" && alternative.node.kind !== "any"
              && (kind === "object" ? alternative.node.kind !== "object" : alternative.node.kind !== "array" && alternative.node.kind !== "tuple"));
          }
          if (invalid) report(argument.valueLocation?.precision === "exact" ? argument.valueLocation : argument.nameLocation,
            "HSON_PART_REFERENCE_INVALID", `Part iterator ${JSON.stringify(iterator.declaration!.attribute)} requires ${kind} Data for this invocation.`, iterator.location);
        }
      }
    }
    for (const connector of document.connectors) {
      if (!connector.headerComplete) continue;
      const retired = connector.attributes.find(attribute => attribute.name === "at");
      if (retired !== undefined) {
        report(retired.nameLocation, "HSON_PART_COORDINATES_INVALID", "The governed Part selector is lib:at; replace the retired at spelling.");
        continue;
      }
      for (const attribute of connector.attributes) {
        const issue = part_direction_issue("hson-part", attribute.name);
        if (issue !== undefined) report(attribute.nameLocation, "HSON_PART_ARGUMENT_INVALID", issue);
      }
      const coordinates = part_source_coordinates(connector);
      if (coordinates?.issue !== undefined) {
        // Missing inherited context is invalid only at a proven ordinary receiver;
        // an unseen consumer may register this source as a Part definition.
        if (!ordinaryReceiver && coordinates.field === "lib" && !connector.attributes.some(attribute => attribute.name === "lib")) continue;
        const attribute = connector.attributes.find(attribute => attribute.name === coordinates.field);
        report(attribute?.valueLocation ?? attribute?.nameLocation ?? connector.location, "HSON_PART_COORDINATES_INVALID", coordinates.issue);
      }
    }
    if (!isDefinition) for (const connector of document.connectors) for (const attribute of connector.attributes) {
      if (attribute.name !== "lib:at" && attribute.name !== "lib" && attribute.scalarIssue !== undefined && attribute.valueLocation !== undefined) {
        report(attribute.valueLocation, "HSON_PART_ARGUMENT_INVALID", attribute.scalarIssue);
      }
    }
    for (const connector of document.connectors) {
      if (!connector.headerComplete) continue;
      const supplied = new Set<string>();
      for (const attribute of connector.attributes.filter(attribute => is_part_argument_attribute(attribute.name))) {
        const argument = part_argument_name(attribute.name);
        const name = argument?.name ?? inferred_part_argument_name(attribute.name);
        if (name === undefined) {
          report(attribute.nameLocation, "HSON_PART_ARGUMENT_INVALID", part_argument_issue(attribute.name));
          continue;
        }
        if (supplied.has(name)) report(attribute.nameLocation, "HSON_PART_ARGUMENT_CONFLICT", `Conflicting Part argument ${JSON.stringify(name)}.`);
        supplied.add(name);
        if (argument === undefined) {
          if (attribute.maintainedReference === undefined && attribute.lexicalReference === undefined) {
            report(attribute.nameLocation, "HSON_PART_ARGUMENT_INVALID", "An inferred Part send requires established lexical kind evidence or a whole maintained Data reference.");
          } else if (attribute.maintainedReference !== undefined && connector.attributes.some(candidate => candidate.referencedValue !== undefined)) {
            report(attribute.nameLocation, "HSON_PART_ARGUMENT_INVALID", "An inferred Part send requires statically selected Part coordinates.");
          }
          continue;
        }
        if (attribute.maintainedReference !== undefined) {
          const value = ordinaryReceiver ? readInitial?.(attribute.maintainedReference) : undefined;
          const kind = argument.kind;
          if (kind === "doc") {
            report(attribute.valueLocation, "HSON_PART_ARGUMENT_INVALID", "A maintained Data value cannot initialize a Document argument.");
          } else if (value !== undefined && (is_part_scalar_qualifier(kind) && !is_part_scalar_value(kind, value)
            || is_part_data_qualifier(kind) && !part_data_shape_matches(kind, value)
            || kind === "scalar" && typeof value === "object" && value !== null)) {
            const source = initialBatch === undefined ? undefined : maintained_value_provenance(initialBatch, attribute.maintainedReference);
            report(attribute.valueLocation, "HSON_PART_ARGUMENT_INVALID", `Maintained Part argument ${JSON.stringify(argument.name)} requires ${kind}.`,
              source?.location, undefined, source?.message);
          }
        }
        const source = part_serialized_argument(attribute);
        const kind = argument.kind;
        if (is_part_data_qualifier(kind) && attribute.construction !== undefined && attribute.construction.slots.length === 0
          && !part_data_shape_matches(kind, attribute.construction.shape)) {
          report(attribute.valueLocation, "HSON_PART_DATA_INVALID", `Part argument ${JSON.stringify(argument.name)} requires ${kind} Data.`);
        }
        if ((is_part_data_qualifier(kind) || kind === "doc") && source !== undefined) {
          try {
            if (is_part_data_qualifier(kind)) {
              if (!part_data_shape_matches(kind, attribute.quotedData ? source : admit_data_source(source))) throw new TypeError(`Expected ${kind} Data.`);
            } else {
              const root = qualify_hson_document_root(parse_authored_document_library(source).root);
              if (root.$_content.length !== 1 || !is_ordinary_element_node(root.$_content[0])) throw new TypeError("Document input requires one authored element.");
            }
          }
          catch (cause) { report(attribute.valueLocation, is_part_data_qualifier(kind) ? "HSON_PART_DATA_INVALID" : "HSON_PART_DOCUMENT_INVALID", `Invalid serialized ${argument.kind} for ${JSON.stringify(argument.name)}: ${String(cause)}`); }
        }
      }
    }
    // Possible, conditional, multiple and open-world receivers cannot prove absence.
    // Do not filter alternatives to turn an ambiguous relationship into a certain one.
    if ((document.librarySourceAdmission !== "qualified" && !document.valueIndependentAdmission) || document.receivers.length !== 1) continue;
    if (receiver === undefined) continue;
    // A stored Part can be composed after later admissions or governed writes.
    // Its collection relationship alone does not establish an initial execution context.
    if ((receiver.certainty !== "certain" && !receiver.placementCertain) || receiver.library?.family !== "document") continue;
    const batch = owningBatch;
    if (batch === undefined || !batch.eligible || batch.receivingInventory !== "candidate-only"
      || batch.inventoryCompleteness !== "complete") continue;
    const inventoryCertain = batch.libraries.every(library => library === receiver.library || library.certainty === "certain");
    for (const connector of document.connectors) {
      if (!connector.headerComplete) continue;
      const coordinates = part_source_coordinates(connector);
      if (coordinates === undefined || coordinates.issue !== undefined) continue;
      const lib = connector.attributes.find(attribute => attribute.name === "lib");
      const at = connector.attributes.find(attribute => attribute.name === "lib:at");
      const libraryLocation = coordinates.qualified ? at?.valueLocation : lib?.valueLocation;
      const memberLocation = at?.valueLocation;
      const { library: libraryName, member: memberName } = coordinates;
      const arguments_ = connector.attributes.filter(attribute => is_part_argument_attribute(attribute.name));
      const suppliedArguments = arguments_.flatMap(attribute => {
        const explicit = part_argument_name(attribute.name);
        const name = explicit?.name ?? inferred_part_argument_name(attribute.name);
        return name === undefined || attribute.value === undefined && !attribute.dynamicValue
          ? [] : [{ name, kind: explicit?.kind ?? part_inferred_lexical_argument_kind(document, attribute), attribute }];
      });
      const libraries = batch.libraries.filter(library => library.name === libraryName);
      if (libraries.length === 0 || libraries.length === 1 && libraries[0]!.family !== "parts") {
        if (inventoryCertain) report(libraryLocation, "HSON_PART_LIBRARY_UNKNOWN", `Unknown Parts Library ${JSON.stringify(libraryName)}.`,
          libraries[0]?.nameLocation, undefined, "This Library has a different family.");
        continue;
      }
      const library = libraries.length === 1 ? libraries[0] : undefined;
      if (library?.family !== "parts") continue;
      const members = library.members.filter(member => member.name === memberName);
      if (members.length === 0) {
        if (inventoryCertain && library.memberCompleteness === "complete") {
          report(memberLocation, "HSON_PART_MEMBER_UNKNOWN", `Unknown Part member ${JSON.stringify(memberName)} in Parts Library ${JSON.stringify(libraryName)}.`,
            library.nameLocation, undefined, "Parts Library.");
        }
        continue;
      }
      const member = members.length === 1 ? members[0] : undefined;
      const definition = member?.contractSource;
      const contract = definition?.signature;
      if (member === undefined || definition === undefined || contract === undefined) continue;
      const supplied = new Set(suppliedArguments.map(argument => argument.name));
      const contractLocation = (name: string) => definition.bindingSources?.declarations.find(binding => binding.incoming === name)?.location
        ?? definition.bindingSources?.references.find(use => use.reference.namespace === "incoming" && use.reference.name === name)?.root
        ?? member.declaration;
      for (const [name, requiredness] of contract.requiredness) if (suppliedArguments.length === arguments_.length && !supplied.has(name) && requiredness === "required") {
        report(connector.location.precision === "exact" ? connector.location : at?.nameLocation ?? lib?.nameLocation,
          "HSON_PART_ARGUMENT_MISSING", `Missing Part parameter ${JSON.stringify(name)} for ${JSON.stringify(`${libraryName}/${memberName}`)}.`, contractLocation(name));
      }
      for (const { name, kind: explicit, attribute } of suppliedArguments) {
        const kind = contract.parameters.get(name);
        if (kind === undefined) {
          // An opaque attachment can add a scalar read. Structured inputs
          // still need a receiving declaration in the known Part body.
          if ((explicit !== undefined && !part_argument_matches_receiver(explicit, "scalar")) || definition.parameterCompleteness === "complete") {
            report(attribute.nameLocation, "HSON_PART_ARGUMENT_UNKNOWN", `Unknown Part parameter ${JSON.stringify(attribute.name)} for ${JSON.stringify(`${libraryName}/${memberName}`)}.`, member.declaration);
          }
        } else if (explicit !== undefined && !part_argument_matches_receiver(explicit, kind)) {
          report(attribute.nameLocation, "HSON_PART_ARGUMENT_INVALID", `Part parameter ${JSON.stringify(name)} requires ${kind} in the receiving interface of ${JSON.stringify(`${libraryName}/${memberName}`)}; supplied ${explicit}.`, contractLocation(name));
        } else if (explicit === undefined && attribute.maintainedReference !== undefined) {
          const value = readInitial?.(attribute.maintainedReference);
          if (kind === "doc" || value !== undefined && (is_part_scalar_qualifier(kind) && !is_part_scalar_value(kind, value)
            || is_part_data_qualifier(kind) && !part_data_shape_matches(kind, value)
            || kind === "scalar" && typeof value === "object" && value !== null)) {
            const source = initialBatch === undefined ? undefined : maintained_value_provenance(initialBatch, attribute.maintainedReference);
            report(attribute.valueLocation, "HSON_PART_ARGUMENT_INVALID", `Maintained Part argument ${JSON.stringify(name)} requires ${kind}.`, contractLocation(name),
              source?.location, "Receiving Part declaration.", source?.message);
          }
        }
      }
    }
  }
  const occurrenceKey = (call: StaticSchemaDiagnosticLocation, use: StaticSchemaDiagnosticLocation) =>
    JSON.stringify([call.file, call.start, call.end, use.file, use.start, use.end]);
  const memberReferences = new Set(output.filter(issue => issue.code === "HSON_PART_DATA_MEMBER_INVALID")
    .flatMap(issue => issue.related?.filter(site => site.message === "Authored Part reference.")
      .map(site => occurrenceKey(issue, site)) ?? []));
  for (const issue of presence_diagnostics(facts)) {
    const use = issue.related?.find(site => site.message === "Authored consuming reference.");
    const call = issue.related?.find(site => site.message === "Part invocation with this input.");
    if (use !== undefined && call !== undefined && memberReferences.has(occurrenceKey(call, use))) continue;
    output.push(issue);
  }
  return output;
}

/** Pure preflight over authored ASTs. Unknown expressions withdraw the entire proof. */
export function static_schema_candidate_diagnostics(typescript: typeof ts, program: ts.Program, parseEvent = static_event_parser(),
  includeIndependent = false): readonly StaticSchemaDiagnostic[] {
  const checker = program.getTypeChecker();
  const schemas = new Map<ts.Declaration, Schema>();
  const sources = program.getSourceFiles().filter(source => !source.isDeclarationFile && !program.isSourceFileFromExternalLibrary(source)
    && !source.fileName.replaceAll("\\", "/").split("/").includes(".hson"));
  const sourceCandidates = static_source_candidates(typescript, checker, program, parseEvent);
  for (const source of sources) for (const found of project_schema_declarations(typescript, program, source)) {
    if (!found.eligible || found.compilation === undefined) continue;
    const compiled = found.compilation;
    if (compiled.ok) schemas.set(found.declaration, { declaration: found.declaration, name: found.name, compiled: compiled.value });
  }
  const schema = (input: ts.Expression, work: PartOwnershipWork, depth: number, use: "value" | "type-query" = "value"): Schema | undefined =>
    resolve_immutable_schema(typescript, checker, input, found => schemas.get(found), new Set(), sourceCandidates.eligibility(work), use,
      relative => work.charge(1, depth + relative));
  const output: StaticSchemaDiagnostic[] = [];
  const reported = new Map<string, number>();
  const representationReported = new Set<ts.Expression>();
  const reportJsonSource = (json: ts.Expression, work: PartOwnershipWork): boolean => {
    if (!library_json_has_hson_source(typescript, checker, json, sourceCandidates.eligibility(work)) || work.exhausted) return false;
    if (!representationReported.has(json)) {
      representationReported.add(json);
      output.push({ file: json.getSourceFile().fileName, start: json.getStart(), end: json.getEnd(),
        code: "HSON_LIBRARY_JSON_SOURCE", message: "HSON source supplied to json. Use the hson channel for source, or supply semantic Data under json." });
    }
    return true;
  };
  const report = (contract: Schema | undefined, input: ts.Expression,
    operation: "certify" | "detached-document" | "data" | "json" | StaticDocumentLibraryContext,
    owner: ts.Node, work: PartOwnershipWork, depth: number): void => {
    if (contract === undefined) return;
    const document = contract.compiled.semantic.kind === "document" || contract.compiled.semantic.kind === "document-element";
    const family = typeof operation !== "string" || operation === "detached-document" ? "document"
      : operation === "certify" ? document ? "document" : "json" : operation;
    const context = typeof operation !== "string" ? operation : family === "document" ? "detached-document" : "data";
    const possible = sourceCandidates.candidates(input, family, work, depth);
    if (possible === undefined || possible.length === 0) return;
    const branches = possible.map(candidate => ({candidate, evaluation: evaluate_static_schema_candidate(contract.compiled, candidate, context, includeIndependent)}));
    // A valid branch, opaque branch or malformed Hson belongs to runtime/authoring diagnostics.
    if (work.exhausted || branches.some(({evaluation}) => evaluation.kind !== "invalid")) return;
    const identity = ({issue}: StaticSchemaFailure) => JSON.stringify([
      issue.code, issue.schemaNode, issue.path, issue.attributeName, issue.expected, issue.received, issue.evidence,
    ]);
    type Witness = Readonly<{candidate: StaticSourceCandidate; failure: StaticSchemaFailure}>;
    const byBranch = branches.map(({candidate, evaluation}) => {
      const issues = new Map<string, Witness>();
      if (evaluation.kind === "invalid") for (const failure of [evaluation, ...evaluation.additional ?? []]) {
        issues.set(identity(failure), {candidate, failure});
      }
      return issues;
    });
    const first = byBranch[0];
    if (first === undefined || first.size === 0) return;
    const groups: {key: string; witnesses: readonly Witness[]; divergent?: true}[] = [];
    if (!includeIndependent) {
      // Preserve the compiler/Watch diagnostic policy.
      const witness = first.values().next().value!;
      groups.push({key: identity(witness.failure), witnesses: [witness]});
    } else {
      const shared = new Set<string>();
      for (const [key, witness] of first) {
        const others = byBranch.slice(1).map(branch => branch.get(key));
        if (others.every(other => other !== undefined)) {
          shared.add(key);
          groups.push({key, witnesses: [witness, ...others]});
        }
      }
      const remaining = byBranch.map(branch => [...branch].flatMap(([key, witness]) => shared.has(key) ? [] : [witness]));
      if (remaining.every(branch => branch.length > 0)) {
        groups.push({key: JSON.stringify(remaining.map(branch => branch.map(witness => identity(witness.failure)))),
          witnesses: remaining.flat(), divergent: true});
      }
    }

    const location = (entry: ts.Node) => ({file: entry.getSourceFile().fileName, start: entry.getStart(), end: entry.getEnd()});
    const candidateRange = (candidate: StaticSourceCandidate, range: Readonly<{start: number; end: number}> | undefined) => {
      const {bodyStart, bodyOffsets} = candidate;
      if (range === undefined || bodyStart === undefined || bodyStart < 0) return undefined;
      const start = bodyOffsets === undefined ? bodyStart + range.start : bodyOffsets[range.start];
      const end = bodyOffsets === undefined ? bodyStart + range.end : bodyOffsets[range.end];
      return start === undefined || end === undefined ? undefined : {file: candidate.node.getSourceFile().fileName, start, end};
    };
    const operationLocation = family !== "document" ? undefined : {...location(owner), message:
      typeof operation !== "string" ? `Document Schema admission for Library ${JSON.stringify(operation.name)}.`
        : operation === "certify" ? "Detached Document Schema certification." : "Detached Document Schema annotation."};
    const candidates = possible.map(entry => location(entry.node));
    const schemaLocation = location(contract.declaration.name);
    for (const group of groups) {
      const {candidate, failure} = group.witnesses[0]!;
      const local = possible.length === 1 && candidate.node.getSourceFile() === input.getSourceFile();
      const authored = local && "source" in candidate ? candidateRange(candidate, failure.range) : undefined;
      const attribution = authored ?? location(local ? candidate.node : input);
      // Repeated detached checks can share the same authored proof and range.
      // Library evaluation belongs to an admission site and a Library within it.
      const documentOperation = family === "document"
        ? [typeof operation === "string" ? operation : [operation.kind, operation.name, location(owner)], attribution]
        : undefined;
      const key = JSON.stringify([schemaLocation, candidates, documentOperation, group.key]);
      const existing = reported.get(key);
      if (existing !== undefined) {
        const diagnostic = output[existing]!;
        if (operationLocation !== undefined && diagnostic.related !== undefined
          && !diagnostic.related.some(entry => entry.file === operationLocation.file
            && entry.start === operationLocation.start && entry.end === operationLocation.end)) {
          output[existing] = {...diagnostic, related: [...diagnostic.related, operationLocation].sort((a, b) => a.start - b.start)};
        }
        continue;
      }
      reported.set(key, output.length);
      const related = new Map<string, StaticSchemaDiagnosticLocation>();
      const relate = (site: StaticSchemaDiagnosticLocation) => related.set(JSON.stringify(site), site);
      if (operationLocation !== undefined) relate(operationLocation);
      for (const {candidate, failure} of group.witnesses) {
        const other = candidateRange(candidate, failure.relatedRange);
        if (other !== undefined && (includeIndependent || possible.length === 1)) relate({...other,
          message: `Conflicting value at ${failure.issue.evidence.relatedPath?.join(".")}; derived key ${failure.issue.received}.`});
        if (includeIndependent && !local) {
          const origin = candidateRange(candidate, failure.range) ?? location(candidate.node);
          if (origin.file !== attribution.file || origin.start !== attribution.start || origin.end !== attribution.end) {
            relate({...origin, message: `Static input: ${issue_detail(failure.issue)}.`});
          }
        }
      }
      if (includeIndependent && schemaLocation.file !== attribution.file) relate({...schemaLocation, message: "Schema declaration."});
      const detail = group.divergent ? "no static alternative satisfies the Schema" : issue_detail(failure.issue);
      output.push({...attribution, code: failure.issue.code, ...(related.size === 0 ? {} : {related: [...related.values()]}),
        message: `Static Hson does not satisfy ${contract.name}: ${detail}${possible.length > 1 ? " (all static alternatives fail)." : "."}`});
    }
  };
  for (const source of sources) {
    const mapSymbols = read_supported_hson_import_symbols(source, checker, [], "hsonLiveMap", typescript);
    const checkRepresentation = (input: ts.Expression, work: PartOwnershipWork, depth: number): void => {
      const alternatives = sourceCandidates.alternatives(input, "json", { work, depth });
      const definition = alternatives.complete && alternatives.nodes.length === 1 ? alternatives.nodes[0] : undefined;
      const fields = definition !== undefined && typescript.isObjectLiteralExpression(definition)
        ? sourceCandidates.libraryFields(definition, work, alternatives.depth ?? depth) : undefined;
      const json = fields?.get("json");
      if (json !== undefined && !["hson", "document", "parts", "data"].some(key => fields?.has(key))) reportJsonSource(json, work);
    };
    const validateDefinition = (definition: ts.Expression, name: string | ts.Expression | undefined, owner: ts.Node, work: PartOwnershipWork, depth: number,
      batch?: Readonly<{ fields: ReadonlyMap<string, ts.Expression>; depth: number }>): void => {
      if (!typescript.isObjectLiteralExpression(definition)) return;
      const fields = sourceCandidates.libraryFields(definition, work, depth);
      if (fields === undefined) return;
      const document = fields.get("document"), json = fields.get("json"), hson = fields.get("hson");
      if (fields.has("data") || fields.has("parts")) return;
      if (Number(document !== undefined) + Number(json !== undefined) + Number(hson !== undefined) !== 1) return;
      if (json !== undefined && reportJsonSource(json, work)) return;
      const annotation = fields.get("schema");
      const contract = annotation === undefined ? undefined : schema(annotation, work, depth + 2);
      // Resolve collections on demand. Within this proof, the receiver, its
      // authored source and every referenced collection share the same budget.
      const collections = new Map<string, unknown>();
      const parts = batch === undefined ? undefined : { get(name: string): unknown {
        const cached = collections.get(name);
        if (cached !== undefined) return cached;
        const selected = batch.fields.get(name);
        const value = selected === undefined ? undefined : static_part_collection(typescript, sourceCandidates, selected, work, batch.depth + 2);
        if (value !== undefined) collections.set(name, value);
        return value;
      } };
      if (document !== undefined && contract !== undefined && name !== undefined) {
        let libraryName: string | undefined;
        if (typeof name === "string") libraryName = name;
        else {
          const names = sourceCandidates.alternatives(name, "json", { reachableOnly: true, work, depth });
          const literal = names.complete && names.nodes.length === 1 ? names.nodes[0] : undefined;
          if (literal !== undefined && typescript.isStringLiteralLike(literal)) libraryName = literal.text;
        }
        if (libraryName !== undefined) report(contract, document, { kind: "document-library", name: libraryName,
          ...(parts === undefined ? {} : { parts, parseEvent: parseEvent.part }) }, owner, work, depth + 2);
      }
      if (json !== undefined) report(contract, json, "json", owner, work, depth + 2);
      if (hson !== undefined) report(contract, hson, "data", owner, work, depth + 2);
    };
    // Annotation relationships retain the direct, official, substitution-free
    // initializer boundary used to establish compiler/editor assignment proof.
    for (const statement of source.statements) {
      if (!typescript.isVariableStatement(statement) || (statement.declarationList.flags & typescript.NodeFlags.Const) === 0
        || statement.declarationList.declarations.length !== 1) continue;
      const found = statement.declarationList.declarations[0];
      if (found?.type === undefined || found.initializer === undefined) continue;
      const annotationNode = found.type;
      const annotation = resolve_hson_schema_annotation(typescript, checker, annotationNode, sourceCandidates.eligible);
      if (annotation === undefined) continue;
      const initializer = found.initializer;
      if (!typescript.isTaggedTemplateExpression(initializer)) continue;
      const exact = typescript.isPropertyAccessExpression(initializer.tag) && initializer.tag.name.text === "parse";
      const tag = exact && typescript.isPropertyAccessExpression(initializer.tag) ? initializer.tag.expression : initializer.tag;
      if (!typescript.isPropertyAccessExpression(tag)
        || !["data", "document"].includes(tag.name.text) || !typescript.isIdentifier(tag.expression)
        || exact && tag.name.text !== "data"
        || !is_official_hson_package_binding(tag.expression, "Hson", checker, true, typescript, sourceCandidates.eligible)
        || !typescript.isNoSubstitutionTemplateLiteral(initializer.template) || initializer.template.isUnterminated) continue;
      const work = new PartOwnershipWork();
      const contract = annotation.schema === undefined ? undefined : schema(annotation.schema, work, 0, "type-query");
      if (work.exhausted) continue;
      const annotationDiagnostic = (code: string, message: string): void => {
        output.push({ file: source.fileName, start: annotationNode.getStart(), end: annotationNode.getEnd(), code, message });
      };
      if (annotation.kind === "projected") {
        if (contract !== undefined && annotation.schema !== undefined && tag.name.text === "data") annotationDiagnostic("HSON_PROJECTED_VALUE_ANNOTATION",
          exact
            ? `This Hson.data.parse template produces an exact HsonDataValue governed by ${contract.name}, but the annotation describes its JSON/JS value representation. For exact Data, use HsonDataValue<typeof ${annotation.schema.text}>.`
            : `This Hson.data template produces the Hson representation governed by ${contract.name}, but the annotation describes its JSON/JS value representation. For Hson source, use HsonFromSchema<typeof ${annotation.schema.text}>.`);
        continue;
      }
      if (exact ? annotation.kind !== "value" : annotation.kind === "value"
        || annotation.kind !== "hson" && tag.name.text !== annotation.kind) continue;
      if (contract === undefined) {
        annotationDiagnostic("HSON_SCHEMA_PROOF_UNRESOLVED", `Unable to resolve the Schema proof for this ${annotation.kind === "hson" ? "HsonFromSchema" : annotation.kind === "value" ? "HsonDataValue" : annotation.kind === "data" ? "HsonData" : "HsonDocument"} annotation; use typeof a statically known Hson.schema binding.`);
        continue;
      }
      report(contract, initializer, exact ? "json" : tag.name.text === "data" ? "data" : "detached-document", annotationNode, work, 0);
    }
    const visit = (node: ts.Node): void => {
      if (typescript.isCallExpression(node)) {
        if (typescript.isPropertyAccessExpression(node.expression) && node.expression.name.text === "certify" && node.arguments.length === 1) {
          const work = new PartOwnershipWork();
          report(schema(node.expression.expression, work, 0), node.arguments[0]!, "certify", node.expression, work, 0);
        }
        const admission = library_source_admission(node, checker, mapSymbols, false, typescript, sourceCandidates.eligible);
        if (admission?.eligible) {
          const literal = typescript.isObjectLiteralExpression(admission.definitions);
          const mayRestore = admission.family === "locus" && admission.operation === "create" && sourceCandidates.locusMayRestore(node.arguments[1]);
          const batch = sourceCandidates.libraryInventory(admission.definitions, literal ? "part-record" : "json");
          if (batch.completeness === "complete") for (const [name, definition] of batch.fields) {
            if (literal && typescript.isObjectLiteralExpression(definition)
              && !mayRestore) {
              validateDefinition(definition, name, node.expression, batch.work.fork(), batch.depth + 2, batch);
            }
            else checkRepresentation(definition, batch.work.fork(), batch.depth + 2);
          }
        }
        if (admission?.eligible && admission.family === "locus" && admission.operation === "create") {
          const work = new PartOwnershipWork();
          const configuration = node.arguments[1];
          const local = configuration !== undefined && typescript.isObjectLiteralExpression(configuration)
            ? sourceCandidates.libraryFields(configuration, work, 0)?.get("local") : undefined;
          if (local !== undefined && typescript.isArrayLiteralExpression(local)) for (const entry of local.elements) {
            if (!work.charge(1, 3)) break;
            const branch = work.fork();
            const fields = typescript.isObjectLiteralExpression(entry) ? sourceCandidates.libraryFields(entry, branch, 3) : undefined;
            const initializer = fields?.get("initializer");
            if (initializer !== undefined) validateDefinition(initializer, fields?.get("name"), entry, branch, 5);
          }
        }
      }
      typescript.forEachChild(node, visit);
    };
    visit(source);
  }
  return output;
}

function issue_detail(issue: CanonicalGraphIssue): string {
  const description = issue.code === "MISSING_REQUIRED" ? "missing required child/value" : issue.evidence.kind === "document-tag-mismatch" ? "wrong tag" : issue.code.replaceAll("_", " ").toLowerCase();
  return `${description} at ${issue.path.join(".") || "root"}${issue.attributeName === undefined ? "" : ` attribute ${JSON.stringify(issue.attributeName)}`}${issue.expected === undefined ? "" : `; expected ${issue.expected}`}${issue.received === undefined ? "" : `; received ${issue.received}`}`;
}

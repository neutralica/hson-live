import type { AuthoredReference } from "./maintained-reference.js";
import { classify_event_packet_path, described_event_packet_issue } from "./event-packet-path.js";
import { executable_application_reads } from "./executable-application.js";
import type { DataConstructionSlot } from "../api/transform/parsers/tokenize-hson.js";
import { read_part_data_construction } from "./data-construction-source.js";
import { part_coordinate_references } from "./part-coordinates.js";
import { native_event_root } from "./native-event-profiles.js";
import { event_outcome_root } from "./event-outcomes.js";
import { event_argument_references, missing_native_event_binding, type AuthoredEventArgument } from "./authored-events.js";
import { lower_maintained_choice, whole_maintained_choice, type MaintainedChoice } from "./maintained-choice.js";
import { part_scalar_argument_operand, part_scalar_source_possible } from "./part-scalar.js";
import { copy_part_literal_sigils, part_bare_operand, part_css_associations, part_literal_sigils } from "./part-scalar-source.js";
import type { HsonAttrs, HsonNode, Primitive } from "../core/types.js";
import { ROOT_TAG, STR_TAG } from "../core/constants.js";
import { is_Node, is_ordinary_element_node } from "../core/node-guards.js";
import { fail_part_event_binding, fail_part_event_reference, part_event_attachment, type PartEvent, type PartEventReference } from "./part-events.js";
import { copy_event_attachments, event_attachment_position } from "../core/authored-event-names.js";
import { PART_DECLARATION, PART_OPTIONAL, PART_LOCAL_REFERENCE_MIGRATION, part_declaration_issue, part_direction_issue, part_argument_name, inferred_part_argument_name, is_part_scalar_argument, is_part_scalar_qualifier, is_part_data_qualifier, type PartDataQualifier, part_optional_issue, is_part_iterator_attribute, part_node_iterator, is_part_receiving_attribute, part_root_binding, has_authored_part_opener, has_part_reference, part_structural_reference, part_reference_text, part_placeholder_placement_issue, whole_part_reference, part_scoped_text_references, type PartArgumentKind, type PartScalarQualifier, type PartReference, type PartReceivingDeclaration, type PartLocalInitialization, type PartRootBinding, type PartIteratorDeclaration } from "./part-placeholder.js";

/** Quoted whole presentation can forward an established string binding. */
export function inferred_part_reference(value: unknown, bare: boolean, escaped?: ReadonlySet<number>): PartReference | undefined {
  if (typeof value !== "string" || escaped?.has(0) || !bare && !value.startsWith("^{")) return undefined;
  return whole_part_reference(value);
}

function receiving_declarations(element: HsonNode | undefined): PartRootBinding[] {
  if (element === undefined) return [];
  return Object.entries(element.$_attrs ?? {}).filter(([name]) => is_part_receiving_attribute(element.$_tag, name))
    .map(([name, value]) => part_root_binding(name, value, part_bare_operand(element.$_attrs, name), part_literal_sigils(element.$_attrs, name)));
}

function register_receiving_name(seen: Set<string>, name: string): string | undefined {
  if (seen.has(name)) return `Conflicting Part local binding ${JSON.stringify(name)}.`;
  seen.add(name);
}

/** Part admission validates flags and receiving contracts even for definitions never invoked. */
export function validate_part_definition_flags(root: HsonNode, events?: PartEventEvidence): void {
  const element = root.$_content[0];
  if (!is_ordinary_element_node(element) || !Object.hasOwn(element.$_attrs ?? {}, PART_DECLARATION)) {
    throw new TypeError("Part definition root requires a <hson:part:element …/> declaration.");
  }
  const names = new Set<string>();
  for (const declaration of receiving_declarations(element)) {
    const conflict = register_receiving_name(names, declaration.name);
    if (conflict !== undefined) throw new TypeError(conflict);
  }
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    for (const name of Object.keys(node.$_attrs ?? {})) {
      if (event_attachment_position(node, name) !== undefined) part_event_attachment(node, name, events);
    }
    const iterator = part_node_iterator(node);
    if (iterator !== undefined && (node === element || !is_ordinary_element_node(node))) {
      throw new TypeError("Part iteration is only allowed on descendant elements, never the definition root.");
    }
    if (Object.hasOwn(node.$_attrs ?? {}, PART_DECLARATION)) {
      const issue = part_declaration_issue(node.$_attrs![PART_DECLARATION]);
      if (issue !== undefined || node !== element) throw new TypeError(issue ?? "hson:part is only allowed on the single Part definition root.");
    }
    if (Object.hasOwn(node.$_attrs ?? {}, PART_OPTIONAL)) {
      const issue = part_optional_issue(node.$_attrs![PART_OPTIONAL]);
      if (issue !== undefined || !is_ordinary_element_node(node)) throw new TypeError(issue ?? "part:optional requires an element in a Part definition.");
    }
    for (const child of node.$_content) if (is_Node(child)) stack.push(child);
  }
}

/** Qualify a single authored Part using the Event declarations its caller can establish. */
export function qualify_part_definition(root: HsonNode, events: PartEventEvidence): void {
  if (root.$_content.length !== 1) throw new TypeError("Hson.part requires one governed element.");
  validate_part_definition_flags(root, events);
  read_part_definition_bindings(root, undefined, events);
}

/** Shared placement checks over an already detached, qualified document. */
export function transform_part_parameter_strings(root: HsonNode,
  substitute: (value: string, node: HsonNode, owner: HsonNode, attribute?: string) => Primitive | undefined,
  forwarding?: (reference: PartReference, node: HsonNode, kind: PartDataQualifier | "doc", attribute: string) => void,
  receiving?: (declarations: readonly PartRootBinding[]) => void,
  traversal?: Readonly<{
    enter?: (node: HsonNode, parent: HsonNode | undefined) => boolean | void;
    leave?: (node: HsonNode, parent: HsonNode | undefined) => void;
    inspect?: boolean;
    renderCustomProperty?: (style: HsonAttrs["style"], name: string, value: string) => HsonAttrs["style"];
    structure?: (reference: PartReference, node: HsonNode) => void;
    iterator?: (declaration: PartIteratorDeclaration, node: HsonNode) => void;
    event?: (node: HsonNode, attribute: string) => void;
    maintainedArgument?: (choice: MaintainedChoice, node: HsonNode, attribute: string) => void;
    dataConstruction?: (slot: DataConstructionSlot, node: HsonNode, attribute: string) => void;
    scalarArgument?: (value: unknown, node: HsonNode, kind: PartScalarQualifier, attribute: string) => void;
    inferredArgument?: (value: unknown, node: HsonNode, attribute: string) => void;
  }>): void {
  const element = root.$_tag === ROOT_TAG && root.$_content.length === 1 && is_Node(root.$_content[0]) ? root.$_content[0] : undefined;
  const declarations = receiving_declarations(element);
  receiving?.(declarations);
  const stack: { node: HsonNode; owner: HsonNode; parent?: HsonNode; leaving?: boolean; blockedContent?: string }[] = [{ node: root, owner: root }];
  while (stack.length) {
    const job = stack.pop()!, { node, parent } = job;
    const owner = is_ordinary_element_node(node) ? node : job.owner;
    if (job.leaving) { traversal?.leave?.(node, parent); continue; }
    if (traversal?.enter?.(node, parent) === false) continue;
    stack.push({ ...job, leaving: true });
    const iterator = part_node_iterator(node);
    if (iterator !== undefined) {
      if (node === element || !is_ordinary_element_node(node)) throw new TypeError("Part iteration is only allowed on descendant elements, never the definition root.");
      traversal?.iterator?.(iterator, node);
    }
    if (has_part_reference(node.$_tag)) throw new TypeError("Part placeholders cannot occur in tags.");
    if (node.$_meta !== undefined && has_part_reference(JSON.stringify(node.$_meta))) throw new TypeError("Part placeholders cannot occur in identity metadata.");
    if (node.$_attrs !== undefined) {
      const attrs: NonNullable<HsonNode["$_attrs"]> = Object.create(null);
      for (const [name, value] of Object.entries(node.$_attrs)) {
        const directionIssue = part_direction_issue(node.$_tag, name, event_attachment_position(node, name) !== undefined);
        if (directionIssue !== undefined) throw new TypeError(directionIssue);
        if (is_part_iterator_attribute(name)) continue;
        if (name === PART_DECLARATION) {
          const issue = part_declaration_issue(value);
          if (issue !== undefined || node !== element) throw new TypeError(issue ?? "hson:part is only allowed on the single Part definition root.");
          continue; // Authored declaration; stripped only from the detached realization.
        }
        if (name === PART_OPTIONAL) {
          const issue = part_optional_issue(value);
          if (issue !== undefined || !is_ordinary_element_node(node)) throw new TypeError(issue ?? "part:optional requires an element in a Part definition.");
          continue;
        }
        if (is_part_receiving_attribute(node.$_tag, name)) {
          if (node !== element) throw new TypeError("Part receiving declarations are only allowed on the single definition root.");
          continue; // Compile-time receiving interface; never part of realized attributes.
        }
        if (event_attachment_position(node, name) !== undefined) {
          traversal?.event?.(node, name);
          attrs[name] = value;
          continue;
        }
        if (name.startsWith("^")) {
          const reference = part_structural_reference(node);
          if (reference === undefined) throw new TypeError("Invalid structural Part reference.");
          traversal?.structure?.(reference, node);
          attrs[name] = value;
          continue;
        }
        if (has_part_reference(name)) throw new TypeError("Part placeholders cannot occur in attribute names.");
        const issue = job.blockedContent ?? part_placeholder_placement_issue([], { name, value }, node.$_tag);
        if (issue !== undefined && (typeof value === "string" ? has_authored_part_opener(value, part_literal_sigils(node.$_attrs, name))
          || part_bare_operand(node.$_attrs, name) && whole_part_reference(value) !== undefined
          : value !== null && typeof value === "object" && has_authored_part_opener(JSON.stringify(value)))) throw new TypeError(issue);
        const argument = node.$_tag.toLowerCase() === "hson-part" ? part_argument_name(name) : undefined;
        if (argument === undefined && node.$_tag.toLowerCase() === "hson-part" && inferred_part_argument_name(name) !== undefined) {
          traversal?.inferredArgument?.(value, node, name);
          attrs[name] = value;
        } else if (is_part_scalar_argument(argument)) {
          traversal?.scalarArgument?.(value, node, argument.kind, name);
          attrs[name] = value;
        } else if (is_part_data_qualifier(argument?.kind) || argument?.kind === "doc") {
          if (typeof value === "string" && value.startsWith("#{") && !part_literal_sigils(node.$_attrs, name)?.has(0)) {
            throw new TypeError(PART_LOCAL_REFERENCE_MIGRATION);
          }
          const reference = typeof value === "string" && part_bare_operand(node.$_attrs, name) && !part_literal_sigils(node.$_attrs, name)?.has(0)
            ? whole_part_reference(value) : undefined;
          const maintained = is_part_data_qualifier(argument.kind) && traversal?.maintainedArgument !== undefined
            ? whole_maintained_choice(value, part_bare_operand(node.$_attrs, name)) : undefined;
          if (reference !== undefined) forwarding?.(reference, node, argument.kind, name);
          else if (maintained !== undefined) traversal?.maintainedArgument?.(maintained, node, name);
          else if (traversal?.dataConstruction !== undefined && is_part_data_qualifier(argument.kind)) {
            const construction = read_part_data_construction(value, part_bare_operand(node.$_attrs, name));
            for (const { operand } of construction?.slots ?? []) traversal.dataConstruction(operand, node, name);
          }
          attrs[name] = value;
        } else {
          const replacement = typeof value === "string" ? substitute(value, node, owner, name) : value;
          if (replacement !== undefined) attrs[name] = replacement;
        }
      }
      if (!traversal?.inspect) {
        copy_event_attachments(node.$_attrs, attrs);
        copy_part_literal_sigils(node.$_attrs, attrs);
        node.$_attrs = attrs;
      }
    }
    // All recipes on this element inspect the same authored style attribute.
    let style = node.$_attrs?.style;
    for (const [name, {value}] of part_css_associations(node) ?? []) {
      const replacement = substitute(value, node, owner, name);
      if (traversal?.renderCustomProperty !== undefined && replacement !== undefined) {
        style = traversal.renderCustomProperty(style, name, String(replacement));
      }
    }
    if (style !== node.$_attrs?.style) {
      const attrs = node.$_attrs ?? {};
      attrs.style = style;
      node.$_attrs = attrs;
    }
    if (node.$_tag === STR_TAG && typeof node.$_content[0] === "string") {
      const value = substitute(node.$_content[0], node, owner);
      // Canonical document text is STR-only; strong scalar types apply to attributes.
      if (value !== undefined && !traversal?.inspect) node.$_content = [String(value)];
    } else {
      const issue = part_placeholder_placement_issue([node.$_tag]);
      if (issue !== undefined) {
        const pending = [...node.$_content];
        while (pending.length > 0) {
          const child = pending.pop();
          if (is_Node(child) && child.$_tag === STR_TAG && typeof child.$_content[0] === "string") {
            if (has_authored_part_opener(child.$_content[0], part_literal_sigils(child, ""))) throw new TypeError(issue);
          } else if (is_Node(child)) for (const item of child.$_content) pending.push(item);
          else if (typeof child === "string" && has_authored_part_opener(child)) throw new TypeError(issue);
        }
      }
      for (let index = node.$_content.length - 1; index >= 0; index--) {
        const child = node.$_content[index];
        if (is_Node(child)) stack.push({ node: child, owner, parent: node, blockedContent: job.blockedContent ?? issue });
      }
    }
  }
}

/** Declaration objects are lexical identities, shared by all uses in their scope. */
export type PartLocalDeclaration = Readonly<{ name: string; kind: PartArgumentKind; node: HsonNode; receiving?: PartReceivingDeclaration;
  elementOf?: PartReferenceUse }>;
type PartReceivingLocal = PartLocalDeclaration & Readonly<{ receiving: PartReceivingDeclaration }>;
type PartInitializedLocal = PartLocalDeclaration & Readonly<{ initialization: PartLocalInitialization }>;
type PartRootLocal = PartReceivingLocal | PartInitializedLocal;
export type PartReferenceUse = Readonly<{ reference: PartReference; node: HsonNode; binding?: PartLocalDeclaration;
  attribute?: string;
  scope: ReadonlyMap<string, PartLocalDeclaration>;
  iterators: readonly HsonNode[];
  /** This event operand is only one possible value of its attachment. */
  conditional?: true;
  context: "value" | "forwarding" | "structure" | "iteration" | "event"; supply?: PartReceivingDeclaration["kind"];
  eventArgument?: AuthoredEventArgument }>;
export type PartDefinitionBindings = Readonly<{
  parameters: ReadonlyMap<string, PartArgumentKind>;
  receiving: readonly PartReceivingLocal[];
  rootLocals: readonly PartRootLocal[];
  scopes: ReadonlyMap<HsonNode, ReadonlyMap<string, PartLocalDeclaration>>;
  iterators: ReadonlyMap<HsonNode, PartIteratorDeclaration>;
  uses: readonly PartReferenceUse[];
  used: ReadonlySet<PartLocalDeclaration>;
  opaqueEvents: ReadonlyMap<HsonNode, ReadonlySet<string>>;
  maintainedEventReads: readonly PartMaintainedEventRead[];
  maintainedReads: readonly Readonly<{choice: MaintainedChoice; node: HsonNode; attribute?: string}>[];
  sharedEventDemands: ReadonlySet<PartReferenceUse>;
}>;
export type PartMaintainedEventRead = Readonly<{
  node: HsonNode;
  attribute?: string;
  reference: AuthoredReference;
  choice: MaintainedChoice;
  ordinal: number;
  proof: ReturnType<typeof classify_event_packet_path>;
  attachments: readonly HsonNode[];
  field?: AuthoredEventArgument;
  event?: PartEvent;
  message?: string;
}>;
export type PartDefinitionIssue = Readonly<{ node: HsonNode; use?: PartReferenceUse; attribute?: string; message: string;
  conflictingEventLocal?: PartLocalDeclaration; maintainedEventRead?: PartMaintainedEventRead }>;
export type PartEventAlternative = PartEvent | "opaque" | "absent";
/** The runtime supplies one exact value. Source lookup can also observe possible values at this key. */
export type PartEventEvidence = Pick<ReadonlyMap<string, PartEvent | readonly PartEventAlternative[]>, "get">;
const opaqueEventCollection: PartEventEvidence = { get: () => ["opaque"] };

/** Resolve and validate Part bindings. Reporting callers can retain precise local issues. */
export function read_part_definition_bindings(root: HsonNode, report?: (issue: PartDefinitionIssue) => void, events?: PartEventEvidence | null,
  observeEvent?: (node: HsonNode, attribute: string, alternatives: readonly PartEventAlternative[]) => void,
  observeEventLocalConflict?: (attribute: string, name: string) => void): PartDefinitionBindings {
  const parameters = new Map<string, PartArgumentKind>();
  const rootLocals: PartRootLocal[] = [];
  const receiving: PartReceivingLocal[] = [], uses: PartReferenceUse[] = [];
  const used = new Set<PartLocalDeclaration>();
  const scopes = new Map<HsonNode, ReadonlyMap<string, PartLocalDeclaration>>();
  const iterators = new Map<HsonNode, PartIteratorDeclaration>();
  const opaqueEvents = new Map<HsonNode, Set<string>>();
  const sharedEventDemands = new Set<PartReferenceUse>();
  const proveMaintainedEvents = report !== undefined || events != null;
  const maintainedReads: {choice: MaintainedChoice; node: HsonNode; attribute?: string}[] = [];
  const knownEvents = new Map<string, PartEventAlternative[]>();
  const eventAttachments = new Map<string, HsonNode[]>();
  let execution: readonly HsonNode[] = [];
  const outerExecution = new Map<HsonNode, readonly HsonNode[]>();
  let locals = new Map<string, PartLocalDeclaration>();
  const ambiguousReceiving = new Set<string>();
  const previous = new Map<HsonNode, Map<string, PartLocalDeclaration>>();
  const issue = (node: HsonNode, message: string, attribute?: string, use?: PartReferenceUse, eventInput?: PartEventReference,
    conflictingEventLocal?: PartLocalDeclaration): void => {
    if (report === undefined) {
      if (eventInput !== undefined && attribute !== undefined) fail_part_event_reference(message, eventInput, node, attribute);
      if (conflictingEventLocal !== undefined && attribute !== undefined) fail_part_event_binding(message, node, attribute);
      throw new TypeError(message);
    }
    report({ node, message, attribute, use, conflictingEventLocal });
  };
  const add = (name: string, kind: PartArgumentKind, node: HsonNode, attribute?: string, use?: PartReferenceUse, eventInput?: PartEventReference) => {
    if (parameters.has(name) && parameters.get(name) !== kind) {
      issue(node, `Conflicting Part input ${JSON.stringify(name)}.`, attribute, use, eventInput);
      return;
    }
    parameters.set(name, kind);
  };
  const observe = (reference: PartReference, node: HsonNode, context: PartReferenceUse["context"] = "value", supply?: PartReceivingDeclaration["kind"], attribute?: string, eventInput?: PartEventReference, conditional?: true, eventArgument?: AuthoredEventArgument) => {
    const incoming = reference.namespace === "incoming";
    const receiver = incoming ? receiving.find(local =>
      !ambiguousReceiving.has(local.name) && local.receiving.reference.name === reference.name) : undefined;
    // Retain the recorded type for diagnostics when no eligible receiver exists.
    const declared = incoming ? receiver?.kind ?? parameters.get(reference.name) : undefined;
    const incomingScalar = is_part_scalar_qualifier(declared) ? receiver : undefined;
    const binding = incoming ? incomingScalar : locals.get(reference.name);
    const use: PartReferenceUse = { reference, node, context, scope: locals, iterators: execution, ...(attribute === undefined ? {} : { attribute }), ...(binding === undefined ? {} : { binding }), ...(supply === undefined ? {} : { supply }), ...(conditional === undefined ? {} : { conditional }), ...(eventArgument === undefined ? {} : { eventArgument }) };
    uses.push(use);
    if (incoming) {
      if (reference.path.length || context !== "value" && context !== "event" && !is_part_scalar_qualifier(supply)) issue(node, context === "forwarding"
        ? "Typed Part forwarding requires a declared local binding and ^{} reference."
        : "Structured Part inputs require a declared local binding and ^{} reference.", attribute, use, eventInput);
      if (is_part_scalar_qualifier(declared)) {
        if (binding !== undefined) used.add(binding);
        if (is_part_scalar_qualifier(supply) && !part_scalar_source_possible(supply, declared)) {
          issue(node, `Part :${supply} reference requires a ${supply} value; incoming ${reference.name} is declared ${declared}.`, attribute, use, eventInput);
        }
      } else add(reference.name, "scalar", node, attribute, use, eventInput);
    } else if (binding === undefined) {
      if (ambiguousReceiving.has(reference.name)) return use; // Already diagnosed at the declarations.
      const native = eventInput === undefined ? undefined : missing_native_event_binding(reference);
      const message = native === undefined ? `Missing Part local declaration ${JSON.stringify(reference.name)}.`
        : `${native} Declare a Part local named ${JSON.stringify(reference.name)} to use a composition-time value here.`;
      issue(node, message, attribute, use, eventInput);
    } else {
      used.add(binding);
      const iterator = binding.kind === "scalar" ? iterators.get(binding.node) : undefined;
      const source = iterator === undefined ? binding.kind : iterator.kind === "array" ? "num" : "str";
      if (context === "event" && binding.kind === "doc") {
        issue(node, "Event arguments require Data. Document bindings cannot be sent.", attribute, use, eventInput);
      } else if (context === "structure" ? binding.kind !== "doc"
        : context === "iteration" ? !is_part_data_qualifier(binding.kind) : reference.path.length && !is_part_data_qualifier(binding.kind)) {
        issue(node, "Part reference does not match its declared representation.", attribute, use, eventInput);
      } else if (is_part_scalar_qualifier(supply)) {
        if (!part_scalar_source_possible(supply, reference.path.length > 0 && is_part_data_qualifier(binding.kind) ? "data" : context === "event" ? source : binding.kind)) issue(node,
          `Part :${supply} reference requires a ${supply} value; local ${binding.name} is declared ${source}.`, attribute, use, eventInput);
      } else if (context === "forwarding" && supply !== undefined && reference.path.length === 0
        && binding.kind !== "data" && binding.kind !== "scalar" && binding.kind !== supply) {
        issue(node, `Part forwarding cannot widen or change established ${binding.kind} kind to ${supply}.`, attribute, use, eventInput);
      } else if (supply !== undefined && binding.kind !== supply && !(is_part_data_qualifier(supply) && binding.kind !== "doc")) {
        issue(node, "Typed Part forwarding requires the same declared representation.", attribute, use, eventInput);
      }
    }
    return use;
  };
  transform_part_parameter_strings(root, (value, node, _owner, attribute) => {
    try {
      const bare = attribute !== undefined && (part_css_associations(node)?.get(attribute)?.bare ?? part_bare_operand(node.$_attrs, attribute));
      const whole = bare ? whole_part_reference(value) : undefined;
      const references = node.$_tag.toLowerCase() === "hson-part" && (attribute === "at" || attribute === "lib")
        ? part_coordinate_references(value) ?? [] : whole !== undefined ? [whole] : part_scoped_text_references(value, node.$_tag === STR_TAG ? part_literal_sigils(node, "")
          : attribute === undefined ? undefined : part_css_associations(node)?.get(attribute)?.literalSigils ?? part_literal_sigils(node.$_attrs, attribute));
      for (const reference of references) {
        if ("namespace" in reference) observe(reference, node, "value", undefined, attribute);
        else if (proveMaintainedEvents) maintainedReads.push({choice: reference, node, attribute});
      }
    } catch (error) { issue(node, error instanceof Error ? error.message : String(error), attribute); }
    return value;
  }, (reference, node, kind, attribute) => observe(reference, node, "forwarding", kind, attribute), declarations => {
    const node = root.$_content[0];
    if (!is_Node(node)) return;
    const names = new Set<string>();
    for (const declaration of declarations) {
      const attribute = `${declaration.kind}:${declaration.name}`;
      const base = { name: declaration.name, kind: declaration.kind, node };
      const local: PartRootLocal = "reference" in declaration
        ? { ...base, receiving: declaration } : { ...base, initialization: declaration };
      if ("initialization" in local) {
        const {initializer} = local.initialization;
        if ("literal" in initializer) { /* Literals introduce no dependency. */ }
        else if ("lexicalFallback" in initializer) observe(initializer.lexicalFallback.reference, node, "value", undefined, attribute);
        else if ("interpolation" in initializer) {
          for (const reference of initializer.references) {
            if ("namespace" in reference) observe(reference, node, "value", undefined, attribute);
            else if (proveMaintainedEvents) maintainedReads.push({choice: reference, node, attribute});
          }
        }
        else if ("namespace" in initializer) observe(initializer, node, "value", undefined, attribute);
        else if ("operands" in initializer) {
          for (const read of executable_application_reads(initializer)) {
            if (read.kind === "lexical") observe(read.reference, node, "value", undefined, attribute);
            else if (proveMaintainedEvents) maintainedReads.push({choice: lower_maintained_choice(read.reference), node, attribute});
          }
          if (proveMaintainedEvents && initializer.fallbackReference !== undefined) {
            maintainedReads.push({choice: lower_maintained_choice(initializer.fallbackReference), node, attribute});
          }
        } else if (proveMaintainedEvents) maintainedReads.push({choice: initializer, node, attribute});
      }
      const conflict = register_receiving_name(names, local.name);
      if (conflict !== undefined) {
        issue(node, conflict, attribute);
        // A reporting consumer retains each receiving contract, but neither
        // declaration owns the local. Descendant iterators may still shadow it.
        locals.delete(local.name);
        ambiguousReceiving.add(local.name);
      } else locals.set(local.name, local);
      rootLocals.push(local);
      if (!("initialization" in local)) {
        receiving.push(local);
        add(local.receiving.reference.name, local.kind, node, attribute);
      }
    }
  }, {
    inspect: true,
    enter(node) { scopes.set(node, locals); },
    maintainedArgument(choice, node, attribute) {
      if (proveMaintainedEvents) maintainedReads.push({choice, node, attribute});
    },
    dataConstruction(slot, node, attribute) { observe(slot.reference, node, "value", undefined, attribute); },
    scalarArgument(value, node, kind, attribute) {
      try {
        const literal = part_literal_sigils(node.$_attrs, attribute);
        const bare = part_bare_operand(node.$_attrs, attribute);
        const maintained = whole_maintained_choice(value, bare);
        if (maintained !== undefined) {
          if (proveMaintainedEvents) maintainedReads.push({choice: maintained, node, attribute});
          return;
        }
        const operand = part_scalar_argument_operand(kind, value, literal, !bare);
        if (operand.kind === "reference") observe(operand.reference, node, "forwarding", kind, attribute);
        else if (operand.kind === "interpolation") for (const reference of operand.references) {
          if ("namespace" in reference) observe(reference, node, "value", undefined, attribute);
          else if (proveMaintainedEvents) maintainedReads.push({choice: reference, node, attribute});
        }
      } catch (cause) {
        if (report === undefined) throw cause;
        issue(node, cause instanceof Error ? cause.message : String(cause), attribute);
      }
    },
    inferredArgument(value, node, attribute) {
      const bare = part_bare_operand(node.$_attrs, attribute);
      const maintained = whole_maintained_choice(value, bare);
      if (maintained !== undefined) {
        if (proveMaintainedEvents) maintainedReads.push({choice: maintained, node, attribute});
        return;
      }
      const reference = inferred_part_reference(value, bare, part_literal_sigils(node.$_attrs, attribute));
      if (reference === undefined) { issue(node, "An inferred Part send requires a typed whole lexical reference or maintained operand.", attribute); return; }
      const use = observe(reference, node, "forwarding", undefined, attribute);
      if (reference.path.length !== 0 || use.binding === undefined || use.binding.kind === "scalar" || !bare && use.binding.kind !== "str") {
        issue(node, "An inferred Part send requires established kind evidence for the whole binding.", attribute, use);
      }
    },
    event(node, attribute) {
      // In source analysis, undefined is opaque and null is proven absence.
      let event;
      try { event = part_event_attachment(node, attribute, events === undefined && report !== undefined ? opaqueEventCollection : events ?? undefined); }
      catch (cause) {
        if (report === undefined) throw cause;
        issue(node, cause instanceof Error ? cause.message : String(cause), attribute);
        return;
      }
      const alternatives = "args" in event ? [event] : event;
      observeEvent?.(node, attribute, alternatives);
      if (proveMaintainedEvents) {
        const name = attribute.slice("event:".length);
        const known = knownEvents.get(name);
        if (report !== undefined) {
          const nodes = eventAttachments.get(name) ?? [];
          nodes.push(node);
          eventAttachments.set(name, nodes);
        }
        if (known === undefined) knownEvents.set(name, [...alternatives]);
        else known.push(...alternatives);
      }
      if (alternatives.includes("opaque")) {
        const attributes = opaqueEvents.get(node) ?? new Set<string>();
        attributes.add(attribute);
        opaqueEvents.set(node, attributes);
      }
      const conditional = alternatives.length > 1 ? true : undefined;
      const reportedFamilies = new Set<string>();
      for (const candidate of alternatives) {
        if (typeof candidate === "string" || candidate.family === undefined) continue;
        const root = native_event_root(candidate.family);
        if (reportedFamilies.has(root)) continue;
        const local = locals.get(root);
        if (local === undefined) continue;
        reportedFamilies.add(root);
        const operand = [...candidate.bindings, ...candidate.args].find(argument => argument.operand.kind === "native")?.operand;
        const site = operand?.kind === "native" ? operand.site : undefined;
        issue(node, `Part local ${JSON.stringify(local.name)} conflicts with the native ${root} binding at this Event attachment. Rename the Part local or its iterator alias.`,
          attribute, undefined, site, local);
      }
      const reads = alternatives.map(event => {
        if (typeof event === "string") return [];
        const read = (argument: AuthoredEventArgument, outcome = false) => {
          if (argument.operand.kind === "native") return [];
          return event_argument_references(argument).flatMap(site => {
            const root = outcome ? event_outcome_root(site.reference) : undefined;
            if (root !== undefined) {
              const conflict = locals.get(root);
              if (conflict !== undefined) issue(node,
                `Part local ${JSON.stringify(root)} conflicts with the Event outcome binding at this attachment. Rename the Part local or its iterator alias.`,
                attribute, undefined, site, conflict);
              return [];
            }
            return [observe(site.reference, node, "event",
              argument.operand.kind === "reference" && (argument.qualifier === "str" || argument.qualifier === "num") ? argument.qualifier : undefined,
              attribute, site, conditional, argument)];
          });
        };
        for (const binding of event.bindings) {
          const conflict = locals.get(binding.name);
          if (conflict !== undefined || ambiguousReceiving.has(binding.name)) observeEventLocalConflict?.(attribute, binding.name);
          if (conflict !== undefined) issue(node,
            `Event-local declaration ${JSON.stringify(binding.name)} conflicts with a Part lexical binding at this attachment.`,
            attribute, undefined, undefined, conflict);
        }
        return [...event.bindings.flatMap(argument => read(argument)), ...event.args.flatMap(argument => read(argument)),
          ...event.outcomes.flatMap(outcome => outcome.args.flatMap(argument => read(argument, true)))];
      });
      // A strict demand is definite when every alternative reads the same binding.
      if (conditional) for (const use of reads[0] ?? []) {
        const { reference } = use;
        if (!reference.optional && reads.every(branch => branch.some(read => !read.reference.optional
          && read.reference.namespace === reference.namespace && read.reference.name === reference.name))) sharedEventDemands.add(use);
      }
    },
    structure(reference, node) { observe(reference, node, "structure", undefined, part_reference_text(reference)); },
    iterator(declaration, node) {
      // The collection is read before this element's aliases shadow outer names.
      const source = observe(declaration.source, node, "iteration", undefined, declaration.attribute);
      outerExecution.set(node, execution); execution = [...execution, node];
      previous.set(node, locals);
      locals = new Map(locals);
      if (declaration.value !== undefined) locals.set(declaration.value, { name: declaration.value, kind: "data", node, elementOf: source });
      const ordinal = declaration.kind === "array" ? declaration.index : declaration.key;
      if (ordinal !== undefined) locals.set(ordinal, { name: ordinal, kind: "scalar", node });
      scopes.set(node, locals); iterators.set(node, declaration);
    },
    leave(node) {
      const outer = previous.get(node); if (outer !== undefined) locals = outer;
      const ancestry = outerExecution.get(node); if (ancestry !== undefined) execution = ancestry;
    },
  });
  const maintainedEventReads: PartMaintainedEventRead[] = [];
  for (const {choice, node, attribute} of maintainedReads) {
    const branches = [choice, ...choice.alternatives ?? []];
    for (const [ordinal, reference] of branches.entries()) {
      if ("value" in reference || reference.member !== undefined) continue;
      const candidates = knownEvents.get(reference.library);
      const first = candidates?.[0];
      if (first === undefined || typeof first === "string" || candidates === undefined) continue;
      const proof = classify_event_packet_path(first.args, reference.path);
      const proofKey = JSON.stringify(proof);
      if (!candidates.every(event => typeof event !== "string"
        && (event === first || JSON.stringify(classify_event_packet_path(event.args, reference.path)) === proofKey))) continue;
      const event = candidates.every(candidate => candidate === first) ? first : undefined;
      const field = event?.args.find(arg => arg.name === reference.path[0]);
      const message = described_event_packet_issue(reference.library, reference.path, proof, true);
      const maintainedEventRead = {node, attribute, reference, choice, ordinal, proof, field, event, message,
        attachments: eventAttachments.get(reference.library) ?? []};
      if (report !== undefined) {
        maintainedEventReads.push(maintainedEventRead);
        if (message !== undefined) report({node, message, attribute, maintainedEventRead});
      } else if (message !== undefined) throw new TypeError(message);
    }
  }
  return { parameters, receiving, rootLocals, scopes, iterators, uses, used, opaqueEvents, maintainedEventReads, maintainedReads, sharedEventDemands };
}

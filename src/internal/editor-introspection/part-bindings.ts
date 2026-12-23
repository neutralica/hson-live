import { tokenize_authored_part } from "../authored-part-source.js";
import { event_argument_references, type AuthoredEventReference } from "../authored-events.js";
import type { HsonNode } from "../../core/types.js";
import { is_Node } from "../../core/node-guards.js";
import type { PartDefinitionAnalysis } from "../part-definition.js";
import type { PartLocalDeclaration, PartReferenceUse } from "../part-definition-validation.js";
import { is_part_iterator_attribute, is_part_receiving_attribute, PART_DECLARATION, PART_OPTIONAL, part_reference_text, scan_part_reference, type PartReference } from "../part-placeholder.js";
import { HsonSourceProvenanceBuilder, type HsonSourceProvenance, type HsonSourceRange } from "../hson-source-provenance/hson-source-provenance.js";
import { authored_outgoing_fields } from "./event-fields.js";
import { maintained_source_use } from "./maintained-source.js";
import type { PartEvent } from "../part-events.js";
import type { PartSourceLocation, PartLexicalScopeSource } from "../hson-schema/part-source.js";
import { tokenize_authored_document_library, type HsonTemplateSlot } from "../../api/transform/parsers/tokenize-hson.js";
import { assemble_authored_document } from "../../api/document/hson-authored.js";

/** Shared source bridge for compiler facts and editor-only authoring regions.
 * Callers establish static structure; dynamic values cannot manufacture names. */
export function parse_part_binding_source(source: string, slots: readonly HsonTemplateSlot[] = [], completePart = false) {
  const builder = new HsonSourceProvenanceBuilder();
  const template = slots.length ? { slots, substitutions: slots.map(() => "") } : undefined;
  const authored = completePart ? tokenize_authored_part(source, builder, template) : undefined;
  const tokens = authored?.tokens ?? tokenize_authored_document_library(source, builder, template);
  for (const token of tokens) {
    if (token.kind === "OPEN") for (const attr of token.rawAttrs) if (attr.value?.direct === true) {
      if (is_part_iterator_attribute(attr.name) || is_part_receiving_attribute(token.tag, attr.name)
        || attr.name === PART_DECLARATION || attr.name === PART_OPTIONAL) throw new Error("Dynamic Part declaration is not lexical evidence.");
      attr.value.text = "";
    }
    if (token.kind === "TEXT" && token.directValue !== undefined) token.directValue = "";
  }
  const root = assemble_authored_document(tokens, [], new Map(), builder);
  const eventReferences = new Map<PartReference, {start: number; site: AuthoredEventReference}>();
  for (const [name, event] of authored?.parsed ?? []) {
    const position = authored!.eventRanges.get(name)!;
    for (const argument of [...event.bindings, ...event.args, ...event.outcomes.flatMap(outcome => outcome.args)]) {
      if (argument.operand.kind === "native") continue;
      for (const site of event_argument_references(argument)) eventReferences.set(site.reference, {start: position.start, site});
    }
  }
  return { root, provenance: builder.finalize(root, source.length), events: authored?.parsed, eventReferences, eventRanges: authored?.eventRanges };
}

/** Internal source projection. Object identity is the analyzer's lexical identity,
 * never a name index. File locations are translated to document URIs by the host. */
export type PartBindingDeclaration = Readonly<{
  name: string;
  kind: PartLocalDeclaration["kind"];
  origin: "receiving" | "initialized" | "iteration-value" | "iteration-index" | "iteration-key";
  location: PartSourceLocation;
  scope?: PartSourceLocation;
  incoming?: string;
  optionalReceiving?: true;
  incomingLocation?: PartSourceLocation;
  elementOf?: PartBindingReference;
  elementKind?: "array" | "object";
}>;
export type PartBindingReference = Readonly<{
  reference: PartReference;
  location: PartSourceLocation;
  root: PartSourceLocation;
  segments: readonly PartSourceLocation[];
  attribute?: PartSourceLocation;
  eventArraySlot?: true;
  scope?: PartSourceLocation;
  iterators: readonly PartSourceLocation[];
  withinOptionalStructure: boolean;
  context: PartReferenceUse["context"] | "receiving";
  attachment?: PartSourceLocation;
  conditional?: true;
  resolution: "resolved" | "unresolved" | "unavailable";
  declaration?: PartBindingDeclaration;
}>;
export type PartBindingSources = Readonly<{
  declarations: readonly PartBindingDeclaration[];
  references: readonly PartBindingReference[];
  scopes?: readonly PartLexicalScopeSource[];
  localEventFields?: readonly LocalEventFieldUse[];
}>;

type LocalEventFieldUse = Readonly<{
  source: string;
  path: readonly (string | number)[];
  segments: readonly PartSourceLocation[];
  fields: ReturnType<typeof authored_outgoing_fields>;
}>;

/** Correspondence only: decoded values and reference grammar come from Hson.
 * Unsupported normalization withholds exact ranges instead of substring guessing. */
export function part_value_boundaries(source: string, range: HsonSourceRange, decoded: string): readonly number[] | undefined {
  const raw = source.slice(range.start, range.end);
  if (raw === decoded) return Array.from({ length: decoded.length + 1 }, (_, index) => range.start + index);
  if (!raw.startsWith('"') || !raw.endsWith('"')) return undefined;
  const boundaries = [range.start + 1];
  let value = "";
  for (let at = 1; at < raw.length - 1;) {
    const begin = at;
    if (raw[at] === "\\") {
      at += raw[at + 1] === "u" ? 6 : 2;
      try { value += JSON.parse('"' + raw.slice(begin, at) + '"'); } catch { return undefined; }
    } else { value += raw[at++]; }
    boundaries.push(range.start + at);
  }
  return value === decoded && boundaries.length === decoded.length + 1 ? boundaries : undefined;
}

/** Reuse one completed authoritative analysis and its parser provenance. */
export function project_part_bindings(root: HsonNode, analysis: PartDefinitionAnalysis, provenance: HsonSourceProvenance,
  source: string, map: (range: HsonSourceRange) => PartSourceLocation | undefined,
  eventRange?: (reference: PartReference, role: "reference" | "root" | HsonSourceRange) => PartSourceLocation | undefined,
  inlineEvents?: ReadonlyMap<string, HsonSourceRange>) {
  const occurrences = new Map<HsonNode, { path: readonly number[]; withinOptionalStructure: boolean }>();
  const visit = (node: HsonNode, path: readonly number[], optionalAncestor: boolean): void => {
    const withinOptionalStructure = optionalAncestor || Object.hasOwn(node.$_attrs ?? {}, PART_OPTIONAL);
    occurrences.set(node, { path, withinOptionalStructure });
    node.$_content.forEach((child, index) => { if (is_Node(child)) visit(child, [...path, index], withinOptionalStructure); });
  };
  visit(root, [], false);
  const range = (node: HsonNode, attribute?: string, role: "name" | "value" = "value") => {
    const path = occurrences.get(node)?.path;
    return path === undefined ? undefined : attribute === undefined
      ? provenance.range({ kind: "node", path: role === "value" ? [...path, 0] : path, role: role === "value" ? "value" : "coverage" })
      : provenance.range({ kind: "attribute", owner: path, name: attribute, role });
  };
  const mapped = (where: HsonSourceRange | undefined) => {
    const location = where === undefined ? undefined : map(where);
    return location?.precision === "exact" ? location : undefined;
  };
  const scopeLocations = new Map<HsonNode, PartSourceLocation | undefined>();
  const scopeLocation = (node: HsonNode) => {
    if (!scopeLocations.has(node)) scopeLocations.set(node, mapped(range(node, undefined, "name")));
    return scopeLocations.get(node);
  };
  const valueBoundaries = new Map<HsonSourceRange, readonly number[] | undefined>();
  const declarations = new Map<PartLocalDeclaration, PartBindingDeclaration>();
  const references = new Map<PartReferenceUse, PartBindingReference>();
  const declaration = (binding: PartLocalDeclaration): PartBindingDeclaration | undefined => {
    const existing = declarations.get(binding);
    if (existing !== undefined) return existing;
    const iterator = analysis.iterators.get(binding.node);
    const rootLocal = binding.receiving !== undefined || "initialization" in binding;
    const attribute = rootLocal ? `${binding.kind}:${binding.name}` : iterator?.attribute;
    if (attribute === undefined) return undefined;
    const where = range(binding.node, attribute, "name");
    if (where === undefined || source.slice(where.start, where.end) !== attribute) return undefined;
    // The analyzer selected the alias. Split only its already-validated attribute.
    const fields = attribute.split(":");
    const index = rootLocal ? 1 : fields.indexOf(binding.name, 1);
    if (index < 0) return undefined;
    const start = where.start + fields.slice(0, index).reduce((size, field) => size + field.length + 1, 0);
    const location = mapped({ start, end: start + binding.name.length });
    if (location === undefined) return undefined;
    const origin = rootLocal ? binding.receiving === undefined ? "initialized" : "receiving" : iterator?.value === binding.name ? "iteration-value"
      : iterator?.kind === "array" ? "iteration-index" : "iteration-key";
    const elementOf = binding.elementOf === undefined ? undefined : reference(binding.elementOf);
    const result: PartBindingDeclaration = { name: binding.name, kind: binding.kind, origin, location,
      scope: scopeLocation(binding.node), ...(binding.receiving === undefined ? {} : { incoming: binding.receiving.reference.name }),
      ...(binding.receiving?.reference.optional ? { optionalReceiving: true,
        incomingLocation: mapped(range(binding.node, `${binding.kind}:${binding.name}`, "value")) } : {}),
      ...(elementOf === undefined ? {} : { elementOf, elementKind: iterator?.kind }) };
    declarations.set(binding, result);
    return result;
  };
  const projectReference = (parsed: PartReference, node: HsonNode, attribute: string | undefined, context: PartBindingReference["context"],
    binding?: PartLocalDeclaration, iterators: readonly HsonNode[] = [], conditional?: true): PartBindingReference | undefined => {
    // For an event operand, this node is the attachment subject, even when the operand is shared.
    const occurrence = occurrences.get(node);
    if (occurrence === undefined) return undefined;
    const segments: PartSourceLocation[] = [];
    let location: PartSourceLocation | undefined, root: PartSourceLocation | undefined, attachment: PartSourceLocation | undefined;
    let sourceReference = parsed;
    if (context === "event") {
      location = eventRange?.(parsed, "reference");
      root = eventRange?.(parsed, "root");
      attachment = mapped(range(node, attribute, "name"));
      const spelling = (parsed.namespace === "incoming" ? "%{" : "^{") + parsed.reference + "}";
      scan_part_reference(spelling, 0, false, (role, start, end) => {
        if (role !== "member" && role !== "key" && role !== "index") return;
        const segment = eventRange?.(parsed, {start, end});
        if (segment !== undefined) segments.push(segment);
      });
    } else {
      const structural = context === "structure";
      const where = range(node, attribute, structural ? "name" : "value");
      let value = structural ? attribute : attribute === undefined ? node.$_content[0] : node.$_attrs?.[attribute];
      if (where === undefined || typeof value !== "string") return undefined;
      const authored = scan_part_reference(source.slice(where.start, where.end), 0);
      const projected = authored !== undefined && authored.end === where.end - where.start
        && (structural || value === part_reference_text(authored)) ? authored : parsed;
      sourceReference = projected;
      if (authored !== undefined && projected === authored) value = source.slice(where.start, where.end);
      if (!valueBoundaries.has(where)) valueBoundaries.set(where, part_value_boundaries(source, where, value));
      const boundaries = valueBoundaries.get(where);
      if (boundaries === undefined) return undefined;
      const start = boundaries[projected.start], end = boundaries[projected.end];
      const rootOffset = projected.start + (value[projected.start + 1] === "{" ? 2 : 1);
      const rootStart = boundaries[rootOffset], rootEnd = boundaries[rootOffset + projected.name.length];
      if (start === undefined || end === undefined || rootStart === undefined || rootEnd === undefined) return undefined;
      location = mapped({ start, end }); root = mapped({ start: rootStart, end: rootEnd });
      scan_part_reference(value, projected.start, false, (role, start, end) => {
        if (role !== "member" && role !== "key" && role !== "index") return;
        const from = boundaries[start], to = boundaries[end];
        const segment = from === undefined || to === undefined ? undefined : mapped({start: from, end: to});
        if (segment !== undefined) segments.push(segment);
      });
    }
    if (location === undefined || root === undefined) return undefined;
    const target = binding === undefined ? undefined : declaration(binding);
    return { reference: sourceReference, location, root, segments: segments.length === parsed.path.length ? segments : [],
      attribute: mapped(range(node, attribute, "name")), scope: scopeLocation(iterators.at(-1) ?? rootElement),
      iterators: iterators.flatMap(node => { const where = scopeLocation(node); return where === undefined ? [] : [where]; }), context,
      withinOptionalStructure: occurrence.withinOptionalStructure,
      resolution: parsed.namespace === "incoming" || binding !== undefined && target === undefined ? "unavailable" : target === undefined ? "unresolved" : "resolved",
      ...(target === undefined ? {} : { declaration: target }), ...(attachment === undefined ? {} : { attachment }),
      ...(conditional === undefined ? {} : { conditional }) };
  };
  const rootElement = is_Node(root.$_content[0]) ? root.$_content[0] : root;
  const reference = (use: PartReferenceUse): PartBindingReference | undefined => {
    const existing = references.get(use);
    if (existing !== undefined) return existing;
    const result = projectReference(use.reference, use.node, use.attribute, use.context, use.binding, use.iterators, use.conditional);
    if (result === undefined) return;
    const operand = use.eventArgument?.operand;
    const slot = operand?.kind === "projection" ? operand.construction.slots.find(slot => slot.operand.site.reference === use.reference) : undefined;
    const projected = typeof slot?.path.at(-1) === "number" ? {...result, eventArraySlot: true as const} : result;
    references.set(use, projected);
    return projected;
  };
  for (const scope of analysis.scopes.values()) for (const binding of scope.values()) declaration(binding);
  for (const use of analysis.uses) reference(use);
  const incoming = analysis.receiving.flatMap(binding => {
    const ref = projectReference(binding.receiving.reference, binding.node, `${binding.kind}:${binding.name}`, "receiving");
    return ref === undefined ? [] : [ref];
  });
  const localEventFields: LocalEventFieldUse[] = [];
  const fieldsByEvent = new Map<PartEvent, ReturnType<typeof authored_outgoing_fields>>();
  if (inlineEvents !== undefined) for (const read of analysis.maintainedEventReads) {
    const {node, attribute, reference, event} = read;
    const eventRange = inlineEvents.get(reference.library);
    if (event === undefined || eventRange === undefined) continue;
    const where = range(node, attribute);
    const value = attribute === undefined ? node.$_content[0] : node.$_attrs?.[attribute];
    if (where === undefined || typeof value !== "string") continue;
    if (!valueBoundaries.has(where)) valueBoundaries.set(where, part_value_boundaries(source, where, value));
    const boundaries = valueBoundaries.get(where);
    if (boundaries === undefined) continue;
    const use = maintained_source_use(value, reference, ({start, end}) => mapped({start: boundaries[start]!, end: boundaries[end]!}));
    if (use === undefined) continue;
    let fields = fieldsByEvent.get(event);
    if (fields === undefined) {
      fields = authored_outgoing_fields(event, source.slice(eventRange.start, eventRange.end),
        ({start, end}) => mapped({start: eventRange.start + start, end: eventRange.start + end}));
      fieldsByEvent.set(event, fields);
    }
    localEventFields.push({source: reference.library, path: reference.path, segments: use.segments, fields});
  }
  const scopes: PartLexicalScopeSource[] = [];
  if (inlineEvents !== undefined) for (const [node, bindings] of analysis.scopes) {
    const location = scopeLocation(node);
    if (location === undefined) continue;
    const visible = [...bindings.values()].flatMap(binding => {
      const projected = declaration(binding);
      if (projected === undefined) return [];
      const iterator = analysis.iterators.get(binding.node);
      const iteratorScalar = projected.origin === "iteration-index" ? "num" : projected.origin === "iteration-key" ? "str" : undefined;
      return [{name: projected.name, kind: projected.kind, location: projected.location, incoming: projected.incoming,
        ...(iterator === undefined || iteratorScalar === undefined ? {} : {iteratorScalar: iteratorScalar as "num" | "str"})}];
    });
    scopes.push({location, bindings: visible});
  }
  const sources: PartBindingSources = {
    declarations: [...declarations.values()], scopes, localEventFields,
    references: [...references.values(), ...incoming].sort((a, b) => a.root.file.localeCompare(b.root.file) || a.root.start - b.root.start),
  };
  return { sources, byUse: references };
}

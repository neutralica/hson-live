import { is_css_custom_property } from "../../core/css-custom-property.js";
import { event_packet_path_issue } from "../../internal/event-packet-path.js";
import { part_operand_results, visit_part_operand_sources, type PartEventSite, type PartOperand } from "./livemap.part-operand.js";
export type { PartEventSite } from "./livemap.part-operand.js";
import { executable_application_reads, type ExecutableApplication } from "../../internal/executable-application.js";
import type { ExecutableRead } from "../transform/parsers/tokenize-hson.js";
import type { MaintainedTextFragment, MaintainedTextOperand } from "../../internal/browser-maintained-proof.js";
import { construct_data } from "../../internal/data-construction.js";
import { read_part_data_construction } from "../../internal/data-construction-source.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import { choose_maintained_value, lower_maintained_choice, whole_maintained_choice, type MaintainedChoice } from "../../internal/maintained-choice.js";
import { prepare_event_outcomes } from "../../internal/authored-event-outcomes.js";
import { encode_event_outcomes, type EventOutcomePlan } from "../../internal/event-outcome-plan.js";
import { event_outcome_root } from "../../internal/event-outcomes.js";
import { authored_event_args, event_argument_references, type AuthoredEventArguments } from "../../internal/authored-events.js";
import { interpolate_part_string, is_part_scalar_value, part_data_shape_matches, part_scalar_argument_operand, part_scalar_text, maintained_attribute_text } from "../../internal/part-scalar.js";
import { with_inline_custom_property } from "../../internal/css/inline-custom-property.js";
import { copy_part_literal_sigils, part_bare_operand, part_css_associations, part_literal_sigils } from "../../internal/part-scalar-source.js";
import { complete_document, completed_document_paths, single_document_element } from "../../internal/complete-document.js";
import { part_coordinates, part_coordinate_references } from "../../internal/part-coordinates.js";
import { assert_hson_identifier_name } from "../../core/hson-name.js";
import { AUTHORED_EVENT_TAG, copy_event_attachments, event_attachment_position } from "../../core/authored-event-names.js";
import { fail_part_event_reference, part_event_attachment, type PartEvent, type PartEventReference, type PartEvents } from "../../internal/part-events.js";
import { analyze_part_definition, type PartDefinitionAnalysis } from "../../internal/part-definition.js";
import { inferred_part_reference, transform_part_parameter_strings } from "../../internal/part-definition-validation.js";
import { part_contract_error } from "../../internal/part-contract.js";
import { qualify_hson_document_root } from "../document/hson-document.js";
import { PART_DECLARATION, PART_OPTIONAL, is_part_iterator_attribute, part_reference_text, part_structural_reference, type PartArgumentKind, is_part_argument_attribute, is_part_scalar_qualifier, is_part_data_qualifier, type PartDataQualifier, inferred_part_argument_name, part_argument_name, part_argument_matches_receiver, part_argument_issue, type PartScalarQualifier, part_placeholder_matches, part_scoped_text_references, whole_part_reference, type PartReference } from "../../internal/part-placeholder.js";
import { ELEM_TAG, ROOT_TAG, STR_TAG } from "../../core/constants.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import { decode_public_attrs, is_public_attr_name } from "../../core/public-attrs.js";
import { plan_public_attr_set } from "../../core/public-attr-transitions.js";
import type { HsonNode, NodeContent, Primitive } from "../../core/types.js";
import { ANY_DOCUMENT, HsonSchema } from "../schema/hson-schema.js";
import { materialize_owned_occurrences } from "../../internal/materialize-owned-occurrences.js";
import { clone_hson_graph_without_quids } from "../../core/hson-node-quid.js";
import { is_document_quad_name, type DocumentQuadAdmission } from "./livemap.document.quad.js";
import { parse_authored_document_library } from "./livemap.document.quad-authoring.js";
import { lower_internal_document_content_remove } from "./livemap.document.logical.js";
import { document_path_is_prefix, resolve_document_path, validate_document_path } from "./livemap.document.path.js";
import type { PortableDocumentQuads, LiveMapGraphOp, LiveMapDocumentPath } from "../../types/livemap.types.js";
import type { HsonData } from "../transform/transform.types.js";
import { is_ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import { admit_hson_data_source } from "../data/hson-data-hson.js";
import { materialize_projected_value } from "../../core/projected-value-materialization.js";
import { document_css_subject_identities, omit_part_css_subjects } from "../../internal/css/css-identity-translation.js";
import { scope_part_stylesheet } from "../../internal/css/part-stylesheet.js";
import { DOCUMENT_SCOPED_QUAD_LIMITS, type DocumentScopedQuadRecord, type ScopedQuadBindingRecord, type ScopedQuadOccurrenceRecord } from "./livemap.document.scoped-quad-codec.js";
import { complete_iterator_site, type IteratorSite, type ObserveRegionIterator } from "./livemap.document.iterator.js";
import type { DocumentCssRecord } from "../../types/document-css.types.js";

/** Private construction bounds; callers may lower, but cannot disable, the caps. @internal */
export type DocumentCompositionOptions = Readonly<{
  schema?: HsonSchema;
  /** Native HsonData or a private own-data record: attrs?: string record, text?: string,
   * use?: { at: string, lib?: string }, at?: QUAD-to-configuration record,
   * q?: explicit receiving QUAD name (private spelling).
   * use applies only to connectors; omitted lib retains the selected collection.
   */
  configuration?: HsonData | Readonly<Record<string, unknown>>;
  maxDepth?: number;
  maxNodes?: number;
  maxCharacters?: number;
}>;

const DEFAULT_LIMITS = Object.freeze({ maxDepth: 128, maxNodes: 100_000, maxCharacters: 4_000_000 });

/** Stable configuration selected before entering the coherent source read. @internal */
export function document_composition_options(input: DocumentCompositionOptions | undefined): Readonly<{
  configuration?: Configuration;
  schema: HsonSchema; maxDepth: number; maxNodes: number; maxCharacters: number;
}> {
  const values: Record<string, unknown> = Object.create(null);
  if (input !== undefined) {
    if (typeof input !== "object" || input === null || Array.isArray(input)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) {
      throw new TypeError("Document composition options must be a data record.");
    }
    for (const key of Reflect.ownKeys(input)) {
      if (typeof key !== "string" || !["schema", "configuration", "maxDepth", "maxNodes", "maxCharacters"].includes(key)) {
        throw new TypeError("Unknown document composition option.");
      }
      const descriptor = Object.getOwnPropertyDescriptor(input, key);
      if (descriptor === undefined || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) {
        throw new TypeError("Document composition options require enumerable data fields.");
      }
      values[key] = descriptor.value;
    }
  }
  const limit = (key: keyof typeof DEFAULT_LIMITS): number => {
    const value = values[key] === undefined ? DEFAULT_LIMITS[key] : values[key];
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > DEFAULT_LIMITS[key]) {
      throw new TypeError(`Document composition ${key} must be a positive integer no greater than ${DEFAULT_LIMITS[key]}.`);
    }
    return value;
  };
  const schema = values.schema === undefined ? ANY_DOCUMENT : values.schema;
  if (!(schema instanceof HsonSchema)) throw new TypeError("Document composition requires a HsonSchema.");
  // The static HsonData brand is erased. Strings must pass the established
  // strict data-only receiver; JS records retain their descriptor-only checks.
  // The caller's capture fence already encloses this admission and projection.
  const configuration = Object.hasOwn(values, "configuration") ? normalize_configuration(
    typeof values.configuration === "string" ? materialize_projected_value(admit_hson_data_source(values.configuration)) : values.configuration,
  ) : undefined;
  return Object.freeze({ configuration, schema, maxDepth: limit("maxDepth"), maxNodes: limit("maxNodes"), maxCharacters: limit("maxCharacters") });
}

/** Detached private data contract; never retained by the receiving Library. */
type Configuration = Readonly<{
  attrs: readonly (readonly [string, string])[];
  text?: string;
  q?: string;
  use?: Readonly<{ lib?: string; at: string }>;
  at: readonly (readonly [string, Configuration])[];
}>;

/**
 * Inspect descriptors, never property values/getters. Shared records are allowed;
 * cycles are not. Normalization has fixed caps as well as traversal output bounds.
 * Null-prototype detached records keep absent fields absent, including under
 * prototype pollution, while preserving JSON-compatible values.
 */
function normalize_configuration(input: unknown): Configuration {
  const active = new Set<object>();
  let fields = 0, characters = 0;
  const record = (value: unknown): Map<string, unknown> => {
    if (typeof value !== "object" || value === null || Array.isArray(value)
      || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
      throw new TypeError("Composition configuration requires plain data records.");
    }
    const result = new Map<string, unknown>();
    for (const key of Reflect.ownKeys(value)) {
      const field = Object.getOwnPropertyDescriptor(value, key);
      if (typeof key !== "string" || !field?.enumerable || !Object.hasOwn(field, "value")) {
        throw new TypeError("Composition configuration requires own enumerable data fields.");
      }
      characters += key.length + (typeof field.value === "string" ? field.value.length : 0);
      if (++fields > DEFAULT_LIMITS.maxNodes || characters > DEFAULT_LIMITS.maxCharacters) {
        throw new Error("Composition configuration resource limit exceeded.");
      }
      result.set(key, field.value);
    }
    return result;
  };
  const visit = (value: unknown, depth: number): Configuration => {
    if (depth > DEFAULT_LIMITS.maxDepth) throw new Error("Composition configuration depth limit exceeded.");
    const data = record(value);
    if (typeof value !== "object" || value === null) throw new TypeError("Invalid configuration.");
    if (active.has(value)) throw new TypeError("Cyclic composition configuration.");
    active.add(value);
    for (const key of data.keys()) if (!["attrs", "text", "use", "at", "q"].includes(key)) {
      throw new TypeError(`Unknown composition configuration field ${JSON.stringify(key)}.`);
    }
    const attrs: (readonly [string, string])[] = [];
    if (data.has("attrs")) for (const [name, attribute] of record(data.get("attrs"))) {
      if (!is_public_attr_name(name) || typeof attribute !== "string") {
        throw new TypeError("Composition configuration attributes require ordinary public string values.");
      }
      attrs.push(Object.freeze([name, attribute]));
    }
    const text = data.get("text");
    if (data.has("text") && typeof text !== "string") throw new TypeError("Composition configuration text requires a string.");
    const receiving = data.get("q");
    if (data.has("q") && !is_document_quad_name(receiving)) {
      throw new TypeError("Composition configuration q requires an explicit authored QUAD string.");
    }
    let use: Configuration["use"];
    if (data.has("use")) {
      const reference = record(data.get("use")), lib = reference.get("lib"), member = reference.get("at");
      if ([...reference.keys()].some(key => key !== "lib" && key !== "at") || typeof member !== "string"
        || (reference.has("lib") && (typeof lib !== "string" || lib.length === 0))) {
        throw new TypeError("Composition configuration use requires a Part member at and optional nonempty lib.");
      }
      use = Object.freeze(Object.assign(Object.create(null), {
        at: member, ...(typeof lib === "string" ? { lib } : {}),
      }));
    }
    const at: (readonly [string, Configuration])[] = [];
    if (data.has("at")) for (const [name, child] of record(data.get("at"))) {
      if (!is_document_quad_name(name)) throw new TypeError("Composition configuration at requires authored QUAD names.");
      at.push(Object.freeze([name, visit(child, depth + 1)]));
    }
    active.delete(value);
    const result: Configuration = Object.assign(Object.create(null), {
      attrs: Object.freeze(attrs), at: Object.freeze(at),
      ...(use === undefined ? {} : { use }), ...(typeof text === "string" ? { text } : {}),
      ...(typeof receiving === "string" ? { q: receiving } : {}),
    });
    return Object.freeze(result);
  };
  return visit(input, 1);
}

type ConfiguredTarget = Readonly<{ configuration: Configuration; path: readonly number[] }>;
// Pending targets belong to one expansion occurrence. Graph frames share these maps
// only within that occurrence; nested connectors start fresh maps. Frame completion
// proves every requested target was actually visited without a second graph walk.
type ConfigurationScope = Map<HsonNode, ConfiguredTarget>;
/** Detached shell or validated Part coordinates; never a source identity overlay. @internal */
export type DocumentCompositionSource = Readonly<{ root: HsonNode; quads?: PortableDocumentQuads; css?: DocumentCssRecord; events?: PartEvents }>;
/** An operation-local contribution addressed in the composition output. */
export type DocumentCompositionInteraction = Readonly<Pick<PartEvent, "key" | "listener"> & Readonly<{ kind: "locus" | "browser" }> & {
  path: LiveMapDocumentPath;
  /** Authored attachment name, consumed by server-side registration review. */
  attachment: string;
  authoredPart?: string;
  outcomes: readonly EventOutcomePlan[];
}> & AuthoredEventArguments;
/** Detached occurrence coordinates, consumed only by ordinary destination preparation. @internal */
export type DocumentCompositionStyle = Readonly<{
  css: DocumentCssRecord;
  subjects: readonly Readonly<{ name: string; path: readonly number[] }>[];
}>;
export type ReadMaintainedValue = ((reference: AuthoredReference) => OrderedProjectedValue | undefined)
  & Readonly<{ hasLibrary?: (name: string) => boolean; qualify?: (reference: AuthoredReference) => void;
    eventBacked?: (reference: AuthoredReference) => boolean;
    charge?: (work: number) => number }>;
type DirectMaintainedText = MaintainedTextOperand;
export type PartResult = Readonly<{ declaration: PartExecutionDeclaration; path: AuthoredReference["path"]; qualifier?: PartScalarQualifier }>;
export type PartExecutionInput = Readonly<{ kind: "captured"; value: OrderedProjectedValue | undefined }
  | { kind: "maintained"; choice: MaintainedChoice; events?: ReadonlyMap<AuthoredReference, PartEventSite>; bound?: PartOperand }
  | { kind: "bound"; operand: PartOperand }
  | { kind: "result"; result: PartResult }
  | { kind: "opaque" }>;
export type PartExecutionDeclaration = Readonly<{
  part: string;
  local: string;
  qualifier: Exclude<PartArgumentKind, "doc" | "scalar">;
  application: ExecutableApplication;
  reads: Map<ExecutableRead, PartExecutionInput>;
}>;
export type PartExecutionSite = Readonly<{
  owner: LiveMapDocumentPath;
  declaration: PartExecutionDeclaration;
  text: readonly Readonly<{ path: LiveMapDocumentPath; result?: PartResult; literals?: readonly string[]; operand?: PartOperand; attribute?: string; attributeScalar?: true; optionalAttribute?: true; authoredStyle?: true }>[];
}>;
export type ReadPartEvent = (site: PartEventSite, path: AuthoredReference["path"]) => OrderedProjectedValue | undefined;
type MaintainedPartValue = ((read: ReadMaintainedValue, occurrence?: ReadPartEvent) => OrderedProjectedValue | undefined)
  & Readonly<{ direct?: DirectMaintainedText; partResult?: PartResult; bound?: PartOperand; events?: ReadonlyMap<AuthoredReference, PartEventSite> }>;
type LexicalTextSlot = Readonly<{ fragment: number; reference: string; span: readonly [start: number, end: number] }>;
type ResultFragment = Readonly<{result: PartResult; fallback: Primitive | readonly [number, number] | undefined; optional: boolean}>;
type BoundFragment = Readonly<{bound: PartOperand}>;
type PresentationFragment = MaintainedTextFragment | ResultFragment | BoundFragment;
type RenderMaintainedText = ((read: ReadMaintainedValue, occurrence?: ReadPartEvent) => string | undefined)
  & Readonly<{ direct?: DirectMaintainedText; optionalLeaf?: true; partResult?: PartResult; resultLiterals?: readonly string[]; resultExpression?: PartOperand;
    fragments?: readonly MaintainedTextFragment[]; presentation?: readonly PresentationFragment[];
    attributeScalar?: true; optionalAttribute?: true; authoredStyle?: true; eventSites?: readonly PartEventSite[]; lexicalText?: readonly LexicalTextSlot[] }>;
export type DocumentTextRecipe = Readonly<{
  path: LiveMapDocumentPath;
  owner: LiveMapDocumentPath;
  attribute?: string;
  render: RenderMaintainedText;
  eventSources?: readonly Readonly<{ site: PartEventSite; path: LiveMapDocumentPath }>[];
  executionOwners?: readonly Readonly<{ declaration: PartExecutionDeclaration; path: LiveMapDocumentPath }>[];
  region?: LiveMapDocumentPath;
}>;
type ReadPartSource = (collection: string, member: string) => DocumentCompositionSource;
// Only the structural owner may inspect covered text during its full expansion.
// These sites are never installed as independently writable text recipes.
type RepeatedSite = Readonly<{ ordinal: number; source?: AuthoredReference }>;
export type CompositionSite = Readonly<{
  path: readonly number[];
  authored: HsonNode;
  ordinal?: number;
  repeated?: RepeatedSite;
  arguments?: ReadonlyMap<string, PartBinding>;
  structural?: true;
  unqualifiedStructuredInput?: true;
}>;
type StructuredInputRoute = AuthoredReference | "fixed" | "opaque";
type DocumentInputMemo = WeakMap<HsonNode, Map<string, Readonly<{ value: string; source: DocumentCompositionSource }>>>;
export type CompositionObservation = Readonly<{
  site: (site: CompositionSite) => void;
  documentInputs?: DocumentInputMemo;
  qualifyTextSource?: (reference: AuthoredReference) => boolean;
}>;
type ObserveRegionText = (path: LiveMapDocumentPath, node: HsonNode) => void;
export type DocumentRegionRecipe = Readonly<{
  path: LiveMapDocumentPath;
  optionalLeaves?: readonly Readonly<{ path: readonly number[]; direct: DirectMaintainedText }>[];
  render: (readPart: ReadPartSource, readMaintained: ReadMaintainedValue, observeText?: ObserveRegionText, observeIterator?: ObserveRegionIterator, observation?: CompositionObservation) => DocumentComposition;
}>;
export type DocumentComposition = Readonly<{
  root: HsonNode;
  quads?: PortableDocumentQuads;
  styles: readonly DocumentCompositionStyle[];
  interactions: readonly DocumentCompositionInteraction[];
  textRecipes: readonly DocumentTextRecipe[];
  visitorPresentation?: readonly Readonly<{path: LiveMapDocumentPath; attribute?: string; render: RenderMaintainedText}>[];
  regions: readonly DocumentRegionRecipe[];
  selections: readonly Selection[];
  omittedSelection?: true;
  fixedIteratorChildren?: true;
  scoped: DocumentScopedQuadRecord;
  identityDemands: readonly (readonly number[])[];
  executions?: readonly PartExecutionSite[];
}>;
type RegionDemand = { changedStructure: boolean; rootCanDisappear?: true; parent?: RegionDemand };
type Landmark = Readonly<{ node: HsonNode; path: readonly number[] }>;
type PartBinding = (Readonly<{ kind: "scalar" | PartScalarQualifier; value: Primitive | undefined }>
  | Readonly<{ kind: PartDataQualifier; value: OrderedProjectedValue | undefined }>
  | Readonly<{ kind: "doc"; value: string; document: DocumentCompositionSource }>
  | Readonly<{ kind: "doc"; value: undefined; document?: never }>)
  & Readonly<{ optionalAbsence?: true; missingInput?: string; maintained?: MaintainedPartValue; origin?: AuthoredReference }>;

/** Find the source coordinate of the admitted value for occurrence matching.
 * Optionality affects admission. It does not erase a present projection. */
export function part_occurrence_source(binding: PartBinding | undefined): AuthoredReference | undefined {
  if (binding?.value === undefined) return;
  if (binding.origin !== undefined) return binding.origin;
  return projected_occurrence_source(binding.maintained?.bound);
}

function projected_occurrence_source(operand: PartOperand | undefined): AuthoredReference | undefined {
  if (operand?.kind === "qualify") return projected_occurrence_source(operand.operand);
  if (operand?.kind === "project") {
    const source = projected_occurrence_source(operand.operand);
    if (source !== undefined) return { ...source, path: [...source.path, ...operand.reference.path] };
  }
  if (operand?.kind === "choice" && operand.choice.alternatives === undefined && operand.events === undefined) return operand.choice;
}

type PartLocalNames = Map<HsonNode, readonly string[]>;
type PartConnectorInspection = boolean | "literal";
type PartEnvironment = {
  readonly bindings: Map<string, PartBinding>;
  locals: ReadonlyMap<string, PartBinding>;
  nodeLocals?: ReadonlyMap<HsonNode, ReadonlyMap<string, PartBinding>>;
  names?: PartLocalNames;
  iterations?: ReadonlyMap<HsonNode, PartLocalNames>;
  readonly context: string;
  readonly selected: string;
  readonly signature: PartDefinitionAnalysis;
  readonly events?: PartEvents;
  readonly readMaintained?: ReadMaintainedValue;
  readonly textRecipes: WeakMap<HsonNode, DocumentTextRecipe["render"]>;
  readonly attributeRecipes: WeakMap<HsonNode, Map<string, RenderMaintainedText>>;
  eventSites?: WeakMap<HsonNode, Map<string, PartEventSite>>;
  dynamicSelection?: true;
  operandOwner: object;
  bindChoice?: (choice: MaintainedChoice, owner: HsonNode) => MaintainedPartValue;
  eventReceivers?: Map<string, Array<Readonly<{ node: HsonNode; site: PartEventSite }>>>;
  readonly argumentReads: WeakMap<HsonNode, Map<string, MaintainedPartValue>>;
  executions?: PartExecutionDeclaration[];
  readonly region: RegionDemand;
  authoredSites?: WeakMap<HsonNode, Omit<CompositionSite, "path">>;
  inputRoutes?: ReadonlyMap<string, StructuredInputRoute>;
  localInputRoutes?: Map<string, StructuredInputRoute>;
  omitted?: (node: HsonNode) => boolean;
  optionalConnectors?: ReadonlySet<HsonNode>;
  authoredArguments?: ReadonlyMap<HsonNode, readonly string[]>;
  structures?: ReadonlyMap<HsonNode, Extract<PartBinding, { kind: "doc" }>>;
};
type Occurrence = Readonly<{
  parameters?: PartEnvironment;
  evidence: { root: readonly number[] | null; bindings: ScopedQuadBindingRecord[]; byName: Map<string, ScopedQuadBindingRecord> };
  localNames: ReadonlyMap<HsonNode, readonly string[]>;
  landmarks: ReadonlyMap<string, Landmark>;
  shellNames: ReadonlyMap<HsonNode, string>;
  collection?: string;
  region?: RegionDemand;
  scopes: readonly ConfigurationScope[];
  style?: { css: DocumentCssRecord; demanded: ReadonlyMap<HsonNode, string>; subjects: Map<string, readonly number[]>; absent: Set<string> };
  events?: PartEvents;
}>;
type Selection = Readonly<{ collection: string; member: string }>;
type RootCustomization = Readonly<{ attrs: readonly (readonly [string, string])[]; text?: string }>;
type Frame = {
  source: readonly (HsonNode | Primitive)[];
  output: NodeContent;
  outputPath: readonly number[];
  index: number;
  receiving?: Readonly<{ names: readonly string[]; start: number }>;
  selection?: Selection;
  customization?: RootCustomization;
  occurrence: Occurrence;
  scope?: ConfigurationScope;
  owner: HsonNode;
  emptyClusterParent?: HsonNode;
  structural?: Readonly<{ parent: Occurrence; names: readonly string[]; start: number }>;
  rootAlias?: string;
  iterationRoot?: HsonNode;
  selectionConfiguration?: Configuration;
  styledConnector?: Readonly<{ name: string; style: NonNullable<Occurrence["style"]>; start: number }>;
};

/** Exact immediate logical string shape; undefined includes absence, never an empty string. */
function sole_immediate_string(node: HsonNode): string | undefined {
  if (node.$_content.length !== 1) return undefined;
  const relationship = node.$_content[0];
  if (!is_Node(relationship) || relationship.$_tag !== ELEM_TAG || relationship.$_content.length !== 1) return undefined;
  const leaf = relationship.$_content[0];
  if (!is_Node(leaf) || leaf.$_tag !== STR_TAG || leaf.$_content.length !== 1) return undefined;
  const value = leaf.$_content[0];
  return typeof value === "string" ? value : undefined;
}

/**
 * Expand already owned document roots into private occurrences. The receiver
 * supplies callback-free, identity-fenced source reads and performs final admission.
 * No subscriptions, source identities, or composition provenance are retained.
 * @internal
 */
export function expand_document_composition(
  sourceName: string,
  readShell: (name: string) => DocumentCompositionSource,
  limits: Readonly<{ maxDepth: number; maxNodes: number; maxCharacters: number; configuration?: Configuration }>,
  readPart: ReadPartSource,
  receiver: "document" | "content" = "content",
  readMaintained?: ReadMaintainedValue,
  rootArguments?: ReadonlyMap<string, PartBinding>,
  observeText?: ObserveRegionText,
  observeIterator?: ObserveRegionIterator /* browser-maintained:start */, observation?: CompositionObservation /* browser-maintained:end */
): DocumentComposition {
  /* browser-maintained:start */
  const reportSite = (node: HsonNode, path: readonly number[], environment: PartEnvironment | undefined,
    parameters?: ReadonlyMap<string, PartBinding>, structural?: true, unqualifiedStructuredInput?: true): void => {
    if (observation === undefined) return;
    const authored = environment?.authoredSites?.get(node) ?? { authored: node };
    observation.site({ path, ...authored, arguments: parameters, structural, unqualifiedStructuredInput });
  };
  /* browser-maintained:end */
  const sources = new Map<string, Map<string, DocumentCompositionSource>>();
  const part = (collection: string, member: string): DocumentCompositionSource => {
    assert_hson_identifier_name(collection, "Library");
    assert_hson_identifier_name(member, "Part");
    const members = sources.get(collection) ?? new Map<string, DocumentCompositionSource>();
    let selected = members.get(member);
    if (selected === undefined) {
      selected = readPart(collection, member);
      if (selected.root.$_tag !== ROOT_TAG || selected.root.$_content.length !== 1
        || !is_ordinary_element_node(selected.root.$_content[0])
        || selected.root.$_content[0].$_tag.toLowerCase() === "hson-part") {
        throw new TypeError("Composition Part requires exactly one ordinary element root.");
      }
      members.set(member, selected);
      sources.set(collection, members);
    }
    return selected;
  };
  const preparedDocuments = new WeakMap<HsonNode, Map<string, DocumentCompositionSource>>();
  const documentInput = (node: HsonNode, name: string, value: string /* browser-maintained:start */, environment?: PartEnvironment /* browser-maintained:end */): DocumentCompositionSource => {
    const fields = preparedDocuments.get(node) ?? new Map<string, DocumentCompositionSource>();
    const existing = fields.get(name);
    if (existing !== undefined) return existing;
    charge(value);
    let admitted: DocumentCompositionSource;
    /* browser-maintained:start */
    const memo = observation?.documentInputs;
    if (memo !== undefined) {
      // Share the parse of the same literal at the same authored operand
      // during comparison. Charge each render as before.
      const authored = environment?.authoredSites?.get(node)?.authored ?? node;
      const operands = memo.get(authored) ?? new Map();
      const prior = operands.get(name);
      admitted = prior?.value === value ? prior.source : admitDocument(value);
      operands.set(name, { value, source: admitted });
      memo.set(authored, operands);
    } else
    /* browser-maintained:end */
      admitted = admitDocument(value);
    fields.set(name, admitted);
    preparedDocuments.set(node, fields);
    return admitted;
  };
  const analyses = new Map<HsonNode, PartDefinitionAnalysis>();
  const analysis = (definition: DocumentCompositionSource): PartDefinitionAnalysis => {
    let result = analyses.get(definition.root);
    if (result === undefined) { result = analyze_part_definition(definition.root, undefined, definition.events); analyses.set(definition.root, result); }
    return result;
  };
  const connectorArgument = (raw: string, parameters: ReadonlyMap<string, PartArgumentKind>, selected: string, established?: PartArgumentKind) => {
    const explicit = part_argument_name(raw);
    if (explicit !== undefined) return explicit;
    const name = inferred_part_argument_name(raw);
    if (name === undefined) throw new TypeError(part_argument_issue(raw));
    const kind = established ?? parameters.get(name);
    if (kind === undefined) throw part_contract_error(selected, parameters, "unexpected", name, "data");
    if (kind === "doc" && established === undefined) throw new TypeError("A maintained Data value cannot initialize a Document argument.");
    return { name, kind };
  };
  const validateArguments = (definition: DocumentCompositionSource, supplied: readonly string[], selected: string,
    established?: ReadonlyMap<string, PartArgumentKind>): void => {
    const parameters = analysis(definition).parameters;
    for (const raw of supplied) {
      const { name, kind } = connectorArgument(raw, parameters, selected, established?.get(raw));
      if (!parameters.has(name)) throw part_contract_error(selected, parameters, "unexpected", name, kind);
      if (!part_argument_matches_receiver(kind, parameters.get(name)!)) throw part_contract_error(selected, parameters, "representation", name, kind);
    }
  };
  const validateConnector = (node: HsonNode, collection: unknown, environment: PartEnvironment, inspectInterface: PartConnectorInspection): void => {
    if (part_structural_reference(node) !== undefined) return;
    if (node.$_content.length) throw new TypeError("hson-part connectors must be empty; inputs are named argument attributes.");
    const attrs = node.$_attrs ?? {};
    const supplied = new Set<string>();
    const established = new Map<string, PartArgumentKind>();
    for (const [raw, value] of Object.entries(attrs)) {
      if (!is_part_argument_attribute(raw)) continue;
      const argument = part_argument_name(raw);
      const name = argument?.name ?? inferred_part_argument_name(raw);
      if (name === undefined) throw new TypeError(part_argument_issue(raw));
      if (supplied.has(name)) throw new TypeError(`Conflicting Part parameter ${JSON.stringify(name)}.`);
      supplied.add(name);
      const maintained = maintained_argument(attrs, raw, value);
      if (argument === undefined) {
        const kind = inferred_lexical_part_kind(attrs, raw, value, environment);
        if (kind !== undefined) established.set(raw, kind);
        else {
          if (maintained === undefined) throw new TypeError("An inferred Part send requires established lexical kind evidence or a whole maintained Data reference.");
          require_static_inferred_selection(attrs);
        }
        continue;
      }
      if (maintained !== undefined) {
        if (argument.kind === "doc") throw new TypeError("A maintained Data value cannot initialize a Document argument.");
        continue;
      }
      if (is_part_scalar_qualifier(argument.kind)) {
        part_scalar_argument_operand(argument.kind, value, part_literal_sigils(attrs, raw), !part_bare_operand(attrs, raw));
      } else if (argument.kind !== "scalar") {
        if (typeof value !== "string") throw new TypeError("Typed Part parameters require serialized strings.");
        if (part_literal_sigils(attrs, raw)?.has(0) || whole_part_reference(value) === undefined) {
          try { if (is_part_data_qualifier(argument.kind)) {
            const bare = part_bare_operand(attrs, raw);
            const construction = read_part_data_construction(value, bare);
            if (!part_data_shape_matches(argument.kind, construction?.shape ?? (bare ? admit_hson_data_source(value) : value))) throw new TypeError(`Expected ${argument.kind} Data.`);
          } else documentInput(node, raw, value /* browser-maintained:start */, environment /* browser-maintained:end */); }
          catch (cause) { throw new TypeError(`Invalid Part ${argument.kind} parameter ${JSON.stringify(argument.name)}.`, { cause }); }
        }
      } else if (raw === "style" || !parameter_scalar(value)) throw new TypeError("Part parameters require scalar values at unreserved attribute names.");
    }
    if (!inspectInterface) return;
    if (inspectInterface === "literal" && [attrs.lib ?? collection, attrs.at].some(value =>
      typeof value === "string" && (part_coordinate_references(value)?.length ?? 0) > 0)) return;
    // Coordinates are normally literal; their established scalar substitution remains available.
    const coordinate = (value: unknown): unknown => {
      if (typeof value !== "string") return value;
      const refs = part_coordinate_references(value);
      if (refs === undefined) throw new TypeError("Invalid Part placeholder.");
      let output = "", at = 0;
      for (const reference of refs) {
        const binding = resolve_part_reference(reference, environment);
        if (!parameter_scalar(binding.value)) throw new TypeError("Part coordinates require scalar values.");
        output += value.slice(at, reference.start) + part_scalar_text(binding.value); at = reference.end;
      }
      return output + value.slice(at);
    };
    const coordinates = part_coordinates(coordinate(attrs.lib), coordinate(attrs.at), collection);
    if (coordinates.issue !== undefined) throw new TypeError(coordinates.issue);
    const { library: lib, member } = coordinates;
    const definition = part(lib, member);
    validateArguments(definition, Object.keys(attrs).filter(is_part_argument_attribute), `${lib}/${member}`, established);
  };
  const admitDocument = (source: string): DocumentCompositionSource => {
    const authored = parse_authored_document_library(source);
    const root = qualify_hson_document_root(authored.root);
    if (root.$_content.length !== 1 || !is_ordinary_element_node(root.$_content[0])) throw new TypeError("Part Document input requires exactly one authored element or declarative invocation.");
    return { root, quads: authored.declarations };
  };
  let nodes = 1; // Receiving ROOT; visited connectors also consume work, even when they insert nothing.
  let characters = 0, preparedNodes = 0, preparedCharacters = 0;
  const preparation = {
    node(depth: number): void {
      if (depth > limits.maxDepth) throw new Error("Document composition depth limit exceeded.");
      if (++preparedNodes > limits.maxNodes) throw new Error("Document composition node limit exceeded.");
    },
    text(length: number): void {
      preparedCharacters += length;
      if (preparedCharacters > limits.maxCharacters) throw new Error("Document composition character limit exceeded.");
    },
  };
  const charge = (text: string): void => {
    characters += text.length;
    if (characters > limits.maxCharacters) throw new Error("Document composition character limit exceeded.");
  };
  const chargeHeader = (header: HsonNode): void => {
    charge(header.$_tag);
    const jobs: { value: unknown; depth: number }[] = [
      { value: header.$_attrs, depth: 1 }, { value: header.$_meta, depth: 1 },
    ];
    while (jobs.length) {
      const job = jobs.pop()!;
      if (typeof job.value === "string") { charge(job.value); continue; }
      if (job.value === null || typeof job.value !== "object") continue;
      if (job.depth > limits.maxDepth) throw new Error("Document composition depth limit exceeded.");
      for (const [key, value] of Object.entries(job.value)) {
        charge(key);
        jobs.push({ value, depth: job.depth + 1 });
      }
    }
  };
  const root: HsonNode = { $_tag: ROOT_TAG, $_content: [] };
  const associations: DocumentQuadAdmission[] = [];
  const occurrences: ScopedQuadOccurrenceRecord[] = [];
  const names = new Map<string, string>(), subjects = new Map<string, string>();
  const receive = (name: string, content: NodeContent, start: number, outputPath: readonly number[]): void => {
    if (content.length !== start + 1 || !is_ordinary_element_node(content[start])
      || content[start].$_tag.toLowerCase() === "hson-part") {
      throw new TypeError("Composition receiving QUAD requires exactly one ordinary resulting element.");
    }
    const path = validate_document_path([...outputPath, start]), key = JSON.stringify(path);
    if ((names.has(name) && names.get(name) !== key) || (subjects.has(key) && subjects.get(key) !== name)) {
      throw new TypeError("Composition receiving QUADs require one name per subject and one subject per name.");
    }
    if (!names.has(name)) associations.push(Object.freeze({ name, path }));
    names.set(name, key); subjects.set(key, name);
  };
  chargeHeader(root);
  const active = new Map<string, Set<string>>();
  // Preorder selection is the actual expansion order, independent of completion order.
  const styles: NonNullable<Occurrence["style"]>[] = [];
  const interactions: DocumentCompositionInteraction[] = [];
  let omittedSelection: true | undefined;
  const textRecipes: DocumentTextRecipe[] = [];
  const executableDeclarations: { owner: LiveMapDocumentPath; declaration: PartExecutionDeclaration }[] = [];
  const selectedParts: Selection[] = [];
  const regions: Array<DocumentRegionRecipe & { demand: RegionDemand }> = [];
  let bindingCount = 0, pathSegments = 0;
  const scopedPath = (coordinate: readonly number[]) => {
    if (coordinate.length > DOCUMENT_SCOPED_QUAD_LIMITS.pathDepth
      || (pathSegments += coordinate.length) > DOCUMENT_SCOPED_QUAD_LIMITS.pathSegments) throw new Error("Document composition scoped path limit exceeded.");
    return validate_document_path(coordinate);
  };
  const label = (selection: Selection): string => JSON.stringify([selection.collection, selection.member]);
  const occurrence = (source: DocumentCompositionSource, collection?: string, coordinate: readonly number[] | null = null, parent: readonly number[] | null = null, preparedNames?: PartLocalNames): Occurrence => {
    const evidence: Occurrence["evidence"] = { root: coordinate, bindings: [], byName: new Map() };
    if (coordinate !== null && occurrences.length >= DOCUMENT_SCOPED_QUAD_LIMITS.occurrences) throw new Error("Document composition occurrence limit exceeded.");
    if (coordinate !== null) occurrences.push({ root: scopedPath(coordinate), parent: parent === null ? null : scopedPath(parent), bindings: evidence.bindings });
    const localNames = new Map<HsonNode, string[]>();
    const landmarks = new Map<string, Landmark>(), shellNames = new Map<HsonNode, string>();
    const landmarksAt: { node: HsonNode; name: string; path: readonly number[] }[] = [];
    if (preparedNames === undefined) {
      for (const quad of source.quads ?? []) {
        const node = resolve_document_path(source.root, "document", quad.path);
        if (!is_ordinary_element_node(node)) throw new Error("Invalid composition landmark.");
        landmarksAt.push({ node, name: quad.name, path: quad.path });
      }
    } else {
      const pending: { node: HsonNode; path: readonly number[] }[] = [{ node: source.root, path: [] }];
      while (pending.length) {
        const { node, path } = pending.pop()!;
        for (const name of preparedNames.get(node) ?? []) landmarksAt.push({ node, name, path });
        for (let index = node.$_content.length - 1; index >= 0; index--) {
          const child = node.$_content[index];
          if (is_Node(child)) pending.push({ node: child, path: [...path, index] });
        }
      }
    }
    for (const { node, name, path } of landmarksAt) {
      if (landmarks.has(name)) throw new Error("Invalid composition landmark.");
      landmarks.set(name, { node, path });
      localNames.set(node, [...(localNames.get(node) ?? []), name]);
      if (coordinate === null) shellNames.set(node, name);
    }
    let style: Occurrence["style"];
    if (coordinate !== null && source.css !== undefined) {
      charge(JSON.stringify(source.css));
      for (const name of document_css_subject_identities(source.css, "inbound", true)) {
        if (!landmarks.has(name)) throw new TypeError(`Enclosing exact-QUAD CSS cannot target an iterated subtree: ${JSON.stringify(name)}.`);
      }
      const demanded = new Map<HsonNode, string>();
      const rootElement = source.root.$_content[0];
      if (!is_ordinary_element_node(rootElement)) throw new Error("Part CSS requires one ordinary root.");
      let rootName = [...landmarks].find(([, landmark]) => landmark.node === rootElement)?.[0];
      if (rootName === undefined) {
        rootName = "part_root";
        while (landmarks.has(rootName)) rootName += "_";
        landmarks.set(rootName, { node: rootElement, path: [0] });
      }
      const css = scope_part_stylesheet(source.css, rootName);
      for (const name of document_css_subject_identities(css, "inbound")) {
        const landmark = landmarks.get(name);
        if (landmark === undefined) throw new Error(`Part CSS subject ${JSON.stringify(name)} requires an exact Part-local authored QUAD; enclosing exact-QUAD CSS cannot target an iterated subtree.`);
        demanded.set(landmark.node, name);
      }
      style = { css, demanded, subjects: new Map(), absent: new Set() };
      styles.push(style);
    }
    return { evidence, localNames, landmarks, shellNames, events: source.events, ...(collection === undefined ? {} : { collection }), scopes: [], ...(style === undefined ? {} : { style }) };
  };
  const bind = (occurrence: Occurrence, name: string, kind: "element" | "part", coordinate: readonly number[]): void => {
    const path = validate_document_path(coordinate);
    const previous = occurrence.evidence.byName.get(name);
    // Repeating the same configuration selection is idempotent. Distinct
    // declarations were rejected while building this occurrence's landmarks.
    if (previous !== undefined) {
      if (previous.kind === kind && JSON.stringify(previous.path) === JSON.stringify(path)) return;
      // Preserve conflicting evidence for private candidate admission. The
      // shared composer must not change committed receiving-name semantics.
    }
    if (++bindingCount > DOCUMENT_SCOPED_QUAD_LIMITS.bindings) throw new Error("Document composition binding limit exceeded.");
    scopedPath(path);
    const binding = Object.freeze({ name, kind, path });
    occurrence.evidence.bindings.push(binding);
    occurrence.evidence.byName.set(name, binding);
  };
  const scope = (occurrence: Occurrence, path: readonly number[], configuration?: Configuration): ConfigurationScope => {
    const targets: ConfigurationScope = new Map();
    for (const [quad, child] of configuration?.at ?? []) {
      const target = occurrence.landmarks.get(quad);
      if (target === undefined) throw new Error(`Unknown composition QUAD ${JSON.stringify(quad)} in this occurrence.`);
      if (path.length > target.path.length || path.some((part, index) => part !== target.path[index])) {
        throw new Error(`Composition configuration QUAD ${JSON.stringify(quad)} is outside the selected subtree.`);
      }
      if (targets.has(target.node)) throw new Error("Ambiguous composition configuration target.");
      targets.set(target.node, { configuration: child, path: target.path });
    }
    return targets;
  };
  let fixedIteratorChildren = observeIterator !== undefined;
  const shell = readShell(sourceName), initialRoot = shell.root;
  if (initialRoot.$_tag !== ROOT_TAG) throw new TypeError("Composition shell requires an owned document ROOT.");
  if (receiver === "document") single_document_element(initialRoot);
  const initial = occurrence(shell);
  if (limits.configuration?.use !== undefined) throw new TypeError("Composition configuration use requires a connector.");
  const initialScope = scope(initial, [], limits.configuration);
  const hasOverrides = (configuration?: RootCustomization): boolean => configuration !== undefined
    && (configuration.attrs.length !== 0 || configuration.text !== undefined);
  const singleRoot = (content: readonly (HsonNode | Primitive)[], configuration?: RootCustomization): void => {
    if (hasOverrides(configuration) && (content.length !== 1 || !is_ordinary_element_node(content[0]))) {
      throw new TypeError("Composition configuration overrides require one ordinary component root.");
    }
  };
  singleRoot(initialRoot.$_content, limits.configuration);
  const frames: Frame[] = [{ source: initialRoot.$_content, output: root.$_content, outputPath: [], index: 0,
    ...(limits.configuration?.q === undefined ? {} : { receiving: { names: [limits.configuration.q], start: 0 } }),
    owner: root, scope: initialScope,
    occurrence: { ...initial, scopes: [initialScope] },
    customization: limits.configuration,
  }];
  const push = (frame: Frame): void => {
    // Bound both recursive references and canonical graph nesting before later qualification/copying.
    if (frames.length >= limits.maxDepth) throw new Error("Document composition depth limit exceeded.");
    frames.push(frame);
  };
  const chargeOmitted = (root: HsonNode, alreadyCounted = false): void => {
    const pending = [{ node: root, depth: frames.length }];
    while (pending.length) {
      const { node, depth } = pending.pop()!;
      if (depth > limits.maxDepth) throw new Error("Document composition depth limit exceeded.");
      if (node !== root || !alreadyCounted) if (++nodes > limits.maxNodes) throw new Error("Document composition node limit exceeded.");
      chargeHeader(node);
      for (const child of node.$_content) {
        if (is_Node(child)) pending.push({ node: child, depth: depth + 1 });
        else if (typeof child === "string") charge(child);
      }
    }
  };
  while (frames.length) {
    const frame = frames[frames.length - 1]!;
    if (frame.index === frame.source.length) {
      if (frame.scope?.size) throw new Error("Composition configuration has inaccessible QUAD targets.");
      const structuralZero = frame.structural !== undefined && frame.output.length === frame.structural.start;
      if (frame.structural !== undefined) {
        if (frame.output.length > frame.structural.start + 1) throw new TypeError("Structural Part must realize zero or one element.");
        if (!structuralZero) for (const name of frame.structural.names) bind(frame.structural.parent, name, "part", [...frame.outputPath, frame.structural.start]);
      }
      if (structuralZero && frame.receiving !== undefined) throw new TypeError("Composition receiving QUAD requires exactly one ordinary resulting element.");
      if (frame.receiving !== undefined) for (const name of frame.receiving.names) {
        receive(name, frame.output, frame.receiving.start, frame.outputPath);
      }
      if (frame.styledConnector !== undefined) {
        const { name, style, start } = frame.styledConnector;
        if (structuralZero) style.absent.add(name);
        else if (frame.output.length !== start + 1 || !is_ordinary_element_node(frame.output[start])) {
          throw new Error("Part CSS connector subject requires one ordinary resulting element.");
        }
        if (!structuralZero) style.subjects.set(name, validate_document_path([...frame.outputPath, start]));
      }
      frames.pop();
      if (frame.selection !== undefined) {
        const selections = active.get(frame.selection.collection)!;
        selections.delete(frame.selection.member);
        if (selections.size === 0) active.delete(frame.selection.collection);
      }
      // Canonical empty elements have no ELEM carrier, including after an empty insertion.
      if (frame.emptyClusterParent !== undefined && frame.output.length === 0) frame.emptyClusterParent.$_content = [];
      continue;
    }
    const item = frame.source[frame.index++];
    if (!is_Node(item)) {
      if (typeof item === "string") charge(item);
      frame.output.push(item);
      continue;
    }
    const environment = frame.occurrence.parameters;
    if (environment?.omitted?.(item)) { chargeOmitted(item); continue; }
    const iterationNames = environment?.iterations?.get(item);
    // An iterated invocation is a lexical transit frame: the selected Part owns
    // its resulting root. Only an ordinary repeated element adds a rooted scope.
    if (iterationNames !== undefined && frame.iterationRoot !== item && item.$_tag.toLowerCase() !== "hson-part") {
      const coordinate = [...frame.outputPath, frame.output.length];
      const child = occurrence({ root: { $_tag: ROOT_TAG, $_content: [item] } }, frame.occurrence.collection,
        coordinate, frame.occurrence.evidence.root, iterationNames);
      push({ source: [item], output: frame.output, outputPath: frame.outputPath, index: 0, owner: frame.owner,
        occurrence: { ...child, parameters: environment }, iterationRoot: item });
      continue;
    }
    if (++nodes > limits.maxNodes) throw new Error("Document composition node limit exceeded.");
    if (item.$_tag.toLowerCase() === AUTHORED_EVENT_TAG) throw new TypeError("hson:event is reserved for Part event declarations.");
    const attached = Object.keys(item.$_attrs ?? {}).filter(name => event_attachment_position(item, name) !== undefined)
      .map(attribute => ({ attribute, declaration: part_event_attachment(item, attribute, environment?.events ?? frame.occurrence.events) }));
    if (Object.keys(item.$_attrs ?? {}).some(is_part_iterator_attribute)) throw new TypeError("Part iteration is only allowed within a governed Part definition.");
    if (Object.hasOwn(item.$_attrs ?? {}, PART_DECLARATION)) throw new TypeError("hson:part is only allowed on a governed Part definition root.");
    if (Object.hasOwn(item.$_attrs ?? {}, PART_OPTIONAL)) throw new TypeError("part:optional is only allowed within a governed Part definition.");
    let configuration: Configuration | undefined;
    let configuredPath: readonly number[] | undefined;
    for (const current of frame.occurrence.scopes) {
      const target = current.get(item);
      if (target === undefined) continue;
      if (configuration !== undefined || configuredPath !== undefined) throw new Error("Ambiguous composition configuration target.");
      configuration = target.configuration;
      configuredPath = target.path;
      current.delete(item);
    }
    const customization: RootCustomization = {
      attrs: [...(frame.customization?.attrs ?? []), ...(configuration?.attrs ?? [])],
      text: configuration?.text ?? frame.customization?.text,
    };
    const shellName = frame.occurrence.shellNames.get(item);
    const style = frame.occurrence.style, styledName = style?.demanded.get(item);
    const receiving = [...(shellName === undefined ? [] : [shellName]), ...(configuration?.q === undefined ? [] : [configuration.q])];
    if (item.$_tag.toLowerCase() === "hson-part") {
      const attrs = item.$_attrs ?? {};
      const structural = part_structural_reference(item);
      if (structural !== undefined) {
        fixedIteratorChildren = false;
        if (configuration?.use !== undefined) throw new TypeError("Structural Part does not support selection overrides.");
        const binding = frame.occurrence.parameters?.structures?.get(item);
        if (binding === undefined || binding.value === undefined) throw new TypeError("Structural Part reference requires a declared Document binding.");
        charge(binding.value);
        const supplied = binding.document;
        const suppliedRoot = supplied.root.$_content[0];
        if (!is_ordinary_element_node(suppliedRoot)) throw new TypeError("Invalid structural Document root.");
        const coordinate = [...frame.outputPath, frame.output.length];
        /* browser-maintained:start */
        reportSite(item, coordinate, frame.occurrence.parameters, undefined, true);
        /* browser-maintained:end */
        const invocation = suppliedRoot.$_tag.toLowerCase() === "hson-part";
        const child = invocation ? occurrence({ root: supplied.root }) : occurrence(supplied, undefined, coordinate, frame.occurrence.evidence.root);
        const childScope = invocation ? undefined : scope(child, [], configuration);
        push({ source: supplied.root.$_content, output: frame.output, outputPath: frame.outputPath, index: 0, owner: frame.owner,
          ...(invocation ? { selectionConfiguration: configuration } : { scope: childScope }),
          occurrence: { ...child, scopes: childScope === undefined ? [] : [childScope], evidence: invocation ? { ...child.evidence, root: frame.occurrence.evidence.root } : child.evidence },
          customization, structural: { parent: frame.occurrence, names: frame.occurrence.localNames.get(item) ?? [], start: frame.output.length },
          ...(invocation && supplied.quads?.[0] !== undefined ? { rootAlias: supplied.quads[0].name } : {}),
          ...(style === undefined || styledName === undefined ? {} : { styledConnector: { style, name: styledName, start: frame.output.length } }),
          ...(receiving.length ? { receiving: { names: receiving, start: frame.output.length } } : {}) });
        continue;
      }
      const parameterNames = Object.keys(attrs).filter(is_part_argument_attribute);
      const coordinates = part_coordinates(attrs.lib, attrs.at, frame.occurrence.collection);
      if (coordinates.issue !== undefined) throw new TypeError(coordinates.issue);
      let { library: lib, member } = coordinates;
      const rootPreset = frame.outputPath.length === 0 && frames.length === 1 ? rootArguments : undefined;
      const parameters = new Map(rootPreset ?? []);
      /* browser-maintained:start */
      const inputRoutes = observation?.qualifyTextSource === undefined ? undefined : new Map<string, StructuredInputRoute>();
      if (inputRoutes !== undefined && rootPreset !== undefined) {
        for (const [name, binding] of rootPreset) {
          if (is_part_data_qualifier(binding.kind)) {
            inputRoutes.set(name, binding.origin ?? binding.maintained?.direct?.reference
              ?? (binding.maintained === undefined ? "fixed" : "opaque"));
          }
        }
      }
      /* browser-maintained:end */
      const enclosing = frame.occurrence.region;
      // An omitted forwarding argument cannot carry its dependency into the
      // receiving Part. The enclosing occurrence can retry the connector.
      const retainOmittedDemand = (read: MaintainedPartValue | undefined) => {
        if (read !== undefined && enclosing !== undefined) enclosing.changedStructure = true;
      };
      const context = `${JSON.stringify(`${configuration?.use?.lib ?? lib}/${configuration?.use?.at ?? member}`)} at ${JSON.stringify([...frame.outputPath, frame.output.length])}`;
      let inferredParameters: ReadonlyMap<string, PartArgumentKind> | undefined;
      const argumentKinds = new Map<string, PartArgumentKind>();
      let maintainedProjections: Map<string, MaintainedPartValue> | undefined;
      for (const raw of parameterNames) {
        const value: unknown = Object.getOwnPropertyDescriptor(attrs, raw)?.value;
        const authored = maintained_argument(attrs, raw, value);
        let argument = part_argument_name(raw);
        if (argument === undefined) {
          if (inferred_part_argument_name(raw) === undefined) throw new TypeError(part_argument_issue(raw));
          const kind = inferred_lexical_part_kind(attrs, raw, value, part_environment_at(frame.occurrence.parameters, item));
          if (kind === undefined) {
            if (authored === undefined) throw new TypeError("An inferred Part send requires established lexical kind evidence or a whole maintained Data reference.");
            require_static_inferred_selection(attrs, configuration?.use !== undefined);
          }
          inferredParameters ??= analysis(part(lib, member)).parameters;
          argument = connectorArgument(raw, inferredParameters, `${lib}/${member}`, kind);
        }
        argumentKinds.set(raw, argument.kind);
        if (parameters.has(argument.name)) throw new TypeError(`Conflicting Part parameter ${JSON.stringify(argument.name)} in ${context}.`);
        const inherited = frame.occurrence.parameters?.argumentReads.get(item)?.get(raw);
        if (authored !== undefined) {
          if (argument.kind === "doc") throw new TypeError("A maintained Data value cannot initialize a Document argument.");
          /* browser-maintained:start */
          if (is_part_data_qualifier(argument.kind)) inputRoutes?.set(argument.name, authored.alternatives === undefined ? authored : "opaque");
          /* browser-maintained:end */
          const source = required_maintained_reader(readMaintained);
          const read = frame.occurrence.parameters?.bindChoice?.(authored, item) ?? part_choice_operand(authored);
          qualify_part_choice(authored, source, reference => read.events?.has(reference) === true);
          const resolved = read(source);
          parameters.set(argument.name, asserted_part_binding(argument.kind, resolved, read));
        } else if (is_part_scalar_qualifier(argument.kind)) {
          const kind = argument.kind;
          let maintained: MaintainedPartValue | undefined;
          if (typeof value !== "string") throw new TypeError(`Part :${kind} requires an authored operand.`);
          charge(value);
          const literal = part_literal_sigils(attrs, raw);
          const source = part_scalar_argument_operand(kind, value, literal, !part_bare_operand(attrs, raw) && part_argument_name(raw) !== undefined);
          let resolved: OrderedProjectedValue | undefined;
          const local = part_environment_at(frame.occurrence.parameters, item);
          if (source.kind === "literal") resolved = source.value;
          else if (source.kind === "reference") {
            const binding = resolve_part_reference(source.reference, local, local?.optionalConnectors?.has(item));
            if (binding.kind === "doc") throw new TypeError(`Part argument ${JSON.stringify(raw)} requires a ${kind} value in ${context}.`);
            resolved = binding.value;
            maintained = binding.maintained;
          } else {
            const selected = source.references.map(reference => {
              if ("namespace" in reference) {
                const binding = resolve_part_reference(reference, local);
                return { reference, value: binding.value, read: binding.maintained };
              }
              const inputs = required_maintained_reader(readMaintained);
              const read = local?.bindChoice?.(reference, item) ?? part_choice_operand(reference);
              qualify_part_choice(reference, inputs, candidate => read.events?.has(candidate) === true);
              const value = read(inputs);
              if (value === undefined) throw new TypeError(`Required maintained Part argument ${raw} is missing.`);
              return { reference, value, read };
            });
            const render = (inputs?: ReadMaintainedValue, occurrence?: ReadPartEvent) => interpolate_part_string(source.text,
              selected.map(use => ({ ...use, start: use.reference.start, end: use.reference.end })),
              use => {
                const current = inputs === undefined || use.read === undefined ? use.value : use.read(inputs, occurrence);
                if (current === undefined && use.read === undefined) return undefined;
                if (!parameter_scalar(current)) throw new TypeError(`Part interpolation requires a primitive value for ${JSON.stringify(raw)} in ${context}.`);
                return current;
              }, length => {
                if (length > limits.maxCharacters - characters) throw new Error("Document composition character limit exceeded.");
              });
            resolved = render();
            if (selected.some(use => use.read !== undefined)) {
              const slots = selected.map(({reference: {start, end}, value, read}) => ({start, end, operand: bound_part_value(value, read)}));
              if (slots.some(slot => slot.operand === undefined)) throw new TypeError("Unsupported maintained Part interpolation operand.");
              maintained = Object.assign(render, {bound: {kind: "interpolate" as const, text: source.text,
                slots: slots.map(({start, end, operand}) => ({start, end, operand: operand!}))}});
            }
          }
          if (resolved === undefined) {
            retainOmittedDemand(maintained);
            continue;
          }
          if (!is_part_scalar_value(kind, resolved)) throw new TypeError(`Part argument ${JSON.stringify(raw)} requires a ${kind} value in ${context}.`);
          if (source.kind !== "literal" && typeof resolved === "string") charge(resolved);
          parameters.set(argument.name, asserted_part_binding(kind, resolved, maintained));
        } else if (argument.kind === "scalar") {
          if (raw === "style" || !parameter_scalar(value)) throw new TypeError(`Invalid hson-part parameter ${JSON.stringify(raw)}: expected a scalar at an unreserved attribute name.`);
          parameters.set(argument.name, { kind: "scalar", value, ...(inherited === undefined ? {} : { maintained: inherited }) });
        } else {
          if (typeof value !== "string") throw new TypeError(`Part data parameter ${JSON.stringify(raw)} requires serialized HsonData in ${context}.`);
          // Charge literal input or selector text; forwarded carriers are never walked or serialized.
          if (is_part_data_qualifier(argument.kind) || whole_part_reference(value) !== undefined) charge(value);
          const bare = part_bare_operand(attrs, raw);
          const reference = !bare || part_literal_sigils(attrs, raw)?.has(0) ? undefined : whole_part_reference(value);
          if (reference !== undefined) {
            const binding = resolve_part_reference(reference, part_environment_at(frame.occurrence.parameters, item), true);
            /* browser-maintained:start */
            if (inputRoutes !== undefined && is_part_data_qualifier(argument.kind)) {
              inputRoutes.set(argument.name, structured_input_route(reference, frame.occurrence.parameters));
            }
            /* browser-maintained:end */
            if (binding.value === undefined && (reference.optional || binding.optionalAbsence)) retainOmittedDemand(binding.maintained);
            else if (is_part_data_qualifier(argument.kind) && binding.kind !== "doc") {
              if (binding.value === undefined) {
                // A supplied projection can be absent when the receiving root is
                // conditional. The receiver still validates any included root.
                if (binding.maintained !== undefined && part_projection_requires_fixed_receiver(binding.maintained, readMaintained)) {
                  throw new TypeError("Occurrence-local information requires a fixed maintained receiver.");
                }
                retainOmittedDemand(binding.maintained);
                parameters.set(argument.name, { kind: argument.kind, value: undefined });
              } else {
                if (reference.path.length !== 0 && binding.maintained !== undefined) {
                  (maintainedProjections ??= new Map()).set(argument.name, binding.maintained);
                }
                parameters.set(argument.name, asserted_part_binding(argument.kind, binding.value, binding.maintained /* browser-maintained:start */, binding.origin /* browser-maintained:end */));
              }
            } else if (binding.kind === argument.kind) parameters.set(argument.name, binding);
            else throw new TypeError("Typed Part forwarding requires the same declared representation.");
          } else if (argument.kind === "doc") {
            parameters.set(argument.name, { kind: "doc", value, document: documentInput(item, raw, value /* browser-maintained:start */, frame.occurrence.parameters /* browser-maintained:end */) });
          } else {
            try {
              const construction = read_part_data_construction(value, bare);
              /* browser-maintained:start */
              inputRoutes?.set(argument.name, construction === undefined ? "fixed" : "opaque");
              /* browser-maintained:end */
              if (construction === undefined) {
                parameters.set(argument.name, asserted_part_binding(argument.kind, bare ? admit_hson_data_source(value) : value));
              } else {
                const local = part_environment_at(frame.occurrence.parameters, item);
                const slots = construction.slots.map(({ path, operand: { reference } }) => {
                  const binding = resolve_part_reference(reference, local);
                  if (binding.kind === "doc") throw new TypeError("Structured Part construction requires Data.");
                  return { path, operand: binding };
                });
                const prepare = (read?: ReadMaintainedValue, occurrence?: ReadPartEvent) => construct_data({ shape: construction.shape, slots },
                  binding => read === undefined || binding.maintained === undefined ? binding.value : binding.maintained(read, occurrence));
                const resolved = prepare();
                let maintained: MaintainedPartValue | undefined;
                if (slots.some(slot => slot.operand.maintained !== undefined)) {
                  const operands = slots.flatMap(({path, operand}) => {
                    if (operand.value === undefined && operand.maintained === undefined) return [];
                    const bound = bound_part_value(operand.value, operand.maintained);
                    if (bound === undefined && operand.maintained !== undefined) throw new TypeError("Unsupported maintained Part construction operand.");
                    return bound === undefined ? [] : [{path, operand: bound}];
                  });
                  // Keep absent fixed slots as omissions when the construction is replayed.
                  const shape = construct_data({shape: construction.shape, slots}, operand =>
                    operand.value === undefined && operand.maintained === undefined ? undefined : null);
                  maintained = Object.assign(prepare, {bound: {kind: "construct" as const, construction: {shape, slots: operands}}});
                }
                parameters.set(argument.name, asserted_part_binding(argument.kind, resolved, maintained));
              }
            } catch (cause) { throw new TypeError(`Invalid Part data parameter ${JSON.stringify(argument.name)} in ${context}.`, { cause }); }
          }
        }
      }
      if (item.$_content.length !== 0) throw new TypeError("hson-part connectors must be empty; inputs are named argument attributes.");
      if (configuration?.use !== undefined) {
        fixedIteratorChildren = false;
        lib = configuration.use.lib ?? lib;
        member = configuration.use.at;
      }
      if (typeof lib !== "string" || typeof member !== "string") throw new TypeError("Composition Part coordinates must be strings.");
      const definition = part(lib, member);
      const authoredArguments = frame.occurrence.parameters?.authoredArguments?.get(item);
      if (rootPreset === undefined) validateArguments(definition, authoredArguments ?? parameterNames, `${lib}/${member}`, argumentKinds);
      const localRegion: RegionDemand = { changedStructure: false, parent: enclosing };
      const signature = analysis(definition);
      // An optional receiving declaration can lose a previously present input.
      // Revisit the send in its enclosing occurrence so the receiving check can
      // omit it. Fixed packet/result operands keep their existing layout rules.
      if (maintainedProjections !== undefined && enclosing !== undefined) {
        for (const [name, read] of maintainedProjections) {
          if (signature.requiredness.get(name) === "optional" && !part_projection_requires_fixed_receiver(read, readMaintained)) {
            retainOmittedDemand(read);
          }
        }
      }
      for (const [name, binding] of parameters) {
        if (signature.parameters.get(name) === "data" && binding.kind !== "data" && binding.kind !== "doc" && binding.kind !== "scalar") {
          parameters.set(name, { ...binding, kind: "data" });
          continue;
        }
        if (signature.parameters.get(name) !== "scalar" || binding.kind === "scalar") continue;
        if (binding.kind === "doc" || !parameter_scalar(binding.value)) {
          throw part_contract_error(`${lib}/${member}`, signature.parameters, "representation", name, binding.kind);
        }
        parameters.set(name, asserted_part_binding("scalar", binding.value, binding.maintained));
      }
      const environment: PartEnvironment = { bindings: parameters, locals: new Map(), context, selected: `${lib}/${member}`,
        region: localRegion, readMaintained, operandOwner: {}, textRecipes: new WeakMap(), attributeRecipes: new WeakMap(), argumentReads: new WeakMap(),
        signature, ...(definition.events === undefined ? {} : { events: definition.events }) };
      /* browser-maintained:start */
      if (observation !== undefined) environment.authoredSites = new WeakMap();
      if (inputRoutes !== undefined) {
        environment.inputRoutes = inputRoutes;
        environment.localInputRoutes = new Map();
      }
      /* browser-maintained:end */
      const iteratorSite = observeIterator !== undefined && frame.outputPath.length === 0 && rootPreset !== undefined
        ? complete_iterator_site(definition, signature) : undefined;
      const selected = { ...definition, root: substitute_part_parameters(definition, analysis(definition), environment, limits.maxCharacters - characters, preparation, (connector, inspectInterface, local) => validateConnector(connector, lib, local, inspectInterface), iteratorSite, observeIterator) };
      if (environment.dynamicSelection || iteratorSite === undefined && signature.iterators.size > 0) fixedIteratorChildren = false;
      const content = selected.root.$_content;
      if (localRegion.rootCanDisappear) {
        if (localRegion.parent === undefined) throw new TypeError("An optional maintained Part root requires an enclosing Part occurrence.");
        localRegion.parent.changedStructure = true;
      }
      if (is_Node(content[0]) && environment.omitted?.(content[0])) {
        omittedSelection = true;
        chargeOmitted(content[0]);
        if (style !== undefined && styledName !== undefined) style.absent.add(styledName);
        if (configuration?.q !== undefined) throw new TypeError("Composition receiving QUAD requires exactly one ordinary resulting element.");
        continue;
      }
      const selection: Selection = { collection: lib, member };
      selectedParts.push(selection);
      if (active.get(lib)?.has(member)) {
        const chain = frames.flatMap(current => current.selection === undefined ? [] : [label(current.selection)]);
        throw new Error(`Recursive document composition cycle: ${[...chain, label(selection)].join(" -> ")}.`);
      }
      const coordinate = [...frame.outputPath, frame.output.length];
      for (const declaration of environment.executions ?? []) executableDeclarations.push({owner: scopedPath(coordinate), declaration});
      /* browser-maintained:start */
      if (observation !== undefined) {
        const qualify = observation.qualifyTextSource;
        const unqualifiedInput = qualify !== undefined && inputRoutes !== undefined && [...inputRoutes.values()].some(route =>
          route === "opaque" || route !== "fixed" && !qualify(route));
        reportSite(item, coordinate, frame.occurrence.parameters, parameters, undefined, unqualifiedInput ? true : undefined);
      }
      /* browser-maintained:end */
      const childOccurrence = occurrence(selected, lib, coordinate, frame.occurrence.evidence.root, environment.names);
      const rootAliases = [...(iterationNames?.get(item) ?? []), ...(frame.rootAlias === undefined ? [] : [frame.rootAlias])];
      for (const alias of rootAliases) {
        const previous = childOccurrence.landmarks.get(alias);
        if (previous !== undefined && previous.node !== selected.root.$_content[0]) throw new TypeError("Conflicting structural root QUAD alias.");
        bind(childOccurrence, alias, "element", coordinate);
      }
      if (childOccurrence.style !== undefined) for (const [node, name] of childOccurrence.style.demanded) {
        if (environment.omitted?.(node)) childOccurrence.style.absent.add(name);
      }
      const localNames = frame.occurrence.localNames.get(item) ?? [];
      for (const name of [...localNames, configuration?.q]) if (name !== undefined) bind(frame.occurrence, name, "part", coordinate);
      // A connector's at belongs to the newly selected component, never its source siblings.
      const childScope = scope(childOccurrence, [], configuration ?? frame.selectionConfiguration);
      const childCustomization: RootCustomization = { attrs: customization.attrs,
        text: customization.text };
      {
        const names = [...new Set([...receiving, ...localNames, ...rootAliases])];

        const shell: DocumentCompositionSource = {
          root: { $_tag: ROOT_TAG, $_content: [{ $_tag: "hson-part", $_attrs: { at: `${lib}/${member}` }, $_content: [] }] },
          ...(names[0] === undefined ? {} : { quads: [{ name: names[0], path: validate_document_path([0]) }] }),
        };
        const configured = configuration ?? frame.selectionConfiguration;
        const rerender = { ...limits, configuration: configured === undefined && !hasOverrides(childCustomization) ? undefined
          : { attrs: childCustomization.attrs, text: childCustomization.text, at: configured?.at ?? [] } };
        const direct = parameters.size === 0 && configured === undefined && !hasOverrides(childCustomization)
          && frame.occurrence.parameters === undefined && iterationNames === undefined;
        regions.push({
          path: validate_document_path(coordinate), demand: localRegion,
          render: (parts, values, observe, iteration /* browser-maintained:start */, observation /* browser-maintained:end */) => {
            if (names.length > 1) throw new Error("A maintained Part region requires one receiving name.");
            const refreshed = new Map<string, PartBinding>();
            for (const [name, binding] of parameters) {
              const read = binding.maintained;
              if (read === undefined) refreshed.set(name, binding);
              else {
                if (binding.kind === "doc") throw new Error("A maintained Data operand cannot produce a Document argument.");
                refreshed.set(name, asserted_part_binding(binding.kind, read(values), read));
              }
            }
            return expand_document_composition("maintained Part", () => shell, rerender, parts, "content", values, refreshed,
              observe, direct ? iteration : undefined /* browser-maintained:start */, observation /* browser-maintained:end */);
          },
        });
      }
      singleRoot(content, childCustomization);
      push({ source: content, output: frame.output, outputPath: frame.outputPath, index: 0, selection, owner: frame.owner,
        ...(style === undefined || styledName === undefined ? {} : { styledConnector: { name: styledName, style, start: frame.output.length } }),
        ...(receiving.length === 0 ? {} : { receiving: { names: receiving, start: frame.output.length } }),
        customization: childCustomization, scope: childScope,
        ...(iterationNames === undefined ? {} : { iterationRoot: item }),
        occurrence: { ...childOccurrence, parameters: environment, scopes: [childScope],
          region: localRegion },
      });
      const selections = active.get(lib) ?? new Set<string>();
      selections.add(member);
      active.set(lib, selections);
      continue;
    }
    if (configuration?.use !== undefined) throw new TypeError("Composition configuration use requires a connector.");
    const nestedScope = configuredPath === undefined ? undefined : scope(frame.occurrence, configuredPath, configuration);
    const nestedOccurrence: Occurrence = nestedScope === undefined ? frame.occurrence
      : { ...frame.occurrence, scopes: [...frame.occurrence.scopes, nestedScope] };
    // at may name the addressed element itself; two routes to one target are ambiguous.
    if (nestedScope?.has(item)) throw new Error("Ambiguous composition configuration target.");
    const header: HsonNode = { $_tag: item.$_tag, $_content: [] };
    if (item.$_attrs !== undefined) header.$_attrs = attached.length === 0 ? item.$_attrs
      : Object.fromEntries(Object.entries(item.$_attrs).filter(([name]) => event_attachment_position(item, name) === undefined));
    if (item.$_meta !== undefined) header.$_meta = item.$_meta;
    const copy = materialize_owned_occurrences(header);
    let content = item.$_content;
    if (hasOverrides(customization)) {
      if (customization.attrs.length) {
        let attrs = decode_public_attrs(copy.$_attrs ?? {});
        if (attrs === undefined) throw new TypeError("Selected root attributes are not canonical.");
        for (const [name, value] of customization.attrs) {
          if (name.toLowerCase() === "style" && [...environment?.attributeRecipes.get(item)?.keys() ?? []].some(is_css_custom_property)) {
            throw new TypeError("A Part style override cannot replace maintained custom properties.");
          }
          if (!Object.hasOwn(attrs, name) || typeof attrs[name] !== "string") {
            throw new TypeError(`hson-part override ${JSON.stringify(name)} requires an existing string-valued root attribute.`);
          }
          attrs = plan_public_attr_set(attrs, name, value);
        }
        copy.$_attrs = attrs;
      }
      if (customization.text !== undefined) {
        if (sole_immediate_string(item) === undefined) {
          throw new TypeError("hson-part text replacement requires an existing sole immediate logical string.");
        }
        // Traverse only the replacement, charging its ELEM, STR and payload through the ordinary budgets.
        content = [{ $_tag: ELEM_TAG, $_content: [{ $_tag: STR_TAG, $_content: [customization.text] }] }];
      }
    }
    chargeHeader(copy);
    // Output is append-only. Connector frames share the actual receiver; child
    // frames extend its final path, never the selected source's coordinates.
    const outputPath = [...frame.outputPath, frame.output.length];
    /* browser-maintained:start */
    reportSite(item, outputPath, environment);
    /* browser-maintained:end */
    const render = environment?.textRecipes.get(item);
    if (render !== undefined && frame.occurrence.evidence.root !== null) {
      const path = scopedPath(outputPath);
      textRecipes.push({ path, owner: scopedPath(frame.occurrence.evidence.root), render });
      if (observeText !== undefined && !frames.some(ancestor => ancestor.iterationRoot !== undefined)) {
        observeText(path, item);
      }
    }
    for (const [attribute, render] of environment?.attributeRecipes.get(item) ?? []) {
      if (customization.attrs.some(([name]) => name === attribute)) continue;
      const path = scopedPath(outputPath);
      if (frame.occurrence.evidence.root !== null) {
        textRecipes.push({path, attribute, owner: scopedPath(frame.occurrence.evidence.root), render});
      }
    }
    for (const { attribute, declaration: { args, family, bindings, steps, key, kind, listener, outcomes: authoredOutcomes } } of attached) {
      const read = (site: PartEventReference) => resolve_part_event_binding(site, item, attribute, environment).value;
      const invalid = (message: string, site: PartEventReference) => fail_part_event_reference(message, site, item, attribute);
      const bounded = (length: number) => {
        if (length > limits.maxCharacters - characters) throw new Error("Document composition character limit exceeded.");
      };
      const prepared = authored_event_args(args, read, invalid, bounded, family, bindings, steps);
      const outcomes = prepare_event_outcomes(authoredOutcomes, read, invalid, bounded);
      charge(key);
      const input = prepared.eventArgs ?? prepared.data;
      if (input !== undefined) charge(JSON.stringify(input));
      if (outcomes.length > 0) charge(JSON.stringify(encode_event_outcomes(outcomes)));
      const attachment = attribute.slice("event:".length);
      const site = environment?.eventSites?.get(item)?.get(attachment);
      if (site !== undefined) site.path = scopedPath(outputPath);
      interactions.push({ kind: kind === "informational" ? "browser" : kind, key, listener, path: scopedPath(outputPath), attachment, ...(environment?.selected === undefined ? {} : {authoredPart: environment.selected}), ...prepared, outcomes });
    }
    frame.output.push(copy);
    const localNames = frame.occurrence.localNames.get(item) ?? [];
    for (const name of [...localNames, configuration?.q]) if (name !== undefined) bind(frame.occurrence, name, "element", outputPath);
    if (style !== undefined && styledName !== undefined) style.subjects.set(styledName, validate_document_path(outputPath));
    for (const name of receiving) receive(name, frame.output, frame.output.length - 1, frame.outputPath);
    if (content.length) push({
      source: content, output: copy.$_content, outputPath, index: 0, owner: copy, occurrence: nestedOccurrence, scope: nestedScope,
      ...(item.$_tag === ELEM_TAG ? { emptyClusterParent: frame.owner } : {}),
    });
    else if (nestedScope?.size) throw new Error("Composition configuration has inaccessible QUAD targets.");
  }
  // Temporary copied identity data never crosses admission; strip using the existing facility.
  // Empty ELEM cleanup can only remove an unoccupied carrier. Every addressed
  // element therefore keeps these exact final receiving coordinates. Admission
  // validates the complete qualified graph and the registry bijection before
  // ordinary sparse reconstruction allocates any receiving identities.
  associations.sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
  const occurrenceStyles = styles.map(({ css, demanded, subjects, absent }): DocumentCompositionStyle => {
    if (subjects.size + absent.size !== demanded.size) throw new Error("Part CSS subject was lost during composition.");
    return Object.freeze({ css: omit_part_css_subjects(css, absent), subjects: Object.freeze([...subjects].map(([name, path]) => Object.freeze({ name, path }))) });
  });
  if (limits.configuration?.q !== undefined) bind(initial, limits.configuration.q,
    occurrences.some(occurrence => JSON.stringify(occurrence.root) === "[0]") ? "part" : "element", [0]);
  const sortBindings = (bindings: readonly ScopedQuadBindingRecord[]) => [...bindings].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  // Keep subject associations across scaffolding; construction paths are not
  // published until they have been resolved against the completed graph.
  const completed = receiver === "document" ? complete_document(root) : root;
  const finalizedPath = completed_document_paths(root, completed);
  const finalize = (path: readonly number[]) => completed === root ? validate_document_path(path) : scopedPath(finalizedPath(path));
  const finalBindings = (bindings: readonly ScopedQuadBindingRecord[]) =>
    sortBindings(bindings).map(binding => Object.freeze({ ...binding, path: finalize(binding.path) }));
  const realizedRoot = clone_hson_graph_without_quids(completed);
  // These are construction coordinates, not an admitted portable payload.
  // Scoped admission and its resource bounds belong to the private preparer;
  // public composition continues to use its committed receiving associations.
  const scoped: DocumentScopedQuadRecord = Object.freeze({ document: Object.freeze(finalBindings(initial.evidence.bindings)),
    occurrences: Object.freeze(occurrences.map(occurrence => Object.freeze({ ...occurrence, root: finalize(occurrence.root),
      parent: occurrence.parent === null ? null : finalize(occurrence.parent), bindings: Object.freeze(finalBindings(occurrence.bindings)) }))), subjects: Object.freeze([]) });
  const finalStyles = occurrenceStyles.map(style => Object.freeze({ ...style, subjects: Object.freeze(style.subjects.map(subject => Object.freeze({ ...subject, path: finalize(subject.path) }))) }));
  const demands = new Map<string, readonly number[]>();
  for (const path of [...scoped.document.map(binding => binding.path), ...scoped.occurrences.flatMap(occurrence =>
    [occurrence.root, ...occurrence.bindings.map(binding => binding.path)]), ...finalStyles.flatMap(style => style.subjects.map(subject => subject.path))]) {
    demands.set(JSON.stringify(path), path);
  }
  const executionOwners = new Map(executableDeclarations.map(({owner, declaration}) => [declaration, owner]));
  const relationships = new Map<RenderMaintainedText, {
    owners: NonNullable<DocumentTextRecipe["executionOwners"]>;
    sources: NonNullable<DocumentTextRecipe["eventSources"]>;
  }>();
  for (const {render} of textRecipes) {
    const declarations = new Set<PartExecutionDeclaration>();
    const events = new Set(render.eventSites);
    function collect(declaration: PartExecutionDeclaration) {
      if (declarations.has(declaration)) return;
      declarations.add(declaration);
      for (const input of declaration.reads.values()) {
        if (input.kind === "result") collect(input.result.declaration);
        else if (input.kind === "bound") track(input.operand);
        else if (input.kind === "maintained") {
          if (input.bound === undefined) for (const site of input.events?.values() ?? []) events.add(site);
          else track(input.bound);
        }
      }
    }
    function track(operand: PartOperand) {
      visit_part_operand_sources(operand, (_, site) => { if (site !== undefined) events.add(site); }, collect);
    }
    if (render.resultExpression !== undefined) track(render.resultExpression);
    if (render.partResult !== undefined) collect(render.partResult.declaration);
    for (const fragment of render.presentation ?? []) {
      if (typeof fragment === "string") continue;
      if ("result" in fragment) collect(fragment.result.declaration);
      else if ("bound" in fragment) track(fragment.bound);
    }
    const owners = [...declarations].map(declaration => {
      const coordinate = executionOwners.get(declaration);
      if (coordinate === undefined) throw new TypeError("A Part executable result has no realized owner.");
      const path = finalize(coordinate);
      demands.set(JSON.stringify(path), path);
      return {declaration, path};
    });
    const sources = [...events].map(site => {
      if (site.path === undefined) throw new TypeError("A maintained Part Event source has no realized attachment.");
      const path = finalize(site.path);
      demands.set(JSON.stringify(path), path);
      return {site, path};
    });
    relationships.set(render, {owners, sources});
  }
  const maintainedRegions = regions.filter(({ demand }) => {
    if (!demand.changedStructure) return false;
    for (let parent = demand.parent; parent !== undefined; parent = parent.parent) {
      if (parent.changedStructure) return false;
    }
    return true;
  });
  const executionText = new Map<PartExecutionDeclaration, Array<PartExecutionSite["text"][number]>>();
  const executionOrder = new Map(executableDeclarations.map(({declaration}, index) => [declaration, index]));
  for (const {path, render, attribute} of textRecipes) {
    const result = render.partResult;
    const operand = render.resultExpression;
    const owner = operand === undefined ? result?.declaration : part_operand_results(operand)
      .reduce<PartExecutionDeclaration | undefined>((latest, declaration) =>
        latest === undefined || executionOrder.get(declaration)! > executionOrder.get(latest)! ? declaration : latest, undefined);
    if (owner === undefined) continue;
    const list = executionText.get(owner) ?? [];
    if (!executionText.has(owner)) executionText.set(owner, list);
    list.push({path: finalize(path), result, operand, literals: render.resultLiterals, attribute,
      attributeScalar: render.attributeScalar, optionalAttribute: render.optionalAttribute, authoredStyle: render.authoredStyle});
  }
  const executions = executableDeclarations.map(({owner, declaration}): PartExecutionSite => ({
    owner: finalize(owner), declaration, text: executionText.get(declaration) ?? [],
  }));
  return Object.freeze({ root: realizedRoot, scoped, identityDemands: Object.freeze([...demands.values()]),
    ...(executions.length ? {executions} : {}),
    interactions: Object.freeze(interactions.map(item => Object.freeze({ ...item, path: finalize(item.path) }))),
    styles: Object.freeze(finalStyles), selections: Object.freeze(selectedParts),
    omittedSelection,
    ...(fixedIteratorChildren && {fixedIteratorChildren: true as const}),
    ...(regions.some(({demand}) => demand.changedStructure) ? {} : {
      visitorPresentation: Object.freeze(textRecipes.filter(({render, attribute}) => render.resultExpression === undefined && (attribute !== undefined || render.partResult === undefined))
        .map(({path, render, attribute}) => Object.freeze({path: finalize(path), render,
          ...(attribute === undefined ? {} : {attribute})}))),
    }),
    textRecipes: Object.freeze(textRecipes.flatMap(recipe => {
      const region = maintainedRegions.find(region => document_path_is_prefix(region.path, recipe.path));
      const {owners, sources} = relationships.get(recipe.render)!;
      if (recipe.attribute === undefined && region !== undefined && sources.length === 0 && owners.length === 0) return [];
      return [Object.freeze({ ...recipe, path: finalize(recipe.path), owner: finalize(recipe.owner),
        ...(region === undefined ? {} : { region: finalize(region.path) }),
        ...(sources.length ? {eventSources: sources} : {}),
        ...(owners.length ? {executionOwners: owners} : {}),
      })];
    })),
    regions: Object.freeze(maintainedRegions.map(({ path, render }) => {
      /* browser-maintained:start */
      const base = finalize(path);
      const optionalLeaves = textRecipes.flatMap(recipe => recipe.render.optionalLeaf && recipe.render.direct
        && recipe.owner.length === path.length && document_path_is_prefix(path, recipe.owner)
        ? [{ path: Object.freeze(finalize(recipe.path).slice(base.length)), direct: recipe.render.direct }] : []);
      if (optionalLeaves.length) return Object.freeze({ path: base, render, optionalLeaves: Object.freeze(optionalLeaves) });
      /* browser-maintained:end */
      return Object.freeze({ path: finalize(path), render });
    })),
    ...(associations.length === 0 ? {} : { quads: Object.freeze(associations.map(association => Object.freeze({ ...association, path: finalize(association.path) }))) }) });
}


function parameter_scalar(value: unknown): value is Primitive {
  return value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value);
}

function require_static_inferred_selection(attrs: Record<string, unknown>, overridden = false): void {
  if (overridden || [attrs.lib, attrs.at].some(value => typeof value === "string" && (part_coordinate_references(value)?.length ?? 0) > 0)) {
    throw new TypeError("An inferred Part send requires statically selected Part coordinates.");
  }
}

function maintained_argument(attrs: object, name: string, value: unknown): MaintainedChoice | undefined {
  return whole_maintained_choice(value, part_bare_operand(attrs, name));
}

function required_maintained_reader(read: ReadMaintainedValue | undefined): ReadMaintainedValue {
  if (read === undefined) throw new Error("Maintained Part inputs require a LiveMap authority.");
  return read;
}

function qualify_part_choice(choice: MaintainedChoice, read: ReadMaintainedValue,
  local: (source: AuthoredReference) => boolean): void {
  for (const reference of [choice, ...choice.alternatives ?? []]) {
    if (!("value" in reference) && !local(reference)) read.qualify?.(reference);
  }
}

function part_choice_operand(choice: MaintainedChoice, events?: ReadonlyMap<AuthoredReference, PartEventSite>): MaintainedPartValue {
  return Object.assign((read: ReadMaintainedValue, occurrence?: ReadPartEvent) => choose_maintained_value(choice, reference => {
    const site = events?.get(reference);
    return site === undefined ? read(reference) : occurrence?.(site, reference.path);
  }), {direct: {reference: choice}, events, bound: {kind: "choice", choice, events} as const});
}

function bound_part_value(value: OrderedProjectedValue | undefined, read?: MaintainedPartValue): PartOperand | undefined {
  return read === undefined ? value === undefined ? {kind: "absent"} : {kind: "literal", value, captured: true} : read.bound;
}

function part_projection_requires_fixed_receiver(operand: MaintainedPartValue, read: ReadMaintainedValue | undefined): boolean {
  if (operand.partResult !== undefined || operand.events?.size
    || operand.bound !== undefined && part_operand_results(operand.bound).length !== 0) return true;
  let fixed = false;
  if (operand.bound !== undefined) visit_part_operand_sources(operand.bound, (source, site) => {
    fixed ||= site !== undefined || read?.eventBacked?.(source) === true;
  });
  return fixed;
}

function asserted_part_binding(kind: Exclude<PartArgumentKind, "doc">, value: OrderedProjectedValue | undefined,
  maintained?: MaintainedPartValue /* browser-maintained:start */, origin?: AuthoredReference /* browser-maintained:end */, optional = false): PartBinding {
  const check = (candidate: OrderedProjectedValue | undefined) => {
    if (candidate === undefined && optional) return undefined;
    if (candidate === undefined || (kind === "scalar" && !parameter_scalar(candidate))
      || (is_part_scalar_qualifier(kind) && !is_part_scalar_value(kind, candidate))
      || (is_part_data_qualifier(kind) && !part_data_shape_matches(kind, candidate))) {
      throw new TypeError(`Required maintained Part value does not satisfy ${kind}.`);
    }
    return candidate;
  };
  const current = check(value);
  const provenance = maintained === undefined ? {} : {
    maintained: Object.assign((read: ReadMaintainedValue, occurrence?: ReadPartEvent) => check(maintained(read, occurrence)),
      !optional && maintained.direct !== undefined && (kind === "scalar" || is_part_scalar_qualifier(kind))
        && (maintained.direct.qualifier === undefined || maintained.direct.qualifier === kind)
        ? { direct: { /* browser-maintained:start */ ...maintained.direct, /* browser-maintained:end */
          reference: maintained.direct.reference, ...(kind === "scalar" ? {} : { qualifier: kind }) } }
        : /* browser-maintained:start */ !optional && is_part_data_qualifier(kind) && maintained.direct !== undefined
          ? { direct: maintained.direct } : /* browser-maintained:end */ {},
      maintained.events === undefined ? {} : {events: maintained.events},
      maintained.bound === undefined ? {} : {bound: kind === "scalar" ? maintained.bound : {
        kind: "qualify" as const, operand: maintained.bound, qualifier: kind, ...(optional ? {optional: true as const} : {}),
      }},
      maintained.partResult === undefined ? {} : {partResult: {...maintained.partResult,
        ...(is_part_scalar_qualifier(kind) ? {qualifier: kind} : {})}}),
  };
  if (current === undefined) return {kind, value: undefined, optionalAbsence: true, ...provenance};
  if (is_part_data_qualifier(kind)) return { kind, value: current, ...provenance, ...(optional ? {optionalAbsence: true as const} : {}) /* browser-maintained:start */, origin: optional ? undefined : origin /* browser-maintained:end */ };
  if (!parameter_scalar(current)) throw new TypeError("Part bindings require scalar Data in this position.");
  return { kind, value: current, ...provenance, ...(optional ? {optionalAbsence: true as const} : {}) };
}

/** Optionality permits absence, never an undeclared local or an invalid path. */
function resolve_part_reference(reference: PartReference, environment: PartEnvironment | undefined, allowAbsent = false): PartBinding {
  const binding = (reference.namespace === "incoming" ? environment?.bindings : environment?.locals)?.get(reference.name);
  const context = environment?.context ?? "top-level invocation (no enclosing Part)";
  if (binding === undefined) {
    if (reference.namespace === "incoming" && environment !== undefined) {
      const kind = environment.signature.parameters.get(reference.name);
      if (kind === "scalar" && reference.optional) return { kind, value: undefined };
      if (is_part_scalar_qualifier(kind) && environment.signature.requiredness.get(reference.name) === "optional") {
        return { kind, value: undefined, optionalAbsence: true };
      }
    }
    throw new TypeError(`Missing Part parameter ${JSON.stringify(reference.name)} for ${part_reference_text(reference)} in ${context}.`);
  }
  if (binding.missingInput !== undefined && !reference.optional && environment !== undefined) {
    throw part_contract_error(environment.selected, environment.signature.parameters, "missing", binding.missingInput, binding.kind);
  }
  if (reference.namespace === "incoming" && (is_part_data_qualifier(binding.kind) || binding.kind === "doc" || reference.path.length)) throw new TypeError("Structured Part inputs require declared local ^{} references.");
  if (reference.path.length && !is_part_data_qualifier(binding.kind)) throw new TypeError(`Part reference ${part_reference_text(reference)} requires a data binding in ${context}.`);
  const select = (root: OrderedProjectedValue | undefined): OrderedProjectedValue | undefined => {
    let value = root;
    for (const key of reference.path) {
      if (value === undefined) break;
      if (typeof key === "number" ? !Array.isArray(value) : !is_ordered_projected_object(value)) {
        throw new TypeError(`Invalid Part path ${part_reference_text(reference)} in ${context}.`);
      }
      value = ordered_projected_value_at(value, [key]);
    }
    if (value === undefined && !allowAbsent && !reference.optional && !(binding.optionalAbsence && root === undefined)) {
      throw new TypeError(`Missing Part path ${part_reference_text(reference)} in ${context}.`);
    }
    return value;
  };
  const value = select(binding.value);
  if (!is_part_data_qualifier(binding.kind)) return binding;
  if (reference.path.length === 0) return binding;
  // An absent optional base is qualified absence. A missing child of a
  // present base is still subject to the consuming position's contract.
  const projected = {...binding, kind: "data" as const, value, optionalAbsence:
    reference.optional || binding.optionalAbsence && (value !== undefined || binding.value === undefined) ? true as const : undefined};
  const maintained = binding.maintained;
  const bound: PartOperand | undefined = maintained?.bound === undefined ? undefined
    : {kind: "project", operand: maintained.bound, reference, optional: allowAbsent || reference.optional,
      ...(!allowAbsent && !reference.optional && binding.optionalAbsence ? {optionalBase: true as const} : {})};
  if (maintained?.partResult !== undefined && reference.path.length !== 0) {
    const partResult = {...maintained.partResult, path: [...maintained.partResult.path, ...reference.path]};
    return {...projected, maintained: Object.assign((read: ReadMaintainedValue, occurrence?: ReadPartEvent) => select(maintained(read, occurrence)), {partResult, bound})};
  }
  /* browser-maintained:start */
  if (binding.origin !== undefined && reference.path.length !== 0) {
    return { ...projected, origin: { ...binding.origin, path: [...binding.origin.path, ...reference.path] } };
  }
  if (maintained?.direct !== undefined && maintained.direct.reference.alternatives === undefined) {
    if (reference.path.length === 0) return binding;
    const first = reference.path[0];
    const direct = maintained.direct;
    const qualified = binding.kind === "data"
      || (binding.kind === "obj" ? typeof first === "string" : typeof first === "number");
    if (qualified) {
      return { ...projected, maintained: Object.assign(
        (read: ReadMaintainedValue, occurrence?: ReadPartEvent) => select(maintained(read, occurrence)),
        { events: maintained.events, bound, direct: {
          reference: { ...direct.reference, path: [...direct.reference.path, ...reference.path] },
          requires: [...(direct.requires ?? []), { reference: direct.reference, qualifier: binding.kind }],
        } },
      ) };
    }
  }
  /* browser-maintained:end */
  return { ...projected, ...(maintained === undefined ? {} : { maintained: Object.assign((read: ReadMaintainedValue, occurrence?: ReadPartEvent) =>
    select(maintained(read, occurrence)), {events: maintained.events, bound}) }) };
}

/** Only the declared kind of an entire lexical binding is evidence here. A
 * projected member's representation is not established by its parent Data. */
function inferred_lexical_part_kind(attrs: object, raw: string, value: unknown, environment: PartEnvironment | undefined): PartArgumentKind | undefined {
  const bare = part_bare_operand(attrs, raw);
  const reference = inferred_part_reference(value, bare, part_literal_sigils(attrs, raw));
  if (reference === undefined) return undefined;
  if (reference.path.length !== 0) throw new TypeError("An inferred Part send requires established kind evidence for the whole binding.");
  const binding = resolve_part_reference(reference, environment, true);
  if (binding.kind === "scalar" || !bare && binding.kind !== "str") throw new TypeError("An inferred Part send requires an explicitly established kind.");
  return binding.kind;
}

function resolve_part_event_binding(site: PartEventReference, node: HsonNode, attribute: string,
  environment: PartEnvironment | undefined, allowAbsent = false): Exclude<PartBinding, { kind: "doc" }> {
  try {
    const binding = resolve_part_reference(site.reference, part_environment_at(environment, node), allowAbsent);
    if (binding.kind === "doc") throw new TypeError("Event arguments require Data. Document bindings cannot be sent.");
    if (binding.maintained !== undefined && environment !== undefined) {
      if (binding.maintained.bound !== undefined) visit_part_operand_sources(binding.maintained.bound, (_, source) => {
        if (source !== undefined && source.owner !== environment.operandOwner) {
          throw new TypeError("An Event capture cannot read an occurrence-local operand forwarded across a Part connector.");
        }
      });
      environment.region.changedStructure = true;
    }
    return binding;
  } catch (cause) {
    return fail_part_event_reference(cause instanceof Error ? cause.message : String(cause), site, node, attribute, cause);
  }
}

/** The body pass borrows the lexical environment captured for this exact instance. */
function part_environment_at(environment: PartEnvironment | undefined, node: HsonNode): PartEnvironment | undefined {
  if (environment === undefined) return undefined;
  const locals = environment.nodeLocals?.get(node);
  return locals === undefined ? environment : { ...environment, locals };
}

/* browser-maintained:start */
function structured_input_route(reference: PartReference, environment: PartEnvironment | undefined): StructuredInputRoute {
  // Read the authored route even when the ordinary binding is absent. A
  // missing incoming operand was never supplied at this connector.
  const source = reference.namespace === "incoming" ? environment?.inputRoutes?.get(reference.name) ?? "fixed"
    : environment?.localInputRoutes?.get(reference.name) ?? "opaque";
  return typeof source === "string" || reference.path.length === 0 ? source
    : { ...source, path: [...source.path, ...reference.path] };
}
/* browser-maintained:end */

/** Prepare bounded body instances, inspect all their presence, then substitute.
 * Names follow authored nodes into instances, rather than reusing shifted paths.
 * Separately selected Parts remain the ordinary composer's responsibility. */
function substitute_part_parameters(source: DocumentCompositionSource, analysis: PartDefinitionAnalysis,
  environment: PartEnvironment, remainingCharacters: number,
  budget: Readonly<{ node: (depth: number) => void; text: (length: number) => void }>,
  validateConnector: (node: HsonNode, inspectInterface: PartConnectorInspection, local: PartEnvironment) => void,
  iteratorSite?: IteratorSite, observeIterator?: ObserveRegionIterator): HsonNode {
  const rootLocals = new Map<string, PartBinding>();
  const typedEvents = new Map<MaintainedChoice, Map<AuthoredReference, PartEventSite>>();
  function partEventInput(input: AuthoredReference): boolean {
    if (input.member !== undefined || !environment.events?.has(input.library)) return false;
    if (environment.readMaintained?.hasLibrary?.(input.library)) {
      throw new TypeError(`Ambiguous maintained source ${input.library} is both a Part Event and a Library.`);
    }
    return true;
  }
  function requireCompositionSource(choice: MaintainedChoice, position: string) {
    for (const input of [choice, ...choice.alternatives ?? []]) {
      if ("value" in input || !partEventInput(input)) continue;
      throw new TypeError(`Occurrence-local Event information in ${position} requires an executable operand or a qualified text receiver.`);
    }
  }
  for (const [name, requiredness] of analysis.requiredness) if (requiredness === "required" && !environment.bindings.has(name)) {
    throw part_contract_error(environment.selected, analysis.parameters, "missing", name, analysis.parameters.get(name)!);
  }
  for (const local of analysis.rootLocals) {
    if ("initialization" in local) {
      const { kind, initializer } = local.initialization;
      if ("literal" in initializer) {
        rootLocals.set(local.name, asserted_part_binding(kind, initializer.literal));
        /* browser-maintained:start */
        environment.localInputRoutes?.set(local.name, "fixed");
        /* browser-maintained:end */
        continue;
      }
      if ("lexicalFallback" in initializer) {
        const {reference, fallback} = initializer.lexicalFallback;
        const binding = resolve_part_reference(reference, {...environment, locals: rootLocals});
        if (binding.kind === "doc") throw new TypeError("Part fallback requires scalar Data.");
        const value = binding.value === undefined ? fallback : binding.value;
        let maintained: MaintainedPartValue | undefined;
        if (binding.maintained !== undefined) {
          const source = binding.maintained;
          const operand = bound_part_value(binding.value, source);
          if (operand === undefined) throw new TypeError("Unsupported maintained Part fallback operand.");
          if (fallback === null) throw new TypeError("Part scalar fallback requires a compatible value.");
          maintained = Object.assign((read: ReadMaintainedValue, occurrence?: ReadPartEvent) => {
            const current = source(read, occurrence);
            return current === undefined ? fallback : current;
          }, {bound: {kind: "fallback" as const, operand, value: fallback}});
        }
        rootLocals.set(local.name, asserted_part_binding(kind, value, maintained));
        /* browser-maintained:start */
        environment.localInputRoutes?.set(local.name, "opaque");
        /* browser-maintained:end */
        continue;
      }
      if ("interpolation" in initializer) {
        const selected = initializer.references.map(reference => {
          if ("namespace" in reference) {
            const binding = resolve_part_reference(reference, {...environment, locals: rootLocals});
            if (binding.kind === "doc") throw new TypeError("Part interpolation requires scalar Data.");
            return {reference, value: binding.value, read: binding.maintained};
          }
          requireCompositionSource(reference, "a Part local interpolation");
          const inputs = required_maintained_reader(environment.readMaintained);
          qualify_part_choice(reference, inputs, partEventInput);
          const read = part_choice_operand(reference);
          const value = read(inputs);
          if (value === undefined) throw new TypeError("Required maintained Part interpolation is missing.");
          return {reference, value, read};
        });
        const render = (inputs?: ReadMaintainedValue, occurrence?: ReadPartEvent) => interpolate_part_string(initializer.interpolation,
          selected.map(use => ({...use, start: use.reference.start, end: use.reference.end})), use => {
            const current = inputs === undefined || use.read === undefined ? use.value : use.read(inputs, occurrence);
            if (current === undefined && use.read === undefined) return undefined;
            if (!parameter_scalar(current)) throw new TypeError("Part interpolation requires scalar Data.");
            return current;
          }, length => { if (length > remainingCharacters) throw new Error("Document composition character limit exceeded."); });
        const value = render();
        let maintained: MaintainedPartValue | undefined;
        if (selected.some(use => use.read !== undefined)) {
          const slots = selected.map(({reference: {start, end}, value, read}) => ({start, end, operand: bound_part_value(value, read)}));
          if (slots.some(slot => slot.operand === undefined)) throw new TypeError("Unsupported maintained Part interpolation operand.");
          maintained = Object.assign(render, {bound: {kind: "interpolate" as const, text: initializer.interpolation,
            slots: slots.map(({start, end, operand}) => ({start, end, operand: operand!}))}});
        }
        rootLocals.set(local.name, asserted_part_binding(kind, value, maintained));
        /* browser-maintained:start */
        environment.localInputRoutes?.set(local.name, "opaque");
        /* browser-maintained:end */
        continue;
      }
      if ("operands" in initializer) {
        const reads = new Map<ExecutableRead, PartExecutionInput>();
        for (const read of executable_application_reads(initializer)) {
          if (read.kind === "maintained") {
            reads.set(read, {kind: "maintained", choice: lower_maintained_choice(read.reference)});
            continue;
          }
          const binding = resolve_part_reference(read.reference, {...environment, locals: rootLocals}, true);
          if (binding.kind === "doc") throw new TypeError("A Part executable input requires Data.");
          const result = binding.maintained?.partResult;
          const choice = binding.maintained?.direct?.reference ?? binding.origin;
          reads.set(read, result !== undefined && binding.maintained?.bound === undefined ? {kind: "result", result}
            : result !== undefined ? {kind: "bound", operand: binding.maintained!.bound!}
            : choice !== undefined ? {kind: "maintained", choice, events: binding.maintained?.events, bound: binding.maintained?.bound}
            : binding.maintained?.bound !== undefined ? {kind: "bound", operand: binding.maintained.bound}
            : binding.maintained !== undefined ? {kind: "opaque"} : {kind: "captured", value: binding.value});
        }
        const declaration: PartExecutionDeclaration = {part: environment.selected, local: local.name, qualifier: kind, application: initializer, reads};
        (environment.executions ??= []).push(declaration);
        const fallback = initializer.fallbackReference === undefined ? undefined : lower_maintained_choice(initializer.fallbackReference);
        if (fallback !== undefined) requireCompositionSource(fallback, "a Part executable fallback");
        const partResult = {declaration, path: []};
        const baseline: PartOperand | undefined = fallback !== undefined ? {kind: "choice", choice: fallback}
          : initializer.fallback === undefined ? undefined : {kind: "literal", value: initializer.fallback};
        const bound: PartOperand = {kind: "result", result: partResult, baseline};
        const maintained = Object.assign((read: ReadMaintainedValue) =>
          fallback === undefined ? initializer.fallback : choose_maintained_value(fallback, read), {partResult, bound});
        const value = fallback === undefined ? initializer.fallback : maintained(required_maintained_reader(environment.readMaintained));
        rootLocals.set(local.name, value === undefined ? {kind, value, optionalAbsence: true, maintained}
          : asserted_part_binding(kind, value, maintained));
        /* browser-maintained:start */
        environment.localInputRoutes?.set(local.name, "opaque");
        /* browser-maintained:end */
        continue;
      }
      /* browser-maintained:start */
      if (environment.localInputRoutes !== undefined) {
        environment.localInputRoutes.set(local.name, "namespace" in initializer ? structured_input_route(initializer, environment)
          : initializer.alternatives === undefined ? initializer : "opaque");
      }
      /* browser-maintained:end */
      if ("namespace" in initializer) {
        const binding = resolve_part_reference(initializer, { ...environment, locals: rootLocals });
        if (binding.kind === "doc") throw new TypeError("A Part Data local requires Data.");
        rootLocals.set(local.name, asserted_part_binding(kind, binding.value, binding.maintained /* browser-maintained:start */, binding.origin /* browser-maintained:end */, initializer.optional || binding.optionalAbsence === true));
      } else {
        const choices = [initializer, ...initializer.alternatives ?? []];
        const events = choices.some(choice => !("value" in choice) && partEventInput(choice))
          ? new Map<AuthoredReference, PartEventSite>() : undefined;
        if (events !== undefined) typedEvents.set(initializer, events);
        const inputs = required_maintained_reader(environment.readMaintained);
        qualify_part_choice(initializer, inputs, partEventInput);
        const read: MaintainedPartValue = Object.assign(
          (source: ReadMaintainedValue, occurrence?: ReadPartEvent) => choose_maintained_value(initializer, reference => {
            if (!partEventInput(reference)) return source(reference);
            const site = events?.get(reference);
            return site === undefined ? undefined : occurrence?.(site, reference.path);
          }), { direct: {reference: initializer}, events, bound: {kind: "choice" as const, choice: initializer, events} });
        rootLocals.set(local.name, asserted_part_binding(kind, read(inputs), read /* browser-maintained:start */, undefined /* browser-maintained:end */, initializer.alternatives === undefined));
      }
      continue;
    }
    const declaration = local.receiving;
    /* browser-maintained:start */
    environment.localInputRoutes?.set(local.name, structured_input_route(declaration.reference, environment));
    /* browser-maintained:end */
    const supplied = environment.bindings.get(declaration.reference.name);
    let binding: PartBinding;
    if (supplied === undefined) {
      // An optional receiving root carries absence through its local alias.
      // Supplied values retain ordinary strict property/path validation.
      if (declaration.reference.optional) binding = { kind: declaration.kind, value: undefined, optionalAbsence: true };
      else binding = { kind: declaration.kind, value: undefined, missingInput: declaration.reference.name };
    } else if (supplied.value === undefined && declaration.reference.optional) {
      binding = { ...supplied, optionalAbsence: true };
    } else binding = supplied;
    if (binding.kind !== declaration.kind) throw new TypeError(`Part declaration ${JSON.stringify(declaration.name)} requires a ${declaration.kind} input.`);
    rootLocals.set(declaration.name, binding);
  }
  environment.locals = rootLocals;
  const nodeLocals = new Map<HsonNode, ReadonlyMap<string, PartBinding>>();
  const names: PartLocalNames = new Map(), iterations = new Map<HsonNode, PartLocalNames>();
  environment.nodeLocals = nodeLocals; environment.names = names; environment.iterations = iterations;
  const authoredNames: PartLocalNames = new Map();
  for (const quad of source.quads ?? []) {
    const node = resolve_document_path(source.root, "document", quad.path);
    if (!is_ordinary_element_node(node)) throw new TypeError("Invalid Part landmark.");
    authoredNames.set(node, [...authoredNames.get(node) ?? [], quad.name]);
  }
  const emptyBody = (node: HsonNode, locals: ReadonlyMap<string, PartBinding>, depth: number): void => {
    budget.node(depth);
    budget.text(node.$_tag.length + JSON.stringify(node.$_attrs ?? {}).length + JSON.stringify(node.$_meta ?? {}).length);
    if (node.$_tag.toLowerCase() === "hson-part") validateConnector(node, "literal", { ...environment, locals });
    for (const child of node.$_content) {
      if (is_Node(child)) emptyBody(child, locals, depth + 1);
      else if (typeof child === "string") budget.text(child.length);
    }
  };
  const sourceRoot = source.root.$_content[0];
  const optionalRoot = is_Node(sourceRoot) && Object.hasOwn(sourceRoot.$_attrs ?? {}, PART_OPTIONAL);
  const append = (node: HsonNode, output: NodeContent, locals: ReadonlyMap<string, PartBinding>,
    localNames: PartLocalNames, depth: number, ordinal?: number /* browser-maintained:start */, repeated?: RepeatedSite /* browser-maintained:end */): void => {
    const iterator = ordinal === undefined ? analysis.iterators.get(node) : undefined;
    if (iterator !== undefined) {
      const binding = resolve_part_reference(iterator.source, { ...environment, locals });
      if (binding.maintained !== undefined) {
        if (binding.maintained.events !== undefined) throw new TypeError("Occurrence-local Event information requires a fixed maintained receiver.");
        if (binding.maintained.bound !== undefined) visit_part_operand_sources(binding.maintained.bound, (_, site) => {
          if (site !== undefined) throw new TypeError("Occurrence-local Event information requires a fixed maintained receiver.");
        });
        environment.region.changedStructure = true;
        if (optionalRoot) environment.region.rootCanDisappear = true;
      }
      if (binding.value === undefined && (iterator.source.optional || binding.optionalAbsence)) { emptyBody(node, locals, depth); return; }
      const collection = is_part_data_qualifier(binding.kind) ? binding.value : undefined;
      const array = iterator.kind === "array" && Array.isArray(collection) ? collection : undefined;
      const entries = iterator.kind === "object" && is_ordered_projected_object(collection) ? collection.entries : undefined;
      if (array === undefined && entries === undefined) throw new TypeError(`Part iteration source must resolve to ${iterator.kind} Data in ${environment.context}.`);
      const length = array?.length ?? entries!.length;
      if (iteratorSite?.site === node) observeIterator?.({ site: iteratorSite,
        keys: entries === undefined ? Array.from({ length }, (_, index) => index) : entries.map(([key]) => key) });
      if (length === 0) emptyBody(node, locals, depth);
      for (let index = 0; index < length; index++) {
        const inner = new Map(locals);
        /* browser-maintained:start */
        const member = entries === undefined ? index : entries[index]![0];
        const reference = environment.authoredSites === undefined ? undefined : part_occurrence_source(binding);
        const origin = reference === undefined ? undefined : { ...reference, path: [...reference.path, member] };
        /* browser-maintained:end */
        if (iterator.value !== undefined) inner.set(iterator.value, { kind: "data",
          value: array === undefined ? entries![index]![1] : array[index] /* browser-maintained:start */, origin /* browser-maintained:end */ });
        if (iterator.index !== undefined) inner.set(iterator.index, { kind: "scalar", value: index });
        if (iterator.key !== undefined) inner.set(iterator.key, { kind: "scalar", value: entries![index]![0] });
        append(node, output, inner, new Map(), depth, index /* browser-maintained:start */, { ordinal: index, source: origin } /* browser-maintained:end */);
      }
      return;
    }
    // Reserve before copying the next header or allocating its descendants.
    budget.node(depth);
    const header: HsonNode = { $_tag: node.$_tag, $_content: [] };
    if (node.$_attrs !== undefined) header.$_attrs = Object.fromEntries(Object.entries(node.$_attrs).filter(([name]) => !is_part_iterator_attribute(name)));
    if (node.$_meta !== undefined) header.$_meta = node.$_meta;
    budget.text(JSON.stringify(header).length);
    const copy = clone_hson_graph_without_quids(header);
    if (node.$_attrs !== undefined && copy.$_attrs !== undefined) {
      copy_event_attachments(node.$_attrs, copy.$_attrs);
      copy_part_literal_sigils(node.$_attrs, copy.$_attrs);
    }
    copy_part_literal_sigils(node, copy);
    output.push(copy); nodeLocals.set(copy, locals);
    const declared = authoredNames.get(node);
    if (declared !== undefined) localNames.set(copy, declared);
    if (ordinal !== undefined) iterations.set(copy, localNames);
    /* browser-maintained:start */
    environment.authoredSites?.set(copy, { authored: node, ordinal, repeated });
    /* browser-maintained:end */
    for (const child of node.$_content) {
      if (is_Node(child)) append(child, copy.$_content, locals, localNames, depth + 1);
      else { if (typeof child === "string") budget.text(child.length); copy.$_content.push(child); }
    }
    const cluster = copy.$_content[0];
    if (is_ordinary_element_node(copy) && copy.$_content.length === 1 && is_Node(cluster)
      && cluster.$_tag === ELEM_TAG && cluster.$_content.length === 0) copy.$_content = [];
  };
  const prepared: NodeContent = [];
  append(source.root, prepared, rootLocals, names, 0);
  const copy = prepared[0];
  if (!is_Node(copy)) throw new Error("Part preparation lost its root.");
  const optional = new Set<HsonNode>(), absent = new Set<HsonNode>(), present = new Set<HsonNode>();
  /* browser-maintained:start */
  const optionalLeafHeaders = new Set<HsonNode>();
  /* browser-maintained:end */
  const parents = new Map<HsonNode, HsonNode>();
  const connectors: HsonNode[] = [];
  const structures = new Map<HsonNode, Extract<PartBinding, { kind: "doc" }>>();
  const bounded = (length: number): void => {
    if (length > remainingCharacters) throw new Error("Document composition character limit exceeded.");
  };
  const matches = (value: string, node: HsonNode, attribute?: string) => {
    bounded(value.length);
    const literal = node.$_tag === STR_TAG ? part_literal_sigils(node, "")
      : attribute === undefined ? undefined : part_css_associations(node)?.get(attribute)?.literalSigils ?? part_literal_sigils(node.$_attrs, attribute);
    if (node.$_tag.toLowerCase() === "hson-part" && (attribute === "at" || attribute === "lib")) {
      const references = part_coordinate_references(value);
      if (references === undefined) throw new TypeError("Invalid Part coordinate reference.");
      return references;
    }
    const bare = attribute !== undefined && (part_css_associations(node)?.get(attribute)?.bare ?? part_bare_operand(node.$_attrs, attribute));
    const whole = bare ? whole_part_reference(value) : undefined;
    if (whole !== undefined) return [whole];
    return part_scoped_text_references(value, literal);
  };
  const observeOptional = (node: HsonNode): void => {
    for (let current: HsonNode | undefined = node; current !== undefined; current = parents.get(current)) {
      if (!optional.has(current)) continue;
      environment.region.changedStructure = true;
      if (current === copy.$_content[0]) environment.region.rootCanDisappear = true;
    }
  };
  const observe = (reference: PartReference, node: HsonNode): void => {
    const binding = resolve_part_reference(reference, part_environment_at(environment, node), true);
    if (binding.maintained !== undefined) observeOptional(node);
    if (binding.value !== undefined) present.add(node);
  };
  const observeMaintained = (reference: MaintainedChoice, node: HsonNode): void => {
    observeOptional(node);
    const read = required_maintained_reader(environment.readMaintained);
    if (choose_maintained_value(reference, operand => operand.member === undefined && environment.events?.has(operand.library)
      ? undefined : read(operand)) !== undefined) present.add(node);
  };
  transform_part_parameter_strings(copy, (value, node, _owner, attribute) => {
    const authored = attribute === undefined || node.$_tag.toLowerCase() !== "hson-part" ? undefined
      : maintained_argument(node.$_attrs ?? {}, attribute, value);
    if (authored !== undefined) {
      observeMaintained(authored, node);
      return value;
    }
    for (const reference of matches(value, node, attribute)) {
      if ("namespace" in reference) observe(reference, node);
      else observeMaintained(reference, node);
    }
    return value;
  }, observe, undefined, {
    dataConstruction(slot, node) { observe(slot.reference, node); },
    scalarArgument(value, node, kind, attribute) {
      const authored = maintained_argument(node.$_attrs ?? {}, attribute, value);
      if (authored !== undefined) { observeMaintained(authored, node); return; }
      const operand = part_scalar_argument_operand(kind, value, part_literal_sigils(node.$_attrs, attribute), !part_bare_operand(node.$_attrs, attribute));
      if (operand.kind === "reference") observe(operand.reference, node);
      else if (operand.kind === "interpolation") for (const reference of operand.references) {
        if ("namespace" in reference) observe(reference, node);
        else observeMaintained(reference, node);
      }
    },
    inferredArgument(value, node, attribute) {
      const choice = maintained_argument(node.$_attrs ?? {}, attribute, value);
      if (choice !== undefined) { observeMaintained(choice, node); return; }
      const reference = inferred_part_reference(value, part_bare_operand(node.$_attrs, attribute), part_literal_sigils(node.$_attrs, attribute));
      if (reference !== undefined) observe(reference, node);
    },
    event(node, attribute) {
      const event = part_event_attachment(node, attribute, source.events);
      const attachment = attribute.slice("event:".length);
      if (event.args.length > 0) {
        const sites = environment.eventSites ??= new WeakMap();
        let atNode = sites.get(node);
        if (atNode === undefined) sites.set(node, atNode = new Map());
        const site = { attachment, owner: environment.operandOwner, authoredPart: environment.selected, fields: event.args };
        atNode.set(attachment, site);
        const receivers = environment.eventReceivers ??= new Map();
        const list = receivers.get(attachment) ?? [];
        if (list.length === 0) receivers.set(attachment, list);
        list.push({ node, site });
      }
      const observeArgument = (argument: typeof event.args[number], outcome = false): void => {
        if (argument.operand.kind === "native") return;
        for (const site of event_argument_references(argument)) {
          if (outcome && event_outcome_root(site.reference) !== undefined) continue;
          const binding = resolve_part_event_binding(site, node, attribute, environment, true);
          if (binding.maintained !== undefined) observeOptional(node);
          if (binding.value !== undefined) present.add(node);
        }
      };
      for (const argument of event.bindings) observeArgument(argument);
      for (const argument of event.args) observeArgument(argument);
      for (const outcome of event.outcomes) for (const argument of outcome.args) observeArgument(argument, true);
    },
    enter(node, parent) {
      if (parent !== undefined) parents.set(node, parent);
      if (Object.hasOwn(node.$_attrs ?? {}, PART_OPTIONAL)) {
        optional.add(node);
        /* browser-maintained:start */
        if (is_ordinary_element_node(node) && node.$_tag !== "hson-part" && sole_immediate_string(node) !== undefined
          && part_css_associations(node) === undefined
          && Object.entries(node.$_attrs ?? {}).every(([name, value]) => {
            if (typeof value === "string" && matches(value, node, name).length !== 0) return false;
            if (event_attachment_position(node, name) === undefined) return true;
            const event = part_event_attachment(node, name, source.events);
            return event.args.length === 0 && event.bindings.length === 0 && event.outcomes.length === 0;
          })) optionalLeafHeaders.add(node);
        /* browser-maintained:end */
      }
      if (node.$_tag.toLowerCase() === "hson-part") { connectors.push(node); validateConnector(node, false, part_environment_at(environment, node)!); }
    },
    structure(reference, node) {
      const binding = resolve_part_reference(reference, part_environment_at(environment, node));
      if (binding.kind !== "doc") throw new TypeError("Structural Part requires a declared Document binding.");
      if (binding.value === undefined) { absent.add(node); return; }
      structures.set(node, binding);
      present.add(node);
    },
    leave(node, parent) {
      if (optional.has(node) && !present.has(node)) absent.add(node);
      if (parent !== undefined && present.has(node)) present.add(parent);
    },
  });
  const omitted = (node: HsonNode): boolean => {
    let current: HsonNode | undefined = node;
    while (current !== undefined) {
      if (absent.has(current)) return true;
      current = parents.get(current);
    }
    return false;
  };
  environment.omitted = omitted;
  environment.optionalConnectors = optional;
  environment.structures = structures;
  // The normal composer checks included connectors against the selected Part.
  // Hidden or optional inputs must also prove their names before being discarded.
  environment.authoredArguments = new Map(connectors
    .map(connector => [connector, Object.keys(connector.$_attrs ?? {}).filter(is_part_argument_attribute)]));
  for (const connector of connectors) if (omitted(connector)) validateConnector(connector, true, part_environment_at(environment, connector)!);
  // Usage is authored, including absent optional branches; it is not a persistent dependency.
  const rootElement = copy.$_content[0];
  const rootAbsent = is_Node(rootElement) && omitted(rootElement);
  for (const name of environment.bindings.keys()) if (!analysis.parameters.has(name)) {
    throw part_contract_error(environment.selected, analysis.parameters, "unexpected", name, environment.bindings.get(name)!.kind);
  }
  if (rootAbsent) return copy;
  for (const local of analysis.receiving) {
    const binding = rootLocals.get(local.name)!;
    if (binding.value === undefined && !binding.optionalAbsence) {
      throw part_contract_error(environment.selected, analysis.parameters, "missing", local.receiving.reference.name, local.kind);
    }
  }
  const occurrenceSource = (reference: AuthoredReference, owner: HsonNode): PartEventSite | undefined => {
    if (reference.member !== undefined) return undefined;
    const providers = environment.eventReceivers?.get(reference.library);
    if (providers === undefined) {
      if (environment.events?.has(reference.library)) {
        throw new TypeError(`Part Event ${reference.library} has no attached outgoing information.`);
      }
      return;
    }
    const ancestors = new Set<HsonNode>();
    for (let current: HsonNode | undefined = owner; current !== undefined; current = parents.get(current)) ancestors.add(current);
    const scoped = (node: HsonNode): HsonNode | undefined => {
      for (let current: HsonNode | undefined = node; current !== undefined; current = parents.get(current)) {
        if (environment.iterations?.has(current)) return current;
      }
    };
    const direct = providers.find(provider => provider.node === owner);
    const compatible = providers.filter(provider => !absent.has(provider.node));
    const enclosing = compatible.filter(provider => ancestors.has(provider.node));
    const local = enclosing.length > 0 ? enclosing : compatible.filter(provider => scoped(provider.node) === scoped(owner));
    const site = direct?.site ?? (local.length === 1 ? local[0]!.site : undefined);
    if (site === undefined) throw new TypeError(`Maintained Part Event ${reference.library} has no unambiguous attachment in this occurrence.`);
    const issue = event_packet_path_issue(reference.library, site.fields, reference.path, true);
    if (issue !== undefined) throw new TypeError(issue);
    if (environment.readMaintained?.hasLibrary?.(reference.library)) {
      throw new TypeError(`Ambiguous maintained source ${reference.library} is both a Part Event and a Library.`);
    }
    return site;
  };
  function eventSources(reference: MaintainedChoice, owner: HsonNode) {
    return new Map([reference, ...(reference.alternatives ?? []).filter(
      (choice): choice is AuthoredReference => !("value" in choice))].flatMap(candidate => {
        const target = occurrenceSource(candidate, owner);
        return target === undefined ? [] : [[candidate, target] as const];
      }));
  }
  environment.bindChoice = (choice, owner) => {
    const sites = eventSources(choice, owner);
    return part_choice_operand(choice, sites.size ? sites : undefined);
  };
  const root = copy.$_content[0];
  if (is_Node(root) && !omitted(root)) {
    for (const [choice, sites] of typedEvents) {
      for (const [reference, site] of eventSources(choice, root)) sites.set(reference, site);
    }
    for (const {reads} of environment.executions ?? []) for (const [read, binding] of reads) {
      if (binding.kind !== "maintained" || binding.bound !== undefined) continue;
      const events = binding.events ?? eventSources(binding.choice, root);
      qualify_part_choice(binding.choice, required_maintained_reader(environment.readMaintained), source => events.has(source));
      if (events.size) reads.set(read, { ...binding, events });
    }
  }
  transform_part_parameter_strings(copy, (value, node, owner, attribute) => {
    const nativeAttribute = attribute !== undefined && node.$_tag.toLowerCase() !== "hson-part";
    if (!nativeAttribute && attribute !== undefined && maintained_argument(node.$_attrs ?? {}, attribute, value) !== undefined) return value;
    const found = matches(value, node, attribute);
    if (found.length === 0) return value;
    if (!nativeAttribute && (attribute === "at" || attribute === "lib")) environment.dynamicSelection = true;
    const whole = found.length === 1 && found[0]!.start === 0 && found[0]!.end === value.length;
    const used = new Set<PartEventSite>();
    const selected = found.map(reference => {
      const {start, end} = reference;
      if ("namespace" in reference) {
        const binding = resolve_part_reference(reference, part_environment_at(environment, node), whole && optional.has(owner));
        if (binding.maintained?.bound !== undefined) {
          visit_part_operand_sources(binding.maintained.bound, (_, site) => { if (site !== undefined) used.add(site); });
        } else for (const site of binding.maintained?.events?.values() ?? []) used.add(site);
        return { start, end, reference, value: binding.value, read: binding.maintained,
          text: is_part_data_qualifier(binding.kind) || (reference.namespace === "local" || is_part_scalar_qualifier(binding.kind))
            && node.$_tag.toLowerCase() !== "hson-part" };
      }
      const sites = eventSources(reference, owner);
      for (const site of sites.values()) used.add(site);
      if (sites.size > 0 && ((!nativeAttribute && node.$_tag !== STR_TAG) || optional.has(owner))) {
        throw new TypeError("Occurrence-local Event information requires a fixed maintained scalar receiver.");
      }
      const inputs = required_maintained_reader(environment.readMaintained);
      qualify_part_choice(reference, inputs, candidate => sites.has(candidate));
      const operand = part_choice_operand(reference, sites);
      const read: MaintainedPartValue = Object.assign((source: ReadMaintainedValue, occurrence?: ReadPartEvent) => {
        const value = operand(source, occurrence);
        if (value === undefined && !(whole && optional.has(owner))) {
          throw new TypeError(`Required maintained Part path is missing in ${environment.context}.`);
        }
        return value;
      }, operand);
      return { start, end, reference, value: read(inputs), read, text: true };
    });
    const scalar = (candidate: OrderedProjectedValue | undefined): Primitive => {
      if (!parameter_scalar(candidate)) throw new TypeError(`Part interpolation requires a primitive value in ${environment.context}.`);
      return candidate;
    };
    if (!nativeAttribute && (attribute === "at" || attribute === "lib")) {
      let eventBacked = used.size !== 0;
      for (const {read} of selected) {
        if (eventBacked || read?.bound === undefined) continue;
        visit_part_operand_sources(read.bound, source => { eventBacked ||= environment.readMaintained?.eventBacked?.(source) === true; });
      }
      if (eventBacked) throw new TypeError("Maintained Event information requires a fixed Part connector selection.");
    }
    if (used.size && !nativeAttribute && selected.some(use => use.value === undefined)) {
      throw new TypeError("Occurrence-local presentation requires a present fixed text slot at establishment.");
    }
    if (used.size && optional.has(owner)) throw new TypeError("Occurrence-local Event information requires a fixed maintained scalar receiver.");
    const property = nativeAttribute ? part_css_associations(node)?.get(attribute) : undefined;
    const authoredStyle = property !== undefined && node.$_attrs?.style !== undefined;
    const attributeScalar = nativeAttribute && whole && (property?.bare ?? part_bare_operand(node.$_attrs, attribute));
    const sample = (use: typeof selected[number], source?: ReadMaintainedValue, occurrence?: ReadPartEvent) =>
      source === undefined || use.read === undefined ? use.value : use.read(source, occurrence);
    const render = (source?: ReadMaintainedValue, occurrence?: ReadPartEvent): string | undefined => {
      if (attributeScalar) {
        const value = sample(selected[0]!, source, occurrence);
        const replacement = maintained_attribute_text(attribute, value === undefined ? undefined : scalar(value));
        if (replacement !== undefined) bounded(replacement.length);
        return replacement;
      }
      return interpolate_part_string(value, selected, use => {
        const current = sample(use, source, occurrence);
        return current === undefined ? undefined : scalar(current);
      }, bounded);
    };
    if (selected.some(use => use.read !== undefined) && selected.every(use => use.read !== undefined || use.value !== undefined)) {
      const fragments: MaintainedTextFragment[] = [];
      if (selected.every(use => use.read === undefined || use.read.direct !== undefined)) {
        let at = 0, offset = 0;
        const lexicalText: LexicalTextSlot[] = [];
        for (const use of selected) {
          const literal = value.slice(at, use.reference.start);
          const direct = use.read?.direct;
          const fragment = direct === undefined ? part_scalar_text(scalar(use.value))
            : {...direct, binding: use.read?.bound};
          if (used.size !== 0 && use.value !== undefined) {
            const start = offset + literal.length;
            offset = start + (typeof fragment === "string" ? fragment : part_scalar_text(scalar(use.value))).length;
            if (use.read === undefined && "namespace" in use.reference) {
              lexicalText.push({fragment: fragments.length + 1, reference: use.reference.reference, span: [start, offset]});
            }
          }
          fragments.push(literal, fragment);
          at = use.reference.end;
        }
        fragments.push(value.slice(at));
        Object.assign(render, {fragments: Object.freeze(fragments),
          ...(lexicalText.length ? {lexicalText: Object.freeze(lexicalText)} : {})});
      }
      const presentation: PresentationFragment[] = [];
      const sameNameSources = new Set([...used].map(site => site.attachment)).size !== used.size;
      const boundPresentation = selected.some(use => use.read?.bound !== undefined
        && (use.read.direct === undefined || use.read.direct.requires !== undefined && used.size > 0 || sameNameSources));
      if ((boundPresentation || selected.some(use => use.read?.partResult !== undefined))
        && selected.every(use => use.read === undefined || use.read.bound !== undefined || use.read.direct !== undefined || use.read.partResult !== undefined)) {
        const hasBaseline = selected.every(use => use.value !== undefined);
        let at = 0, offset = 0;
        for (const use of selected) {
          const literal = attributeScalar ? "" : value.slice(at, use.start);
          if (!attributeScalar) presentation.push(literal);
          offset += literal.length;
          const fallback = use.value === undefined ? undefined : scalar(use.value);
          const material = attributeScalar ? maintained_attribute_text(attribute, fallback)
            : fallback === undefined ? undefined : part_scalar_text(fallback);
          const end = offset + (material?.length ?? 0);
          presentation.push(use.read?.partResult !== undefined ? {
            result: use.read.partResult, fallback: hasBaseline && material !== undefined ? [offset, end] : fallback,
            optional: "namespace" in use.reference && use.reference.optional,
          } : use.read?.bound !== undefined && boundPresentation ? {bound: use.read.bound}
            : use.read?.direct === undefined ? part_scalar_text(scalar(fallback))
            : {...use.read.direct, binding: use.read.bound});
          offset = end;
          at = use.end;
        }
        if (!attributeScalar) presentation.push(value.slice(at));
      }
      if (nativeAttribute || node.$_tag === STR_TAG) {
        if (used.size > 0 && !presentation.length && !fragments.length) {
          throw new TypeError("Occurrence-local Event presentation lacks a qualified maintained operand.");
        }
        Object.assign(render, used.size ? {eventSites: [...used]} : {}, presentation.length ? {presentation} : {});
      }
      const operands = nativeAttribute || node.$_tag === STR_TAG
        ? selected.map(({start, end, value, read}) => ({start, end, operand: bound_part_value(value, read)})) : [];
      const resultExpression: PartOperand | undefined = operands.some(({operand}) => operand !== undefined && part_operand_results(operand).length > 0)
        && operands.every(({operand}) => operand !== undefined)
        ? attributeScalar ? operands[0]!.operand
          : {kind: "interpolate", text: value, slots: operands.map(({start, end, operand}) => ({start, end, operand: operand!}))}
        : undefined;
      if (node.$_tag === STR_TAG && selected.every(use => use.value !== undefined)) {
        const direct = whole ? selected[0]!.read?.direct : undefined;
        /* browser-maintained:start */
        // A single authored text operand can control an optional ordinary leaf.
        // Additional presence conditions belong to the full region recipe.
        let withinOptional = false;
        for (let parent = parents.get(owner); parent !== undefined; parent = parents.get(parent)) {
          if (optional.has(parent)) { withinOptional = true; break; }
        }
        const optionalLeaf = direct !== undefined && optionalLeafHeaders.has(owner) && !withinOptional;
        if (optionalLeaf) Object.assign(render, { optionalLeaf: true as const });
        /* browser-maintained:end */
        const result = selected[0]!.read?.partResult;
        const partResult = result !== undefined && result.path.length === 0 && result.qualifier === undefined && selected.every(use => use.read?.partResult?.declaration === result.declaration
          && use.read.partResult.path.length === result.path.length && use.read.partResult.path.every((part, index) => result.path[index] === part))
          ? result : undefined;
        let resultLiterals: readonly string[] | undefined;
        if (partResult !== undefined && !whole) {
          let end = 0;
          const literals = selected.map(use => {
            const literal = value.slice(end, use.reference.start);
            end = use.reference.end;
            return literal;
          });
          literals.push(value.slice(end));
          resultLiterals = Object.freeze(literals);
        }
        environment.textRecipes.set(node, Object.assign(render, resultExpression === undefined || partResult !== undefined ? {} : {resultExpression}, used.size === 0 ? {} : {eventSites: [...used]}, direct === undefined ? {} : {direct},
          partResult === undefined ? {} : {partResult}, resultLiterals === undefined ? {} : {resultLiterals}));
      }
      else if (nativeAttribute) {
        const attributes = environment.attributeRecipes.get(node) ?? new Map<string, RenderMaintainedText>();
        const optionalAttribute = selected.some(({reference}) => "namespace" in reference && reference.optional);
        attributes.set(attribute, Object.assign(render, {
          ...(resultExpression === undefined ? {} : {resultExpression}),
          ...(attributeScalar ? {attributeScalar: true as const, fragments: fragments.length ? [fragments[1]!] : undefined} : {}),
          ...(optionalAttribute ? {optionalAttribute: true as const} : {}),
          ...(authoredStyle ? {authoredStyle: true as const} : {}),
        }));
        environment.attributeRecipes.set(node, attributes);
      } else if (attribute === "at" || attribute === "lib") {
        environment.region.changedStructure = true;
      }
      if (attribute !== undefined && node.$_tag.toLowerCase() === "hson-part") {
        const reads = environment.argumentReads.get(node) ?? new Map<string, MaintainedPartValue>();
        const single = whole && !selected[0]!.text ? selected[0]!.read : undefined;
        if (single !== undefined) reads.set(attribute, single);
        else {
          const slots = selected.map(({start, end, value, read}) => ({start, end, operand: bound_part_value(value, read)}));
          if (slots.every(slot => slot.operand !== undefined)) {
            reads.set(attribute, Object.assign(render, {bound: {kind: "interpolate" as const, text: value,
              slots: slots.map(({start, end, operand}) => ({start, end, operand: operand!}))}}));
          } else if (used.size) throw new TypeError("Occurrence-local Event information requires a qualified connector operand.");
          else reads.set(attribute, render);
        }
        environment.argumentReads.set(node, reads);
      }
    }
    if (!nativeAttribute && selected.some(use => use.value === undefined)) {
      if (node.$_tag === STR_TAG) absent.add(node);
      return undefined;
    }
    if (whole && !selected[0]!.text && node.$_tag !== STR_TAG && selected[0]!.value !== undefined
      && property === undefined && (!nativeAttribute || selected[0]!.read === undefined)) return scalar(selected[0]!.value);
    const text = render();
    if (text !== undefined) budget.text(text.length);
    return text;
  }, undefined, undefined, { enter: node => !omitted(node), renderCustomProperty: with_inline_custom_property });
  return copy;
}

/** Lower zero-or-one Part content through existing graph operations. Undefined is
 * an insertion no-op; its caller still validates the original target and index. */
export function lower_part_content_operation(operation: LiveMapGraphOp, root: HsonNode, receivingRoot: HsonNode): LiveMapGraphOp | undefined {
  if (operation.op !== "insert-content" && operation.op !== "replace-content") throw new Error("Unsupported Part content operation.");
  if (root.$_content.length === 0) {
    if (operation.op === "insert-content") return undefined;
    const endpoint = resolve_document_path(receivingRoot, "document", operation.target.path);
    if (!is_Node(endpoint)) throw new Error("Part replacement requires a content target.");
    const removal = lower_internal_document_content_remove({ kind: "content",
      scope: endpoint.$_tag === ELEM_TAG ? "element" : "document", length: endpoint.$_content.length,
      physical: { kind: "direct", path: operation.target.path } }, operation.index);
    if (removal.kind !== "content-remove") throw new Error("Part omission requires a removable content slot.");
    return { domain: "graph", op: "remove-content", target: { kind: "path", path: validate_document_path(removal.target.path) }, index: removal.index };
  }
  const output = root.$_content[0];
  if (!is_Node(output) || root.$_content.length !== 1) throw new Error("Part content must realize zero or one content slot.");
  return operation.op === "insert-content" ? { ...operation, content: output } : { ...operation, replacement: output };
}

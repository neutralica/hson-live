import { event_attachment_position } from "../../core/authored-event-names.js";
import type { PartEvents } from "../../internal/part-events.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { informational_document_event } from "../../internal/document-occurrences.js";
import { remember_restored_document_roles } from "./livemap.document.role-custody.js";
import { remember_part_execution_sites } from "./livemap.part-execution.js";
import { eventFingerprint, fromEventCarrier } from "./closed/events-core.js";
import { remember_authored_document_events, remember_restored_event_origins } from "../../internal/authored-event-occurrence.js";
import { lower_authored_data_fallback } from "./livemap.data.authoring.js";
import { canonical_hson_graph_equal } from "../../core/canonical-hson-equal.js";
import { register_executable_receiving } from "./livemap.executable-receiving.js";
import { register_executable_query_control } from "./livemap.executable-queries.js";
import { iterator_event_documents } from "./livemap.iterator-review.js";
import { install_facade_retirement, observe_library_retirement_internal } from "./livemap.library-retirement.js";
export { observe_library_retirement_internal } from "./livemap.library-retirement.js";
import { qualify_document_material } from "./livemap.document-material.js";
import { realize_maintained_definitions, type AuthoredDataField } from "./livemap.data.maintained.js";
import { qualify_data_material } from "./livemap.data-installation.js";
import { register_document_location_refinements, type DocumentLocationRefinement } from "./livemap.document-refinement.js";
import { canonical_flat_correspondence } from "./livemap.document.flat-effects.js";
import { document_scoped_quad_selection_is_live, resolve_document_scoped_quad, type DocumentScopedQuadSelection, type DocumentQuadOccurrenceLifetime, type DocumentQuadOccurrenceScope } from "./livemap.document.scoped-quad.js";
import type { NormalizedCssMap } from "../../core/css-map.js";
import type { DocumentAuthoring } from "./livemap.document.authoring.js";
import { read_live_map_authoring, type LiveMapAuthoring } from "./livemap.authoring-capability.js";
import { has_part_connector } from "./livemap.document.construction-markers.js";
import { restore_maintained_recipes, restored_part_event_qualifier } from "./livemap.document.maintained.js";
import { assert_hson_identifier_name } from "../../core/hson-name.js";
import { css_subject } from "../../internal/css/relative-selector.js";
import { assert_part_public_path } from "../../core/part-css-access.js";
import { normalize_part_css_authoring, part_object_boundary } from "../../core/part-css-authoring.js";
import { document_markup, document_hson } from "../../internal/document-representation.js";
import { required_reads } from "../../internal/required-reads.js";
import { make_parts_facade } from "../../internal/parts-facade.js";
import { attach_part_write, write_part_invocation } from "../../internal/part-write.js";
import { read_part_events } from "../../internal/part-events.js";
import { opaque_document_stylesheet } from "../../internal/css/opaque-stylesheet.js";
import { make_family_selectors, type FamilySelection } from "../../internal/library-selectors.js";
import {
  data_location_assertion, matches_data_location, register_data_location_refinements, require_data_location,
  type DataLocationRefinement,
} from "./livemap.data-refinement.js";
import { collection_commands, normalize_part_collection_command } from "./livemap.collection-command.js";
import { interaction_schema_internal, project_interaction_state_internal, validate_interaction_state_internal } from "../interactions/interactions.projection.js";
import { composed_interaction_value, descriptor_to_value, interaction_addition, renew_restored_part_events } from "../interactions/interactions.descriptor.js";
import type { InteractionDescriptor } from "../../types/interaction.descriptor.types.js";
import { interaction_descriptors_from_root, merge_interaction_descriptors } from "../../internal/interaction-partitions.js";
import { validate_interaction_subjects } from "../../internal/interaction-path-maintenance.js";
import { capture_document_click, capture_document_event, synchronous_document_listener, type WritableDocumentLocation } from "../interactions/interactions.authoring.js";
import { document_callback_listener } from "./livemap.document.native-listener.js";
import { render_portable_document_stylesheet_carriers, decode_portable_document_stylesheet } from "../../internal/css/portable-document-stylesheet.js";
import type { LiveMapCutOptions, LiveMapCut, LiveMapHtmlCut } from "../../types/livemap.types.js";
import type { DataValueRead } from "../../core/data-value.types.js";
import { is_client_projection_installation, type ClientProjectionInstallation, type PortableAggregateSnapshot } from "./livemap.hosted.internal.types.js";
import { clone_node } from "../../core/clone-node.js";
import { own_commit_description } from "./livemap.commit-description.js";
import { apply_portable_document_css_op, canonical_portable_document_css_op } from "../../internal/css/portable-document-operations.js";
import { portable_document_stylesheet_equal } from "../../internal/css/portable-document-stylesheet.js";
import { register_echo_map_capability_internal } from "../../internal/echo-map-capability.js";
import { mark_browser_html_producer } from "../../internal/browser-html-producer.js";
import { register_delivery_document } from "../../internal/delivery-document.js";
import { commit_interaction_edit_internal, INTERACTION_RESERVED_LIBRARY_KEY, INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../../internal/interaction-storage.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import { is_persisted_quid } from "../../core/persisted-quid.js";
import type { HsonNode, JsonValue, Primitive } from "../../core/types.js";
import type {
  LiveMapDataLibrary,
  LiveMapDocumentLibrary,
  LiveMapDocumentBindingSource,
  LiveMap,
  LiveMapSnapshot,
  LiveMapInput,
  LiveMapDefinitions,
  LiveMapKnownDefinitions,
  LiveMapDocumentLibraryInput,
  LiveMapLibraryOperation,
  LiveMapLibraryAddOperation,
  LiveMapLibrarySchemaUseOperation,
  LiveMapLibraryPathHandle,
  LiveMapDataOp,
  LiveMapDisposer,
  LiveMapLibraryFeedEvent,
  LiveMapCommitObservation,
  LiveMapDocumentApi,
  LiveMapDocumentAttributeValue,
  LiveMapDocumentAttrs,
  LiveMapDocumentRequestTarget,
  LiveMapDocumentCommitTarget,
  LiveMapDocumentContent,
  LiveMapGraphCommit,
  LiveMapGraphOp,
  LiveMapCommit,
  LiveMapStagedWriter,
  LiveMapSetValue,
  LiveMapWriteValue,
  LivePath,
} from "../../types/livemap.types.js";
import { nominal_hson_schema, ANY_DATA, ANY_DOCUMENT, hson_schema_digest, hson_schema_source_digest, HsonSchema as HsonSchemaHandle } from "../schema/hson-schema.js";
import { optional_ordered_projected_value_equal, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import { admit_projected_value } from "../../core/projected-value-admission.js";
import { admit_data_input, hson_data_value, hson_data_from_value, type HsonDataInput } from "../data/hson-data.js";
import { admit_canonical_hson_data_value, hson_data_text_from_value } from "../data/hson-data-hson.js";
import { projected_value_from_hson_node, projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import { admit_portable_hson_node } from "../transform/utils/hson-utils/quid-ingress.js";
import { clone_live_path } from "./livemap.path.js";
import { must_ordered_projected_value, must_live_path } from "./livemap.guard.js";
import {
  internal_livemap_aggregate_authority,
  register_internal_authority_position_observer,
  register_internal_livemap_aggregate_owner,
} from "./livemap.internal.js";
import type { LiveMapAggregateCommit, LiveMapLibraryIdentity } from "./livemap.library.js";
import { install_livemap_registry, type InitialSystemState } from "./livemap.core.js";
import { classify_live_root_mode, is_data_livemap_mode, normalize_document_root } from "./livemap.document.js";
import { captured_document_presentation, realize_document, realize_captured_document } from "../../internal/document-cut.js";
import { make_livemap_document_css } from "./livemap.css.js";
import { document_css_subject_identities } from "../../internal/css/css-identity-translation.js";
import { make_livemap_document_mutation_api } from "./livemap.document.mutation.js";
import { make_livemap_document_attrs_read_api, make_livemap_document_flags_read_api } from "./livemap.document.attrs.js";
import { make_livemap_document_location_factory, make_livemap_document_quad_location, read_livemap_document_logical_location } from "./livemap.document.location.js";
import { internal_document_subject_logical_path } from "./livemap.document.logical.js";
import { make_livemap_document_proxy } from "./livemap.proxy.js";
import { clone_hson_graph_without_quids } from "../../core/hson-node-quid.js";
import { resolve_document_path } from "./livemap.document.path.js";
import {
  make_livemap_document_identity_api,
  make_livemap_document_identity_handle,
  register_livemap_document_identity_api,
} from "./livemap.document.identity-handle.js";
import { clone_livemap_document_exact_view, register_livemap_document_identity_overlay } from "./livemap.document.identity.js";
import { register_livemap_document_identity_authority } from "./livemap.document.registration.js";
import { register_livemap_identity_epoch_owner } from "./livemap.identity-epoch.js";
import { make_livemap_projected_identity_api, register_livemap_projected_identity_api } from "./livemap.projected.identity-handle.js";
import {
  assert_libraries_snapshot_bound,
  assert_portable_aggregate_snapshot_shape,
  own_libraries_snapshot,
  migrate_detached_interaction_schema,
  qualify_snapshot_schema,
  own_locus_cut_snapshot_internal,
  own_portable_aggregate_snapshot,
  make_hosted_registry,
  registry_from_entries,
  decode_hosted_root,
  encode_hosted_root,
  HOSTED_MAX_SNAPSHOT_BYTES,
} from "./livemap.hosted.js";
import { admit_authored_livemap_document, admit_public_livemap_root, admit_owned_livemap_root } from "./livemap.node-admission.js";
import { make_livemap_array_api } from "./livemap.handle-array.js";
import { make_livemap_object_api } from "./livemap.handle-object.js";
import type { LiveMapProjectedPropagation, LiveMapProjectedPropagationWrite } from "./livemap.projected-propagation.js";
import type { MaintainedDocumentCoordinates, SelectedLibraryState } from "./livemap.internal.js";
import type { PreparedLiveMapAuthorityTransition } from "./livemap.authority.js";
import { deliver_livemap_observers } from "./livemap.observer-delivery.js";
import { is_staged_thenable, make_livemap_staged_writer } from "./livemap.staged.js";
import { make_livemap_actions } from "./livemap.actions.js";
import type { InteractionLocalBehaviors } from "../../types/local-behavior.types.js";
import type { LiveMapAggregateWrite } from "./livemap.library.js";
import { decode_document_scoped_quads, type DocumentScopedQuadRecord } from "./livemap.document.scoped-quad-codec.js";
import { normalize_document_scoped_library_subjects, own_document_scopes, own_topology_document_scopes } from "./livemap.document.scoped-portable.js";
import type { expand_document_composition, DocumentCompositionOptions } from "./livemap.document.composition.js";
import { register_document_quad_lookup, decode_document_quads, own_document_quads } from "./livemap.document.quad.js";
import { parse_authored_document_library } from "./livemap.document.quad-authoring.js";
import type { PortableDocumentQuads } from "../../types/livemap.types.js";
import { capture_query_collection, preview_maintained_values, QUERY_MAX_MEMBERS, type AuthoredQueryMember } from "./livemap.queries.js";
import { PART_COLLECTION_VALIDATION, type PartLibraryCandidate, own_data_library_validation, own_part_candidate,
  validate_data_library, read_admitted_part, read_admitted_part_member, assert_restored_part_members_preserved, type DataLibraryValidation, type ValidatedPart } from "./livemap.parts.js";

type NamedLibrary = Readonly<{
  name: string;
  identity: LiveMapLibraryIdentity;
  family: "data" | "document";
  schema: HsonSchemaHandle;
}>;

/** Already-canonical material crossing a fresh Library receiver. @internal */
export type CanonicalLibraryDefinition = Readonly<{
  name: string;
  family: "data" | "document";
  schema: HsonSchemaHandle;
  root: HsonNode;
  quads?: PortableDocumentQuads;
  validation?: DataLibraryValidation;
  compositionStyles?: readonly import("./livemap.document.composition.js").DocumentCompositionStyle[];
  compositionScopes?: DocumentScopedQuadRecord;
  scopes?: DocumentScopedQuadRecord;
  authored?: boolean;
}>;

/** Owned source candidates produced here, never decoded from external fields. @internal */
export type OwnedLibraryDefinition = CanonicalLibraryDefinition & Readonly<{ part?: PartLibraryCandidate;
  compositionInteractions?: ReturnType<typeof expand_document_composition>["interactions"];
  events?: PartEvents;
  documentInteractions?: readonly import("../../core/ordered-projected-value.js").OrderedProjectedObject[];
  dataFields?: readonly AuthoredDataField[];
  dataMembers?: readonly string[];
  executableFields?: readonly import("./livemap.data.authoring.js").AuthoredExecutableField[];
  compositionText?: readonly import("./livemap.document.composition.js").DocumentTextRecipe[];
  compositionRegions?: readonly import("./livemap.document.composition.js").DocumentRegionRecipe[];
  compositionExecutions?: readonly import("./livemap.document.composition.js").PartExecutionSite[];
}>;

function require_source_authoring(authoring: DocumentAuthoring | undefined): DocumentAuthoring {
  if (authoring === undefined) throw new TypeError("Document and Parts source admission requires the LiveMap authoring capability.");
  return authoring;
}

function is_owned_part_input(input: ReturnType<typeof must_library_input>): input is OwnedPartInput {
  return Object.hasOwn(input, "part");
}

function capture_library_source(name: string, input: ReturnType<typeof must_library_input>, authoring: DocumentAuthoring | undefined,
  publicInput = true, allowInformational = false): OwnedLibraryDefinition {
  if (is_owned_part_input(input)) return Object.freeze({ name, root: input.part.graph.root, schema: input.schema,
    family: "data", validation: PART_COLLECTION_VALIDATION, part: input.part });
  const source = "data" in input ? library_data_root(input.data) : input.document;
  const authored = typeof source === "string" ? require_source_authoring(authoring).parse(source) : undefined;
  const family = "data" in input ? "data" : "document";
  const operation = `Library ${name}`;
  const root = authored === undefined
    ? (publicInput ? admit_public_livemap_root : admit_owned_livemap_root)(source, family, operation)
    : admit_authored_livemap_document(authored.root, operation);
  const named = "events" in input && input.events !== undefined ? input.events : undefined;
  const attachedNames = new Set<string>();
  if (family === "document") {
    const pending = [root];
    while (pending.length !== 0) {
      const node = pending.pop()!;
      for (const attribute of Object.keys(node.$_attrs ?? {})) {
        if (event_attachment_position(node, attribute) !== undefined) attachedNames.add(attribute.slice("event:".length));
      }
      for (const child of node.$_content) if (is_Node(child)) pending.push(child);
    }
  }
  const events = new Map(authored?.events);
  if (named !== undefined) for (const [key, declaration] of read_part_events(hson_data_value(admit_data_input(named)))) {
    if (!attachedNames.has(key)) continue;
    if (events.has(key)) throw new TypeError(`Duplicate inline and separate Document Event ${key}.`);
    events.set(key, declaration);
  }
  return Object.freeze({ name, root, schema: input.schema, family,
    ...("data" in input && input.dataFields?.length ? { dataFields: input.dataFields, dataMembers: input.dataMembers } : {}),
    ...("data" in input && input.executableFields?.length
      ? { executableFields: input.executableFields, dataMembers: input.dataMembers } : {}),
    ...(named === undefined ? {} : { documentInteractions: require_source_authoring(authoring).events(name, named, allowInformational, attachedNames) }),
    ...(events.size === 0 ? {} : { events }),
    ...(authored?.declarations.length ? { quads: [...authored.declarations].sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0) } : {}),
    ...(input.validation === undefined ? {} : { validation: input.validation }) });
}

function capture_library_sources(inputs: Readonly<Record<string, unknown>>, authoring: DocumentAuthoring | undefined, publicInput = true): readonly OwnedLibraryDefinition[] {
  return Object.entries(inputs).map(([name, value]) => capture_library_source(name, must_library_input(name, value, authoring), authoring, publicInput));
}

function capture_library_definitions(definitions: readonly CanonicalLibraryDefinition[]): readonly CanonicalLibraryDefinition[] {
  const names = new Set<string>();
  return definitions.map((definition) => {
    const { name, family, schema, root } = definition;
    if (typeof name === "string") assert_hson_identifier_name(name, "Library");
    const quads = own_document_quads(definition);
    const validation = own_data_library_validation(definition);
    if (typeof name !== "string" || name === INTERACTION_RESERVED_LIBRARY_KEY || names.has(name)) {
      throw new Error("Canonical Library name is invalid or duplicated.");
    }
    if (family !== "data" && family !== "document" || !(schema instanceof HsonSchemaHandle)) {
      throw new TypeError("Canonical Library family or Schema is invalid.");
    }
    names.add(name);
    // Own this entry before reading any later definition or CSS contribution.
    const admitted = admit_public_livemap_root(root, family, `LiveMap.reconstruct(${name})`);
    validate_data_library(admitted, classify_live_root_mode(admitted, family), validation);
    if (family === "document" && has_part_connector(admitted)) throw new Error("Canonical document state cannot contain construction connectors.");
    const scopeInput = own_document_scopes(definition);
    if (scopeInput !== undefined && family !== "document") throw new Error("Scoped state requires a document.");
    const scopes = scopeInput === undefined ? undefined : decode_document_scoped_quads(scopeInput, admitted);
    const associations = decode_document_quads(quads, admitted, family);
    return Object.freeze({ name, family, schema, root: admitted,
      ...(scopes === undefined ? {} : { scopes }),
      ...(validation === undefined ? {} : { validation }),
      ...(associations === undefined ? {} : { quads: associations }) });
  });
}

/** Realize trusted authored definitions. Canonical receiver material bypasses this step. */
function remember_named_events(map: LiveMap, definitions: readonly OwnedLibraryDefinition[]): void {
  remember_authored_document_events(map, definitions.flatMap(definition =>
    (definition.documentInteractions ?? []).map(descriptor => eventFingerprint(fromEventCarrier(descriptor)))));
}

function realize_authored_definitions(definitions: readonly OwnedLibraryDefinition[], authoring: DocumentAuthoring | undefined,
  readExisting?: (collection: string, member: string) => ValidatedPart,
  skipDocument?: (definition: OwnedLibraryDefinition) => boolean,
  readMaintained?: import("./livemap.document.composition.js").ReadMaintainedValue,
): readonly OwnedLibraryDefinition[] {
  const byName = new Map(definitions.map(definition => [definition.name, definition]));
  const readPart = (collection: string, member: string): ValidatedPart => {
    const definition = byName.get(collection);
    if (definition === undefined) {
      if (readExisting !== undefined) return readExisting(collection, member);
      throw new Error(`Unknown Part collection ${JSON.stringify(collection)} while selecting ${JSON.stringify(`${collection}/${member}`)}.`);
    }
    if (definition.family !== "data" || definition.validation !== PART_COLLECTION_VALIDATION) {
      throw new Error(`Library ${JSON.stringify(collection)} is not a governed Part collection; register it with definition: { parts }.`);
    }
    const candidate = own_part_candidate(definition);
    const part = candidate === undefined
      ? validate_data_library(definition.root, classify_live_root_mode(definition.root, "data"), definition.validation)?.find(part => part.key === member)
      : read_admitted_part(candidate.value, member);
    if (part === undefined) throw new Error(`Unknown Part member ${JSON.stringify(`${collection}/${member}`)}.`);
    return part;
  };
  return definitions.map(definition => {
    if (definition.family !== "document" || skipDocument?.(definition)) return definition;
    const { quads, ...ordinary } = { ...definition, quads: own_document_quads(definition) };
    return { ...ordinary,
      ...require_source_authoring(authoring).realize(definition.name, { root: definition.root, quads, events: definition.events }, readPart, readMaintained) };
  });
}

const EXACT_LIBRARY_ADMISSION = new WeakMap<object,
  (definitions: readonly CanonicalLibraryDefinition[]) => LiveMapCommit>();

const DOCUMENT_COMPOSITION = new WeakMap<object,
  (source: string, name: string, options?: DocumentCompositionOptions) => LiveMapDocumentLibrary>();

const PART_COLLECTION_ADMISSION = new WeakMap<object, (name: string, parts: unknown) => LiveMapCommit>();
const PART_READ = new WeakMap<object, (collection: string, member: string) => ValidatedPart>();

/** One ordinary data Library; uses the existing aggregate topology transition. @internal */
export function add_livemap_part_collection_internal(map: LiveMap, name: string, parts: unknown): LiveMapCommit {
  const admit = PART_COLLECTION_ADMISSION.get(map);
  if (admit === undefined) throw new Error("Part collection requires a named LiveMap registry.");
  return admit(name, parts);
}

/** Interpret a selected installed source under its active Library capture fence. @internal */
export function read_livemap_part_internal(map: LiveMap, collection: string, member: string): ValidatedPart {
  const read = PART_READ.get(map);
  if (read === undefined) throw new Error("Part read requires a named LiveMap registry.");
  return read(collection, member);
}

/** One-time local construction through ordinary registered Library admission. @internal */
export function compose_livemap_document_internal(
  map: LiveMap, source: string, name: string, options?: DocumentCompositionOptions,
): LiveMapDocumentLibrary {
  const compose = DOCUMENT_COMPOSITION.get(map);
  if (compose === undefined) throw new Error("Document composition requires a named LiveMap registry.");
  return compose(source, name, options);
}

/** Add portable canonical roots without manufacturing public value definitions. @internal */
export function add_livemap_canonical_libraries_internal(
  map: LiveMap, definitions: readonly CanonicalLibraryDefinition[],
): LiveMapCommit {
  const admit = EXACT_LIBRARY_ADMISSION.get(map);
  if (admit === undefined) throw new Error("Canonical Library admission requires a multi-library LiveMap.");
  return admit(capture_library_definitions(definitions));
}

const PUBLIC_MULTI_LIBRARY_MAPS = new WeakMap<object, (name: string) => FamilySelection<LiveMapDataLibrary | LiveMapDocumentLibrary> | undefined>();
const CLIENT_LIBRARY_SOURCES = new WeakMap<object, "authority-projected" | "client-local">();
const DOCUMENT_CSS_STATE = new WeakMap<object, () => import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet>();
const DOCUMENT_CSS_SUBJECTS = new WeakMap<object, () => import("../../internal/css/document-css-action-subjects.js").DocumentCssActionDocument>();
const DOCUMENT_CSS_COMMIT = new WeakMap<object, (operation: import("../../types/livemap.types.js").LiveMapCssOp) => void>();
const DOCUMENT_SSR_CAPTURE = new WeakMap<object, (demanded: readonly string[]) => import("./livemap.internal.js").DocumentSsrCandidate>();
const DOCUMENT_SSR_CUT = new WeakMap<object, (options: LiveMapCutOptions, demanded: readonly string[]) => LiveMapHtmlCut>();
const LOCUS_CUT = new WeakMap<object, (options?: LiveMapCutOptions) => LiveMapCut | LiveMapHtmlCut>();
type OwnedLocusCut = Readonly<{
  registry: LiveMapSnapshot["registry"];
  libraries: readonly SelectedLibraryState[];
  maintained?: ReadonlyMap<string, MaintainedDocumentCoordinates>;
}>;
const OWNED_LOCUS_CUTS = new WeakMap<LiveMapCut, OwnedLocusCut>();

/** The same selected cut with identity-neutral scoped Document companions. @internal */
export function cut_locus_libraries_internal(map: object, options?: LiveMapCutOptions): LiveMapCut | LiveMapHtmlCut {
  const cut = LOCUS_CUT.get(map);
  if (cut === undefined) throw new Error("Locus cut requires a named LiveMap registry.");
  return cut(options);
}

function read_locus_cut(cut: LiveMapCut): OwnedLocusCut {
  const owned = OWNED_LOCUS_CUTS.get(cut);
  if (owned !== undefined) return owned;
  const snapshot = own_locus_cut_snapshot_internal(cut);
  const libraries = snapshot.libraries.map((entry, index): SelectedLibraryState => {
    const contract = snapshot.registry.libraries[index]!;
    if (entry.name !== contract.name || entry.mode !== contract.mode || entry.schemaDigest !== contract.schemaDigest
      || hson_schema_source_digest(entry.schema) !== contract.schemaDigest) {
      throw new Error("Locus cut Library metadata disagrees with its registry.");
    }
    const root = decode_hosted_root(entry.root, HOSTED_MAX_SNAPSHOT_BYTES);
    admit_portable_hson_node(root, "Locus cut");
    const quads = own_document_quads(entry);
    own_document_scopes(entry);
    return { name: entry.name, root, ...(entry.css === undefined ? {} : { css: entry.css }),
      ...(quads === undefined ? {} : { quads }),
      ...(entry.scopes === undefined ? {} : { scopes: entry.scopes }) };
  });
  const documents = new Set(snapshot.registry.libraries.filter(entry => entry.mode === "document").map(entry => entry.name));
  validate_interaction_state_internal(libraries.at(-1)!.root, name => documents.has(name));
  return { registry: snapshot.registry, libraries };
}

/** Explicit SSR-only projection of Library-owned CSS and subjects. No continuation capability. @internal */
export function capture_document_ssr_internal(document: object, demanded: readonly string[]): import("./livemap.internal.js").DocumentSsrCandidate {
  const capture = DOCUMENT_SSR_CAPTURE.get(document);
  if (capture === undefined) throw new Error("Document SSR capture is unavailable.");
  return capture(demanded);
}

/** Opt-in render using one detached graph/CSS/correspondence candidate. @internal */
export function render_document_ssr_internal(document: object, demanded: readonly string[]) {
  const candidate = capture_document_ssr_internal(document, demanded);
  return realize_document(candidate.root, render_portable_document_stylesheet_carriers(decode_portable_document_stylesheet(candidate.css)), { quads: candidate.quads });
}

/** Opt-in local SSR cut; its portable siblings share the selected candidate. @internal */
export function cut_document_ssr_internal(map: object, options: LiveMapCutOptions, demanded: readonly string[]): LiveMapHtmlCut {
  const cut = DOCUMENT_SSR_CUT.get(map);
  if (cut === undefined) throw new Error("Document SSR cut is unavailable.");
  return cut(options, demanded);
}

/** @internal Current semantic stylesheet for a selected document Library. */
export function document_css_state_internal(document: LiveMapDocumentBindingSource): import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet {
  const read = DOCUMENT_CSS_STATE.get(document);
  if (read === undefined) throw new Error("Document CSS state is unavailable.");
  return read();
}

/** Borrow current subject evidence from the selected Library's existing owner. @internal */
export function document_css_subjects_internal(document: LiveMapDocumentLibrary): import("../../internal/css/document-css-action-subjects.js").DocumentCssActionDocument {
  const read = DOCUMENT_CSS_SUBJECTS.get(document);
  if (read === undefined) throw new Error("Document CSS subject authority is unavailable.");
  return read();
}

/** @internal Commit an already-canonical local CSS operation through its owning LiveMap. */
export function commit_document_css_internal(document: object, operation: import("../../types/livemap.types.js").LiveMapCssOp): void {
  const commit = DOCUMENT_CSS_COMMIT.get(document);
  if (commit === undefined) throw new Error("Document CSS authority is unavailable.");
  commit(operation);
}
const DOCUMENT_CSS_RECONCILIATION = new WeakMap<object, Set<() => void>>();

/** Retry pending native work at existing CSS handle boundaries, including semantic no-ops. @internal */
export function observe_document_css_reconciliation_internal(document: object, retry: () => void): () => void {
  const listeners = DOCUMENT_CSS_RECONCILIATION.get(document) ?? new Set<() => void>();
  listeners.add(retry);
  DOCUMENT_CSS_RECONCILIATION.set(document, listeners);
  return () => { listeners.delete(retry); };
}

function reconcile_document_css(document: object): void {
  const failures: unknown[] = [];
  for (const retry of [...(DOCUMENT_CSS_RECONCILIATION.get(document) ?? [])]) {
    try { retry(); } catch (cause) { failures.push(cause); }
  }
  if (failures.length) throw new AggregateError(failures, "Document CSS native reconciliation is incomplete.");
}
type ReceivingDelivery = import("./livemap.receiving-consequence.js").ReceivingDelivery;
type ReceivingTopologyToken = import("./livemap.receiving-consequence.js").ReceivingTopologyToken;
const CLIENT_PROJECTION_RECONCILE = new WeakMap<object, (owner: object, snapshot: PortableAggregateSnapshot | ClientProjectionInstallation, scoped?: boolean, assertAcceptance?: () => void, delivery?: ReceivingDelivery) => void>();
const CLIENT_LOCAL_LIBRARY_ADMISSION = new WeakMap<object, (definitions: readonly CanonicalLibraryDefinition[],
  css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>, installed?: () => void, assertAcceptance?: () => void, interactionAdds?: LiveMapLibraryAddOperation["operation"]["interactionAdds"],
  localAuthoring?: DocumentAuthoring) => LiveMapCommit>();
const HOSTED_LIBRARY_ADMISSION = new WeakMap<object, (owner: object, definitions: readonly OwnedLibraryDefinition[],
  css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>,
  assertEntryCurrent: () => void, interactionAdds?: LiveMapLibraryAddOperation["operation"]["interactionAdds"],
  queries?: readonly AuthoredQueryMember[]) => Readonly<{
  transition: PreparedLiveMapAuthorityTransition;
  afterInstall: () => void;
}>>();

function capture_topology_addition(operation: LiveMapLibraryAddOperation, scoped = false): Readonly<{
  definitions: readonly CanonicalLibraryDefinition[];
  interactionAdds: LiveMapLibraryAddOperation["operation"]["interactionAdds"];
}> {
  if (operation.operation.kind !== "library-add" || operation.operation.libraries.length === 0
    || operation.library !== operation.operation.libraries[0]?.name) {
    throw new Error("LiveMap topology replay requires a canonical library-add operation.");
  }
  const definitions: CanonicalLibraryDefinition[] = [];
  const names = new Set<string>();
  exact_transport_fields(operation, ["library", "operation"]);
  const hasInteractions = Object.hasOwn(operation.operation, "interactionAdds");
  exact_transport_fields(operation.operation, ["kind", "libraries", ...(hasInteractions ? ["interactionAdds"] : [])]);
  const interactionAdds = hasInteractions ? operation.operation.interactionAdds : undefined;
  if (hasInteractions && interactionAdds === undefined) throw new Error("Undefined Library interaction additions.");
  for (const entry of operation.operation.libraries) {
    exact_transport_fields(entry, ["name", "mode", "schema", "root", ...(Object.hasOwn(entry, "validation") ? ["validation"] : []), ...(Object.hasOwn(entry, "css") ? ["css"] : []), ...(Object.hasOwn(entry, "quads") ? ["quads"] : []), ...(scoped && Object.hasOwn(entry, "scopes") ? ["scopes"] : []), ...(scoped && Object.hasOwn(entry, "documentContract") ? ["documentContract"] : [])]);
    const scopes = own_topology_document_scopes(entry);
    if (Object.hasOwn(entry, "quads") && own_document_quads(entry) === undefined) throw new Error("Undefined QUAD associations.");
    if (names.has(entry.name)) throw new Error("LiveMap topology replay contains a duplicate Library.");
    names.add(entry.name);
    const schema = HsonSchemaHandle.fromHson(entry.schema);
    const root = decode_hosted_root(entry.root);
    admit_portable_hson_node(root, "LiveMap topology replay");
    if (classify_live_root_mode(root, entry.mode === "document" ? "document" : "data") !== entry.mode
      || JSON.stringify(encode_hosted_root(root)) !== JSON.stringify(entry.root)) {
      throw new Error("LiveMap topology replay root mode or encoding is inconsistent.");
    }
    definitions.push({ ...(scopes === undefined ? {} : { scopes: decode_document_scoped_quads(scopes, root) }), name: entry.name, family: entry.mode === "document" ? "document" : "data", root, schema,
      ...(own_data_library_validation(entry) === undefined ? {} : { validation: own_data_library_validation(entry) }),
      ...(own_document_quads(entry) === undefined ? {} : { quads: decode_document_quads(own_document_quads(entry), root, entry.mode) }) });
  }
  return { definitions: capture_library_definitions(definitions), interactionAdds };
}

function topology_css(operation: LiveMapLibraryAddOperation): Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> {
  const css: Record<string, import("../../types/document-css.types.js").DocumentCssRecord> = Object.create(null);
  for (const entry of operation.operation.libraries) {
    if (entry.css !== undefined) {
      if (entry.mode !== "document") throw new TypeError("Initial CSS requires a document Library.");
      css[entry.name] = decode_portable_document_stylesheet(entry.css);
    }
  }
  return css;
}

function is_library_add_operation(operation: LiveMapCommit["operations"][number]): operation is LiveMapLibraryAddOperation {
  return "kind" in operation.operation && operation.operation.kind === "library-add";
}

function is_library_schema_use_operation(
  operation: LiveMapCommit["operations"][number],
): operation is LiveMapLibrarySchemaUseOperation {
  if (typeof operation !== "object" || operation === null
    || Reflect.ownKeys(operation).length !== 2 || !Object.hasOwn(operation, "library")
    || !Object.hasOwn(operation, "operation") || typeof operation.library !== "string"
    || typeof operation.operation !== "object" || operation.operation === null
    || Reflect.ownKeys(operation.operation).length !== 3
    || !Object.hasOwn(operation.operation, "kind")
    || !Object.hasOwn(operation.operation, "previousSchemaDigest")
    || !Object.hasOwn(operation.operation, "schema")) return false;
  const candidate = operation.operation as Readonly<Record<string, unknown>>;
  return candidate.kind === "library-schema-use"
    && typeof candidate.previousSchemaDigest === "string"
    && /^[a-f0-9]{64}$/u.test(candidate.previousSchemaDigest)
    && typeof candidate.schema === "string";
}

/** Install a projected Phase 1b operation in the existing composed client map. @internal */
export function install_client_projected_topology_internal(
  map: LiveMap,
  owner: object,
  operation: LiveMapLibraryAddOperation,
  expectedDigest: string,
  system?: Readonly<{ format: "hson-exact-value"; payload: string }>,
  assertAcceptance?: () => void,
): ReceivingTopologyToken | undefined {
  const aggregate = internal_livemap_aggregate_authority(map);
  const assertCurrent = aggregate.captureManagedRestorationFence(owner);
  const capture = aggregate.prepareReceivingTopology(owner);
  const current = aggregate.clientProjection();
  if (current === undefined) throw new Error("Projected topology requires a composed client LiveMap.");
  const { definitions, interactionAdds } = capture_topology_addition(operation, true);
  if (system !== undefined && interactionAdds !== undefined) throw new Error("Projected topology has two interaction contributions.");
  const newBindings = operation.operation.libraries.map((entry) => Object.freeze({
    name: entry.name, mode: entry.mode, schema: HsonSchemaHandle.fromHson(entry.schema), identity: Object.freeze({}),
    ...(own_data_library_validation(entry) === undefined ? {} : { validation: own_data_library_validation(entry) }),
  }));
  const existing = current.registry.libraries.map((entry) => Object.freeze({
    name: entry.name, mode: entry.mode, schema: HsonSchemaHandle.fromHson(entry.schema), identity: Object.freeze({}),
    ...(own_data_library_validation(entry) === undefined ? {} : { validation: own_data_library_validation(entry) }),
    ...(entry.scope === undefined ? {} : { scope: entry.scope }),
  }));
  const application = [...existing.filter((entry) => entry.scope === undefined), ...newBindings]
    .sort((a, b) => a.name.localeCompare(b.name));
  const predicted = make_hosted_registry([...application, ...existing.filter((entry) => entry.scope === "hson-internal")]);
  if (predicted.digest !== expectedDigest) throw new Error("Projected topology registry digest is incompatible.");
  const prepared = prepare_library_add(map, owner, definitions, topology_css(operation), assertCurrent, interactionAdds);
  let installSystem: (() => void) | undefined;
  try {
    installSystem = system === undefined ? undefined
      : aggregate.prepareClientProjectionSystemManaged(owner, decode_hosted_root(system),
        operation.operation.libraries.filter((entry) => entry.mode === "document").map((entry) => entry.name));
    assertCurrent(); assertAcceptance?.();
    if (JSON.stringify(prepared.transition.commit.topology) !== JSON.stringify(operation)) {
      throw new Error("Projected topology operation is noncanonical.");
    }
    assertCurrent(); assertAcceptance?.();
  } catch (cause) {
    aggregate.discard(prepared.transition);
    throw cause;
  }
  let accepted: ReceivingTopologyToken | undefined;
  aggregate.accept(prepared.transition, () => {
    prepared.afterInstall();
    installSystem?.();
    const names = operation.operation.libraries.map(entry => entry.name);
    aggregate.extendClientProjectionManaged(owner, names, expectedDigest);
    accepted = capture?.(names);
  });
  return accepted;
}

/** Stage the public definition grammar through the map's managed authority. @internal */
export function prepare_hosted_livemap_library_add_internal(
  map: LiveMap,
  owner: object,
  inputs: LiveMapDefinitions,
  css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {},
  authoring?: DocumentAuthoring,
): Readonly<{ transition: PreparedLiveMapAuthorityTransition; afterInstall: () => void }> {
  const assertEntryCurrent = internal_livemap_aggregate_authority(map).captureManagedRestorationFence(owner);
  return prepare_library_add(map, owner, capture_library_sources(inputs, authoring).map(definition => ({ ...definition, authored: true })), css, assertEntryCurrent);
}

/** Capture raw internal Library inputs before queueing; resolve composition and authority later. @internal */
export function capture_hosted_library_sources_internal(inputs: LiveMapDefinitions, authoring?: DocumentAuthoring): readonly OwnedLibraryDefinition[] {
  return Object.freeze(capture_library_sources(inputs, authoring));
}

/** Owned queued definitions retain their captured storage, never the caller's source aliases. @internal */
export function prepare_hosted_admitted_libraries_internal(map: LiveMap, owner: object,
  definitions: readonly OwnedLibraryDefinition[], css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {},
  queries?: readonly AuthoredQueryMember[]) {
  const assertCurrent = internal_livemap_aggregate_authority(map).captureManagedRestorationFence(owner);
  return prepare_library_add(map, owner, definitions.map(definition => ({ ...definition, authored: true })), css, assertCurrent, undefined, queries);
}

function prepare_library_add(
  map: LiveMap, owner: object, definitions: readonly OwnedLibraryDefinition[],
  css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>,
  assertEntryCurrent: () => void,
  interactionAdds?: LiveMapLibraryAddOperation["operation"]["interactionAdds"],
  queries?: readonly AuthoredQueryMember[],
): Readonly<{ transition: PreparedLiveMapAuthorityTransition; afterInstall: () => void }> {
  assertEntryCurrent();
  const prepare = HOSTED_LIBRARY_ADMISSION.get(map);
  if (prepare === undefined) throw new Error("Hosted Library admission requires a multi-library LiveMap.");
  return prepare(owner, definitions, css, assertEntryCurrent, interactionAdds, queries);
}

/** Internal ownership evidence for write-propagating link admission. */
export function client_library_source_internal(value: object): "authority-projected" | "client-local" | undefined {
  return CLIENT_LIBRARY_SOURCES.get(value);
}

/** Admit authorized local initializers without exposing topology mutation on the public map. @internal */
export function add_client_local_libraries_internal(map: LiveMap, definitions: readonly CanonicalLibraryDefinition[],
  css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>,
  installed?: () => void, assertAcceptance?: () => void, interactionAdds?: LiveMapLibraryAddOperation["operation"]["interactionAdds"],
  authoring?: DocumentAuthoring): LiveMapCommit {
  const admit = CLIENT_LOCAL_LIBRARY_ADMISSION.get(map);
  if (admit === undefined) throw new Error("Client-local topology admission requires a composed LiveMap.");
  return admit(capture_library_definitions(definitions), css, installed, assertAcceptance, interactionAdds, authoring);
}

/** Reconcile only the managed authority partition of an existing composed map. @internal */
export function reconcile_client_projection_snapshot_internal(
  map: LiveMap, owner: object, snapshot: PortableAggregateSnapshot | ClientProjectionInstallation, scoped = false, assertAcceptance?: () => void,
  delivery?: ReceivingDelivery,
): void {
  const reconcile = CLIENT_PROJECTION_RECONCILE.get(map);
  if (reconcile === undefined) throw new Error("Client projection reconciliation requires a composed LiveMap.");
  reconcile(owner, snapshot, scoped, assertAcceptance, delivery);
}

/** True only for the dedicated local multi-library public facade. @internal */
export function is_public_multi_library_livemap(value: unknown): value is object {
  return typeof value === "object" && value !== null && PUBLIC_MULTI_LIBRARY_MAPS.has(value);
}

/** Resolve through the existing named registry, retaining its binding fences. @internal */
export function resolve_livemap_library_internal(map: LiveMap, name: string) {
  const resolve = PUBLIC_MULTI_LIBRARY_MAPS.get(map);
  if (resolve === undefined) throw new Error("Library selection requires a registered LiveMap.");
  return resolve(name);
}

/** Generic private algorithms may operate across Library families. @internal */
export function require_livemap_library_internal(map: LiveMap, name: string): LiveMapDataLibrary | LiveMapDocumentLibrary {
  const selected = resolve_livemap_library_internal(map, name);
  if (selected === undefined) throw new Error(`Unknown LiveMap Library ${JSON.stringify(name)}.`);
  return selected.handle;
}

/** Capture the flat public envelope once, before entering existing ownership machinery. @internal */
export function admit_public_livemap_definitions(inputs: unknown, hosted = false, authoring?: DocumentAuthoring): Readonly<{
  definitions: readonly OwnedLibraryDefinition[];
  queries: readonly AuthoredQueryMember[];
  css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>;
  ownership: Readonly<Record<string, "private" | "shared">>;
}> {
  if (!is_record(inputs)) throw new TypeError("Library definitions must be a keyed object.");
  const sources: [string, ReturnType<typeof must_library_input>][] = [];
  const queries: AuthoredQueryMember[] = [];
  const stylesheets: Record<string, NormalizedCssMap> = Object.create(null);
  const css: Record<string, import("../../types/document-css.types.js").DocumentCssRecord> = Object.create(null);
  const ownership: Record<string, "private" | "shared"> = Object.create(null);
  for (const name of Reflect.ownKeys(inputs)) {
    if (typeof name !== "string" || hosted && name.length === 0) throw new TypeError("Invalid Library name.");
    assert_hson_identifier_name(name, "Library");
    const value = inputs[name];
    if (is_record(value) && Object.hasOwn(value, "queries")) {
      if (Reflect.ownKeys(value).length !== 1) throw new TypeError("A Query collection definition accepts only queries.");
      const members = capture_query_collection(name, value.queries, QUERY_MAX_MEMBERS - queries.length);
      if (members.some(member => "declaration" in member && member.declaration.result.kind === "executable") && !hosted && !authoring?.executableReceiving) {
        throw new Error("Executable Queries require authorized editable LiveMap authoring.");
      }
      queries.push(...members);
      continue;
    }
    let input = must_library_input(name, value, authoring, { hosted, css, stylesheets, ownership });
    if ("document" in input && typeof input.document !== "string") {
      input = Object.freeze({ ...input, document: admit_public_livemap_root(input.document, "document", `Library ${name}`), schema: input.schema });
    }
    sources.push([name, input]);
  }
  // Keep the established admission precedence: capture every envelope (and
  // admit Parts) before interpreting authored Document strings. Retain only
  // owned candidates across the receiving/queued continuation.
  const definitions = sources.map(([name, input]) => capture_library_source(name, input, authoring, true, true));
  for (const definition of definitions) for (const descriptor of definition.documentInteractions ?? []) {
    const source = informational_document_event(descriptor);
    if (source === undefined) continue;
    if (queries.some(member => member.name === source.address)) {
      throw new Error(`Ambiguous maintained source ${source.address} is both an informational Event and a Query.`);
    }
    queries.push({ name: source.address, information: { id: source.id, fields: source.fields, proof: sha256_sync(eventFingerprint(fromEventCarrier(descriptor))),
      ...(hosted ? {} : { owned: true as const }) } });
  }
  // The caller map is already captured. Qualify Document targets only after
  // canonical source admission, using the established authored QUAD namespace.
  for (const definition of definitions) {
    const sheet = stylesheets[definition.name];
    if (sheet === undefined) continue;
    css[definition.name] = require_source_authoring(authoring).stylesheet(sheet, new Set(own_document_quads(definition)?.map(quad => quad.name) ?? []), ":root");
  }
  return Object.freeze({ definitions: Object.freeze(definitions), queries: Object.freeze(queries), css: Object.freeze(css), ownership: Object.freeze(ownership) });
}

/**
 * Admit the complete named registry before constructing its map-global authority.
 * Names remain at this public facade; the engine uses opaque map-local identities.
 */
/** @internal */
export function make_livemap_libraries<const TLibraries extends LiveMapDefinitions>(
  inputs: TLibraries,
  systems: readonly InitialSystemState[] = [],
  clientSnapshot?: PortableAggregateSnapshot,
  initialCss: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {},
  authoring?: DocumentAuthoring,
): LiveMap<LiveMapKnownDefinitions<TLibraries>> {
  return make_livemap_library_receiver(realize_authored_definitions(capture_library_sources(inputs, authoring), authoring), systems, clientSnapshot, initialCss, false, undefined, "owned", authoring) as LiveMap<LiveMapKnownDefinitions<TLibraries>>;
}

function ordinary_definition_sources(definitions: readonly OwnedLibraryDefinition[]) {
  return definitions.filter(definition => definition.family === "data" && definition.validation === undefined);
}

/** Continue the same owned public admission without recapturing public-shaped values. @internal */
export function make_livemap_from_admitted_libraries_internal(
  definitions: readonly OwnedLibraryDefinition[], systems: readonly InitialSystemState[] = [],
  clientSnapshot?: PortableAggregateSnapshot,
  css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {},
  authoring?: DocumentAuthoring,
  queries: readonly AuthoredQueryMember[] = [],
): LiveMap {
  // The initial receiver sees its independently evaluated fallback at the authored member position.
  const initial = definitions.map(definition => {
    const fields = definition.executableFields?.flatMap(field => {
      if (field.application.fallbackReference === undefined) return [];
      const fallback = lower_authored_data_fallback(field.application.fallbackReference);
      return "reference" in fallback ? [{key: field.key, reference: fallback.reference, fallback: fallback.alternative}] : [];
    });
    return fields?.length ? {...definition, dataFields: [...definition.dataFields ?? [], ...fields]} : definition;
  });
  const data = realize_maintained_definitions(initial, queries);
  const receiving = data.definitions.map((definition, index) => initial[index] === definitions[index] ? definition
    : {...definition, dataFields: definitions[index]!.dataFields});
  const realized = realize_authored_definitions(receiving, authoring, undefined, undefined, data.read);
  const map = make_livemap_library_receiver(realized, systems, clientSnapshot, css, false, undefined, "owned", authoring);
  const aggregate = internal_livemap_aggregate_authority(map);
  aggregate.establishInitialData(realized, queries);
  aggregate.establishInitialComposition(realized);
  remember_part_execution_sites(map, realized);
  remember_named_events(map, realized);
  if (authoring?.executableReceiving !== undefined) {
    const receiving = aggregate.establishExecutableReceiving(realized, authoring.executableReceiving);
    if (receiving !== undefined) register_executable_receiving(map, receiving);
    const executableQueries = aggregate.establishExecutableQueries(authoring.executableReceiving);
    if (executableQueries !== undefined) register_executable_query_control(map, executableQueries);
  }
  return map;
}

/**
 * Admit selected state as initial Library material. Reconstruct private
 * maintenance descriptions from trusted authored definitions.
 * @internal
 */
export function make_livemap_from_locus_cut_internal(
  definitions: readonly OwnedLibraryDefinition[],
  css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>,
  cut: LiveMapCut,
  interactions: readonly InteractionDescriptor[] = [],
  authoring?: DocumentAuthoring,
  queries: readonly AuthoredQueryMember[] = [],
): LiveMap {
  const saved = read_locus_cut(cut);
  const restored = new Map<string, SelectedLibraryState>();
  const selectedDocuments = new Set<string>();
  const initialCss: Record<string, import("../../types/document-css.types.js").DocumentCssRecord> = Object.assign(Object.create(null), css);
  const byName = new Map(definitions.map(definition => [definition.name, definition]));
  const savedDescriptors = interaction_descriptors_from_root(projected_value_from_hson_node(saved.libraries.at(-1)!.root));
  for (const [index, contract] of saved.registry.libraries.entries()) {
    if (contract.scope !== undefined) continue;
    const definition = byName.get(contract.name);
    const library = saved.libraries[index]!;
    if (definition === undefined || restored.has(contract.name)
      || definition.validation !== contract.validation || hson_schema_digest(definition.schema) !== contract.schemaDigest
      || classify_live_root_mode(library.root, definition.family) !== contract.mode
      || (definition.family === "document" ? contract.mode !== "document"
        : classify_live_root_mode(definition.root, "data") !== contract.mode)) {
      throw new Error(`Locus cut Library ${JSON.stringify(contract.name)} is incompatible with the supplied definitions.`);
    }
    if (definition.family === "document") {
      selectedDocuments.add(definition.name);
      if (library.css === undefined) throw new Error("Locus cut Document requires its stylesheet record.");
      initialCss[definition.name] = library.css;
    } else {
      const part = own_part_candidate(definition);
      if (part !== undefined) {
        assert_restored_part_members_preserved(definition.name, part.value, projected_value_from_hson_node(library.root));
      }
    }
    restored.set(contract.name, library);
  }
  validate_interaction_subjects(ordered_projected_array(savedDescriptors), name => selectedDocuments.has(name));

  const initialDefinitions = definitions.map(definition => {
    const library = restored.get(definition.name);
    if (library === undefined) return definition;
    return {
      name: definition.name, family: definition.family, schema: definition.schema, root: library.root,
      ...(definition.validation === undefined ? {} : { validation: definition.validation }),
      ...(library.quads === undefined ? {} : { quads: library.quads }),
      ...(library.scopes === undefined ? {} : { scopes: library.scopes }),
    };
  });
  const documents = new Set(definitions.filter(definition => definition.family === "document").map(definition => definition.name));
  const configuredDescriptors = interactions.flatMap(descriptor => {
    const normalized = descriptor_to_value(descriptor);
    return selectedDocuments.has(descriptor.subject.library) ? [] : [normalized];
  });
  validate_interaction_subjects(ordered_projected_array(configuredDescriptors), name => documents.has(name));
  let read: import("./livemap.document.composition.js").ReadMaintainedValue | undefined;
  const resolve: import("./livemap.document.composition.js").ReadMaintainedValue = reference =>
    (read ??= preview_maintained_values(queries, new Map(), ordinary_definition_sources(initialDefinitions)))(reference);
  // Only trusted source can reestablish private maintenance recipes. Use the
  // same construction markers as ordinary realization to find authored shells.
  const trusted = initialDefinitions.map(definition =>
    selectedDocuments.has(definition.name) ? byName.get(definition.name)! : definition);
  const authored = realize_authored_definitions(trusted, authoring, undefined,
    definition => selectedDocuments.has(definition.name) && !has_part_connector(definition.root), resolve).map(definition => {
    if (!selectedDocuments.has(definition.name) || !definition.compositionText?.length && !definition.compositionRegions?.length) {
      return definition;
    }
    const scopes = restored.get(definition.name)?.scopes;
    if (definition.compositionScopes === undefined || scopes === undefined) throw new Error("Saved maintained Part requires scoped material.");
    const recipes = restore_maintained_recipes(definition.compositionText ?? [], definition.compositionRegions ?? [],
      definition.compositionScopes, scopes, true);
    return { ...definition, compositionText: recipes.text, compositionRegions: recipes.regions };
  });
  const established = authored.map((definition, index) =>
    selectedDocuments.has(definition.name) ? { ...initialDefinitions[index]!, compositionText: definition.compositionText } : definition);
  for (const [name, evidence] of saved.maintained ?? []) {
    const configured = authored.find(document => document.name === name);
    const paths = (values: readonly (readonly number[])[]) => values.map(value => JSON.stringify(value)).sort();
    if (JSON.stringify(paths(evidence.text)) !== JSON.stringify(paths(configured?.compositionText?.map(recipe => recipe.path) ?? []))
      || JSON.stringify(paths(evidence.regions)) !== JSON.stringify(paths(configured?.compositionRegions?.map(recipe => recipe.path) ?? []))) {
      throw new Error("Trusted definitions do not establish every maintained Part in the supplied Locus cut.");
    }
  }
  const restorableEvents = authored.flatMap(definition => {
    const library = restored.get(definition.name);
    const {compositionInteractions, compositionScopes} = definition;
    if (!compositionInteractions?.length || compositionScopes === undefined || library?.scopes === undefined) return [];
    const qualifies = restored_part_event_qualifier(compositionScopes, library.scopes);
    return compositionInteractions.flatMap(attachment => {
      if (attachment.kind !== "browser") return [];
      const path = qualifies(attachment.path);
      if (path === undefined) return [];
      const expected = resolve_document_path(definition.root, "document", attachment.path);
      const actual = resolve_document_path(library.root, "document", path);
      if (!is_Node(expected) || !is_Node(actual) || !canonical_hson_graph_equal(expected, actual)) return [];
      return [{descriptor: composed_interaction_value(definition.name, {...attachment, path}),
        ...(path === attachment.path ? {} : {origin: attachment.path})}];
    });
  });
  const renewed = renew_restored_part_events(savedDescriptors, restorableEvents);
  const map = make_livemap_library_receiver(established, [], undefined, initialCss, false,
    { saved: renewed.descriptors, configured: configuredDescriptors }, "owned", authoring);
  const aggregate = internal_livemap_aggregate_authority(map);
  aggregate.establishInitialQueries(queries);
  aggregate.establishInitialComposition(authored, restored);
  remember_restored_event_origins(map, renewed.origins);
  remember_named_events(map, definitions);
  remember_part_execution_sites(map, authored, restored);
  remember_restored_document_roles(map, authored, restored);
  return map;
}

/** The established exact runtime facility enters the same receiver without portable admission. @internal */
export function make_livemap_from_exact_libraries_internal<const T extends LiveMapDefinitions>(inputs: T, authoring?: DocumentAuthoring): LiveMap<LiveMapKnownDefinitions<T>> {
  return make_livemap_library_receiver(capture_library_sources(inputs, authoring, false), [], undefined, {}, false, undefined, "owned", authoring) as LiveMap<LiveMapKnownDefinitions<T>>;
}

/** Fresh graph-native construction; portable inputs never establish runtime provenance. @internal */
export function make_livemap_from_canonical_libraries_internal(
  definitions: readonly CanonicalLibraryDefinition[],
  systems: readonly InitialSystemState[] = [],
  clientSnapshot?: PortableAggregateSnapshot | ClientProjectionInstallation,
  initialCss: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {},
  scoped = false,
  authoring?: DocumentAuthoring,
): LiveMap {
  return make_livemap_library_receiver(capture_library_definitions(definitions), systems, clientSnapshot, initialCss, scoped, undefined, "portable", authoring);
}

/**
 * Private entry into the same authored admission used by public Library source.
 * Portable Library-add admission instead carries already captured associations.
 * The ordinary map stays unreachable until qualification and all sparse binding finish.
 * @internal
 */
export function make_livemap_from_authored_libraries_internal(inputs: LiveMapDefinitions, authoring: DocumentAuthoring): LiveMap {
  return make_livemap_library_receiver(realize_authored_definitions(capture_library_sources(inputs, authoring), authoring), [], undefined, {}, false, undefined, "owned", authoring);
}

function make_livemap_library_receiver(
  definitions: readonly OwnedLibraryDefinition[], systems: readonly InitialSystemState[],
  clientSnapshot: PortableAggregateSnapshot | ClientProjectionInstallation | undefined,
  initialCss: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>>,
  scoped = false,
  restoredDescriptors?: Readonly<{ saved: readonly OrderedProjectedValue[]; configured: readonly OrderedProjectedValue[] }>,
  documentAdmission: "portable" | "owned" = "owned",
  initialAuthoring?: DocumentAuthoring,
): LiveMap {
  let authoring = initialAuthoring;
  const authoredDescriptors = definitions.flatMap(definition =>
    [...(definition.documentInteractions ?? []), ...(definition.compositionInteractions ?? []).map(item => composed_interaction_value(definition.name, item))]);
  if (restoredDescriptors !== undefined || authoredDescriptors.length > 0) {
    if (systems.length !== 0) throw new Error("Authored event composition cannot replace an existing initial system contribution.");
    systems = [{ key: INTERACTION_RESERVED_LIBRARY_KEY, transportName: INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME,
      root: projected_value_to_hson_root(ordered_projected_object([["descriptors",
        merge_interaction_descriptors([...(restoredDescriptors?.saved ?? []), ...authoredDescriptors],
          restoredDescriptors?.configured ?? [])]])),
      hsonSchema: interaction_schema_internal() }];
  }
  const initialSystem = systems[0];
  if (initialSystem !== undefined && (
    initialSystem.key !== INTERACTION_RESERVED_LIBRARY_KEY
    || initialSystem.transportName !== INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME
    || hson_schema_digest(initialSystem.hsonSchema) !== hson_schema_digest(interaction_schema_internal())
  )) {
    throw new Error("LiveMap requires the fixed canonical interaction binding.");
  }
  const qualifiedSystem = clientSnapshot === undefined || !is_client_projection_installation(clientSnapshot) ? undefined
    : clientSnapshot.libraries.find(entry => entry.scope === "hson-internal"
      && entry.schema === initialSystem?.hsonSchema && entry.root === initialSystem.root)?.root;
  const built = install_livemap_registry(definitions.map((definition) => {
    const { name, root, schema, family } = definition;
    const quads = own_document_quads(definition);
    const css = Object.hasOwn(initialCss, name) ? initialCss[name]
      : clientSnapshot?.libraries.find(entry => entry.name === name)?.css;
    if (family === "document") {
      const { validation } = definition;
      if (validation !== undefined) throw new TypeError("Part collection validation requires an ordinary object data Library.");
      return { kind: "document" as const, documentMaterial: qualify_document_material({
        ...definition, hsonSchema: schema, ...(css === undefined ? {} : { css }),
      }, `Library ${name}`, documentAdmission) };
    }
    if (definition.validation === undefined && css === undefined && quads === undefined
      && definition.scopes === undefined && definition.compositionScopes === undefined && definition.compositionStyles === undefined) {
      return { kind: "data" as const, dataMaterial: qualify_data_material(root, schema, `Library ${name}`, false) };
    }
    const material = {
      root,
      hsonSchema: schema,
      family,
      ...(definition.validation === undefined ? {} : { validation: definition.validation }),
      ...(definition.compositionStyles === undefined ? {} : { compositionStyles: definition.compositionStyles }),
      ...(definition.compositionScopes === undefined ? {} : { compositionScopes: definition.compositionScopes }),
      ...(definition.scopes === undefined ? {} : { scopes: definition.scopes }),
      ...(quads === undefined ? {} : { quads }),
      ...(css === undefined ? {} : { css }),
    };
    const part = own_part_candidate(definition);
    return { kind: "definition" as const, definition: material, ...(part === undefined ? {} : { part }) };
  }), systems, { names: definitions.map(definition => definition.name), authoring: () => authoring, qualifiedSystem,
    installRetirement: bindings => {
      const notifications = bindings.flatMap(({ name }) => {
        const facade = selectedFacades.get(name);
        named.delete(name);
        selectedFacades.delete(name);
        const notify = facade === undefined ? undefined : install_facade_retirement(facade);
        return notify === undefined ? [] : [notify];
      });
      return () => { for (const notify of notifications) notify(); };
    } });
  const aggregate = built.aggregate;
  // Preserve the accepted operation's name during reentrant publication without retaining its old binding.
  const namesByIdentity = new WeakMap<LiveMapLibraryIdentity, string>();
  const named = new Map<string, NamedLibrary>();
  const selectedFacades = new Map<string, LiveMapDataLibrary | LiveMapDocumentLibrary>();

  const add = (definition: Pick<CanonicalLibraryDefinition, "name" | "family" | "schema">, identity: LiveMapLibraryIdentity): void => {
    const { name, family, schema } = definition;
    if (named.has(name)) throw new Error(`LiveMap Library name ${JSON.stringify(name)} is duplicated.`);
    namesByIdentity.set(identity, name);
    named.set(name, Object.freeze({ name, identity, family, schema }));
  };

  for (let index = 0; index < definitions.length; index += 1) {
    const definition = definitions[index];
    const identity = built.identities[index];
    if (definition === undefined || identity === undefined) throw new Error("LiveMap registry construction is incomplete.");
    add(definition, identity);
  }

  const clientRegistry = clientSnapshot?.registry;
  if (clientSnapshot !== undefined) aggregate.configureClientComposition(clientSnapshot, scoped);
  clientSnapshot = undefined;
  // Admission has transferred graph ownership. This receiver's long-lived
  // closures must not retain complete Part admission values through the initial
  // definitions binding (which is also captured by the setup callbacks above).
  definitions = [];

  function cut(options: LiveMapCutOptions = {}, demanded?: readonly string[], forLocus = false): LiveMapCut | LiveMapHtmlCut {
    const checkCapture = aggregate.captureFence();
    if (!is_record(options) || Object.keys(options).some(key => key !== "data" && key !== "documents" && key !== "html")) {
      throw new TypeError("LiveMap cut options must contain only data, documents, and html selections.");
    }
    const html = options.html;
    const source = aggregate.hostedRegistry();
    const applications = source.libraries.filter(entry => entry.scope !== "hson-internal");
    const select = (requested: readonly string[] | undefined, documents: boolean): readonly string[] => {
      if (requested === undefined) return applications.filter(entry => (entry.mode === "document") === documents).map(entry => entry.name);
      if (!Array.isArray(requested)) throw new TypeError("LiveMap cut family selection must be an array of Library names.");
      const names = new Set<string>();
      for (const name of requested) {
        const entry = applications.find(entry => entry.name === name);
        if (entry === undefined || (entry.mode === "document") !== documents || names.has(name)) {
          throw new Error(`Invalid or duplicated LiveMap cut Library ${JSON.stringify(name)}.`);
        }
        names.add(name);
      }
      return Object.freeze([...names]);
    };
    const data = select(options.data, false);
    const documents = select(options.documents, true);
    if (html !== undefined && (typeof html !== "string" || !documents.includes(html))) {
      throw new Error("LiveMap cut HTML must identify a selected document Library.");
    }
    const included = new Set([...data, ...documents]);
    // Source registry order makes equivalent selections deterministic.
    const entries = applications.filter(entry => included.has(entry.name));
    const captured = aggregate.captureSelectedLibraries(entries.map(entry => entry.name), true, forLocus);
    const selectedEntry = html === undefined ? undefined : named.get(html);
    if (demanded !== undefined && selectedEntry === undefined) throw new Error("SSR subject cut requires a selected HTML Library.");
    const ssr = demanded === undefined || selectedEntry === undefined ? undefined
      : aggregate.captureDocumentSsr(selectedEntry.identity, demanded);
    const registry = registry_from_entries(source.libraries.filter(entry =>
      included.has(entry.name) || entry.scope === "hson-internal"));
    const material: SelectedLibraryState[] = captured.libraries.map(library => {
      if (ssr !== undefined && library.name === html) return { name: library.name, root: ssr.root,
        ...(ssr.quads === undefined ? {} : { quads: ssr.quads }), css: ssr.css };
      if (!forLocus || library.css === undefined) return library;
      const { name, root, css, quads, scopes } = library;
      if (scopes !== undefined) return { name, ...normalize_document_scoped_library_subjects({ root, scopes, css }) };
      const normalized = canonical_flat_correspondence(root, css, quads);
      return { name, root, css: normalized.css, ...(normalized.subjects.length === 0 ? {} : { quads: normalized.subjects }) };
    });
    const entry = registry.libraries[registry.libraries.length - 1];
    if (entry === undefined) throw new Error("Interaction system registry is unavailable.");
    material.push({ name: entry.name, root: project_interaction_state_internal(captured.system!,
      iterator_event_documents(new Set(documents), aggregate.iteratorEventSources(), name => included.has(name))) });
    const libraryRoots = material.map(({ name, root, css, quads, scopes }, index) => {
      const { mode, schema, schemaDigest } = registry.libraries[index]!;
      return Object.freeze({ name, mode, schema, schemaDigest, root: encode_hosted_root(root, HOSTED_MAX_SNAPSHOT_BYTES),
        ...(quads === undefined ? {} : { quads }), ...(css === undefined ? {} : { css }),
        ...(scopes === undefined ? {} : { scopes }) });
    });
    if (captured.revision !== aggregate.revision()) throw new Error("LiveMap state changed during cut.");
    checkCapture();
    const snapshot: LiveMapSnapshot = Object.freeze({ format: "hson-livemap-libraries-snapshot", revision: captured.revision,
      registry, registryDigest: registry.digest, libraries: Object.freeze(libraryRoots) });
    // A produced cut can be restored from its detached graphs. Only the
    // portable view is exposed, and it shares no mutable material with them.
    const libs = forLocus ? own_commit_description(snapshot) : snapshot;
    // Complete source capture before detached bound checks and realization,
    // which may reenter without changing the captured siblings.
    checkCapture();
    assert_libraries_snapshot_bound(libs);
    let result: LiveMapCut | LiveMapHtmlCut = Object.freeze({ libs });
    if (html !== undefined) {
      const document = material.find(library => library.name === html);
      if (document?.css === undefined) throw new Error("Cut document stylesheet is unavailable.");
      const quads = document.scopes?.subjects ?? document.quads;
      const realization = realize_document(document.root,
        render_portable_document_stylesheet_carriers(decode_portable_document_stylesheet(document.css)),
        ssr !== undefined || document_css_subject_identities(document.css, "inbound").length > 0 ? { quads } : undefined);
      result = Object.freeze({ libs, document: html, html: realization });
    }
    if (forLocus) {
      const maintained = new Map<string, MaintainedDocumentCoordinates>();
      for (const name of documents) {
        const obligations = aggregate.maintainedCoordinates(name);
        if (obligations !== undefined) maintained.set(name, obligations);
      }
      OWNED_LOCUS_CUTS.set(result, { registry, libraries: material, maintained });
    }
    return result;
  }

  const public_commit = (commit: LiveMapAggregateCommit): LiveMapCommit => Object.freeze({
    kind: "map" as const,
    changed: commit.changed,
    prevRev: commit.prevRev,
    rev: commit.rev,
    operations: Object.freeze([
      ...(commit.topology === undefined ? [] : [commit.topology]),
      ...commit.operations.flatMap((entry): LiveMapCommit["operations"] => {
        if (entry.target.domain !== "application") return [];
        const library = namesByIdentity.get(entry.target.library);
        if (library === undefined) return [];
        const operation = entry.operation;
        if ("domain" in operation && operation.domain === "css") return [Object.freeze({ library, operation })];
        return [Object.freeze({ library, operation })];
      }),
    ]),
  });

  const selected = (name: string): LiveMapDataLibrary | LiveMapDocumentLibrary => {
    const existing = selectedFacades.get(name);
    if (existing !== undefined) return existing;
    const library = named.get(name);
    if (library === undefined) throw new Error(`Unknown LiveMap Library ${JSON.stringify(name)}.`);
    const facade = library.family === "data"
      ? make_data_library(library, aggregate, public_commit)
      : make_document_library(library, aggregate, public_commit, () => map);
    if (clientRegistry !== undefined) CLIENT_LIBRARY_SOURCES.set(facade,
      aggregate.clientProjection()?.libraries.includes(name) ? "authority-projected" : "client-local");
    selectedFacades.set(name, facade);
    return facade;
  };

  const addLibrariesInternal = (additions: readonly OwnedLibraryDefinition[],
    css: Readonly<Record<string, import("../../types/document-css.types.js").DocumentCssRecord>> = {},
    clientLocal = false, beforeInstall?: () => void, installed?: () => void,
    compositionStyles?: Readonly<{ name: string; styles: readonly import("./livemap.document.composition.js").DocumentCompositionStyle[] }>,
    interactionAdds?: LiveMapLibraryAddOperation["operation"]["interactionAdds"],
    queryMembers?: readonly AuthoredQueryMember[]): LiveMapCommit => {
    if (!clientLocal) aggregate.assertPublicMutationAllowed();
    for (const { name } of additions) {
      if (named.has(name)) throw new Error(`LiveMap Library name ${JSON.stringify(name)} is duplicated.`);
    }
    const definitions = additions.map((definition) => {
      const { name, root, schema, family } = definition;
      const quads = own_document_quads(definition);
      const part = own_part_candidate(definition);
      return Object.freeze({
        name, root, family,
        ...(part === undefined ? {} : { part }),
        ...(quads === undefined ? {} : { quads }),
        ...(definition.scopes === undefined ? {} : { scopes: definition.scopes }),
        ...(definition.compositionScopes === undefined ? {} : { compositionScopes: definition.compositionScopes }),
        ...(definition.compositionInteractions === undefined ? {} : { compositionInteractions: definition.compositionInteractions }),
        ...(definition.dataFields === undefined ? {} : { dataFields: definition.dataFields }),
        ...(definition.dataMembers === undefined ? {} : { dataMembers: definition.dataMembers }),
        ...(definition.compositionText === undefined ? {} : { compositionText: definition.compositionText }),
        ...(definition.compositionRegions === undefined ? {} : { compositionRegions: definition.compositionRegions }),
        ...(definition.documentInteractions === undefined ? {} : { documentInteractions: definition.documentInteractions }),
        hsonSchema: schema,
        ...(definition.validation === undefined ? {} : { validation: definition.validation }),
        ...(Object.hasOwn(css, name) ? { css: decode_portable_document_stylesheet(css[name]) } : {}),
        ...(compositionStyles?.name === name ? { compositionStyles: compositionStyles.styles }
          : definition.compositionStyles === undefined ? {} : { compositionStyles: definition.compositionStyles }),
      });
    });
    const afterInstall = (identities: readonly LiveMapLibraryIdentity[]): void => {
      for (let index = 0; index < additions.length; index += 1) {
        const definition = additions[index];
        const identity = identities[index];
        if (definition === undefined || identity === undefined) throw new Error("LiveMap admission lost a Library identity.");
        add(definition, identity);
      }
      installed?.();
    };
    const commit = clientLocal ? aggregate.addClientLocalLibraries(definitions, afterInstall, beforeInstall, interactionAdds)
      : aggregate.addOwnedLibraries(definitions, afterInstall, beforeInstall, interactionAdds, queryMembers);
    return public_commit(commit);
  };
  const admit = (inputs: LiveMapDefinitions, capability?: LiveMapAuthoring) => {
    aggregate.assertPublicMutationAllowed();
    const checkCapture = aggregate.captureAdmissionFence();
    const sourceAuthoring = capability === undefined ? authoring : read_live_map_authoring(capability);
    const captured = admit_public_livemap_definitions(inputs, false, sourceAuthoring);
    if (captured.definitions.some(definition => definition.executableFields?.length)
      || captured.queries.some(member => "declaration" in member && member.declaration.result.kind === "executable")) {
      throw new TypeError("Executable receiving declarations require initial authorization with their owning Libraries.");
    }
    const data = aggregate.previewMaintainedDefinitions(captured.definitions, captured.queries);
    const definitions = realize_authored_definitions(data.definitions, sourceAuthoring, readPart, undefined, data.read);
    checkCapture();
    const commit = addLibrariesInternal(definitions, captured.css, false, checkCapture, () => {
      if (definitions.some(definition => definition.family === "document" || definition.dataFields?.length || definition.validation === PART_COLLECTION_VALIDATION)) {
        authoring = sourceAuthoring;
      }
    }, undefined, undefined, captured.queries);
    const admitted: Record<string, ReturnType<typeof selected>> = Object.create(null);
    for (const definition of definitions) admitted[definition.name] = selected(definition.name);
    return Object.freeze({ commit, libraries: Object.freeze(admitted) });
  };

  const resolve = (name: string): FamilySelection<LiveMapDataLibrary | LiveMapDocumentLibrary> | undefined => {
    const binding = named.get(name);
    if (binding === undefined) return undefined;
    const schema = aggregate.librarySchema(binding.identity);
    const contract = aggregate.libraryBinding(binding.identity);
    if (contract === undefined) throw new Error("Library registry binding is unavailable.");
    return { family: binding.family === "document" ? "doc" : contract.validation === PART_COLLECTION_VALIDATION ? "parts" : "data",
      schema, handle: selected(name) };
  };

  const batch = (callback: (writer: LiveMapStagedWriter<LiveMap, void>) => unknown): LiveMapCommit => {
    if (clientRegistry !== undefined) throw new Error("LiveMap batch is unavailable on a client composition map.");
    let writes: readonly LiveMapAggregateWrite[] = [];
    aggregate.withPublicBatch(() => {
      const staged = make_livemap_staged_writer<LiveMap>(aggregate);
      try {
        const result = callback(staged.writer);
        if (is_staged_thenable(result)) {
          void Promise.resolve(result).catch(() => {});
          throw new TypeError("LiveMap batch callback must be synchronous.");
        }
        writes = staged.writes();
      } catch (cause) {
        staged.discard();
        throw cause;
      } finally {
        staged.close();
      }
    });
    const accepted = aggregate.commit(writes);
    if (!accepted.changed) for (const facade of selectedFacades.values()) reconcile_document_css(facade);
    return public_commit(accepted);
  };

  // Definitions belong to the receiver even when its canonical state is restored in place.
  let actions: InteractionLocalBehaviors | undefined;
  const libraries = Object.freeze({
    get actions(): InteractionLocalBehaviors { return actions ??= make_livemap_actions(map); },
    get rev() { return aggregate.revision(); },
    ...make_family_selectors(resolve),
    queries: Object.freeze({ names: aggregate.queryNames, read: aggregate.readQuery }),
    batch,
    admit,
    replay: (commit: LiveMapCommit): LiveMapCommit => {
      if (commit.kind !== "map" || !commit.changed || commit.prevRev !== aggregate.revision()
        || commit.rev !== commit.prevRev + 1 || commit.operations.length !== 1) {
        throw new Error("LiveMap replay requires the next canonical supported commit.");
      }
      const operation = commit.operations[0];
      if (operation !== undefined && "domain" in operation.operation && operation.operation.domain === "css") {
        const binding = named.get(operation.library);
        if (binding === undefined || binding.family === "data") throw new Error("CSS replay requires a document Library.");
        const normalized = canonical_portable_document_css_op(operation.operation);
        const current = aggregate.stylesheet(binding.identity);
        if (portable_document_stylesheet_equal(current, apply_portable_document_css_op(current, normalized))) {
          throw new Error("CSS replay requires a semantic stylesheet change.");
        }
        return public_commit(aggregate.commitStylesheet(binding.identity, normalized));
      }
      if (operation !== undefined && is_library_schema_use_operation(operation)) {
        const binding = named.get(operation.library);
        if (binding === undefined) throw new Error("LiveMap Schema replay requires an existing Library.");
        const schema = HsonSchemaHandle.fromHson(operation.operation.schema);
        const replayed = public_commit(aggregate.useLibrarySchema(
          binding.identity,
          schema,
          operation.operation.previousSchemaDigest,
        ));
        if (!replayed.changed) throw new Error("LiveMap Schema replay cannot advance an unchanged governing binding.");
        return replayed;
      }
      if (operation === undefined || !is_library_add_operation(operation) || operation.operation.libraries.length === 0) {
        throw new Error("LiveMap replay requires a supported topology operation.");
      }
      aggregate.assertPublicMutationAllowed();
      const { definitions, interactionAdds } = capture_topology_addition(operation);
      return addLibrariesInternal(definitions, topology_css(operation), false, undefined, undefined, undefined, interactionAdds);
    },
    capture: () => aggregate.captureLibraries(),
    restore: (snapshot: LiveMapSnapshot) => {
      aggregate.restoreLibraries(snapshot, undefined, true);
    },
    // Surplus JavaScript callback arguments have no public cut semantics.
    cut: (options: LiveMapCutOptions = {}) => cut(options),
    commits: Object.freeze({
      observe: (listener: (commit: LiveMapCommit) => void) =>
        aggregate.observe((commit) => listener(public_commit(commit))),
    }),
  });
  const map = libraries as unknown as LiveMap;
  register_internal_livemap_aggregate_owner(libraries, aggregate);
  LOCUS_CUT.set(libraries, options => cut(options, undefined, true));
  DOCUMENT_SSR_CUT.set(libraries, (options, demanded) => {
    if (!Array.isArray(demanded)) throw new Error("SSR subject cut requires an exact demand array.");
    const result = cut(options, demanded);
    if (!("html" in result)) throw new Error("SSR subject cut requires HTML selection.");
    return result;
  });
  EXACT_LIBRARY_ADMISSION.set(libraries, (definitions) => addLibrariesInternal(definitions));
  PART_COLLECTION_ADMISSION.set(libraries, (name, parts) => {
    aggregate.assertPublicMutationAllowed();
    const checkCapture = aggregate.captureFence();
    const additions = capture_library_sources({ [name]: { parts } }, authoring);
    checkCapture();
    return addLibrariesInternal(additions, {}, false, checkCapture);
  });
  const readPart = (collection: string, member: string): ValidatedPart => {
    const checkCapture = aggregate.captureFence();
    if (typeof member !== "string") throw new TypeError("Part member key must be a string.");
    assert_hson_identifier_name(collection, "Library");
    assert_hson_identifier_name(member, "Part");
    const entry = named.get(collection);
    const contract = entry === undefined ? undefined : aggregate.libraryBinding(entry.identity);
    if (entry === undefined) throw new Error(`Unknown Part collection ${JSON.stringify(collection)} while selecting ${JSON.stringify(`${collection}/${member}`)}.`);
    if (entry.family !== "data" || contract?.validation !== PART_COLLECTION_VALIDATION) {
      throw new Error(`Library ${JSON.stringify(collection)} is not a governed Part collection; register it with definition: { parts }.`);
    }
    const part = read_admitted_part_member(aggregate.projectData(entry.identity, [member]), member);
    if (part === undefined) throw new Error(`Unknown Part member ${JSON.stringify(`${collection}/${member}`)}.`);
    checkCapture();
    return part;
  };
  PART_READ.set(libraries, readPart);
  DOCUMENT_COMPOSITION.set(libraries, (source, name, options) => {
    // Preserve existing batch/client/hosted authority fences before inspecting sources.
    aggregate.assertPublicMutationAllowed();
    if (typeof source !== "string" || typeof name !== "string") {
      throw new TypeError("Document composition requires source and result Library names.");
    }
    const checkCapture = aggregate.captureFence();
    const sourceAuthoring = require_source_authoring(authoring);
    const configuration = sourceAuthoring.options(options);
    let sourceScopes: DocumentScopedQuadRecord | undefined;
    const candidate = sourceAuthoring.expand(source, (sourceName) => {
      const entry = named.get(sourceName);
      if (entry === undefined) throw new Error(`Unknown composition source Library ${JSON.stringify(sourceName)}.`);
      if (entry.family !== "document") throw new TypeError(`Composition source Library ${JSON.stringify(sourceName)} is not a document.`);
      const css = aggregate.stylesheet(entry.identity);
      if (css.entries.length) {
        throw new Error(`Composition source Library ${JSON.stringify(sourceName)} has a managed stylesheet; transfer is not supported.`);
      }
      if (aggregate.documentScopes(entry.identity) !== undefined) {
        sourceScopes = aggregate.scopedDocumentState(entry.identity).scopes;
        if (sourceScopes.occurrences.length > 0 && configuration.configuration !== undefined) {
          throw new Error("Configured recomposition of realized scoped occurrences is unsupported.");
        }
      }
      const root = clone_hson_graph_without_quids(aggregate.root(entry.identity));
      const quads = aggregate.projectDocumentCorrespondence(entry.identity, []);
      return { root, ...(quads === undefined ? {} : { quads }) };
    }, configuration, readPart, "document");
    const definitions = capture_library_definitions([{ name, family: "document", schema: configuration.schema, ...candidate }])
      .map(definition => ({ ...definition, ...((sourceScopes ?? candidate.scoped).occurrences.length === 0 ? {}
        : { compositionScopes: sourceScopes ?? candidate.scoped, compositionStyles: candidate.styles }),
        compositionInteractions: candidate.interactions }));
    // Source coherence ends at this exact detached candidate. Ordinary admission
    // retains its own revision, identity and management fences thereafter.
    checkCapture();
    addLibrariesInternal(definitions, {}, false, undefined, undefined,
      candidate.styles.length ? { name, styles: candidate.styles } : undefined);
    const result = selected(name);
    if (result.mode !== "document") throw new Error("Document composition lost its admitted document Library.");
    return result;
  });
  if (clientRegistry !== undefined) CLIENT_LOCAL_LIBRARY_ADMISSION.set(libraries,
    (definitions, css, installed, assertAcceptance, interactionAdds, localAuthoring) =>
      addLibrariesInternal(definitions, css, true, assertAcceptance, () => {
        authoring ??= localAuthoring;
        installed?.();
      }, undefined, interactionAdds));
  register_echo_map_capability_internal(libraries, Object.freeze({
    revision: () => aggregate.revision(),
    documentMaps: () => Object.freeze([...named.values()]
      .filter((entry) => entry.family === "document"
        && (clientRegistry === undefined || clientRegistry.libraries.some((projected) => projected.name === entry.name)))
      .map((entry) => selected(entry.name))),
    acquire(owner: object) {
      aggregate.claimManagement(owner);
      try {
        const projection = aggregate.clientProjection();
        const snapshot = projection === undefined ? aggregate.hostedPosition() : undefined;
        return Object.freeze({
          runManaged: <T>(operation: () => T): T => operation(),
          release: (): void => aggregate.releaseManagement(owner),
          initialRecovery: Object.freeze({
            incarnationId: projection?.authority.incarnationId ?? snapshot?.authority.incarnationId,
            lastAppliedRev: projection?.revision ?? snapshot?.revision,
          }),
        });
      } catch (cause) {
        aggregate.releaseManagement(owner);
        throw cause;
      }
    },
  }));
  PUBLIC_MULTI_LIBRARY_MAPS.set(libraries, resolve);
  HOSTED_LIBRARY_ADMISSION.set(libraries, (owner, additions, css, assertEntryCurrent, interactionAdds, queryMembers) => {
    assertEntryCurrent();
    if (additions.length === 0 && !queryMembers?.length) throw new Error("Hosted Library admission batch is empty.");
    for (const { name } of additions) {
      if (named.has(name)) throw new Error(`LiveMap Library name ${JSON.stringify(name)} is duplicated.`);
    }
    const prepared = aggregate.prepareAddOwnedLibrariesManaged(owner, additions.map((definition) => {
      const { name, root, schema, family } = definition;
      const quads = own_document_quads(definition);
      const part = own_part_candidate(definition);
      return Object.freeze({
        name, root, family,
        ...(part === undefined ? {} : { part }),
        ...(quads === undefined ? {} : { quads }),
        ...(definition.scopes === undefined ? {} : { scopes: definition.scopes }),
        ...(definition.compositionScopes === undefined ? {} : { compositionScopes: definition.compositionScopes }),
        hsonSchema: schema,
        ...(definition.validation === undefined ? {} : { validation: definition.validation }),
        ...(definition.authored === true ? { authored: true } : {}),
        ...(definition.documentInteractions === undefined ? {} : { documentInteractions: definition.documentInteractions }),
        ...(css !== undefined && Object.hasOwn(css, name) ? { css: decode_portable_document_stylesheet(css[name]) } : {}),
      });
    }), assertEntryCurrent, interactionAdds, queryMembers);
    return Object.freeze({
      transition: prepared.transition,
      afterInstall: () => {
        for (let index = 0; index < additions.length; index += 1) {
          const definition = additions[index];
          const identity = prepared.identities[index];
          if (definition === undefined || identity === undefined) throw new Error("Hosted Library admission lost an identity.");
          add(definition, identity);
        }
      },
    });
  });
  if (clientRegistry !== undefined) CLIENT_PROJECTION_RECONCILE.set(libraries, (owner, snapshot, scoped, assertAcceptance, delivery) => {
    const assertCurrent = aggregate.captureManagedRestorationFence(owner);
    if (!is_client_projection_installation(snapshot)) snapshot = own_portable_aggregate_snapshot(snapshot, scoped);
    assertCurrent();
    const prior = aggregate.clientProjection();
    if (prior === undefined) throw new Error("Client projection is unavailable.");
    const previousNames = prior.registry.libraries.filter((entry) => entry.scope === undefined)
      .map((entry) => entry.name);
    const inputs = new Map<string, Pick<CanonicalLibraryDefinition, "name" | "family" | "schema">>();
    for (const entry of snapshot.libraries) {
      const contract = snapshot.registry.libraries.find((candidate) => candidate.name === entry.name);
      if (contract === undefined || contract.scope === "hson-internal") continue;
      const schema = typeof entry.schema === "string" ? HsonSchemaHandle.fromHson(entry.schema) : nominal_hson_schema(entry.schema);
      inputs.set(entry.name, { name: entry.name, family: entry.mode === "document" ? "document" : "data", schema });
    }
    assertCurrent();
    aggregate.restoreClientHostedManaged(owner, snapshot, projected => {
      const nextByName = new Map(projected.map((entry) => [entry.name, entry.identity]));
      const removals = previousNames.flatMap(name => {
        const existing = named.get(name);
        return existing === undefined || nextByName.get(name) === existing.identity ? []
          : [{ name, identity: existing.identity }];
      });
      const additions = projected.flatMap(entry => {
        if (named.get(entry.name)?.identity === entry.identity) return [];
        const input = inputs.get(entry.name);
        if (input === undefined) throw new Error("Reconciled Library definition is unavailable.");
        return [Object.freeze({ ...input, identity: entry.identity })];
      });
      return () => {
        const notifyRetirement: Array<() => void> = [];
        for (const { name, identity } of removals) {
          const facade = selectedFacades.get(name);
          named.delete(name);
          namesByIdentity.delete(identity);
          selectedFacades.delete(name);
          const notify = facade === undefined ? undefined : install_facade_retirement(facade);
          if (notify !== undefined) notifyRetirement.push(notify);
        }
        for (const entry of additions) {
          namesByIdentity.set(entry.identity, entry.name);
          named.set(entry.name, entry);
        }
        return () => { for (const notify of notifyRetirement) notify(); };
      };
    }, scoped, assertAcceptance, delivery);
  });
  return map;
}

/** Construct the authority-owned partition of one composed Echo LiveMap. @internal */
export function make_livemap_client_composition_from_portable_aggregate_internal(
  snapshot: PortableAggregateSnapshot, scoped = false,
): LiveMap {
  const admitted = portable_aggregate_inputs_internal(snapshot, scoped);
  return make_livemap_from_canonical_libraries_internal(admitted.inputs, admitted.systems, snapshot, undefined, scoped);
}

/** Structurally admit one authority partition without constructing its runtime. @internal */
export function portable_aggregate_inputs_internal(
  snapshot: PortableAggregateSnapshot,
  scoped = false,
): Readonly<{ inputs: readonly CanonicalLibraryDefinition[]; systems: readonly InitialSystemState[] }> {
  assert_portable_aggregate_snapshot_shape(snapshot, scoped);
  const inputs: CanonicalLibraryDefinition[] = [];
  const systems: InitialSystemState[] = [];
  for (let index = 0; index < snapshot.registry.libraries.length; index += 1) {
    const entry = snapshot.registry.libraries[index];
    const encoded = snapshot.libraries[index];
    if (entry === undefined || encoded === undefined || entry.name !== encoded.name
      || entry.mode !== encoded.mode) {
      throw new Error("Client projection Library metadata is malformed.");
    }
    const schema = qualify_snapshot_schema(entry, encoded, "Client projection Library metadata is malformed.");
    const root = decode_hosted_root(encoded.root, HOSTED_MAX_SNAPSHOT_BYTES);
    admit_portable_hson_node(root, "Client projection root");
    if (entry.scope === "hson-internal") {
      systems.push(Object.freeze({ key: entry.name, transportName: entry.name, root, hsonSchema: schema }));
    } else {
      inputs.push({ name: entry.name, family: entry.mode === "document" ? "document" : "data", root, schema,
        ...(encoded.scopes === undefined ? {} : { scopes: encoded.scopes }),
        ...(own_data_library_validation(entry) === undefined ? {} : { validation: own_data_library_validation(entry) }),
        ...(own_document_quads(encoded) === undefined ? {} : { quads: decode_document_quads(own_document_quads(encoded), root, entry.mode) }) });
    }
  }
  return Object.freeze({ inputs: Object.freeze(inputs), systems: Object.freeze(systems) });
}

/** @internal Install a fresh map from a portable local snapshot. */
export function restore_livemap_from_snapshot_internal(
  snapshot: LiveMapSnapshot,
  authoring?: DocumentAuthoring,
): LiveMap {
  return restore_portable_document_receiver_internal(snapshot, authoring).map;
}

/** Fresh final-only receiver retaining this installation's bounded correspondence. @internal */
export function restore_portable_document_receiver_internal(snapshot: LiveMapSnapshot, authoring?: DocumentAuthoring): Readonly<{
  map: LiveMap; correspondence: import("./livemap.internal.js").PortableQuadRestoration;
}> {
  snapshot = migrate_detached_interaction_schema(own_libraries_snapshot(snapshot));
  if (snapshot.registryDigest !== snapshot.registry.digest
    || snapshot.libraries.length !== snapshot.registry.libraries.length) {
    throw new Error("LiveMap Libraries snapshot registry is malformed.");
  }

  const inputs: CanonicalLibraryDefinition[] = [];
  const systems: InitialSystemState[] = [];
  for (let index = 0; index < snapshot.registry.libraries.length; index += 1) {
    const registry = snapshot.registry.libraries[index];
    const library = snapshot.libraries[index];
    if (registry === undefined || library === undefined
      || registry.name !== library.name
      || registry.mode !== library.mode) {
      throw new Error("LiveMap Libraries snapshot Library metadata is malformed.");
    }
    const schema = qualify_snapshot_schema(registry, library, "LiveMap Libraries snapshot Library metadata is malformed.");
    const root = decode_hosted_root(library.root, HOSTED_MAX_SNAPSHOT_BYTES);
    admit_portable_hson_node(root, "LiveMap Libraries snapshot");
    if (registry.scope === "hson-internal") {
      systems.push(Object.freeze({
        key: registry.name,
        transportName: registry.name,
        root,
        hsonSchema: schema,
      }));
      continue;
    }
    inputs.push({ name: registry.name, family: registry.mode === "document" ? "document" : "data", root,
      schema,
      ...(own_data_library_validation(registry) === undefined ? {} : { validation: own_data_library_validation(registry) }) });
  }

  const map = make_livemap_from_canonical_libraries_internal(inputs, systems, undefined, {}, false, authoring);
  const aggregate = internal_livemap_aggregate_authority(map);
  const correspondence = aggregate.restorePortableLibrariesWithCorrespondence(snapshot);
  return Object.freeze({ map, correspondence });
}

/** Register all change sources before invoking caller code for the first time. */
function watch_current<TState, TValue>(
  subscribe: (sample: (restored?: boolean) => void) => LiveMapDisposer,
  readState: () => TState,
  readValue: (state: TState) => TValue,
  equal: (left: TState, right: TState) => boolean,
  listener: (value: TValue) => void,
): LiveMapDisposer {
  if (typeof listener !== "function") throw new TypeError("LiveMap watch listener must be callable.");
  let last: { state: TState } | undefined;
  let active = true;
  const sample = (restored = false) => {
    if (!active) return;
    const state = readState();
    if (!restored && last !== undefined && equal(last.state, state)) return;
    const value = readValue(state);
    last = { state };
    listener(value);
  };
  const stop = subscribe(sample);
  const dispose = () => {
    if (!active) return;
    active = false;
    last = undefined;
    stop();
  };
  try { sample(); }
  catch (cause) { dispose(); throw cause; }
  return dispose;
}

function make_data_library(
  library: NamedLibrary,
  aggregate: ReturnType<typeof internal_livemap_aggregate_authority>,
  public_commit: (commit: LiveMapAggregateCommit) => LiveMapCommit,
): LiveMapDataLibrary {
  const contract = aggregate.libraryBinding(library.identity);
  if (contract === undefined || !is_data_livemap_mode(contract.mode)) {
    throw new Error(`LiveMap Library ${JSON.stringify(library.name)} is not a data Library.`);
  }
  const snap = (path: LivePath = []): JsonValue | undefined => aggregate.snap(library.identity, path);
  const canonical = (path: LivePath = []) => {
    const value = aggregate.projectData(library.identity, path);
    return value === undefined ? undefined : hson_data_text_from_value(value);
  };
  const public_data_commit = (commit: LiveMapAggregateCommit): LiveMapCommit<string, LiveMapDataOp> =>
    public_commit(commit) as LiveMapCommit<string, LiveMapDataOp>;
  const handle = <TValue = JsonValue | undefined>(
    path: LivePath, refinements: readonly DataLocationRefinement[] = [],
  ): LiveMapLibraryPathHandle<TValue> => {
    const stablePath = clone_live_path(must_live_path(path));
    const isParts = contract.validation === PART_COLLECTION_VALIDATION;
    if (isParts) assert_part_public_path(stablePath);
    type DataCommit = LiveMapCommit<string, LiveMapDataOp>;
    const check = () => refinements.every(({ path, expected }) => matches_data_location(aggregate.dataKind(library.identity, path), expected));
    const read = () => check() ? snap(stablePath) : undefined;
    const refine = (expected: DataLocationRefinement["expected"]) => handle(stablePath, [...refinements, { path: stablePath, expected }]);
    const target = (path: LivePath) => aggregate.target(library.identity, path);
    const assertion = ({ path, expected }: DataLocationRefinement) => data_location_assertion(target(path), expected);
    const commit = (writes: readonly LiveMapAggregateWrite[], collection?: "array" | "object") =>
      public_data_commit(aggregate.commit([
        ...refinements.map(assertion),
        ...(collection === undefined ? [] : [assertion({ path: stablePath, expected: collection })]),
        ...writes,
      ]));
    const commitProjected = (ops: readonly LiveMapProjectedPropagationWrite[], collection?: "array" | "object") =>
      commit(ops.map(op => ({ target: target(op.path), ...op })), collection);
    const projectedRead = (targetPath: LivePath): OrderedProjectedValue | undefined => check() ? aggregate.projectData(library.identity, targetPath) : undefined;
    const projectedAuthority: LiveMapProjectedPropagation<DataCommit> = {
      read: projectedRead,
      snap: path => check() ? snap(path) : undefined,
      kind: path => check() ? aggregate.dataKind(library.identity, path) : "missing",
      keys: path => check() ? aggregate.dataKeys(library.identity, path) : undefined,
      arrayRange: (path, bounds) => check() ? aggregate.dataArrayRange(library.identity, path, bounds) : undefined,
      length: path => check() ? aggregate.dataLength(library.identity, path) : undefined,
      commit: commitProjected,
    };
    const currentKind = () => projectedAuthority.kind(stablePath);
    const initialKind = currentKind();
    const collection_capabilities = (kind: "array" | "object") => {
      // Commands with Data arguments can run caller code during reflection.
      // Submit their captured arguments so the planner reads the updated candidate.
      const commands = collection_commands(command => commit([
        { target: target(stablePath), kind: "collection", command },
      ], command.collection), undefined, command => {
        aggregate.librarySchema(library.identity);
        return isParts ? normalize_part_collection_command(command, stablePath) : command;
      });
      const authority = { ...projectedAuthority, commit: (ops: readonly LiveMapProjectedPropagationWrite[]) => commitProjected(ops, kind) };
      // Preserve submitted collection intent even when a helper would
      // return a no-op before reaching the receiving field's authority.
      const hasMaintainedData = aggregate.hasMaintainedData(library.identity);
      if (kind === "object") {
        const api = make_livemap_object_api<TValue, DataCommit>({} as never, stablePath, authority);
        return { object: Object.freeze({
          ...omit_object_discriminant(isParts ? part_object_boundary(api, stablePath) : api),
          setKey: commands.object.setKey,
          setMany: commands.object.setMany,
          deleteMany: commands.object.deleteMany,
          ...(hasMaintainedData ? commands.object : {}),
        }) };
      }
      const api = make_livemap_array_api<TValue, DataCommit>({} as never, stablePath, authority);
      return { array: Object.freeze({
        ...omit_array_collisions(api),
        push: commands.array.push,
        pushMany: commands.array.pushMany,
        unshift: commands.array.unshift,
        unshiftMany: commands.array.unshiftMany,
        splice: commands.array.splice,
        insert: commands.array.insert,
        replace: commands.array.replace,
        removeValue: commands.array.removeValue,
        removeAll: commands.array.removeAll,
        ...(hasMaintainedData ? commands.array : {}),
      }) };
    };
    const hson = () => check() ? canonical(stablePath) : undefined;
    const write = (kind: "set" | "replace", value: unknown) => {
      aggregate.librarySchema(library.identity);
      return commitProjected([{
        kind, path: stablePath,
        value: must_ordered_projected_value(isParts ? normalize_part_css_authoring(value, stablePath) : value, stablePath),
      }]);
    };
    const facade = {
      get rev() { aggregate.librarySchema(library.identity); return aggregate.revision(); },
      path: () => { aggregate.librarySchema(library.identity); return clone_live_path(stablePath); },
      snap: () => read() as TValue,
      hson,
      must: required_reads(() => read() as TValue, hson),
      at: ((child: LivePath) => handle([...stablePath, ...must_live_path(child)], refinements)) as unknown as LiveMapLibraryPathHandle<TValue>["at"],
      watch: (listener: (next: TValue) => void) => watch_current(sample => {
        const stopWatch = aggregate.watch(library.identity, stablePath, () => sample());
        const stopRestore = aggregate.observeRestore(event => {
          if (event.libraries.includes(library.identity)) sample(true);
        }, library.identity);
        return () => { stopWatch(); stopRestore(); };
      }, () => check() ? aggregate.projectData(library.identity, stablePath) : undefined,
      () => read() as TValue, optional_ordered_projected_value_equal, listener),
      feed: (listener: (event: LiveMapLibraryFeedEvent) => void) => aggregate.feed(
        library.identity, stablePath, (event) => {
          const ops = event.operations.map((entry) => entry.operation).filter(
            (operation): operation is LiveMapDataOp => !("domain" in operation),
          );
          if (ops.length === 0) return;
          const commit = public_commit(event.commit);
          listener(Object.freeze({ op: ops[0]!, ops: Object.freeze(ops),
            path: clone_live_path(stablePath), commit }));
        },
      ),
      set: (value: LiveMapSetValue<TValue>) => write("set", value),
      replace: (value: LiveMapWriteValue<TValue>) => write("replace", value),
      delete: () => commitProjected([{ kind: "delete", path: stablePath }]),
      update: (updater: (value: TValue) => LiveMapSetValue<TValue>) => {
        require_data_location(check);
        return write("set", updater(read() as TValue));
      },
      kind: currentKind,
      present: () => currentKind() === "missing" ? undefined : refine("present"),
      asObject: () => currentKind() === "object" ? refine("object") : undefined,
      asArray: () => currentKind() === "array" ? refine("array") : undefined,
      asScalar: () => currentKind() === "scalar" ? refine("scalar") : undefined,
      ...(initialKind === "array" || initialKind === "object" ? collection_capabilities(initialKind) : {}),
    };
    if (isParts && stablePath.length === 1 && typeof stablePath[0] === "string") {
      const member = stablePath[0];
      attach_part_write(facade, (...input) => {
        const assertCurrent = aggregate.captureFence();
        const readMember = () => {
          require_data_location(check);
          const value = aggregate.projectData(library.identity, [...stablePath, "document"]);
          if (value === undefined) throw new Error(`Unknown Part member ${JSON.stringify(member)}.`);
          return value;
        };
        const document = readMember();
        if (typeof document !== "string") throw new Error(`Unknown Part member ${JSON.stringify(member)}.`);
        // Connector authoring needs the receiving interface, not the selected
        // Part's CSS or occurrence associations. Those belong to composition.
        const events = aggregate.projectData(library.identity, [...stablePath, "events"]);
        const authored = parse_authored_document_library(document, undefined, true);
        const declarations = events === undefined ? authored.events
          : new Map([...read_part_events(events), ...authored.events ?? []]);
        const source = write_part_invocation(library.name, member, input, authored.root, declarations);
        assertCurrent();
        readMember();
        return source;
      });
    }
    register_data_location_refinements(facade, refinements);
    return Object.freeze(facade) as unknown as LiveMapLibraryPathHandle<TValue>;
  };

  function library_snap(): DataValueRead | undefined;
  function library_snap<const TPath extends LivePath>(path: TPath): import("../../types/livemap.types.js").LiveMapPathValue<DataValueRead | undefined, TPath>;
  function library_snap(path: LivePath = []): DataValueRead | undefined {
    if (contract?.validation === PART_COLLECTION_VALIDATION) assert_part_public_path(must_live_path(path));
    return snap(path);
  }
  function library_at(path: LivePath): LiveMapLibraryPathHandle {
    return handle(path);
  }
  const facade: LiveMapDataLibrary = {
    mode: contract.mode,
    get rev() { aggregate.librarySchema(library.identity); return aggregate.revision(); },
    root: () => contract.validation === PART_COLLECTION_VALIDATION ? aggregate.root(library.identity) : clone_node(aggregate.root(library.identity)),
    snap: library_snap,
    hson: () => canonical(),
    must: required_reads(() => library_snap(), canonical),
    at: library_at as unknown as LiveMapDataLibrary["at"],
    schema: Object.freeze({
      get: () => aggregate.librarySchema(library.identity) as HsonSchemaHandle<unknown, "data">,
      use: (schema: HsonSchemaHandle) => public_commit(aggregate.useLibrarySchema(library.identity, schema)),
    }),
  };
  Object.defineProperty(facade, "css", {
    get: () => { throw new Error(`LiveMap Library ${JSON.stringify(library.name)} is a data Library; document CSS is unavailable.`); },
  });
  const frozen = Object.freeze(facade);
  const selected = contract.validation === PART_COLLECTION_VALIDATION
    ? make_parts_facade(frozen, name => aggregate.dataKind(library.identity, [name]) !== "missing") : frozen;
  register_livemap_projected_identity_api(selected, make_livemap_projected_identity_api(
    () => selected,
    Object.freeze({
      root: () => aggregate.root(library.identity),
      overlay: () => aggregate.projectedOverlay(library.identity),
      identityEpoch: aggregate.identityEpoch(),
      acquireLocalIdentity: (path, quid) => aggregate.acquireLocalProjectedIdentity(library.identity, path, quid),
    }),
  ));
  register_livemap_identity_epoch_owner(selected, aggregate.identityEpoch());
  register_internal_authority_position_observer(selected,
    listener => aggregate.observeAuthorityPosition(listener, "published", library.identity));
  return selected;
}


function omit_object_discriminant<TValue, TCommit>(
  api: ReturnType<typeof make_livemap_object_api<TValue, TCommit>>,
) {
  const { is: _is, ...capabilities } = api;
  return capabilities;
}

function omit_array_collisions<TValue, TCommit>(
  api: ReturnType<typeof make_livemap_array_api<TValue, TCommit>>,
) {
  const { is: _is, ...capabilities } = api;
  return capabilities;
}

const DOCUMENT_REALIZATION_SOURCE = new WeakMap<object, Readonly<{
  aggregate: ReturnType<typeof internal_livemap_aggregate_authority>;
  identity: LiveMapLibraryIdentity;
  name: string;
  map: () => LiveMap;
}>>();

export function document_realization_source(selected: object) {
  const source = DOCUMENT_REALIZATION_SOURCE.get(selected);
  if (source === undefined) throw new TypeError("Select an established LiveMap Document Library.");
  return source;
}

function make_document_library(
  library: NamedLibrary,
  aggregate: ReturnType<typeof internal_livemap_aggregate_authority>,
  public_commit: (commit: LiveMapAggregateCommit) => LiveMapCommit,
  map: () => LiveMap,
): LiveMapDocumentLibrary {
  const contract = aggregate.libraryBinding(library.identity);
  if (contract === undefined || contract.mode !== "document") {
    throw new Error(`LiveMap Library ${JSON.stringify(library.name)} is not a document Library.`);
  }

  const root = (): HsonNode => aggregate.root(library.identity);
  const document_commits = Object.freeze({
    observe: (listener: (observation: LiveMapCommitObservation) => void) => {
      aggregate.librarySchema(library.identity);
      const stopCommit = aggregate.observe(aggregateCommit => {
        const installed = aggregate.documentStateFor(library.identity, aggregateCommit);
        if (installed === undefined) return;
        const mapped = aggregate.documentCommitFor(library.identity, aggregateCommit);
        const selectedOperations = aggregateCommit.operations
          .filter((entry) => entry.target.library === library.identity)
          .map((entry) => entry.operation)
          .filter((operation): operation is LiveMapGraphOp => "domain" in operation && operation.domain === "graph");
        const commit: LiveMapGraphCommit = mapped ?? Object.freeze({
          changed: selectedOperations.length > 0,
          prevRev: aggregateCommit.prevRev,
          rev: aggregateCommit.rev,
          ops: Object.freeze(selectedOperations),
        });
        const observation: LiveMapCommitObservation = Object.freeze({
          kind: "commit" as const,
          commit,
          origin: "authoritative" as const,
        });
        listener(observation);
      }, library.identity);
      const stopRestore = aggregate.observeRestore(event => {
        if (!event.libraries.includes(library.identity)) return;
        const installed = event.documentState(library.identity);
        if (installed === undefined) throw new Error("Restored Document Library has no installed-state evidence.");
        if (!event.changedLibraries.includes(library.identity) && event.continuity === "same-epoch") {
          const commit: LiveMapGraphCommit = Object.freeze({
            changed: false,
            prevRev: event.previousRevision,
            rev: event.revision,
            ops: Object.freeze([]),
          });
          const observation: LiveMapCommitObservation = Object.freeze({
            kind: "commit" as const,
            origin: "replay" as const,
            commit,
          });
          listener(observation);
          return;
        }
        const observation: LiveMapCommitObservation = Object.freeze({
          kind: "snapshot" as const,
          origin: "snapshot" as const,
          revision: event.revision,
        });
        listener(observation);
      }, library.identity);
      return () => {
        stopCommit();
        stopRestore();
      };
    },
  });

  const controller = Object.freeze({
    mode: "document" as const,
    rev: () => aggregate.revision(),
    captureFence: () => aggregate.captureFence(),
    root,
    overlay: () => aggregate.documentOverlay(library.identity),
    commits: document_commits,
    identityEpoch: aggregate.identityEpoch(),
    commitOperation: <TOp extends LiveMapGraphOp>(operation: TOp) =>
      aggregate.commitDocumentOperation(library.identity, operation),
    acquireLocalIdentity: (path: import("../../types/livemap.types.js").LiveMapDocumentPath, quid: string, participant?: import("./livemap.runtime-identity.js").LiveMapRuntimeIdentityParticipant) =>
      aggregate.acquireLocalDocumentIdentity(library.identity, path, quid, participant),
  });
  const mutation = make_livemap_document_mutation_api(controller);
  // Input admission may invoke proxy traps. Fence q delegation through the same
  // mutation controller so reentrant work cannot redirect a captured subject.
  const quadEditFences: Array<() => void> = [];
  const quadMutation = make_livemap_document_mutation_api({
    ...controller,
    commitOperation: (operation) => {
      const assertCurrent = quadEditFences.at(-1);
      if (assertCurrent === undefined) throw new Error("QUAD edit has no current subject fence.");
      assertCurrent();
      return controller.commitOperation(operation);
    },
  });
  const quad_edit = <T>(run: () => T, assertSubject: () => void): T => {
    const assertCurrent = aggregate.captureFence();
    quadEditFences.push(() => {
      assertCurrent();
      assertSubject();
    });
    try { return run(); } finally { quadEditFences.pop(); }
  };
  const rawAttrs = Object.freeze({
    ...make_livemap_document_attrs_read_api(controller),
    ...mutation.attrs,
  });
  const rawFlags = Object.freeze({
    ...make_livemap_document_flags_read_api(controller),
    ...mutation.flags,
  });

  const multi_commit = (commit: LiveMapGraphCommit): LiveMapCommit => {
    const aggregateCommit = aggregate.aggregateCommitForDocument(commit);
    if (aggregateCommit !== undefined) return public_commit(aggregateCommit);
    return Object.freeze({
      kind: "map" as const,
      changed: commit.changed,
      prevRev: commit.prevRev,
      rev: commit.rev,
      operations: Object.freeze([]),
    });
  };

  const raw_at = make_livemap_document_location_factory(
    Object.freeze({
      get rev() { aggregate.librarySchema(library.identity); return aggregate.revision(); },
      root,
    }),
    "document",
    Object.freeze({
      attrs: rawAttrs,
      flags: rawFlags,
      replace: mutation.replaceContent,
      remove: mutation.removeContent,
      insert: mutation.insertContent,
      move: mutation.moveContent,
    }),
    (path, listener) => {
      const stopCommit = aggregate.observe(commit => {
        if (!commit.operations.some((operation) => operation.target.library === library.identity)) return;
        listener(read_livemap_document_logical_location(root(), "document", path));
      }, library.identity);
      const stopRestore = aggregate.observeRestore(event => {
        if (!event.libraries.includes(library.identity)) return;
        listener(read_livemap_document_logical_location(root(), "document", path), true);
      }, library.identity);
      return () => {
        stopCommit();
        stopRestore();
      };
    },
  );
  const elementLocations = new WeakMap<object, WritableDocumentLocation>();
  const otherLocations = new WeakMap<object, WritableDocumentLocation>();
  const quad_at = make_livemap_document_location_factory(
    Object.freeze({ get rev() { return controller.rev(); }, root }), "document",
    Object.freeze({
      attrs: Object.freeze({ ...make_livemap_document_attrs_read_api(controller), ...quadMutation.attrs }),
      flags: Object.freeze({ ...make_livemap_document_flags_read_api(controller), ...quadMutation.flags }),
      replace: quadMutation.replaceContent, remove: quadMutation.removeContent,
      insert: quadMutation.insertContent, move: quadMutation.moveContent,
    }),
    (path, listener) => raw_at(path).watch(listener),
  );
  const listenAt = (select: (() => readonly number[]) | undefined, assertLifetime?: () => void) => synchronous_document_listener((destination, key, input, assertReadable) => {
    assertReadable();
    const authority = aggregate.documentAuthority(library.identity);
    if (authority !== undefined) aggregate.assertPublicMutationAllowed();
    const captured = capture_document_click(document, library.name, select, destination, key, input, assertLifetime);
    // Data reflection can reenter. Check the owner and use the captured
    // subject's continuity against the installed graph at the commit boundary.
    assertReadable();
    if (aggregate.documentAuthority(library.identity) !== authority) throw new Error("Document listener authority changed before acceptance.");
    const edit = interaction_addition(captured.descriptor());
    commit_interaction_edit_internal(aggregate, edit);
    return captured.id;
  }, guard => document_callback_listener(document, select, guard), (source, assertReadable) => {
    assertReadable();
    const authority = aggregate.documentAuthority(library.identity);
    if (authority !== undefined) aggregate.assertPublicMutationAllowed();
    aggregate.librarySchema(library.identity);
    const captured = capture_document_event(document, library.name, select, source, assertLifetime);
    assertReadable();
    if (aggregate.documentAuthority(library.identity) !== authority) throw new Error("Document listener authority changed before acceptance.");
    commit_interaction_edit_internal(aggregate, interaction_addition(captured.descriptor()));
    return captured.id;
  });
  const wrap_location = (raw: ReturnType<typeof raw_at>, check?: () => boolean, qualified?: boolean, refinements: readonly DocumentLocationRefinement[] = []): WritableDocumentLocation => {
    const read = () => check?.() === false ? undefined : raw.snap();
    // Cache by coordinate and qualification so a fresh selection can reflect the
    // current endpoint without changing any retained handle's capabilities.
    const elementQualified = qualified ?? is_ordinary_element_node(read());
    const cache = elementQualified ? elementLocations : otherLocations;
    const existing = check === undefined ? cache.get(raw) : undefined;
    if (existing !== undefined) return existing;
    const snap = () => check?.() === false ? undefined : document_markup(root(), raw.path());
    const hson = () => document_hson(read());
    const refine = (predicate: (value: HsonNode | Primitive | undefined) => boolean, element: boolean, expected: DocumentLocationRefinement["expected"]) =>
      wrap_location(raw, () => check?.() !== false && predicate(raw.snap()), element, [...refinements, { path: raw.path(), expected }]);
    const edit = <T>(run: () => T): T => {
      if (check === undefined) return run();
      const assertSubject = () => {
        if (!check()) throw new TypeError("Document location refinement no longer matches.");
      };
      assertSubject();
      return quad_edit(run, assertSubject);
    };
    const writable = check === undefined ? raw : quad_at(raw.path());
    const wrapped = {
      get rev() { return raw.rev; },
      path: () => raw.path(),
      snap, hson, must: required_reads(snap, hson),
      watch: (listener: (next: string | undefined) => void) => watch_current(sample => raw.watch((_value, restored) => sample(restored)), snap, v => v, Object.is, listener),
      at: (path: readonly number[]) => wrap_location(raw.at(path), check, undefined, refinements),
      id: (value: string) => {
        const found = raw.id(value);
        return found === undefined ? undefined : wrap_location(found, check, undefined, refinements);
      },
      kind: () => {
        const value = read();
        if (value === undefined) return "missing" as const;
        if (is_ordinary_element_node(value)) return "element" as const;
        return is_Node(value) ? "root" as const : "text" as const;
      },
      present: () => {
        const value = read();
        return value === undefined ? undefined : refine(next => next !== undefined, is_ordinary_element_node(value), "present");
      },
      asElement: () => is_ordinary_element_node(read()) ? refine(is_ordinary_element_node, true, "element") : undefined,
      asRoot: () => {
        const value = read();
        return is_Node(value) && !is_ordinary_element_node(value) ? refine(value => is_Node(value) && !is_ordinary_element_node(value), false, "root") : undefined;
      },
      asText: () => {
        const value = read();
        return value !== undefined && !is_Node(value) ? refine(value => value !== undefined && !is_Node(value), false, "text") : undefined;
      },
      replace: (value: LiveMapDocumentContent) => edit(() => multi_commit(writable.replace(value))),
      delete: () => edit(() => multi_commit(writable.delete())),
      insert: (index: number, value: LiveMapDocumentContent) => edit(() => multi_commit(writable.insert(index, value))),
      move: (from: number, to: number) => edit(() => multi_commit(writable.move(from, to))),
      attrs: Object.freeze({
        get: (name: string) => raw.attrs.get(name),
        has: (name: string) => raw.attrs.has(name),
        keys: () => raw.attrs.keys(),
        must: Object.freeze({ get: (name: string) => raw.attrs.must.get(name) }),
        set: (name: string, value: LiveMapDocumentAttributeValue) => edit(() => multi_commit(writable.attrs.set(name, value))),
        drop: (name: string) => edit(() => multi_commit(writable.attrs.drop(name))),
        setMany: (values: LiveMapDocumentAttrs) => edit(() => multi_commit(writable.attrs.setMany(values))),
        dropMany: (names: readonly string[]) => edit(() => multi_commit(writable.attrs.dropMany(names))),
        clear: () => edit(() => multi_commit(writable.attrs.clear())),
        replace: (values: LiveMapDocumentAttrs) => edit(() => multi_commit(writable.attrs.replace(values))),
      }),
      flags: Object.freeze({
        has: (name: string) => raw.flags.has(name),
        set: (...names: string[]) => edit(() => multi_commit(writable.flags.set(...names))),
        clear: (...names: string[]) => edit(() => multi_commit(writable.flags.clear(...names))),
      }),
    };
    if (elementQualified) Object.defineProperty(wrapped, "listen", { enumerable: true, get: () => listenAt(() => {
      if (check?.() === false) throw new TypeError("Document listener subject must be an ordinary element.");
      return raw.path();
    }) });
    const location = Object.freeze(wrapped) as WritableDocumentLocation;
    register_document_location_refinements(location, refinements);
    if (check === undefined) cache.set(raw, location);
    return location;
  };

  const attrs = Object.freeze({
    ...make_livemap_document_attrs_read_api(controller),
    set: (target: LiveMapDocumentRequestTarget, name: string, value: LiveMapDocumentAttributeValue) =>
      multi_commit(mutation.attrs.set(target, name, value)),
    drop: (target: LiveMapDocumentRequestTarget, name: string) => multi_commit(mutation.attrs.drop(target, name)),
    setMany: (target: LiveMapDocumentRequestTarget, values: LiveMapDocumentAttrs) => multi_commit(mutation.attrs.setMany(target, values)),
    dropMany: (target: LiveMapDocumentRequestTarget, names: readonly string[]) => multi_commit(mutation.attrs.dropMany(target, names)),
    clear: (target: LiveMapDocumentRequestTarget) => multi_commit(mutation.attrs.clear(target)),
    replace: (target: LiveMapDocumentRequestTarget, values: LiveMapDocumentAttrs) => multi_commit(mutation.attrs.replace(target, values)),
  });
  const flags = Object.freeze({
    ...make_livemap_document_flags_read_api(controller),
    set: (target: LiveMapDocumentRequestTarget, ...names: string[]) => multi_commit(mutation.flags.set(target, ...names)),
    clear: (target: LiveMapDocumentRequestTarget, ...names: string[]) => multi_commit(mutation.flags.clear(target, ...names)),
  });

  let document: object;
  const identityApi = make_livemap_document_identity_api(() => document, controller);
  const documentApi = Object.freeze({
    root: () => clone_node(root()),
    content: Object.freeze(Object.assign(
      () => clone_node(root()).$_content.slice(),
      {
        replace(target: LiveMapDocumentRequestTarget, index: number, replacement: LiveMapDocumentContent) {
          if (arguments.length !== 3) throw new TypeError("Document content replacement requires exactly three arguments; caller-authored lineage is unsupported.");
          return multi_commit(mutation.replaceContent(target, index, replacement));
        },
        insert: (target: LiveMapDocumentRequestTarget, index: number, content: LiveMapDocumentContent) => multi_commit(mutation.insertContent(target, index, content)),
        remove: (target: LiveMapDocumentRequestTarget, index: number) => multi_commit(mutation.removeContent(target, index)),
        move: (target: LiveMapDocumentRequestTarget, from: number, to: number) => multi_commit(mutation.moveContent(target, from, to)),
      },
    )),
    byQuid: (quid: string) => {
      if (!is_persisted_quid(quid)) return undefined;
      const path = controller.overlay().pathForQuid(quid);
      if (path === undefined) return undefined;
      const view = clone_livemap_document_exact_view(root(), "document", controller.overlay());
      const node = resolve_document_path(view, "document", path);
      return is_Node(node) ? node : undefined;
    },
    attrs,
    flags,
  });
  document = documentApi;
  register_livemap_document_identity_api(documentApi, identityApi);
  register_livemap_document_identity_overlay(documentApi, controller.overlay);
  register_livemap_document_identity_authority(documentApi, controller, library.identity);
  register_livemap_identity_epoch_owner(documentApi, controller.identityEpoch);

  const snap = () => document_markup(root())!;
  const hson = () => document_hson(root())!;
  const commitCss = (operation: import("../../types/livemap.types.js").LiveMapCssOp): void => {
    reconcile_document_css(facade);
    aggregate.commitStylesheet(library.identity, operation);
  };
  // Selection families own their guards. The installed observer must not keep
  // discarded intermediates in page.q("nav").q("button") alive. These weak
  // subscriptions carry no identity authority; live handles are checked on every
  // installation, independently of GC, before public callbacks can reenter.
  type QuadGuard = {
    retire: () => void;
    path: () => readonly number[] | undefined;
    check: (scopes: ReadonlyMap<DocumentQuadOccurrenceLifetime, DocumentQuadOccurrenceScope>) => void;
  };
  const quadGuards = new Set<WeakRef<QuadGuard>>();
  let stopQuads: (() => void) | undefined;
  const remove_quad_guard = (reference: WeakRef<QuadGuard>) => {
    quadGuards.delete(reference);
    if (quadGuards.size === 0) { stopQuads?.(); stopQuads = undefined; }
  };
  const abandonedQuads = new FinalizationRegistry(remove_quad_guard);
  // Define the observer outside acquisition so it cannot capture a family guard.
  const check_quads = () => {
    // Transient membership evidence shared by this notification, not a cache.
    const present = aggregate.libraries().includes(library.identity);
    const scopes = new Map(present ? aggregate.documentScopes(library.identity)?.occurrences.map(scope => [scope.lifetime, scope]) : []);
    for (const reference of quadGuards) {
      const current = reference.deref();
      if (current === undefined) remove_quad_guard(reference);
      else if (present) current.check(scopes);
      else current.retire();
    }
  };
  const observe_quad = (guard: QuadGuard) => {
    const reference = new WeakRef(guard);
    quadGuards.add(reference);
    abandonedQuads.register(guard, reference, reference);
    stopQuads ??= aggregate.observeAuthorityPosition(check_quads, "installed");
    return () => { abandonedQuads.unregister(reference); remove_quad_guard(reference); };
  };
  const select_quad = (name: string, namespace: DocumentQuadOccurrenceLifetime | null): ReturnType<LiveMapDocumentLibrary["q"]> => {
    if (typeof name !== "string") throw new TypeError("LiveMap document QUAD name is not a string");
    const scopes = aggregate.documentScopes(library.identity);
    if (scopes !== undefined) {
      const selected = resolve_document_scoped_quad(scopes, namespace, name);
      return selected === undefined ? undefined : acquire_quad(selected);
    }
    if (namespace !== null) return undefined;
    const subject = aggregate.documentQuad(library.identity, name, undefined);
    return subject === undefined ? undefined : acquire_quad({ namespace: null,
      binding: { name, kind: "element", quid: subject.quid }, enter: undefined });
  };
  const acquire_quad = (selected: DocumentScopedQuadSelection): NonNullable<ReturnType<LiveMapDocumentLibrary["q"]>> => {
    const handle = make_livemap_document_identity_handle(controller, selected.binding.quid);
    const authority = aggregate.documentAuthority(library.identity);
    const same_authority = () => {
      const current = aggregate.documentAuthority(library.identity);
      return current?.logicalMapId === authority?.logicalMapId && current?.incarnationId === authority?.incarnationId;
    };
    let terminal = false;
    let stopLifetime = () => {};
    const retire = () => {
      if (terminal) return;
      terminal = true; handle.dispose(); stopLifetime();
    };
    const guard: QuadGuard = { retire, path: () => {
      const path = handle.path();
      if (path === undefined || !same_authority()) { retire(); return undefined; }
      return internal_document_subject_logical_path(root(), "document", path);
    }, check: scopes => {
      const installed = aggregate.documentScopes(library.identity);
      const bindingAlive = installed === undefined
        ? selected.namespace === null && selected.enter === undefined
          && aggregate.documentQuad(library.identity, selected.binding.name, selected.binding.quid) !== undefined
        : document_scoped_quad_selection_is_live(selected, installed.document, scopes);
      if (!bindingAlive || handle.path() === undefined || !same_authority()) retire();
    } };
    stopLifetime = observe_quad(guard);
    return make_livemap_document_quad_location(
      () => guard.path(),
      retire, quad_at, multi_commit, () => aggregate.revision(), quad_edit,
      listenAt,
      path => ({ snap: () => document_markup(root(), path), hson: () => document_hson(quad_at(path).snap()) }),
      name => selected.enter === undefined ? undefined : select_quad(name, selected.enter),
    );
  };
  const facade: LiveMapDocumentLibrary = {
    get listen() { return listenAt(undefined); },
    mode: "document" as const,
    snap, hson, must: required_reads(snap, hson),
    watch: listener => watch_current(sample => raw_at([]).watch((_value, restored) => sample(restored)), snap, v => v, Object.is, listener),
    get rev() { aggregate.librarySchema(library.identity); return aggregate.revision(); },
    css: make_livemap_document_css(
      () => { reconcile_document_css(facade); return aggregate.stylesheet(library.identity); },
      commitCss,
      name => {
        const subject = aggregate.documentQuad(library.identity, name, undefined);
        return subject === undefined ? undefined : { subject: css_subject("runtime", subject.quid), steps: [] };
      },
    ),
    root: () => clone_node(root()),
    at: (path) => wrap_location(raw_at(path)),
    q: (name) => select_quad(name, null),
    proxy: (path: readonly number[] = []) => Object.freeze({ $_: wrap_location(raw_at(path)) }),
    render: mark_browser_html_producer(() => {
      // Legacy flat captures stay flat; explicit empty scope state remains scoped.
      const scoped = aggregate.documentScopes(library.identity) !== undefined;
      const captured = aggregate.captureSelectedHosted([library.name], false, scoped).libraries[0];
      if (captured?.css === undefined) throw new Error("Document render capture is unavailable.");
      const effective = aggregate.currentLocalDocument(library.identity)?.document.root;
      if (is_Node(effective) && effective !== root()) {
        const {css, quads} = captured_document_presentation(captured);
        return realize_document(effective, css, {quads});
      }
      return realize_captured_document(captured);
    }),
    document: documentApi,
    commits: document_commits,
    schema: Object.freeze({
      get: () => aggregate.librarySchema(library.identity) as HsonSchemaHandle<unknown, "document">,
      use: (schema: HsonSchemaHandle) => public_commit(aggregate.useLibrarySchema(library.identity, schema)),
    }),
  };
  register_livemap_document_identity_overlay(facade, controller.overlay);
  register_livemap_identity_epoch_owner(facade, controller.identityEpoch);
  const quadLookup = (name: string | undefined, quid: string | undefined) => aggregate.documentQuad(library.identity, name, quid);
  register_document_quad_lookup(facade, quadLookup);
  register_document_quad_lookup(documentApi, quadLookup);
  const selected = Object.freeze(facade);
  register_delivery_document(selected, { name: library.name, binding: selected, assertCurrent() {
    aggregate.assertPublicMutationAllowed();
    aggregate.librarySchema(library.identity);
  } });
  DOCUMENT_SSR_CAPTURE.set(selected, demanded => aggregate.captureDocumentSsr(library.identity, demanded));
  DOCUMENT_REALIZATION_SOURCE.set(selected, { aggregate, identity: library.identity, name: library.name, map });
  DOCUMENT_CSS_STATE.set(selected, () => aggregate.stylesheet(library.identity));
  DOCUMENT_CSS_SUBJECTS.set(selected, () => {
    const assertCurrent = aggregate.captureFence();
    return { owner: library.identity, root: aggregate.root(library.identity),
      overlay: aggregate.documentOverlay(library.identity), issued: aggregate.identityEpoch().issued(),
      scopes: aggregate.documentScopes(library.identity), assertCurrent };
  });
  DOCUMENT_CSS_COMMIT.set(selected, commitCss);
  register_internal_authority_position_observer(selected,
    listener => aggregate.observeAuthorityPosition(listener, "published", library.identity));
  return selected;
}

type NormalizedLibraryInput = Readonly<{ data: HsonDataInput; schema: HsonSchemaHandle;
  dataFields?: readonly AuthoredDataField[]; dataMembers?: readonly string[];
  executableFields?: readonly import("./livemap.data.authoring.js").AuthoredExecutableField[] }> | LiveMapDocumentLibraryInput;
type OwnedPartInput = Readonly<{ part: PartLibraryCandidate; schema: HsonSchemaHandle; validation?: DataLibraryValidation }>;

function must_library_input(name: string, value: unknown, authoring: DocumentAuthoring | undefined, metadata?: {
  hosted: boolean;
  css: Record<string, import("../../types/document-css.types.js").DocumentCssRecord>;
  stylesheets: Record<string, NormalizedCssMap>;
  ownership: Record<string, "private" | "shared">;
}): OwnedPartInput | NormalizedLibraryInput & Readonly<{ schema: HsonSchemaHandle; validation?: DataLibraryValidation }> {
  assert_hson_identifier_name(name, "Library");
  if (name === INTERACTION_RESERVED_LIBRARY_KEY) {
    throw new Error(`LiveMap Library name ${JSON.stringify(name)} is reserved for system state.`);
  }
  if (!is_record(value)) {
    throw new TypeError(`LiveMap Library ${JSON.stringify(name)} must be an input object.`);
  }
  if (metadata === undefined && Object.hasOwn(value, "stylesheet")) {
    throw new TypeError("Initial Library CSS input is not supported; author through the document Library css handle.");
  }
  if (Object.hasOwn(value, "css")) throw new TypeError("Document definition text uses stylesheet, not css.");
  own_document_quads(value);
  const validation = own_data_library_validation(value);
  // Configuration getters are supported. Select their values once before
  // classification, then retain only this stable envelope downstream.
  const hasJson = Object.hasOwn(value, "json");
  const hasHson = Object.hasOwn(value, "hson");
  const hasData = hasJson || hasHson;
  const hasDocument = Object.hasOwn(value, "document");
  const hasParts = Object.hasOwn(value, "parts");
  // Inspect original own evidence too: a Proxy has trap can conceal a
  // non-enumerable property that the normalization copy would omit.
  if (hasParts && (Object.hasOwn(value, "schema") || "schema" in value)) {
    throw new TypeError("Parts Library definitions do not support a supplemental Schema.");
  }
  const selected: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    if (key === "data") throw new TypeError("Data Library definitions require an explicit json or hson channel.");
    if (metadata !== undefined && (typeof key !== "string" || !["json", "hson", "document", "parts", "schema", "stylesheet", "events", ...(metadata.hosted ? ["access"] : [])].includes(key))) {
      throw new TypeError("Library definition contains unsupported metadata.");
    }
    Object.defineProperty(selected, key, { value: Reflect.get(value, key), enumerable: true, configurable: true, writable: true });
  }
  if (metadata !== undefined) {
    if (metadata.hosted) {
      const access = selected.access;
      if (Object.hasOwn(selected, "access") && access !== "private" && access !== "shared") throw new TypeError("Library access must be private or shared.");
      metadata.ownership[name] = access === "shared" ? "shared" : "private";
    }
    if (Object.hasOwn(selected, "stylesheet") && !hasDocument) throw new TypeError("Initial CSS requires a document definition.");
    if (selected.stylesheet !== undefined) {
      if (typeof selected.stylesheet === "string") metadata.css[name] = opaque_document_stylesheet(selected.stylesheet);
      else metadata.stylesheets[name] = require_source_authoring(authoring).captureStylesheet(selected.stylesheet);
    }
    delete selected.access;
    delete selected.stylesheet;
  }
  if (hasParts && (Object.hasOwn(value, "schema") || "schema" in value || Object.hasOwn(selected, "schema"))) {
    throw new TypeError("Parts Library definitions do not support a supplemental Schema.");
  }
  if (own_data_library_validation(selected) !== validation) throw new TypeError("Library validation contract changed during input capture.");
  const schemaValue = Object.hasOwn(selected, "schema") ? selected.schema : value.schema;

  const schema = schemaValue === undefined ? (hasData || hasParts ? ANY_DATA : ANY_DOCUMENT) : schemaValue;
  if (!(schema instanceof HsonSchemaHandle)) {
    throw new TypeError(`LiveMap Library ${JSON.stringify(name)} requires an HsonSchema.`);
  }
  if (Number(hasJson) + Number(hasHson) + Number(hasDocument) + Number(hasParts) !== 1
    || hasJson !== Object.hasOwn(selected, "json") || hasHson !== Object.hasOwn(selected, "hson")
    || hasDocument !== Object.hasOwn(selected, "document") || hasParts !== Object.hasOwn(selected, "parts")) {
    throw new TypeError(
      `LiveMap Library ${JSON.stringify(name)} must specify exactly one of json, hson, document, or parts.`,
    );
  }
  if (Object.hasOwn(selected, "events") && !hasDocument) throw new TypeError("Direct Events require a Document Library.");
  if (hasParts) {
    const part = require_source_authoring(authoring).parts(selected.parts);
    // Schema fallback getters and nested Parts reflection can change the original.
    // Close all caller-controlled capture before this final presence check; only
    // the owned capture may be accessed while constructing the admitted candidate.
    if (Object.hasOwn(value, "schema") || "schema" in value) {
      throw new TypeError("Parts Library definitions do not support a supplemental Schema.");
    }
    return Object.freeze({ part, schema: ANY_DATA });
  }
  if (validation !== undefined && !hasData) throw new TypeError("Part validation requires a data Library.");
  let data = selected.json;
  let dataFields: readonly AuthoredDataField[] | undefined;
  let dataMembers: readonly string[] | undefined;
  let executableFields: readonly import("./livemap.data.authoring.js").AuthoredExecutableField[] | undefined;
  if (hasHson) {
    if (typeof selected.hson !== "string") throw new TypeError("LiveMap hson Library requires HSON source text.");
    if (metadata?.hosted === false && validation === undefined && authoring !== undefined && selected.hson.includes("?{")) {
      const authored = authoring.data(selected.hson, authoring.executableReceiving === undefined ? undefined : "executable");
      data = hson_data_from_value(authored.value);
      dataFields = authored.fields;
      dataMembers = authored.members;
      executableFields = authored.applications;
    } else data = hson_data_from_value(admit_canonical_hson_data_value(selected.hson));
  }
  if (hasData) return Object.freeze(Object.assign(Object.create(null), {
    data, schema },
    dataFields === undefined || dataFields.length === 0 ? {} : { dataFields, dataMembers },
    executableFields?.length ? { executableFields, dataMembers } : {},
    validation === undefined ? {} : { validation })) as NormalizedLibraryInput & Readonly<{ schema: HsonSchemaHandle }>;
  // Node fields are inspected only by exact admission, never by a getter-reading guard.
  if (metadata !== undefined) require_source_authoring(authoring);
  if (typeof selected.document === "string" || typeof selected.document === "object" && selected.document !== null) return Object.freeze(Object.assign(Object.create(null), { document: selected.document, schema, ...(Object.hasOwn(selected, "events") ? { events: selected.events } : {}) })) as NormalizedLibraryInput & Readonly<{ schema: HsonSchemaHandle }>;
  throw new TypeError(`LiveMap document Library ${JSON.stringify(name)} requires Hson source or a canonical node.`);
}

function is_record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function library_data_root(input: HsonDataInput): HsonNode {
  if (input === undefined) throw new TypeError("LiveMap data Library requires Data material.");
  // This receiver admits application Data, never Transform structural envelopes.
  // Authenticate carriers before ordinary value capture; strings are literal Data.
  return projected_value_to_hson_root(hson_data_value(admit_data_input(input)));
}

function exact_transport_fields(input: object, fields: readonly string[]): void {
  const keys = Reflect.ownKeys(input);
  if (keys.length !== fields.length || keys.some(key => typeof key !== "string" || !fields.includes(key))) throw new Error("Library transport has unknown or missing fields.");
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) throw new Error("Library transport requires own data fields.");
  }
}

import { strict_maintained_path } from "../../internal/event-packet-path.js";
import { eventFingerprint, fromEventCarrier } from "./closed/events-core.js";
import { authored_event_attachment, owns_authored_event_occurrence } from "../../internal/authored-event-occurrence.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { has_document_operands, plan_maintained_region } from "./livemap.document.region-plan.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import type { CompositionSite } from "./livemap.document.composition.js";
import { bind_executable_receiving } from "./livemap.executable-receiving.js";
import { bind_executable_queries, prepare_query_document_text } from "./livemap.executable-queries.js";
import type { ExecutableDestination } from "../../internal/executable-invocation.js";
import { complete_iterator_events, iterator_event_position, plan_complete_iterator, type IteratorExecution } from "./livemap.document.iterator.js";
import { qualify_iterator_registration_review, type IteratorRegistrationReview } from "./livemap.iterator-review.js";
import { iteratorPublication, type IteratorPublication } from "./livemap.iterator-publication.js";
import {closedPublicationGraphs, needs_closed_publication_graphs, type ClosedGraphStep} from "./livemap.closed-publication.js";
import { attach_maintained_document_regions, region_companions, region_text_baseline, relocate_maintained_text, prepare_maintained_region, replace_maintained_region, stable_composition_inputs, track_maintained_document_regions,
  verify_maintained_region_resources, verify_restored_region, refresh_maintained_document_region, verify_maintained_relocations, restore_maintained_recipes, MAX_MAINTAINED_REGIONS, type MaintainedDocumentRegion, attach_maintained_document_text, prepare_maintained_text_operation, track_maintained_document_text, type MaintainedDocumentText, observe_region_inputs, type RegionInputs } from "./livemap.document.maintained.js";
import type { DocumentComposition, DocumentRegionRecipe, DocumentTextRecipe, ReadMaintainedValue, ReadPartEvent } from "./livemap.document.composition.js";
import { qualify_document_material, qualify_flat_document_companions, take_qualified_document_material, type FlatDocumentCompanions, type QualifiedDocument,
  type QualifiedDocumentMaterial } from "./livemap.document-material.js";
import type { LiveMapLibraryBinding, LiveMapRetirementSelection } from "./livemap.library.js";
import { classify_data_root_mode, qualify_data_material, take_qualified_data_material, type QualifiedDataMaterial } from "./livemap.data-installation.js";
import { hson_data_from_value, hson_data_value, type HsonDataValue } from "../data/hson-data.js";
import { ordered_projected_value_at } from "../../core/ordered-projected-value-mutation.js";
import { assert_complete_document } from "../../internal/complete-document-validation.js";
import { css_subject } from "../../internal/css/relative-selector.js";
import { canonical_flat_correspondence, flat_document_fingerprint, type DocumentFlatEffect } from "./livemap.document.flat-effects.js";
import { own_commit_description } from "./livemap.commit-description.js";
import { encode_scoped_effect_graph_operation } from "./livemap.hosted.js";
import { read_livemap_document_logical_location } from "./livemap.document.location.js";
import { lower_document_css_command } from "../../internal/document-css-commands.js";
import { governed_document_element_target, governed_document_slot, governed_document_remove_slot, governed_document_insert_slot, governed_document_move_target } from "../../internal/governed-document.js";
import { decode_document_scoped_quads, document_scoped_quads_semantically_equal, type DocumentScopedQuadRecord } from "./livemap.document.scoped-quad-codec.js";
import { encode_document_scoped_quads, make_document_scoped_quads } from "./livemap.document.scoped-quad.js";
import { capture_document_scoped_css_effect, describe_local_scoped_css_operation, local_scoped_css_operation, prepare_document_scoped_css_operation, replay_document_scoped_effects } from "./livemap.document.scoped-effects.js";
import { PART_COLLECTION_VALIDATION, assert_data_library_validation, own_data_library_validation, own_part_candidate, validate_data_library, read_admitted_part, read_admitted_part_member, validate_part_additions, assert_part_members_preserved, immutable_part_error, type DataLibraryValidation, type PartLibraryCandidate } from "./livemap.parts.js";
import { allocate_livemap_quid } from "./livemap.quid-allocation.js";
import { prepare_document_scoped_composition, prepare_document_scoped_operations, prepare_document_scoped_reconstruction, type DocumentScopedIdentityAuthority } from "./livemap.document.scoped-composition.js";
import { prepare_document_scoped_library_styles, type PreparedDocumentScopedLibrary } from "./livemap.document.scoped-library.js";
import { assert_runtime_scoped_stylesheet, borrow_document_scoped_library, normalize_document_scoped_library_subjects, capture_document_scoped_library, own_document_scopes, qualify_document_scoped_companions, restore_document_scoped_library_styles, type PortableDocumentScopedLibrary } from "./livemap.document.scoped-portable.js";
import type { DocumentCompositionStyle, DocumentCompositionInteraction } from "./livemap.document.composition.js";
import type { DocumentAuthoring } from "./livemap.document.authoring.js";
import { has_part_connector } from "./livemap.document.construction-markers.js";
import { composed_interaction_value, descriptor_array, descriptor_id } from "../interactions/interactions.descriptor.js";
import { retire_part_styles } from "../../internal/css/part-stylesheet.js";
import { registry_from_entries } from "./livemap.hosted.js";
import {
  make_document_quad_bindings,
  retain_document_quad_bindings,
  mark_quad_document_root,
  resolve_document_quad,
  project_document_correspondence,
  decode_document_quads,
  document_quad_disposition,
  disposable_document_quad_payloads,
  own_document_quads,
  assert_portable_document_css_correspondence,
  type DocumentQuadBindings,
  type DocumentQuadCorrespondence,
} from "./livemap.document.quad.js";
import { deliver_receiving_consequence, receiving_graph_step, type ReceivingConsequence, type ReceivingConsequenceObserver, type ReceivingCssStep,
  type ReceivingDelivery, type ReceivingDocumentConsequence, type ReceivingDocumentVersion,
  type ReceivingGraphStep, type ReceivingPosition, type ReceivingTopologyToken } from "./livemap.receiving-consequence.js";
import type { PortableQuadRestoration, PortableDocumentHandoff, ReceivingDocumentHandoff, ReceivingDocumentHandoffOwner } from "./livemap.internal.js";
import type { PortableDocumentQuads } from "../../types/livemap.types.js";
import { broad_data_schema_facts, qualify_portable_schema, hson_schema_source_digest } from "../../internal/hson-schema/qualified-definition.js";
import { hson_schema_digest, hson_schema_state, compiled_hson_schema_of, type QualifiedHsonSchema } from "../../internal/hson-schema/compiled-handle.js";
// Registry LiveMap transition and aggregate authority.
import { is_client_projection_installation, type ClientProjectionInstallation, type PortableAggregateSnapshot } from "./livemap.hosted.internal.types.js";

import { ARR_TAG, OBJ_TAG, ROOT_TAG } from "../../core/constants.js";
import { qualify_exact_hson_graph } from "../../internal/exact-node-qualification.js";
import { clone_hson_graph_without_quids, is_persisted_quid } from "../../core/hson-node-quid.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import {
  is_ordered_projected_object,
  optional_ordered_projected_value_equal,
  ordered_projected_array,
  ordered_projected_object,
  ordered_projected_value_equal,
  type OrderedProjectedObject,
  type OrderedProjectedValue
} from "../../core/ordered-projected-value.js";
import { projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import type { HsonNode, JsonValue, ReadonlyHsonNode } from "../../core/types.js";
import { rewrite_interaction_subjects, validate_interaction_descriptor_ids, validate_interaction_subjects } from "../../internal/interaction-path-maintenance.js";
import { interaction_descriptors_from_root, merge_interaction_descriptors, partition_interaction_descriptors } from "../../internal/interaction-partitions.js";
import { INTERACTION_RESERVED_LIBRARY_KEY, INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../../internal/interaction-storage.js";
import { interaction_schema_facts_internal, validate_interaction_state_internal } from "../interactions/interactions.projection.js";
import { validate_descriptor_event_plan } from "../../internal/event-argument-plan.js";
import { validate_hson_schema_graph } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import { nominal_hson_schema, HsonSchema as HsonSchemaHandle } from "../schema/hson-schema.js";
import type { LiveMapCssOp, LiveMapDocumentPath, LiveMapGraphCommit, LiveMapGraphOp, LiveMapLibraryAddOperation, LiveMapSnapshot, LivePath } from "../../types/livemap.types.js";
import { apply_portable_document_css_op, canonical_portable_document_css_op } from "../../internal/css/portable-document-operations.js";
import { decode_portable_document_stylesheet, empty_portable_document_stylesheet, encode_portable_document_stylesheet, portable_document_stylesheet_equal, render_portable_document_stylesheet_carriers } from "../../internal/css/portable-document-stylesheet.js";
import { document_css_mentions_subject_identity, document_css_subject_identities, translate_document_css_identities } from "../../internal/css/css-identity-translation.js";
import type { HsonSchema } from "../transform/transform.types.js";
import { admit_portable_hson_node } from "../transform/utils/hson-utils/quid-ingress.js";
import {
  LiveMapTransitionError,
  make_livemap_transition_controller, type PreparedLiveMapAuthorityTransition,
} from "./livemap.authority.js";
import { clone_livemap_document_exact_view, livemap_document_identity_overlay_equal, livemap_document_identity_quids, register_livemap_document_identity_at_path, register_livemap_document_identity_effects, type LiveMapDocumentIdentityEffect, type LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { canonical_hson_graph_equal as canonical_graph_equal } from "../../core/canonical-hson-equal.js";
import { classify_live_root_mode, prepare_livemap_root } from "./livemap.document.js";
import { establish_authored_queries, evaluate_queries, indexed_query_source, transparent_query_source, maintained_value_reader, preview_maintained_values, QUERY_MAX_MEMBERS, type AuthoredQueryMember, type QueryChange, type QueryEvaluationEvidence, type QueryRestoreEvidence, type QueryResults } from "./livemap.queries.js";
import { seal_livemap_graph, admit_owned_livemap_root, admit_public_livemap_root, qualify_livemap_data,
  is_complete_livemap_document, record_complete_livemap_document } from "./livemap.node-admission.js";
import {
  admit_public_document_graph_operation,
  lower_document_attrs_command,
  prepare_document_graph_operation,
} from "./livemap.document.mutation.js";
import { changes_equal_document_subjects } from "./livemap.document.lineage.js";
import { LiveMapDocumentPathError, document_path_effect_for_graph_operation, document_path_equal, document_path_is_prefix, resolve_document_path, transform_document_path, validate_document_path } from "./livemap.document.path.js";
import { livemap_document_identity_quid_unavailable } from "./livemap.document.registration.js";
import {
  clone_live_root,
  replace_live_path_from_projected,
  overwrite_hson_node,
  project_live_path,
  snap_live_path,
  snap_live_array_range,
  kind_live_path,
  keys_live_path,
  length_live_path,
  resolve_value_node
} from "./livemap.editor.js";
import { HsonSchemaError, LiveMapDocumentMutationError, LiveMapReplayError, LiveMapReplayInputError, LiveMapRevError, with_livemap_replay_operation_index } from "./livemap.error.js";
import { deliver_livemap_observers, report_livemap_observer_failure } from "./livemap.observer-delivery.js";
import { must_live_path, must_ordered_projected_value } from "./livemap.guard.js";
import {
  assert_full_hosted_registry,
  assert_libraries_snapshot_bound,
  assert_portable_aggregate_snapshot_shape,
  decode_hosted_root,
  decode_portable_aggregate_commit,
  decode_private_scoped_aggregate_commit,
  type PrivateScopedAggregateCommit,
  encode_hosted_root,
  HOSTED_MAX_SNAPSHOT_BYTES,
  LIVEMAP_LIBRARIES_SNAPSHOT_FORMAT,
  make_hosted_authority_fence,
  make_hosted_commit,
  make_hosted_registry,
  make_hosted_topology_commit,
  own_libraries_snapshot,
  migrate_detached_interaction_schema,
  qualify_snapshot_schema,
  own_portable_aggregate_snapshot,
  type HostedAggregateCommit,
  type HostedTopologyPreparation,
  type HostedAuthorityFence,
  type HostedRegistry,
  type HostedRegistryBinding,
  type PortableAggregateCommit,
} from "./livemap.hosted.js";
import {
  enumerate_livemap_issued_quids,
  LiveMapIdentityEpochError,
  make_livemap_identity_epoch,
  make_livemap_issued_quid_ledger,
  stage_livemap_identity_epoch,
  type LiveMapIssuedQuidLedger
} from "./livemap.identity-epoch.js";
import type { LiveMapAggregateRestore } from "./livemap.internal.js";
import {
  type InternalLiveMapAggregateAuthority,
  type ReceivingLiveMapAuthority,
} from "./livemap.internal.js";
import {
  assert_livemap_library_count,
  assert_livemap_library_name,
  livemap_library_target,
  livemap_system_target,
  make_livemap_library,
  make_livemap_library_registry,
  type LiveMapAggregateCommit,
  type LiveMapAggregateOperation, type LiveMapAuthorityTarget,
  type LiveMapAggregateWrite,
  type LiveMapLibraryIdentity,
  type LiveMapLibraryState,
  type LiveMapStructuralTarget,
} from "./livemap.library.js";
import { clone_live_path, live_path_key, path_is_prefix, paths_overlap } from "./livemap.path.js";
import {
  apply_livemap_projected_identity_overlay,
  transform_livemap_projected_identity_path, is_livemap_projected_identity_target,
  livemap_projected_identity_quids,
  reconcile_livemap_projected_identity_overlay,
  register_livemap_projected_identity_at_path,
  type LiveMapProjectedIdentityOverlay,
} from "./livemap.projected.identity.js";
import type { LiveMapRuntimeIdentityParticipant } from "./livemap.runtime-identity.js";
import {
  make_livemap_system_identity,
  type LiveMapSystemIdentity,
  type LiveMapSystemState,
} from "./livemap.system.js";
import {
  livemap_projected_operation_equal,
} from "./livemap.transport.js";
import { materialize_livemap_projected_op, type LiveMapProjectedDataOp } from "./livemap.data-operation.js";
import { assert_maintained_data_path, assert_maintained_data_writes, bind_maintained_data, evaluate_maintained_values, maintained_values_use_data, realize_maintained_definitions,
  surviving_maintained_data, verify_maintained_values, type AuthoredDataField, type MaintainedDataPlan } from "./livemap.data.maintained.js";
import { assert_occurrence_query_names, bind_data_occurrences, occurrence_writes, surviving_data_occurrences,
  verify_occurrence_data, verify_occurrence_sources, type DataOccurrencePlan } from "./livemap.data.occurrence.js";
import { aggregate_write_ops, plan_write_ops, write_op_from_projected_effect, must_core_array_value, type LiveMapCoreWriteOp, type LiveMapPlannedOps } from "./livemap.data-planner.js";

import { make_receiving_data_control } from "./livemap.receiving-data.js";
const ordinaryHostedBuild: boolean = false;
const hostedReceiverBuild: boolean = false;

// Shared empty input keeps unrelated local preparations free of receiving scratch.
const no_flat_receiving_effects: ReadonlyMap<LiveMapLibraryIdentity, DocumentFlatEffect> = new Map();

type DocumentPublicationEffect = Readonly<{
  scoped?: import("./livemap.document.scoped-effects.js").DocumentScopedEffect;
  flat?: DocumentFlatEffect;
}>;

type ReceivingReplayProvenance = Readonly<{
  operationIndex: number;
  /** Authenticated submitted contribution, before any synthetic composition. */
  projected?: LiveMapProjectedDataOp;
}>;

export type RegistryRoot = Readonly<{
  root: HsonNode;
  hsonSchema?: HsonSchema;
  family: "data" | "document";
  /** Portable internal data-Library contract. @internal */
  validation?: "hson-part-collection-v1";
  quads?: PortableDocumentQuads;
  compositionStyles?: readonly DocumentCompositionStyle[];
  /** @internal */
  compositionScopes?: DocumentScopedQuadRecord;
  /** @internal */
  scopes?: DocumentScopedQuadRecord;
  css?: import("../../types/document-css.types.js").DocumentCssRecord;
}>;

export type InitialSystemState = Readonly<{
  key: string;
  transportName: string;
  root: HsonNode;
  hsonSchema: QualifiedHsonSchema;
}>;

type RegistryOptions = Readonly<{
  names?: readonly string[];
  authoring?: () => DocumentAuthoring | undefined;
  qualifiedSystem?: HsonNode;
  /** Install facade bindings before any observers run. Return deferred retirement delivery. */
  installRetirement?: (bindings: readonly LiveMapLibraryBinding[]) => () => void;
}>;

type RegistryMaterial = Readonly<{ kind: "definition"; definition: RegistryRoot; part?: PartLibraryCandidate }>
  | Readonly<{ kind: "data"; dataMaterial: QualifiedDataMaterial }>
  | Readonly<{ kind: "document"; documentMaterial: QualifiedDocumentMaterial }>;

/** Admit raw registry definitions without accepting extra fields as ownership evidence. @internal */
export function make_livemap_registry_authority(roots: readonly RegistryRoot[], systems: readonly InitialSystemState[] = []) {
  return install_livemap_registry(roots.map(definition => ({ kind: "definition", definition })), systems);
}

/** Install privately admitted Data and the existing family-specific material in one graph owner. @internal */
export function install_livemap_registry(
  roots: readonly RegistryMaterial[],
  systems: readonly InitialSystemState[] = [],
  options: RegistryOptions = {},
): Readonly<{
  aggregate: InternalLiveMapAggregateAuthority;
  identities: readonly LiveMapLibraryIdentity[];
}> {
  const prepared = roots.map((material): InitialLibrary => {
    if (material.kind === "data") {
      const graph = take_qualified_data_material(material.dataMaterial);
      return { graph, hsonSchema: graph.schema };
    }
    if (material.kind === "document") {
      const document = take_qualified_document_material(material.documentMaterial);
      return { graph: document.graph, hsonSchema: document.schema, document };
    }
    const { definition } = material;
    const part = own_part_candidate(material);
    const { root, hsonSchema, family, css } = definition;
    const validation = own_data_library_validation(definition);
    if (family === "document") {
      assert_data_library_validation(validation, "document", undefined, hsonSchema);
      const document = take_qualified_document_material(qualify_document_material(definition, "prepare_livemap_root", "owned"));
      return { graph: document.graph, hsonSchema, document };
    }
    const graph = part?.graph ?? prepare_livemap_root(root, family);
    if (hsonSchema !== undefined) {
      must_hson_schema_family(hsonSchema, family);
      must_hson_schema_root(hsonSchema, graph.root);
    }
    if (part === undefined) validate_data_library(graph.root, graph.mode, validation);
    assert_data_library_validation(validation, graph.mode, undefined, hsonSchema);
    if (css !== undefined) throw new TypeError("Initial CSS requires a document Library.");
    if (own_document_scopes(definition) !== undefined) throw new TypeError("Initial scopes require a document Library.");
    decode_document_quads(own_document_quads(definition), graph.root, graph.mode);
    return { graph, hsonSchema, validation };
  });
  const aggregate = make_livemap_registry_engine(prepared, systems, options);
  return Object.freeze({ aggregate, identities: aggregate.libraries() });
}


/** Install privately admitted Document material directly into the shared receiving owner. @internal */
export function install_livemap_document_receiver(
  material: QualifiedDocumentMaterial,
  name: string,
  system?: InitialSystemState,
): Readonly<{ aggregate: ReceivingLiveMapAuthority; identity: LiveMapLibraryIdentity }> {
  const document = take_qualified_document_material(material);
  const aggregate = make_livemap_registry_engine([{ graph: document.graph, hsonSchema: document.schema, document }],
    system === undefined ? [] : [system], { names: [name], qualifiedSystem: system?.root }, true);
  return Object.freeze({ aggregate, identity: aggregate.libraries()[0]! });
}

type InitialLibrary = Readonly<{
  graph: ReturnType<typeof prepare_livemap_root>;
  hsonSchema?: QualifiedHsonSchema;
  validation?: DataLibraryValidation;
  document?: QualifiedDocument;
}>;

/** Build one map authority around the admitted named library roots. */
function make_livemap_registry_engine(registry: readonly InitialLibrary[], systems: readonly InitialSystemState[],
  options: RegistryOptions): InternalLiveMapAggregateAuthority;
function make_livemap_registry_engine(registry: readonly InitialLibrary[], systems: readonly InitialSystemState[],
  options: RegistryOptions, receivingOnly: true): ReceivingLiveMapAuthority;
function make_livemap_registry_engine(
  registry: readonly InitialLibrary[],
  systems: readonly InitialSystemState[] = [],
  { names, authoring, qualifiedSystem, installRetirement }: RegistryOptions,
  receivingOnly = false,
): ReceivingLiveMapAuthority {
  const states = registry.map(({ graph, hsonSchema, validation }) => make_livemap_library(graph, hsonSchema, validation));
  const libraryRegistry = make_livemap_library_registry(states);
  // Revision, transition, publication, and QUID identity authority stay on the
  // enclosing LiveMap. A Library owns only graph-local state.
  let mapRevision = 0;
  // This is deliberately one-per-LiveMap, not one-per-Library. It is the
  // map-wide QUID epoch and issued ledger. Active overlays remain graph-local
  // to their selected application Libraries.
  const mapIdentityEpoch = make_livemap_identity_epoch(aggregate_quid_locations(states).keys());
  let identityGeneration = 0;
  const portableRestorations = new WeakMap<PortableQuadRestoration, ReadonlyMap<LiveMapLibraryIdentity,
    import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheetRecord>>();
  const portableHandoffs = new WeakSet<PortableDocumentHandoff>();
  let claimInitialHandoff: InternalLiveMapAggregateAuthority["claimClientDocumentHandoff"] | undefined;
  let releaseInitialHandoff = () => {};
  let localIdentityTransactionActive = false;
  /** Revision zero represents the initial graph before any changed commit. */
  const transitionController = make_livemap_transition_controller(() => mapRevision);
  const publicationQueue: Array<() => void> = [];
  let publicationCursor = 0;
  let publishing = false;

  // Reserve the notification's FIFO position before installed listeners can
  // synchronously accept another authority position. Installed guards remain
  // synchronous even when public delivery is already draining.
  const enqueuePublication = (publish: () => void, installed?: () => void): void => {
    const index = publicationQueue.push(publish) - 1;
    const draining = publishing;
    publishing = true;
    try { installed?.(); }
    catch (error) {
      // Drop only this failed notification. Nested installations retain their
      // delivery turns and must release their own publication guards.
      publicationQueue[index] = () => {};
      throw error;
    } finally { if (!draining) drainPublications(); }
  };

  function drainPublications(): void {
    try {
      while (publicationCursor < publicationQueue.length) {
        const next = publicationQueue[publicationCursor];
        publicationCursor += 1;
        if (next === undefined) continue;
        // Deliver in the existing FIFO, with the management grant still held
        // but without lending its execution privilege to callbacks.
        transitionController.runUnmanaged(() => {
          try { next(); }
          catch (error) { report_livemap_observer_failure("publication", error); }
        });
      }
    } finally {
      if (!ordinaryHostedBuild) localReception?.endTurn();
      publicationQueue.length = 0;
      publicationCursor = 0;
      publishing = false;
    }
  }

  type AggregateDataCandidate = {
    readonly library: LiveMapLibraryState;
    readonly baseRoot: HsonNode;
    readonly root: HsonNode;
    overlay: LiveMapProjectedIdentityOverlay;
  };
  type AggregateDocumentCandidate = {
    readonly library: LiveMapLibraryState;
    readonly baseRoot: HsonNode;
    root: HsonNode;
    overlay: import("./livemap.document.identity.js").LiveMapDocumentIdentityOverlay;
    operations: LiveMapGraphOp[];
    identityEffects: LiveMapDocumentIdentityEffect[];
  };
  type AggregateSystemCandidate = {
    readonly system: LiveMapSystemState;
    readonly baseRoot: HsonNode;
    readonly root: HsonNode;
  };
  type AggregateCandidate = AggregateDataCandidate | AggregateDocumentCandidate;
  type AggregateWatch = Readonly<{
    library: LiveMapLibraryIdentity;
    path: LivePath;
    listener: (next: JsonValue | undefined) => void;
  }>;
  type AggregateFeed = Readonly<{
    library: LiveMapLibraryIdentity;
    path: LivePath;
    listener: (event: Readonly<{
      commit: LiveMapAggregateCommit;
      path: LivePath;
      operations: readonly LiveMapAggregateOperation[];
    }>) => void;
  }>;

  let queries: QueryResults = new Map();
  let queryWork: QueryEvaluationEvidence["before"];
  let maintainedData: MaintainedDataPlan | undefined;
  let maintainedOccurrences: DataOccurrencePlan | undefined;
  let executableReceiving: ReturnType<typeof bind_executable_receiving>;
  // Only missing paths and released ownership are remembered. Data and Query
  // values remain exclusively in the installed canonical candidate.
  let withheldMembers: ReadonlyMap<LiveMapLibraryIdentity, ReadonlySet<string>> | undefined;
  let hasUnavailableQueries = false;
  const retiredInformationQueries = new Set<string>();
  const retiredInformationLibraries = new Set<string>();
  // A portable capture can outlive a Library identity and carry the same
  // registry digest as its replacement. Keep the withdrawn authored
  // coordinates for restore checks without retaining their values.
  const withheldDocumentRelationships = new Set<string>();
  const releasedExecutableMembers = new Map<string, Set<string>>();

  function remember_executable_withdrawal(sites: Iterable<ExecutableDestination>) {
    for (const { library, key } of sites) {
      const keys = releasedExecutableMembers.get(library) ?? new Set<string>();
      keys.add(key);
      releasedExecutableMembers.set(library, keys);
    }
  }

  function assert_executable_restore(name: string, identity: LiveMapLibraryIdentity | undefined, root: HsonNode) {
    const keys = releasedExecutableMembers.get(name);
    const withheldDocument = withheldDocumentRelationships.has(name);
    if (keys === undefined && !withheldDocument) return;
    const current = identity === undefined ? undefined : require_library(identity).root;
    if (withheldDocument && (current === undefined || !canonical_graph_equal(current, root))) {
      throw new Error("LiveMap restore cannot reintroduce withdrawn Document relationships.");
    }
    for (const key of keys ?? []) {
      const accepted = current === undefined ? undefined : project_live_path(current, [key]);
      if (!optional_ordered_projected_value_equal(accepted, project_live_path(root, [key]))) {
        throw new Error("LiveMap restore cannot replace previously authorized executable Data.");
      }
    }
  }

  function assert_withdrawn_capture_restore(root: HsonNode) {
    if (withheldDocumentRelationships.size === 0) return;
    const current = interaction_descriptors_from_graph(interaction_state().root);
    const candidate = interaction_descriptors_from_graph(root);
    for (const name of withheldDocumentRelationships) {
      if (!ordered_projected_value_equal(ordered_projected_array(select_document_events(current, name)),
        ordered_projected_array(select_document_events(candidate, name)))) {
        throw new Error("LiveMap restore cannot reintroduce withdrawn Document captures.");
      }
    }
  }

  const occurrenceTransfers = new WeakMap<object, (packet: HsonDataValue | undefined) => void>();
  const retiredQueryLifetimes = new WeakSet<object>();
  const capturedTopology = new WeakMap<LiveMapSnapshot, Readonly<{
    libraries: readonly LiveMapLibraryIdentity[];
    queries: readonly object[];
  }>>();
  type DocumentRecipes = Readonly<{ text: readonly DocumentTextRecipe[]; regions: readonly DocumentRegionRecipe[];
    scopes?: DocumentScopedQuadRecord }>;
  const capturedDocumentRecipes = new WeakMap<LiveMapSnapshot, ReadonlyMap<LiveMapLibraryIdentity, DocumentRecipes>>();
  let documentRegions: ReadonlyMap<LiveMapLibraryIdentity, readonly MaintainedDocumentRegion[]> = new Map();
  const regionInputProofs = hostedReceiverBuild ? undefined : new WeakMap<MaintainedDocumentRegion, {
    inputs: RegionInputs;
    sources: readonly { name: string; paths: readonly LivePath[]; identity?: LiveMapLibraryIdentity; content?: WeakRef<HsonNode["$_content"]> }[];
  }>();
  function rememberRegionInputs(region: MaintainedDocumentRegion, inputs: RegionInputs) {
    const sources = [...inputs.libraries].map(([name, paths]) => {
      const identity = libraryRegistry.namedBinding(name)?.identity;
      const root = identity === undefined ? undefined : libraryRegistry.get(identity)?.root;
      return {name, paths, identity, content: root === undefined ? undefined : new WeakRef(root.$_content)};
    });
    regionInputProofs?.set(region, {inputs, sources});
  }
  type InstalledIteratorReview = Readonly<{
    review: IteratorRegistrationReview; owner: string; source: LiveMapLibraryIdentity;
    parts: LiveMapLibraryIdentity; width: number;
  }>;
  let iteratorReviews: ReadonlyMap<LiveMapLibraryIdentity, InstalledIteratorReview> | undefined;
  const iteratorInformation = new WeakMap<LiveMapLibraryIdentity, Readonly<{owner: string; source: LiveMapLibraryIdentity}>>();
  let reviewedEventSources: ReadonlyMap<string, string> | undefined;
  let documentText: ReadonlyMap<LiveMapLibraryIdentity, readonly MaintainedDocumentText[]> = new Map();
  let executableQueries: ReturnType<typeof bind_executable_queries>;
  type DerivedTextRoot = Readonly<{ base: HsonNode; root: HsonNode }>;
  let queryRealization: Readonly<{
    answers: ReadonlyMap<object, OrderedProjectedValue>;
    results: QueryResults;
    documents: ReadonlyMap<LiveMapLibraryIdentity, DerivedTextRoot>;
  }> | undefined;
  const aggregateObservers: Array<(commit: LiveMapAggregateCommit) => void> = [];
  const preparedSystemRoots = new WeakMap<PreparedLiveMapAuthorityTransition, HsonNode>();
  const pendingHostedPublication = new WeakMap<PreparedLiveMapAuthorityTransition,
    (prepareTopology?: HostedTopologyPreparation) => HostedAggregateCommit>();
  const aggregatePositionObservers: Array<Readonly<{
    listener: (revision: number) => void;
    phase: "published" | "installed";
  }>> = [];
  const publishAuthorityPosition = (revision = mapRevision): void => {
    releaseInitialHandoff();
    transitionController.runUnmanaged(() =>
      deliver_livemap_observers(aggregatePositionObservers.filter(observer => observer.phase === "published"),
        observer => observer.listener(revision), "authority-position"));
  };
  // Reuse the owner position signal for q's private terminal latch. Publication
  // can be queued/reentrant, so its live-state observers are too late to prove
  // that a subject was never absent between two exact restorations.
  const publishInstalledPosition = (): void => {
    releaseInitialHandoff();
    transitionController.runUnmanaged(() =>
      deliver_livemap_observers(aggregatePositionObservers.filter(observer => observer.phase === "installed"),
        // Each observer sees the installed cut, including reentrant advances.
        observer => observer.listener(clientComposition?.revision ?? mapRevision), "identity-installation"));
  };
  const aggregateRestoreObservers: Array<(event: LiveMapAggregateRestore) => void> = [];
  // Document roots are replaced on installation. Keep each root and its sparse
  // overlay together until its own notification is delivered.
  type ObservedDocuments = Map<LiveMapLibraryIdentity, NonNullable<ReturnType<LiveMapAggregateRestore["documentState"]>>>;
  const capture_observed_documents = (states = libraryRegistry.all()): ObservedDocuments => {
    const documents: ObservedDocuments = new Map();
    for (const { identity, root, documentOverlay } of states) {
      if (documentOverlay !== undefined) documents.set(identity, Object.freeze({ root, overlay: documentOverlay }));
    }
    return documents;
  };
  const aggregateWatches: AggregateWatch[] = [];
  const aggregateFeeds: AggregateFeed[] = [];
  const librarySubscriptions = new Map<LiveMapLibraryIdentity, Set<() => void>>();

  function subscribe<T>(observers: T[], observer: T, library?: LiveMapLibraryIdentity): () => void {
    if (library !== undefined) require_library(library);
    observers.push(observer);
    const subscriptions = library === undefined ? undefined : librarySubscriptions.get(library) ?? new Set<() => void>();
    const stop = () => {
      const index = observers.indexOf(observer);
      if (index >= 0) observers.splice(index, 1);
      if (library !== undefined && subscriptions?.delete(stop) && subscriptions.size === 0) librarySubscriptions.delete(library);
    };
    if (library !== undefined && subscriptions !== undefined) {
      subscriptions.add(stop);
      librarySubscriptions.set(library, subscriptions);
    }
    return stop;
  }
  function release_library_subscriptions(identity: LiveMapLibraryIdentity): void {
    for (const stop of librarySubscriptions.get(identity) ?? []) stop();
  }

  const internalPathAuthorities = new WeakMap<object, Map<string, ReturnType<typeof make_internal_path_authority>>>();
  let aggregateCandidateRootsCloned = 0;
  let aggregatePublications = 0;
  let aggregateAcceptedTransitions = 0;
  let aggregateSchemaValidations = 0;
  // Aggregate commits retain the exact selected-document commit that supplied
  // their graph operation for selected Document subscribers.
  const documentCommitByAggregate = new WeakMap<
    LiveMapAggregateCommit,
    Map<LiveMapLibraryIdentity, LiveMapGraphCommit<LiveMapGraphOp>>
  >();
  // Entries exist only while an accepted commit awaits or delivers its publication.
  const documentStateByAggregate = new Map<LiveMapAggregateCommit, Readonly<{
    documents: ObservedDocuments;
    nativePredecessors?: ReadonlyMap<LiveMapLibraryIdentity, ReadonlyHsonNode>;
  }>>();
  const aggregateByDocumentCommit = new WeakMap<LiveMapGraphCommit, LiveMapAggregateCommit>();
  let hostedRegistry: HostedRegistry | undefined;
  let hostedFence: HostedAuthorityFence | undefined;
  // An explicit authority replacement fences retained graph capabilities.
  let documentAuthorityFence: HostedAuthorityFence | undefined;
  let authorityInstallation = 0;
  let clientComposition: Readonly<{
    authority: HostedAuthorityFence;
    registry: HostedRegistry;
    revision: number;
    projected: ReadonlySet<LiveMapLibraryIdentity>;
    bindings: ReadonlyMap<string, HostedRegistryBinding>;
  }> | undefined;
  let clientManagementOwner: object | undefined;
  let localReception: ReturnType<typeof make_receiving_data_control> | undefined;
  const receivingObservers = new Set<ReceivingConsequenceObserver>();
  type LocalDocumentObservation = {
    receive: Parameters<InternalLiveMapAggregateAuthority["observeLocalDocument"]>[1];
    // Only transitions that affect this Document's realization can fence dispatch.
    dispatchRevision: number;
  };
  const localDocumentObservers = new Map<LiveMapLibraryIdentity, LocalDocumentObservation>();

  function local_document_position(identity: LiveMapLibraryIdentity, revision = mapRevision): ReceivingPosition {
    return { generation: identity, revision, mapRevision: revision };
  }

  function local_document_version(identity: LiveMapLibraryIdentity): ReceivingDocumentVersion | undefined {
    const binding = libraryRegistry.binding(identity);
    if (binding?.mode !== "document" || clientComposition?.projected.has(identity)) return;
    return effective_document(receiving_document_version(binding), queryRealization);
  }

  function effective_document(document: ReceivingDocumentVersion, realization: typeof queryRealization): ReceivingDocumentVersion {
    if (hostedReceiverBuild) return document;
    const derived = realization?.documents.get(document.binding.identity as LiveMapLibraryIdentity);
    return derived?.base === document.root ? { ...document, root: derived.root } : document;
  }

  const prepare_query_realization = hostedReceiverBuild ? undefined : function (answers: ReadonlyMap<object, OrderedProjectedValue>, baseline = queries,
    text = documentText, dataRoot = query_data_root,
    library: (identity: LiveMapLibraryIdentity) => LiveMapLibraryState | undefined = identity => libraryRegistry.get(identity),
    readPacket = (site: EventSite) => partEventPackets.get(site), eventRoot = systemState?.root) {
    const results = answers.size ? evaluate_queries(baseline, dataRoot, [], undefined, undefined, answers) : baseline;
    const read = candidate_maintained_reader!(results, dataRoot);
    const documents = new Map<LiveMapLibraryIdentity, DerivedTextRoot>();
    const steps = new Map<LiveMapLibraryIdentity, readonly ReceivingGraphStep[]>();
    for (const [identity, recipes] of text) {
      const state = library(identity);
      if (state?.documentOverlay === undefined) continue;
      const base = state.root;
      const prior = queryRealization?.documents.get(identity);
      const start = prior?.base === base ? prior.root : base;
      if (results === baseline && start === base) continue;
      const prepared = prepare_query_document_text(start, base, state.documentOverlay, recipes, read,
        recipe => part_event_reader(recipe, state.documentOverlay, readPacket, eventRoot));
      const {root} = prepared;
      if (root !== base) {
        if (prepared.graph.length && state.hsonSchema !== undefined) must_hson_schema_root(state.hsonSchema, root);
        documents.set(identity, {base, root});
      }
      if (prepared.graph.length) steps.set(identity, prepared.graph);
    }
    return { realization: answers.size ? { answers, results, documents } : undefined, steps };
  };

  const publish_query_realization = hostedReceiverBuild ? undefined : function (answers: ReadonlyMap<object, OrderedProjectedValue>,
    assertCurrent: () => void, installed: () => void) {
    transitionController.runUnmanaged(() => {
      transitionController.assertPublicMutationAllowed();
      const {realization, steps} = prepare_query_realization!(answers);
      const publications = [...steps].flatMap(([identity, graph]) => {
        const observer = localDocumentObservers.get(identity), before = local_document_version(identity);
        const binding = libraryRegistry.binding(identity);
        if (observer === undefined || before === undefined || binding === undefined) return [];
        const after = effective_document(receiving_document_version(binding), realization);
        return [prepare_local_document_publication(identity, { before, after, graph, css: [] },
          local_document_position(identity), mapRevision, "update", undefined, local_document_events(binding.name), observer, true)];
      });
      assertCurrent();
      queryRealization = realization;
      enqueuePublication(() => deliver_livemap_observers(publications, publish => publish(), "commit"), installed);
    });
  };

  function document_event_partition(binding: LiveMapLibraryBinding | undefined): "shared" | "local" | undefined {
    if (binding?.mode !== "document") return undefined;
    return clientComposition?.projected.has(binding.identity) ? "shared" : "local";
  }

  function select_document_events(descriptors: readonly OrderedProjectedValue[], name: string): readonly OrderedProjectedValue[] {
    return Object.freeze(descriptors.filter(descriptor => ordered_projected_value_at(descriptor, ["subject", "library"]) === name));
  }

  function local_document_events(name: string): readonly OrderedProjectedValue[] {
    if (systemState === undefined) return [];
    const { local } = partition_interaction_descriptors(interaction_descriptors_from_graph(systemState.root),
      library => document_event_partition(libraryRegistry.namedBinding(library)));
    return select_document_events(local, name);
  }

  function prepare_local_document_publication(identity: LiveMapLibraryIdentity, document: ReceivingDocumentConsequence,
    before: ReceivingPosition, revision: number, kind: "update" | "cut" | "progress", events: ReceivingConsequence["events"],
    expectedEvents: readonly OrderedProjectedValue[], observer: LocalDocumentObservation, derived = false): () => void {
    const value: ReceivingConsequence = { owner: aggregateAuthority, kind, before,
      after: local_document_position(identity, revision), documents: [document], events };
    const expected = document.after;
    const receive = observer.receive;
    const isCurrent = () => {
      const current = local_document_version(identity);
      if (current === undefined || expected === undefined || localIdentityTransactionActive
        || current.root !== expected.root || current.scopes !== expected.scopes
        || localDocumentObservers.get(identity) !== observer) return false;
      // Root and resource correspondence survive a local identity transaction.
      // Native realization reads the installed overlay and qualifies its carriers.
      if (typeof receive !== "function") return kind !== "progress" || current.css === expected.css;
      return current.css === expected.css && current.overlay === expected.overlay
        && (mapRevision === revision || ordered_projected_value_equal(
          ordered_projected_array(expectedEvents), ordered_projected_array(local_document_events(expected.binding.name))));
    };
    const assertCurrent = () => {
      if (!isCurrent()) throw new Error("Accepted local Document realization was superseded.");
    };
    return () => {
      if (localDocumentObservers.get(identity) !== observer) return;
      if (typeof receive !== "function") {
        // Optional progress for an unchanged partition cannot obstruct a later
        // Document update that has already established its own obligation.
        if (kind === "progress" && !isCurrent()) return;
        const accepted = { ...value, descriptors: expectedEvents, ...(derived ? { derived: true as const } : {}) };
        deliver_receiving_consequence(borrow => receive.receive(borrow, accepted), accepted, assertCurrent);
      } else if (isCurrent()) {
        deliver_receiving_consequence(receive, value, assertCurrent);
      }
    };
  }

  function receiving_position(composition: NonNullable<typeof clientComposition>, revision = mapRevision): ReceivingPosition & { authority: HostedAuthorityFence; registryDigest: string } {
    return Object.freeze({ generation: composition, authority: composition.authority, revision: composition.revision,
      mapRevision: revision, registryDigest: composition.registry.digest });
  }

  function receiving_document_version(binding: HostedRegistryBinding,
    state = require_library(binding.identity as LiveMapLibraryIdentity)): ReceivingDocumentVersion {
    if (state.mode !== "document" || state.stylesheet === undefined) {
      throw new Error("Document stylesheet requires a document Library.");
    }
    return Object.freeze({ binding, root: state.root, overlay: require_document_overlay(state.documentOverlay),
      css: state.stylesheet, scopes: state.documentScopes });
  }

  function seal_receiving_publication(
    kind: ReceivingConsequence["kind"], before: ReceivingPosition, documents: readonly ReceivingDocumentConsequence[],
    events: ReceivingConsequence["events"], checkGrant: () => void, delivery?: ReceivingDelivery,
    successor?: Readonly<{ composition: NonNullable<typeof clientComposition>; mapRevision: number;
      strict?: Readonly<{ generation: number; identity: number }> }>,
  ): () => void {
    const composition = successor?.composition ?? clientComposition!;
    const revision = successor?.mapRevision ?? mapRevision;
    const strict = successor?.strict;
    const generation = strict?.generation ?? transitionController.generation;
    const installedAuthority = authorityInstallation, installedIdentity = strict?.identity ?? identityGeneration;
    const checkPosition = successor === undefined ? capture_fence() : undefined;
    const value: ReceivingConsequence = Object.freeze({ owner: aggregateAuthority, kind, before,
      after: receiving_position(composition, revision), documents: Object.freeze(documents), events,
      delivery: delivery === undefined ? undefined : Object.freeze({ before: delivery.before, after: delivery.after }) });
    const assertCurrent = () => {
      checkGrant();
      if (delivery !== undefined) { delivery.assertCurrent(); checkGrant(); }
      checkPosition?.();
      // Local work can advance map revisions or issue QUIDs without replacing
      // the projection. Its borrowed Document endpoints must still be exact.
      if (composition !== clientComposition || localIdentityTransactionActive || installedAuthority !== authorityInstallation
        || (successor === undefined || strict !== undefined) && generation !== transitionController.generation
        || strict !== undefined && (mapRevision !== revision || identityGeneration !== installedIdentity)
        || successor !== undefined && strict === undefined && (mapRevision !== revision || identityGeneration !== installedIdentity) && documents.some(({ after }) => {
          if (after === undefined) return false;
          const state = libraryRegistry.get(after.binding.identity as LiveMapLibraryIdentity);
          return state?.root !== after.root || state.documentOverlay !== after.overlay
            || state.stylesheet !== after.css || state.documentScopes !== after.scopes;
        })) {
        throw new Error("Receiving consequence has been superseded.");
      }
    };
    return () => {
      deliver_livemap_observers([...receivingObservers], observer => {
        // A newer accepted transition owns publication. An older one can have
        // installed successfully and still be obsolete by its delivery turn.
        try { assertCurrent(); } catch { return; }
        deliver_receiving_consequence(observer, value, assertCurrent);
      }, "receiving-consequence");
      if (!ordinaryHostedBuild && composition !== clientComposition && receivingObservers.size) {
        // Preserve only same-grant placement evidence for the remainder of
        // this synchronous drain. No earlier borrow becomes current again.
        try { checkGrant(); } catch { return; }
        localReception!.displaced(value);
      }
    };
  }
  type ReceivingTopologyEvidence = Pick<ReceivingConsequence, "before" | "documents" | "events">
    & Readonly<{ assertCurrent: () => void }>;
  const receivingTopologies = new WeakMap<ReceivingTopologyToken, ReceivingTopologyEvidence>();

  function current_receiving_topology(token: ReceivingTopologyToken | undefined | null): ReceivingTopologyEvidence | undefined {
    if (token == null) return undefined;
    const topology = receivingTopologies.get(token);
    try { topology?.assertCurrent(); } catch { return undefined; }
    return topology;
  }

  const projectedCaptureContinuity = new Map<LiveMapLibraryIdentity, object>();
  if (systems.length > 1) throw new Error("LiveMap supports one transactional Hson system-state domain.");
  const initialSystem = systems[0];
  let systemState: LiveMapSystemState | undefined;
  if (initialSystem !== undefined || states.some(state => state.mode === "document")) interaction_state();

  function new_system_state(input?: InitialSystemState): LiveMapSystemState {
    const hsonSchema = input?.hsonSchema ?? interaction_schema_facts_internal();
    const graph = prepare_livemap_root(input?.root
      ?? projected_value_to_hson_root(ordered_projected_object([["descriptors", ordered_projected_array([])]])));
    if (graph.mode === "document" || (graph.projectedOverlay?.size ?? 0) !== 0) {
      throw new Error("Transactional Hson system state must be Data without runtime identity.");
    }
    const state = {
      identity: make_livemap_system_identity(),
      key: input?.key ?? INTERACTION_RESERVED_LIBRARY_KEY,
      transportName: input?.transportName ?? INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME,
      root: seal_livemap_graph(graph.root),
      hsonSchema,
    };
    if (state.key === INTERACTION_RESERVED_LIBRARY_KEY) {
      if (input === undefined || input.root !== qualifiedSystem) validate_interaction_state_internal(state.root);
      // The installed interaction store has its own tighter transport budget.
      if (input !== undefined) encode_hosted_root(state.root);
    } else must_hson_schema_root(hsonSchema, state.root);
    return state;
  }

  function interaction_state(): LiveMapSystemState {
    if (systemState !== undefined) return systemState;
    const candidate = new_system_state(initialSystem);
    return systemState ??= candidate;
  }

  function system_binding(state: LiveMapSystemState): HostedRegistryBinding {
    return Object.freeze({ name: state.transportName, scope: "hson-internal", identity: state.identity,
      mode: "data-object", schema: state.hsonSchema });
  }

  function portable_registry_state() {
    const assertCurrent = capture_fence();
    const system = system_binding(interaction_state());
    const bindings: readonly HostedRegistryBinding[] = [...libraryRegistry.bindings(), system];
    const registry = hostedRegistry ?? make_hosted_registry(bindings);
    assertCurrent();
    return {
      registry: hostedRegistry ??= registry,
      byIdentity: new Map(bindings.map(binding => [binding.identity, binding])),
      byName: new Map(bindings.map(binding => [binding.name, binding])),
    };
  }

  function require_hosted_state() {
    const assertCurrent = capture_fence();
    const portable = portable_registry_state();
    const candidate = hostedFence ?? make_hosted_authority_fence();
    assertCurrent();
    const fence = hostedFence ??= candidate;
    return { ...portable, fence };
  }

  type SemanticChanges = Pick<LiveMapAggregateCommit, "changed" | "prevRev" | "rev" | "operations">;

  const buildHostedCommit = ordinaryHostedBuild ? undefined :
    (input: SemanticChanges, documents?: ReadonlyMap<number, DocumentPublicationEffect>): HostedAggregateCommit => {
      const position = require_hosted_state();
      const operations = documents === undefined ? input.operations
        : input.operations.map((entry, index) => ({ ...entry, ...documents.get(index) }));
      return make_hosted_commit(position.fence, position.registry, position.byIdentity, { ...input, operations });
    };

  function require_library(identity: LiveMapLibraryIdentity): LiveMapLibraryState {
    return libraryRegistry.require(identity);
  }

  function portable_quads(state: LiveMapLibraryState, issued: LiveMapIssuedQuidLedger = mapIdentityEpoch.issued(), includeCss = true): Readonly<{
    quads?: PortableDocumentQuads;
    css?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheetRecord;
  }> {
    if (state.mode !== "document") return {};
    if (state.documentScopes !== undefined) throw new Error("Scoped document capture requires Echo or a Locus cut.");
    const assertCurrent = capture_fence();
    const css = encode_portable_document_stylesheet(state.stylesheet ?? empty_portable_document_stylesheet());
    const overlay = require_document_overlay(state.documentOverlay);
    const quads = project_document_correspondence(state.root, overlay, state.documentQuads, issued,
      document_css_subject_identities(css, "outbound"));
    const associations = (quads ?? []).map(entry => {
      const quid = overlay.quidAtPath(entry.path);
      if (quid === undefined) throw new Error("CSS correspondence requires a current Library subject.");
      return { ...entry, quid, disposition: document_quad_disposition(entry) };
    });
    const translated = document_css_mentions_subject_identity(css)
      ? translate_document_css_identities(css, "outbound", { associations, assertCurrent }, true) : css;
    assertCurrent();
    return { ...(quads === undefined ? {} : { quads }), ...(includeCss ? { css: translated } : {}) };
  }

  /** Only unpublished candidate overlays receive fresh identities; the ledger is installed atomically later. */
  function reconstruct_quads(prepared: ReturnType<typeof prepare_livemap_root>, entries: PortableDocumentQuads | undefined, reserved: Set<string>,
    correspondence?: DocumentQuadCorrespondence[], foreignPayloads: ReadonlySet<string> = new Set()): Readonly<{
      documentOverlay?: import("./livemap.document.identity.js").LiveMapDocumentIdentityOverlay;
      documentQuads?: DocumentQuadBindings;
    }> {
    let overlay = prepared.documentOverlay;
    if (entries === undefined) return { documentOverlay: overlay, documentQuads: undefined };
    if (overlay === undefined) throw new Error("Portable QUAD requires a document overlay.");
    const bindings: { name: string; quid: string }[] = [];
    const sourcePayloads = new Set(entries.filter(entry => document_quad_disposition(entry) === "disposable").map(entry => entry.name.slice(1)));
    for (const entry of entries) {
      const { name, path } = entry, disposition = document_quad_disposition(entry);
      const quid = allocate_livemap_quid(mapIdentityEpoch.owner,
        candidate => reserved.has(candidate) || mapIdentityEpoch.issued().has(candidate) || sourcePayloads.has(candidate) || foreignPayloads.has(candidate),
        candidate => ({ claimed: true, value: candidate }));
      if (quid === undefined) throw new Error("No available document QUID for portable QUAD reconstruction.");
      reserved.add(quid);
      overlay = register_livemap_document_identity_at_path(overlay, quid, path).overlay;
      if (disposition === "authored") bindings.push({ name, quid });
      correspondence?.push(Object.freeze({ name, quid, path, disposition }));
    }
    return { documentOverlay: overlay, documentQuads: make_document_quad_bindings(bindings) };
  }

  /** Reconstruction and CSS rebinding share one unpublished candidate and source fence. */
  function reconstruct_document(prepared: ReturnType<typeof prepare_livemap_root>, input: unknown,
    css: unknown, reserved: Set<string>,
    correspondence: DocumentQuadCorrespondence[] = [], foreignPayloads: ReadonlySet<string> = new Set()) {
    if (prepared.mode !== "document") {
      return { ...reconstruct_quads(prepared, decode_document_quads(input, prepared.root, prepared.mode), reserved, correspondence, foreignPayloads),
        stylesheet: undefined };
    }
    const flat = qualify_flat_document_companions(prepared.root, input, css);
    return bind_flat_document(prepared, flat, reserved, correspondence, foreignPayloads);
  }

  function bind_flat_document(prepared: ReturnType<typeof prepare_livemap_root>, flat: FlatDocumentCompanions, reserved: Set<string>,
    correspondence: DocumentQuadCorrespondence[] = [], foreignPayloads: ReadonlySet<string> = new Set()) {
    const assertCurrent = capture_fence();
    const addressState = reconstruct_quads(prepared, flat.quads, reserved, correspondence, foreignPayloads);
    let stylesheet = flat.stylesheet ?? empty_portable_document_stylesheet();
    if (flat.css !== undefined && document_css_mentions_subject_identity(flat.css)) {
      const translated = translate_document_css_identities(flat.css, "inbound", { associations: correspondence, assertCurrent }, true);
      stylesheet = decode_portable_document_stylesheet(translated);
      assert_complete_document(prepared.root, render_portable_document_stylesheet_carriers(stylesheet));
    }
    assertCurrent();
    return { ...addressState, stylesheet };
  }

  function reconstruct_prepared_scoped_library(library: LiveMapLibraryState, prepared: ReturnType<typeof prepare_livemap_root>,
    portable: PortableDocumentScopedLibrary,
    authority: import("./livemap.document.scoped-composition.js").DocumentScopedIdentityAuthority,
    issued: ReturnType<typeof make_livemap_issued_quid_ledger>, foreignPayloads: ReadonlySet<string>,
    eventReceivers?: readonly LiveMapDocumentPath[]): PreparedDocumentScopedLibrary {
    authority.assertCurrent();
    const candidate = prepare_document_scoped_reconstruction({ owner: library.identity, root: prepared.root,
      overlay: require_document_overlay(prepared.documentOverlay), issued }, portable.scopes, authority, foreignPayloads, eventReceivers);
    const restored = restore_document_scoped_library_styles(candidate, portable);
    assert_complete_document(restored.root, render_portable_document_stylesheet_carriers(restored.stylesheet));
    return restored;
  }

  function bind_initial_document(state: LiveMapLibraryState, document: QualifiedDocument,
    reserved: Set<string>, authority: DocumentScopedIdentityAuthority, foreignPayloads: ReadonlySet<string>) {
    authority.assertCurrent();
    const { graph, companions } = document;
    if (companions.kind !== "portable-scoped") {
      Object.assign(state, bind_flat_document(graph, companions.flat, reserved, [], foreignPayloads));
      if (companions.kind === "flat") return companions.flat.css === undefined ? undefined : state.stylesheet;
    }
    const baseIssued = mapIdentityEpoch.issued();
    const issued = make_livemap_issued_quid_ledger([...enumerate_livemap_issued_quids(baseIssued), ...reserved]);
    const candidate = companions.kind === "portable-scoped"
      ? reconstruct_prepared_scoped_library(state, graph, companions.portable, authority, issued, foreignPayloads, document.eventReceivers)
      : prepare_document_scoped_library_styles(prepare_document_scoped_composition({ owner: state.identity,
        root: state.root, overlay: require_document_overlay(state.documentOverlay), issued }, {
        root: graph.root, scoped: companions.scopes, styles: companions.styles,
        identityDemands: [...companions.styles.flatMap(style => style.subjects.map(subject => subject.path)), ...document.eventReceivers],
      }, authority), state.stylesheet!);
    for (const quid of enumerate_livemap_issued_quids(candidate.issued)) if (!baseIssued.has(quid)) reserved.add(quid);
    Object.assign(state, { root: candidate.root, documentOverlay: candidate.overlay, documentScopes: candidate.scopes,
      documentQuads: scoped_aliases(candidate), stylesheet: candidate.stylesheet });
    if (companions.kind === "authored-scoped") {
      assert_complete_document(state.root, render_portable_document_stylesheet_carriers(candidate.stylesheet));
    }
    authority.assertCurrent();
    return candidate.stylesheet;
  }

  function scoped_aliases(candidate: PreparedDocumentScopedLibrary): DocumentQuadBindings {
    return make_document_quad_bindings(candidate.scopes.document.map(({ name, quid }) => ({ name, quid })));
  }

  function capture_fence(): () => void {
    const revision = mapRevision, generation = identityGeneration, authority = authorityInstallation;
    if (localIdentityTransactionActive) throw new Error("Capture cannot observe an incomplete identity transaction.");
    return () => {
      if (localIdentityTransactionActive || revision !== mapRevision || generation !== identityGeneration
        || authority !== authorityInstallation) throw new Error("LiveMap identity or authority changed during capture.");
    };
  }

  function capture_managed_restoration_fence(owner: object): () => void {
    const management = transitionController.captureManagementFence(owner), position = capture_fence();
    const composition = clientComposition, generation = transitionController.generation;
    return () => {
      management(); position();
      if (composition !== clientComposition || generation !== transitionController.generation) throw new Error("Receiving restoration authority changed.");
    };
  }

  function installed_data_root(identity: LiveMapLibraryIdentity): HsonNode {
    const library = require_library(identity);
    // Preserve the existing Part observation fence; installation owns admission.
    if (library.validation !== undefined) capture_fence()();
    require_projected_library(library);
    return library.root;
  }

  function project_installed_data(identity: LiveMapLibraryIdentity, path: LivePath): OrderedProjectedValue | undefined {
    return project_live_path(installed_data_root(identity), must_live_path(path));
  }

  function part_library_name(library: LiveMapLibraryState): string {
    return libraryRegistry.binding(library.identity)?.name ?? "<unregistered>";
  }

  function preserve_part_members(library: LiveMapLibraryState, prepared: ReturnType<typeof prepare_livemap_root>, operation: string): void {
    if (library.validation !== PART_COLLECTION_VALIDATION) return;
    if (prepared.mode !== "data-object") {
      assert_part_write(library, [], operation);
      return;
    }
    assert_part_members_preserved(part_library_name(library), must_projected_root_value(library.root),
      must_projected_root_value(prepared.root), operation);
  }

  /** Check intent against the installed baseline, never the progressively built batch. */
  function assert_part_write(library: LiveMapLibraryState, path: LivePath, operation: string,
    rename?: Readonly<{ from: string; to: string }>): void {
    const keys = keys_live_path(library.root, []);
    if (keys === undefined) throw new Error("Invalid installed Part collection.");
    const names = path.length > 0 ? [path[0]] : rename === undefined
      ? keys.slice(0, 1) : rename.from === rename.to ? [] : [rename.from, rename.to];
    for (const name of names) {
      if (typeof name === "string" && kind_live_path(library.root, [name]) !== "missing") {
        throw immutable_part_error(part_library_name(library), name, operation);
      }
    }
  }

  function require_projected_library(library: LiveMapLibraryState): LiveMapProjectedIdentityOverlay {
    if (library.mode === "document") {
      throw new Error("Aggregate projected operations require a data library.");
    }
    if (library.projectedOverlay === undefined) {
      throw new Error("Data library has no projected state.");
    }
    return library.projectedOverlay;
  }

  function aggregate_target(
    library: LiveMapLibraryIdentity,
    path: LivePath,
  ): LiveMapStructuralTarget {
    return livemap_library_target(require_library(library), clone_live_path(must_live_path(path)));
  }

  function require_system(identity: LiveMapSystemIdentity): LiveMapSystemState {
    if (systemState?.identity === identity) return systemState;
    throw new Error("Transactional Hson system target belongs to another map authority.");
  }

  function aggregate_system_target(
    system: LiveMapSystemIdentity,
    path: LivePath,
  ): import("./livemap.library.js").LiveMapSystemTarget {
    return livemap_system_target(require_system(system).identity, clone_live_path(must_live_path(path)));
  }

  function aggregate_snap(
    libraryIdentity: LiveMapLibraryIdentity,
    path: LivePath = [],
  ): JsonValue | undefined {
    return snap_live_path(installed_data_root(libraryIdentity), must_live_path(path));
  }

  function aggregate_quid_locations(
    states: Iterable<LiveMapLibraryState>,
  ): ReadonlyMap<string, LiveMapStructuralTarget> {
    const locations = new Map<string, LiveMapStructuralTarget>();
    for (const library of states) {
      const overlay = library.documentOverlay ?? library.projectedOverlay;
      if (overlay === undefined) throw new Error("LiveMap library has no identity overlay.");
      const quids = library.documentOverlay === undefined
        ? livemap_projected_identity_quids(require_projected_overlay(library.projectedOverlay))
        : livemap_document_identity_quids(library.documentOverlay);
      for (const quid of quids) {
        const path = overlay.pathForQuid(quid);
        if (path === undefined) throw new Error("LiveMap identity overlay cannot resolve an active QUID.");
        const target = livemap_library_target(library, clone_live_path([...path]));
        const prior = locations.get(quid);
        if (prior !== undefined) {
          throw new Error(`LiveMap-wide active QUID collision for ${JSON.stringify(quid)}.`);
        }
        locations.set(quid, target);
      }
    }
    return locations;
  }

  function make_aggregate_data_candidate(library: LiveMapLibraryState): AggregateDataCandidate {
    const overlay = require_projected_library(library);
    aggregateCandidateRootsCloned += 2;
    // The immutable stale witness and mutable candidate never share graph nodes.
    return { library, baseRoot: clone_live_root(library.root), root: clone_live_root(library.root), overlay };
  }

  function make_aggregate_document_candidate(library: LiveMapLibraryState): AggregateDocumentCandidate {
    if (library.mode !== "document" || library.documentOverlay === undefined) {
      throw new Error("Aggregate document candidate requires a document library.");
    }
    const root = library.root;
    return {
      library,
      baseRoot: root,
      root,
      overlay: library.documentOverlay,
      operations: [],
      identityEffects: [],
    };
  }

  function is_aggregate_document_candidate(
    candidate: AggregateCandidate,
  ): candidate is AggregateDocumentCandidate {
    return "operations" in candidate;
  }

  type EventSite = NonNullable<MaintainedDocumentText["eventSources"]>[number]["site"];
  type PartEventPacket = Readonly<{ id: string; fingerprint: string; value: OrderedProjectedValue }>;
  const partEventPackets = new WeakMap<EventSite, PartEventPacket>();
  const event_site_attachment = (site: EventSite) => sha256_sync(JSON.stringify([site.authoredPart, site.attachment])).slice(0, 32);

  function part_event_reader(recipe: MaintainedDocumentText, overlay: LiveMapDocumentIdentityOverlay | undefined,
    readPacket: (site: EventSite) => PartEventPacket | undefined, root?: HsonNode): ReadPartEvent | undefined {
    if (overlay === undefined || root === undefined || recipe.eventSources === undefined) return;
    return (site, path) => {
      const packet = readPacket(site);
      const source = recipe.eventSources?.find(bound => bound.site === site);
      const target = source === undefined ? undefined : overlay.pathForQuid(source.receiver);
      if (packet === undefined || target === undefined) return;
      const descriptors = descriptor_array(project_live_path(root, ["descriptors"])!);
      const entry = descriptors.find(value => descriptor_id(value) === packet.id);
      if (entry === undefined) return;
      const descriptor = fromEventCarrier(entry);
      if (descriptor.subject.path === undefined || eventFingerprint(descriptor) !== packet.fingerprint
        || !document_path_equal(target, validate_document_path(descriptor.subject.path))) return;
      return strict_maintained_path(packet.value, path);
    };
  }

  function prepare_authority_transition(
    writes: readonly LiveMapAggregateWrite[],
    hostedIncremental = false,
    scopedDocuments: boolean | "auto" = transitionController.managedExecutionOwner() === undefined,
    receivingScoped?: ReadonlyMap<LiveMapAggregateWrite, import("./livemap.document.scoped-effects.js").DocumentScopedEffect>,
    receivingRevision?: number,
    entryManagementFence?: () => void,
    receivingFlat: ReadonlyMap<LiveMapLibraryIdentity, DocumentFlatEffect> = no_flat_receiving_effects,
    receivingProvenance?: ReadonlyMap<LiveMapAggregateWrite | DocumentFlatEffect, ReceivingReplayProvenance>,
    queryChanges?: readonly QueryChange[],
    receiving?: Readonly<{ checkGrant: () => void; delivery?: ReceivingDelivery;
      eventOperations?: NonNullable<ReceivingConsequence["events"]>["operations"] }>,
    retirement?: LiveMapRetirementSelection,
    occurrenceWrites?: ReadonlyMap<LiveMapLibraryIdentity, readonly LiveMapCoreWriteOp[]>,
    executableInstalled?: () => void,
    withdrawingExecutables = false,
    partEventUpdate?: Readonly<{ packet: PartEventPacket; sites: ReadonlySet<EventSite> }>,
  ): PreparedLiveMapAuthorityTransition {
    const preparedGeneration = transitionController.generation;
    const managementOwner = transitionController.managedExecutionOwner();
    // The ordinary entry has no publisher, local recipe program or editable Library.
    const capturePublication = !ordinaryHostedBuild && clientComposition === undefined && managementOwner !== undefined;
    // Replay must retain the grant captured before caller-controlled decoding.
    // Direct aggregate preparation captures before inspecting writes/operations.
    const assertManagementCurrent = entryManagementFence ?? (managementOwner === undefined
      ? transitionController.captureManagementPosition()
      : transitionController.captureManagementFence(managementOwner));
    assertManagementCurrent?.();
    if (!ordinaryHostedBuild && clientComposition !== undefined && managementOwner === undefined) localReception!.assertLocal();
    if (clientComposition === undefined) {
      if (!withdrawingExecutables) transitionController.assertPublicMutationAllowed();
    }
    else {
      const executing = transitionController.managedExecutionOwner();
      if (executing !== undefined && executing !== clientManagementOwner) {
        throw new Error("Client LiveMap transition belongs to another manager.");
      }
      const managed = executing !== undefined;
      for (const { target } of writes) {
        if (target.domain === "system") continue;
        const projected = clientComposition.projected.has(target.library);
        if (managed !== projected) {
          throw new Error("Client LiveMap transition crosses its library mutation authority.");
        }
      }
    }
    const assertPreparationBase = capture_fence(), receivingComposition = clientComposition;
    const preparedIteratorReviews = iteratorReviews;
    const assertPreparationCurrent = () => {
      assertManagementCurrent?.();
      assertPreparationBase();
      if (iteratorReviews !== preparedIteratorReviews) throw new Error("Iterator registration review changed during preparation.");
      if (transitionController.generation !== preparedGeneration) throw new Error("LiveMap obligations or authority changed during preparation.");
      // Local work may survive authority-only progress. A receiving candidate
      // must remain bound to the exact projection position it prepared against.
      if (receivingRevision !== undefined && clientComposition !== receivingComposition) {
        throw new Error("Echo receiving authority position changed during preparation.");
      }
    };
    const assertScopedCurrent = () => {
      assertPreparationCurrent();
      transitionController.assertLocalIdentityAllowed();
    };
    const retiredLibraries = retirement?.libraries;
    const retiredIdentities = retiredLibraries?.length ? new Set(retiredLibraries.map(binding => binding.identity)) : undefined;
    if (retiredIdentities !== undefined && maintainedOccurrences !== undefined) {
      const retiring = [...maintainedOccurrences.sources.values()].flatMap(({ owner, source }): QueryChange[] => {
        const query = queries.get(source.address);
        return retiredIdentities.has(owner) && query?.plan.kind === "information" && query.plan.id === source.id
          && !queryChanges?.some(change => change.name === source.address)
          ? [{ kind: "retire", name: source.address, lifetime: query.lifetime }] : [];
      });
      if (retiring.length > 0) queryChanges = [...queryChanges ?? [], ...retiring];
    }
    const retiringQueryChanges = executableReceiving === undefined
      ? undefined : queryChanges?.filter(change => change.kind === "retire");
    const retiringQueryNames = executableReceiving !== undefined && (retiredIdentities !== undefined || retiringQueryChanges?.length)
      ? new Set(retiringQueryChanges?.map(change => change.name)) : undefined;
    const retiringGraph = retiringQueryNames === undefined ? undefined : executableReceiving;
    const retiringSites = retiringGraph?.retiring(retiredIdentities, retiringQueryNames!);
    const executableRetirement = retiringSites !== undefined && retiringSites.length > 0;
    const withdrawingInformation = withdrawingExecutables || executableRetirement;
    let reviewedDocuments: Set<string> | undefined;
    if (!ordinaryHostedBuild && preparedIteratorReviews !== undefined) {
      reviewedDocuments = new Set();
      const reviewedParts = new Set<LiveMapLibraryIdentity>();
      for (const [document, current] of preparedIteratorReviews) {
        reviewedDocuments.add(current.review.document);
        reviewedParts.add(current.parts);
        if (retiredIdentities?.has(document) || retiredIdentities?.has(current.source) || retiredIdentities?.has(current.parts)) {
          throw new Error("Hosted retirement would displace a reviewed iterator registration.");
        }
      }
      if (!capturePublication || writes.some(({ target, kind }) => target.domain === "system" ? kind !== "interaction"
        : preparedIteratorReviews.has(target.library) || reviewedParts.has(target.library))) {
        throw new Error("A hosted write would displace a reviewed iterator registration.");
      }
    }
    const survivingBindings = retiredIdentities === undefined ? undefined
      : libraryRegistry.bindings().filter(binding => !retiredIdentities.has(binding.identity));
    let retirementRegistry: HostedRegistry | undefined;
    const lookupBinding = (name: string) => {
      const binding = libraryRegistry.namedBinding(name);
      return binding !== undefined && !retiredIdentities?.has(binding.identity) ? binding : undefined;
    };
    const survivingQueryRoot = ordinaryHostedBuild ? undefined : (identity: LiveMapLibraryIdentity) =>
      retiredIdentities?.has(identity) ? undefined : query_data_root(identity);
    if (retiredIdentities !== undefined) for (const { target } of writes) {
      if (target.domain === "application" && retiredIdentities.has(target.library)) {
        throw new Error("A retirement write targets a selected Library.");
      }
    }
    let scopedCandidates: Map<LiveMapLibraryIdentity, PreparedDocumentScopedLibrary> | undefined;
    // Automatic preparation can provisionally capture a flat root replacement
    // in command order. It still needs a real scoped effect to justify doing so.
    let preparedPeerRootReplacement = false;
    let hasIndependentScopedEffect = false;
    let scopedOrdinals: Map<LiveMapLibraryIdentity, number> | undefined;
    const prevRev = mapRevision;
    const preparedIdentityGeneration = identityGeneration;
    const candidates = new Map<LiveMapLibraryIdentity, AggregateCandidate>();
    const emit_data = (planned: LiveMapPlannedOps, targetFor: (path: LivePath) => LiveMapAuthorityTarget): void => {
      for (const [index, operation] of planned.ops.entries()) {
        const projected = planned.effects[index];
        if (projected === undefined) throw new Error("Planned Data effect is incomplete.");
        append({ target: targetFor(operation.path), operation, projected });
      }
    };
    const constructionClaims: { library: LiveMapLibraryIdentity; quid: string }[] = [];
    let cssCandidates: Map<LiveMapLibraryIdentity, Readonly<{
      before: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
      after: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
    }>> | undefined;
    let systemCandidate: AggregateSystemCandidate | undefined;
    const replayingSystem = writes.some((write) => write.kind === "replay-data");
    const initialActiveQuids = aggregate_quid_locations(libraryRegistry.all());
    let stagedIssuedLedger = mapIdentityEpoch.issued();
    const operations: LiveMapAggregateOperation[] = [];
    const observingReceiving = receiving !== undefined && (!ordinaryHostedBuild || receivingObservers.size > 0);
    const observingLocal = localDocumentObservers.size !== 0;
    const receivingGraph = observingReceiving || observingLocal ? new Map<LiveMapLibraryIdentity, ReceivingGraphStep[]>() : undefined;
    const receivingCss = observingReceiving || observingLocal ? new Map<LiveMapLibraryIdentity, ReceivingCssStep[]>() : undefined;
    const closedGraph = capturePublication && needs_closed_publication_graphs(managementOwner)
      ? new Map<LiveMapLibraryIdentity, ClosedGraphStep[]>() : undefined;
    let receivingEvents: ReceivingConsequence["events"];
    let localEvents: ReceivingConsequence["events"];
    let publishLocal: (() => void) | undefined;
    let publishReceiving: (() => void) | undefined;
    const recordReceivingGraph = (identity: LiveMapLibraryIdentity, operation: import("./livemap.document.lineage.js").DocumentGraphOp,
      before: HsonNode, after: HsonNode, display?: ReceivingGraphStep["display"]): void => {
      if (closedGraph !== undefined) {
        const steps = closedGraph.get(identity) ?? [];
        if (!closedGraph.has(identity)) closedGraph.set(identity, steps);
        steps.push({ operation, before, after });
      }
      if (receivingGraph === undefined || !observingReceiving && !localDocumentObservers.has(identity)) return;
      const steps = receivingGraph.get(identity) ?? [];
      if (!receivingGraph.has(identity)) receivingGraph.set(identity, steps);
      steps.push(receiving_graph_step(submittedIndex ?? operations.length, operation,
        steps.length === 0 ? require_library(identity).root : before, after, display));
    };
    const recordReceivingCss = (identity: LiveMapLibraryIdentity, index: number | undefined,
      before: ReturnType<typeof stylesheet>, after: ReturnType<typeof stylesheet>): void => {
      if (receivingCss === undefined || !observingReceiving && !localDocumentObservers.has(identity)
        || portable_document_stylesheet_equal(before, after)) return;
      const steps = receivingCss.get(identity) ?? [];
      if (!receivingCss.has(identity)) receivingCss.set(identity, steps);
      steps.push(Object.freeze({ index, before, after }));
    };
    let submittedIndex: number | undefined;
    let publicationEffects: Map<number, DocumentPublicationEffect> | undefined;
    const append = (entry: LiveMapAggregateOperation, evidence?: DocumentPublicationEffect): void => {
      if (!ordinaryHostedBuild && capturePublication && evidence !== undefined) (publicationEffects ??= new Map()).set(operations.length, evidence);
      operations.push(submittedIndex === undefined ? entry : { ...entry, submittedIndex });
    };
    const receivingFlatCssPositions = receivingFlat.size === 0 ? undefined : new Map<LiveMapLibraryIdentity, number>();
    const merge_issued_ledgers = (
      left: LiveMapIssuedQuidLedger,
      right: LiveMapIssuedQuidLedger,
    ): LiveMapIssuedQuidLedger => make_livemap_issued_quid_ledger([
      ...enumerate_livemap_issued_quids(left),
      ...enumerate_livemap_issued_quids(right),
    ]);
    const candidate_for = (identity: LiveMapLibraryIdentity): AggregateCandidate => {
      const existing = candidates.get(identity);
      if (existing !== undefined) return existing;
      const library = require_library(identity);
      const candidate = library.mode === "document"
        ? make_aggregate_document_candidate(library)
        : make_aggregate_data_candidate(library);
      candidates.set(identity, candidate);
      return candidate;
    };
    for (const [identity, effect] of receivingFlat) {
      with_livemap_replay_operation_index(receivingProvenance?.get(effect)?.operationIndex, () => {
        const state = require_library(identity);
        if (state.mode !== "document" || state.documentScopes !== undefined) throw new Error("Flat replay requires never-scoped document ownership.");
        const before = portable_quads(state);
        if (flat_document_fingerprint(state.root, canonical_flat_correspondence(state.root, before.css!, before.quads)) !== effect.before) throw new Error("Stale flat document correspondence.");
      });
    }
    // Plan Parts once against the installed baseline, so earlier Document
    // operations can consume the completed batch. Retain per-step replay evidence
    // for its original position in the operation stream (and diagnostic order).
    const partCandidates = new Map<LiveMapLibraryIdentity, AggregateDataCandidate>();
    const pendingPartAdmissions = new Set<LiveMapLibraryIdentity>();
    const partPlans = new Map<number, Readonly<{
      candidate: AggregateDataCandidate; ops: LiveMapPlannedOps["ops"]; effects: LiveMapPlannedOps["effects"];
      replay?: Readonly<{ before: OrderedProjectedValue | undefined; after: OrderedProjectedValue | undefined }>;
    }>>();
    if (!ordinaryHostedBuild) {
      for (const [index, write] of writes.entries()) {
        try {
          if (write.target.domain !== "application" || write.kind === "interaction") continue;
          const library = require_library(write.target.library);
          if (library.validation !== PART_COLLECTION_VALIDATION) continue;
          const operation = write.kind === "collection" ? `${write.command.collection}.${write.command.method}`
            : write.kind === "replay-data" ? `replay ${write.operation.kind}` : write.kind;
          if (write.kind === "graph" || write.kind === "css" || write.kind === "ensure-quid") {
            throw immutable_part_error(part_library_name(library), String(write.target.path[0] ?? "*"), operation);
          }
          // Scalar equal sets can disappear during normalization. An explicit request
          // against an admitted member still cannot become replacement authority.
          if (write.kind === "replace" || write.kind === "delete"
            || write.kind === "set" && write.target.path.length > 0) {
            assert_part_write(library, write.target.path, operation);
          }
          let candidate = partCandidates.get(library.identity);
          if (candidate === undefined) {
            candidate = make_aggregate_data_candidate(library);
            partCandidates.set(library.identity, candidate);
            pendingPartAdmissions.add(library.identity);
          }
          const before = write.kind === "replay-data" ? project_live_path(candidate.root, write.operation.path) : undefined;
          const localWrites = write.kind === "replay-data" ? [write_op_from_projected_effect(write.operation)]
            : aggregate_write_ops(write, candidate.root);
          for (const local of localWrites) {
            if (local.kind === "constructive-set") {
              for (const [key] of local.value.entries) assert_part_write(library, [...local.path, key], operation);
            } else assert_part_write(library, local.path, operation, local.kind === "rename" ? local : undefined);
          }
          // Governed Parts cannot own runtime identities; the same graph planner
          // produces their exact installation and transport evidence.
          const planned = plan_write_ops(candidate.root, localWrites, "parts");
          partPlans.set(index, { candidate, ops: planned.ops, effects: planned.effects,
            ...(write.kind === "replay-data" ? { replay: { before, after: project_live_path(candidate.root, write.operation.path) } } : {}) });
        } catch (cause) {
          with_livemap_replay_operation_index(receivingProvenance?.get(write)?.operationIndex, () => { throw cause; });
        }
      }
    }
    const admitPendingParts = (identity: LiveMapLibraryIdentity) => {
      if (!ordinaryHostedBuild && pendingPartAdmissions.has(identity)) {
        const candidate = partCandidates.get(identity)!;
        validate_part_additions(must_projected_root_value(candidate.baseRoot), must_projected_root_value(candidate.root));
        pendingPartAdmissions.delete(identity);
      }
    };
    const readPartCandidate = ordinaryHostedBuild ? undefined : (collection: string, member: string) => {
      const binding = lookupBinding(collection);
      if (binding === undefined) throw new Error(`Unknown Part collection ${JSON.stringify(collection)}.`);
      if (binding.mode !== "data-object" || binding.validation === undefined) {
        throw new Error(`Library ${JSON.stringify(collection)} is not a governed Part collection; register it with definition: { parts }.`);
      }
      const library = require_library(binding.identity);
      admitPendingParts(library.identity);
      const candidate = partCandidates.get(library.identity);
      const selected = candidate === undefined
        ? read_admitted_part_member(project_installed_data(library.identity, [member]), member)
        : read_admitted_part_member(project_live_path(candidate.root, [member]), member);
      if (selected === undefined) throw new Error(`Unknown Part member ${JSON.stringify([collection, member])}.`);
      return selected;
    };
    const system_candidate = (): AggregateSystemCandidate => {
      const system = interaction_state();
      systemCandidate ??= {
        system,
        baseRoot: system.root,
        root: clone_live_root(system.root),
      };
      return systemCandidate;
    };
    const stage_interaction_descriptors = (value: OrderedProjectedValue): void => {
      const candidate = system_candidate();
      const localWrite: LiveMapCoreWriteOp = { kind: "replace", path: ["descriptors"], value };
      const planned = plan_write_ops(candidate.root, [localWrite], "system");
      emit_data(planned, path => aggregate_system_target(candidate.system.identity, path));
    };
    const stage_interaction_paths = (
      library: LiveMapLibraryState,
      beforeRoot: HsonNode,
      beforeOverlay: import("./livemap.document.identity.js").LiveMapDocumentIdentityOverlay,
      afterOverlay: import("./livemap.document.identity.js").LiveMapDocumentIdentityOverlay,
      operation: LiveMapGraphOp,
      attachments: readonly DocumentCompositionInteraction[] = [],
    ): void => {
      const system = interaction_state();
      if (system.key !== INTERACTION_RESERVED_LIBRARY_KEY) {
        if (attachments.length > 0) throw new Error("Authored events require the canonical interaction binding.");
        return;
      }
      if (replayingSystem) return;
      const descriptors = project_live_path(systemCandidate?.root ?? system.root, ["descriptors"]);
      if (descriptors === undefined) throw new Error("Canonical interaction descriptors are unavailable.");
      if (Array.isArray(descriptors) && descriptors.length === 0 && attachments.length === 0) return;
      const name = libraryRegistry.binding(library.identity)?.name;
      if (name === undefined) throw new Error("Interaction document Library name is unavailable.");
      const rewritten = rewrite_interaction_subjects(
        descriptors, name, beforeRoot, beforeOverlay, afterOverlay, operation,
      );
      if (rewritten === undefined && attachments.length === 0) return;
      const current = rewritten ?? descriptors;
      if (!Array.isArray(current)) throw new Error("Canonical interaction descriptors are malformed.");
      const value = attachments.length === 0 ? current
        : ordered_projected_array([...current, ...attachments.map(attachment => composed_interaction_value(name, attachment))]);
      stage_interaction_descriptors(value);
    };
    const planned_quid_is_active = (quid: string): boolean => {
      for (const library of libraryRegistry.all()) {
        const candidate = candidates.get(library.identity);
        const overlay = candidate === undefined
          ? library.documentOverlay ?? library.projectedOverlay
          : candidate.overlay;
        if (overlay?.pathForQuid(quid) !== undefined) return true;
      }
      return false;
    };
    const stage_candidate_identity = (
      beforeQuids: Iterable<string>,
      afterQuids: Iterable<string>,
    ): void => {
      const before = new Set(beforeQuids);
      const after = new Set(afterQuids);
      const stagedAfter = new Set(after);
      for (const quid of after) {
        if (before.has(quid)) continue;
        if (planned_quid_is_active(quid)) {
          throw new Error(`LiveMap-wide active QUID collision for ${JSON.stringify(quid)}.`);
        }
        // A QUID moved from another application library is diagnosed after all
        // candidates are complete, where both qualified locations are known.
        if (initialActiveQuids.has(quid)) stagedAfter.delete(quid);
      }
      stagedIssuedLedger = stage_livemap_identity_epoch(
        stagedIssuedLedger,
        before,
        stagedAfter,
      );
    };

    function apply_data_writes(candidate: AggregateDataCandidate, localWrites: readonly LiveMapCoreWriteOp[]): void {
      const planned = plan_write_ops(candidate.root, localWrites);
      const nextOverlay = reconcile_livemap_projected_identity_overlay(candidate.overlay, planned.effects);
      if (!localWrites.some(operation => operation.kind === "replace" && operation.path.length === 0)) {
        stage_candidate_identity(livemap_projected_identity_quids(candidate.overlay), livemap_projected_identity_quids(nextOverlay));
      }
      candidate.overlay = nextOverlay;
      emit_data(planned, path => aggregate_target(candidate.library.identity, path));
    }

    let nextWithheld = withheldMembers;
    let touchedMembers: Map<LiveMapLibraryIdentity, Set<string>> | undefined;
    const withdrawal = withdrawingInformation || withheldMembers !== undefined || hasUnavailableQueries
      || retiredInformationQueries.size || retiredInformationLibraries.size ? {
        queries: new Set(executableRetirement ? retiringQueryNames : undefined),
        retiringQueries: executableRetirement ? retiringQueryNames : undefined,
        data(identity: LiveMapLibraryIdentity, path: LivePath) {
          if (executableRetirement && retiredIdentities?.has(identity)) return true;
          const first = path[0];
          for (const fields of [touchedMembers, nextWithheld]) {
            const keys = fields?.get(identity);
            if (keys !== undefined && (first === undefined ? keys.size !== 0 : typeof first === "string" && keys.has(first))) return true;
          }
          return false;
        },
        affect(identity: LiveMapLibraryIdentity, key: string, absent: boolean) {
          const touched = (touchedMembers ??= new Map());
          const keys = touched.get(identity) ?? new Set<string>();
          keys.add(key);
          touched.set(identity, keys);
          if (nextWithheld?.get(identity)?.has(key) === absent || !absent && !nextWithheld?.has(identity)) return;
          const updated = new Map(nextWithheld);
          const withheld = new Set(updated.get(identity));
          if (absent) withheld.add(key);
          else withheld.delete(key);
          if (withheld.size) updated.set(identity, withheld);
          else updated.delete(identity);
          nextWithheld = updated.size ? updated : undefined;
        },
      } : undefined;
    const writeMaintainedField = (key: string, value: OrderedProjectedValue | undefined, before?: string): LiveMapCoreWriteOp =>
      value === undefined ? { kind: "delete", path: [key] } : { kind: "set", path: [key], value, before };
    function schemaFailureIsWithheld(cause: unknown, schema: QualifiedHsonSchema, withheld: ReadonlySet<string> | undefined,
      allowRootFailure: boolean): boolean {
      return withheld !== undefined && cause instanceof HsonSchemaError && cause.issues.length !== 0
        && cause.issues.every(issue => {
          const [key] = schema_validation_dependency(schema, issue.path);
          return key === undefined ? allowRootFailure : typeof key === "string" && withheld.has(key);
        });
    }
    const qualifyWithheldCopy = withdrawal === undefined ? undefined
      : (identity: LiveMapLibraryIdentity, root: HsonNode, operation: LiveMapCoreWriteOp): LiveMapCoreWriteOp | undefined => {
        const key = operation.path[0] as string;
        const schema = require_library(identity).hsonSchema;
        if (schema === undefined || operation.kind !== "set" || !withdrawal.data(identity, [key])) return operation;
        const trial = clone_live_root(root);
        try {
          plan_write_ops(trial, [operation]);
          must_hson_schema_root(schema, trial);
        } catch (cause) {
          const siblings = new Set(nextWithheld?.get(identity));
          siblings.delete(key);
          if (!schemaFailureIsWithheld(cause, schema, siblings, false)) {
            withdrawal.affect(identity, key, true);
            return project_live_path(root, [key]) === undefined ? undefined : { kind: "delete", path: [key] };
          }
        }
        return operation;
      };
    function qualifyWithdrawalWrites(identity: LiveMapLibraryIdentity, operations: readonly LiveMapCoreWriteOp[]) {
      if (!withdrawingInformation) return operations;
      const library = require_library(identity);
      const schema = library.hsonSchema ?? broad_data_schema_facts();
      const root = clone_live_root(library.root);
      let fallback = operations;
      try {
        plan_write_ops(root, operations);
        must_hson_schema_root(schema, root);
      } catch {
        fallback = operations.map(({ path }) => ({ kind: "delete", path }));
      }
      for (const operation of fallback) withdrawal!.affect(identity, operation.path[0] as string, operation.kind === "delete");
      return fallback;
    }

    const requestedWithdrawal = executableRetirement
      ? retiringGraph!.fallbackWrites(retiringSites, identity => !retiredIdentities?.has(identity), retiringQueryNames) : occurrenceWrites;
    const withdrawalWrites = withdrawingInformation
      ? new Map([...requestedWithdrawal ?? []].map(([identity, operations]) => [identity, qualifyWithdrawalWrites(identity, operations)] as const))
      : undefined;
    const nextMaintainedData = ordinaryHostedBuild ? undefined : retiredIdentities === undefined && !executableRetirement ? maintainedData
      : surviving_maintained_data(maintainedData, identity => !retiredIdentities?.has(identity),
        executableRetirement ? retiringQueryNames : undefined);
    const nextOccurrences = ordinaryHostedBuild ? undefined : retiredIdentities === undefined ? maintainedOccurrences
      : surviving_data_occurrences(maintainedOccurrences, identity => !retiredIdentities.has(identity));
    if (queryChanges !== undefined) assert_occurrence_query_names(nextOccurrences,
      queryChanges.filter(change => change.kind === "establish").map(change => change.name));
    const assertIndependentDataWrites = (identity: LiveMapLibraryIdentity, writes: readonly LiveMapCoreWriteOp[]) => {
      assert_maintained_data_writes(nextMaintainedData, identity, writes);
      assert_maintained_data_writes(nextOccurrences, identity, writes);
      assert_maintained_data_writes(executableReceiving?.destinations, identity, writes);
    };
    const guardDataCommand = ordinaryHostedBuild ? undefined : (write: LiveMapAggregateWrite, identity: LiveMapLibraryIdentity) => {
      const assertPath = (path: LivePath) => {
        assert_maintained_data_path(nextMaintainedData, identity, path);
        assert_maintained_data_path(nextOccurrences, identity, path);
        assert_maintained_data_path(executableReceiving?.destinations, identity, path);
      };
      if ((!nextMaintainedData?.destinations.has(identity) && !nextOccurrences?.destinations.has(identity)
        && !executableReceiving?.destinations.destinations.has(identity))
        || write.kind === "assert-data-location" || write.kind === "ensure-quid") return;
      const { path } = write.target;
      if (path.length !== 0 || write.kind === "replace" || write.kind === "delete") {
        assertPath(path);
      } else if (write.kind === "collection") {
        const { method, args } = write.command;
        // Collection helpers can elide same-name renames and absent deletions.
        const keys = method === "renameKey" ? args.slice(0, 2) : method === "deleteKey" ? args.slice(0, 1)
          : method === "deleteMany" && Array.isArray(args[0]) ? args[0] : [];
        for (const key of keys) if (typeof key === "string") assertPath([key]);
      }
    };

    const survivingRecipes = <T>(recipes: ReadonlyMap<LiveMapLibraryIdentity, T>) => {
      if (retiredIdentities === undefined || ![...retiredIdentities].some(identity => recipes.has(identity))) return recipes;
      return new Map([...recipes].filter(([identity]) => !retiredIdentities.has(identity)));
    };
    let nextText = survivingRecipes(documentText);
    let nextRegions = survivingRecipes(documentRegions);
    const newTextOwners = new Set<string>(), newRegionOwners = new Set<string>();
    const transferredPartEventPackets = new Map<EventSite, PartEventPacket>();
    const readPartEventPacket = (site: EventSite) => partEventUpdate?.sites.has(site) ? partEventUpdate.packet
      : transferredPartEventPackets.get(site) ?? partEventPackets.get(site);
    let preview: ReadMaintainedValue | undefined;
    const preview_candidate_reader = ordinaryHostedBuild ? undefined : (): ReadMaintainedValue => {
      if (preview !== undefined) return preview;
      const roots = new Map<LiveMapLibraryIdentity, HsonNode>();
      for (const write of writes) {
        if (write.target.domain === "system" || write.kind === "interaction" || write.kind === "graph"
          || write.kind === "css" || write.kind === "ensure-quid" || write.kind === "replay-data") continue;
        const identity = write.target.library;
        const installed = survivingQueryRoot!(identity);
        if (installed === undefined) continue;
        const root = roots.get(identity) ?? clone_live_root(installed);
        guardDataCommand?.(write, identity);
        const localWrites = aggregate_write_ops(write, root);
        assertIndependentDataWrites(identity, localWrites);
        plan_write_ops(root, localWrites);
        roots.set(identity, root);
      }
      const readRoot = (identity: LiveMapLibraryIdentity) => roots.get(identity) ?? survivingQueryRoot!(identity);
      for (const [identity, operations] of withdrawalWrites ?? occurrenceWrites ?? []) {
        const root = roots.get(identity) ?? clone_live_root(survivingQueryRoot!(identity)!);
        plan_write_ops(root, operations);
        roots.set(identity, root);
      }
      const completed = evaluate_maintained_values(nextMaintainedData, queries, readRoot, (identity, key, value, _field, before) => {
        const root = roots.get(identity) ?? clone_live_root(survivingQueryRoot!(identity)!);
        const write = writeMaintainedField(key, value, before);
        const operation = qualifyWithheldCopy === undefined ? write : qualifyWithheldCopy(identity, root, write);
        if (operation !== undefined) plan_write_ops(root, [operation]);
        roots.set(identity, root);
      }, queryChanges, undefined, withdrawal);
      preview = candidate_maintained_reader!(completed, readRoot, reference => {
        if (reference.member !== undefined) return withdrawal?.queries.has(`${reference.library}/${reference.member}`) === true;
        const identity = query_data_identity(reference.library);
        return identity !== undefined && withdrawal?.data(identity, reference.path) === true;
      });
      return preview;
    };

    function apply_scoped_write(library: LiveMapLibraryState, write: Extract<LiveMapAggregateWrite, { kind: "graph" | "css" }>,
      derived?: MaintainedDocumentText | MaintainedDocumentRegion, completedRegion?: DocumentComposition): void {
      const target = aggregate_target(library.identity, write.target.path);
      if (write.kind === "css" && target.path.length !== 0) throw new Error("CSS operations require a document Library root.");
      const candidate = candidate_for(library.identity);
      if (!is_aggregate_document_candidate(candidate)) throw new Error("Scoped operations require a document Library.");
      assertScopedCurrent();
      const context = { owner: library.identity, root: candidate.root, overlay: candidate.overlay, issued: stagedIssuedLedger };
      const previous = scopedCandidates?.get(library.identity);
      const before: PreparedDocumentScopedLibrary = previous === undefined ? {
        ...context,
        scopes: library.documentScopes ?? make_document_scoped_quads(context,
          [...(retain_document_quad_bindings(library.documentQuads, candidate.overlay)?.byName ?? [])]
            .map(([name, quid]) => ({ name, quid, kind: "element" })), []),
        stylesheet: cssCandidates?.get(library.identity)?.after ?? stylesheet(library.identity),
        effects: undefined, identityEffects: [], initialStyles: [], steps: [],
        changed: false, assertCurrent: assertScopedCurrent,
      } : { ...previous, issued: stagedIssuedLedger };
      const previousDigest = previous?.effects?.at(-1)?.after;
      const receiving = receivingScoped?.get(write);
      const receivingAuthority = { identityOwner: mapIdentityEpoch.owner, assertCurrent: assertScopedCurrent };
      const ordinal = scopedOrdinals?.get(library.identity) ?? 0;
      let localCss: LiveMapCssOp | undefined;
      let next: PreparedDocumentScopedLibrary;
      if (receiving !== undefined) {
        // Schema validates the complete transaction below.
        if (receiving.ordinal !== ordinal) throw new Error("Invalid scoped operation ordinal.");
        next = replay_document_scoped_effects(before, [{ effect: receiving, operation: write.operation }], receivingAuthority, previousDigest);
      } else if (ordinaryHostedBuild) {
        throw new Error("Scoped document effects require private Locus/Echo preparation.");
      } else if (write.kind === "css") {
        const cssOperation = canonical_portable_document_css_op(write.operation);
        if (!capturePublication) localCss = describe_local_scoped_css_operation(before, cssOperation);
        next = prepare_document_scoped_css_operation(before, cssOperation, ordinal, capturePublication, previousDigest);
      } else {
        next = prepare_document_scoped_library_styles(prepare_document_scoped_operations(before, before.scopes, [write.operation],
          { ...receivingAuthority, readPart: readPartCandidate!, lowerAuthored: authoring?.()?.lower,
            maintainedRoot: managementOwner === undefined && clientComposition === undefined && previous === undefined
              && candidate.operations.length === 0 && (derived !== undefined || completedRegion !== undefined)
              ? library.root : undefined,
            readMaintained: reference => preview_candidate_reader!()(reference) }, completedRegion), before.stylesheet, before, capturePublication, previousDigest);
      }
      const step = next.steps[0], effect = next.effects?.[0];
      if (!ordinaryHostedBuild && step !== undefined) {
        const beforeRegions = nextRegions.get(library.identity) ?? [];
        const derivedRegion = derived === undefined ? undefined : "recipe" in derived ? derived
          : beforeRegions.find(region => region.owner === derived.region?.owner);
        const retained = track_maintained_document_regions(beforeRegions, step.operation, before.overlay, next.overlay, derivedRegion);
        const incoming = step.regions === undefined ? [] : attach_maintained_document_regions(step.regions,
          next.root, next.overlay, readPartCandidate!, preview_candidate_reader!());
        for (const region of incoming) newRegionOwners.add(region.owner);
        if (retained !== beforeRegions || incoming.length !== 0) {
          const edited = new Map(nextRegions);
          const current = incoming.length === 0 ? retained : [...retained, ...incoming];
          if (current.length === 0) edited.delete(library.identity);
          else edited.set(library.identity, current);
          nextRegions = edited;
          assert_region_budget!(nextRegions);
        }
        const beforeText = nextText.get(library.identity) ?? [];
        const tracked = track_maintained_document_text(beforeText, step.operation, next.overlay, before.root,
          derived !== undefined && "render" in derived ? derived : undefined, derivedRegion?.owner);
        const added = step.textRecipes === undefined ? [] : attach_maintained_document_text(step.textRecipes,
          next.root, next.overlay, preview_candidate_reader!());
        for (const recipe of added) newTextOwners.add(recipe.owner);
        if (tracked !== beforeText || added.length !== 0) {
          if (nextText === documentText) nextText = new Map(documentText);
          const edited = nextText instanceof Map ? nextText : new Map(nextText);
          const current = added.length === 0 ? tracked : [...tracked, ...added];
          if (current.length === 0) edited.delete(library.identity);
          else edited.set(library.identity, current);
          nextText = edited;
        }
      }
      if (!next.changed && receiving === undefined) {
        // An omitted insertion must not promote a flat document merely because
        // another Library changes in the same aggregate operation.
        if (next.steps.length !== 0 || previous !== undefined || library.documentScopes !== undefined) (scopedCandidates ??= new Map()).set(library.identity, before);
        return;
      }
      if (write.kind === "graph" && step === undefined
        || (capturePublication || receiving !== undefined) && (effect === undefined || next.effects?.length !== 1)) {
        throw new Error("Missing scoped document operation evidence.");
      }
      // A receiver recaptures CSS references in its own runtime coordinates.
      const operation = write.kind === "graph" ? step!.operation
        : effect === undefined ? localCss! : local_scoped_css_operation(effect);
      if (step !== undefined) recordReceivingGraph(library.identity, step.operation, before.root, next.root, step.display);
      recordReceivingCss(library.identity, submittedIndex, before.stylesheet, next.stylesheet);
      append(Object.freeze({
        target: aggregate_target(library.identity, write.kind === "css" ? [] : document_operation_path(step!.operation)),
        operation,
      }), effect === undefined ? undefined : { scoped: Object.freeze({ ...effect, ordinal }) });
      let nextOrdinal = ordinal + 1;
      if (!ordinaryHostedBuild && write.kind === "graph" && receiving === undefined && managementOwner === undefined
        && !portable_document_stylesheet_equal(before.stylesheet, next.stylesheet)) {
        const cssOperation = { domain: "css" as const, kind: "replace" as const,
          stylesheet: encode_portable_document_stylesheet(next.stylesheet) };
        const scoped = capturePublication ? capture_document_scoped_css_effect(next, next, cssOperation, nextOrdinal) : undefined;
        append(Object.freeze({ target: aggregate_target(library.identity, []), operation: cssOperation }),
          scoped === undefined ? undefined : { scoped });
        nextOrdinal += 1;
      }
      (scopedOrdinals ??= new Map()).set(library.identity, nextOrdinal);
      if (step !== undefined) stage_interaction_paths(library, candidate.root, candidate.overlay, next.overlay, step.operation, step.interactions);
      for (const quid of livemap_document_identity_quids(next.overlay)) {
        if (candidate.overlay.pathForQuid(quid) !== undefined) continue;
        if (planned_quid_is_active(quid)) throw new Error(`LiveMap-wide active QUID collision for ${JSON.stringify(quid)}.`);
        constructionClaims.push({ library: library.identity, quid });
      }
      // Scoped preparation started from this aggregate's complete staged ledger.
      stagedIssuedLedger = next.issued;
      candidate.root = next.root;
      candidate.overlay = next.overlay;
      if (step !== undefined) {
        candidate.operations.push(step.operation);
      }
      candidate.identityEffects.push(...next.identityEffects);
      (scopedCandidates ??= new Map()).set(library.identity, next);
      (cssCandidates ??= new Map()).set(library.identity, { before: cssCandidates?.get(library.identity)?.before ?? stylesheet(library.identity), after: next.stylesheet });
    }

    for (const [expandedWriteIndex, submittedWrite] of writes.entries()) {
      let write = submittedWrite;
      const operationIndex = receivingProvenance?.get(submittedWrite)?.operationIndex ?? expandedWriteIndex;
      submittedIndex = operationIndex;
      try {
        if (write.target.domain === "system") {
          const system = require_system(write.target.system);
          const candidate = system_candidate();
          const target = aggregate_system_target(system.identity, write.target.path);
          if (write.kind === "graph" || write.kind === "ensure-quid" || write.kind === "css") {
            throw new Error("Transactional Hson system state cannot own graph identity.");
          }
          if (write.kind === "replay-data") {
            if (receivingRevision !== undefined && receivingProvenance?.get(write)?.projected !== undefined) {
              // The shared operation was checked against the authority partition.
              // Install its derived replacement in the independent composed graph.
              const composed = write.operation;
              if (composed.kind !== "replace") throw new Error("Missing composed Event replacement.");
              const edit = replace_live_path_from_projected(candidate.root, composed.path, composed.next);
              must_replay_value(composed.path, composed.prev, edit.prev, operationIndex);
              if (!edit.changed) throw new LiveMapReplayInputError("Unchanged composed Event operation.",
                operationIndex, "UNCHANGED_STAGED_OPERATION");
              append({ target, operation: materialize_livemap_projected_op(composed), projected: composed });
              continue;
            }
            const { planned } = plan_received_data_operation(candidate.root, write.operation, operationIndex, "system");
            emit_data(planned, () => target);
            continue;
          }
          if (ordinaryHostedBuild) throw new Error("Expected a received Event operation.");
          else {
            // Earlier Document operations have already maintained these subjects.
            // Lower this edit here so it cannot restore stale descriptor paths.
            if (write.kind === "interaction") {
              const current = project_live_path(candidate.root, target.path);
              if (current === undefined) throw new Error("Canonical interaction descriptors are unavailable.");
              const next = write.edit(current);
              const documents = reviewedDocuments;
              if (documents?.size) {
                const selected = (value: OrderedProjectedValue) => ordered_projected_array(descriptor_array(value).filter(event => {
                  const name = ordered_projected_value_at(event, ["subject", "library"]);
                  return typeof name === "string" && documents.has(name);
                }));
                if (!ordered_projected_value_equal(selected(current), selected(next))) {
                  throw new Error("A hosted Event edit would displace a reviewed iterator registration.");
                }
              }
              write = { target, kind: "replace", value: next };
            }
            const localWrites = aggregate_write_ops(write, candidate.root);
            const planned = plan_write_ops(candidate.root, localWrites, "system");
            emit_data(planned, path => aggregate_system_target(system.identity, path));
          }
          continue;
        }
        if (write.kind === "interaction") throw new Error("Interaction edits require canonical system state.");
        const library = require_library(write.target.library);
        guardDataCommand?.(write, library.identity);
        const partPlan = partPlans.get(expandedWriteIndex);
        if (!ordinaryHostedBuild && partPlan !== undefined) {
          const { candidate, ops, effects, replay } = partPlan;
          candidates.set(library.identity, candidate);
          if (write.kind === "replay-data") {
            if (replay === undefined) throw new Error("Part replay evidence is incomplete.");
            must_replay_value(write.operation.path, write.operation.prev, replay.before, operationIndex);
            must_replay_value(write.operation.path, write.operation.next, replay.after, operationIndex);
            must_replay_operation(write.operation, effects, operationIndex);
            emit_data({ ops, effects }, () => aggregate_target(library.identity, write.target.path));
          } else emit_data({ ops, effects }, path => aggregate_target(library.identity, path));
          continue;
        }
        if (!ordinaryHostedBuild && write.kind === "graph" && write.assertDocumentShape !== undefined) {
          if (library.mode !== "document" || write.logicalLocation === undefined) throw new Error("Document refinement requires logical coordinates.");
          // Check the current candidate in command order without enlisting an untouched Document.
          const root = candidates.get(library.identity)?.root ?? library.root;
          const value = read_livemap_document_logical_location(root, "document", write.logicalLocation);
          const shape = value === undefined ? "missing" : is_ordinary_element_node(value) ? "element" : is_Node(value) ? "root" : "text";
          if (write.assertDocumentShape === "present" ? shape === "missing" : shape !== write.assertDocumentShape) throw new Error(`Document location is not ${write.assertDocumentShape}.`);
          continue;
        }
        if (!ordinaryHostedBuild && write.kind === "graph" && write.logicalLocation !== undefined) {
          const candidate = candidate_for(library.identity);
          if (!is_aggregate_document_candidate(candidate)) throw new Error("Logical document commands require a document Library.");
          const document = { mode: "document" as const, root: () => candidate.root };
          const path = write.logicalLocation;
          const operation = write.operation;
          let lowered: LiveMapGraphOp;
          switch (operation.op) {
            case "set-attr": case "remove-attr": case "replace-attrs":
              lowered = { ...operation, target: governed_document_element_target(document, path) }; break;
            case "replace-content":
              lowered = { ...operation, ...governed_document_slot(document, path) }; break;
            case "remove-content":
              lowered = { ...operation, ...governed_document_remove_slot(document, path) }; break;
            case "insert-content":
              lowered = { ...operation, ...governed_document_insert_slot(document, path, operation.index, operation.content) }; break;
            case "move-content":
              lowered = { ...operation, target: governed_document_move_target(document, path) }; break;
            default: throw new Error("Unsupported logical document command.");
          }
          write = { ...write, operation: lowered, target: aggregate_target(library.identity, document_operation_path(lowered)) };
        }
        if (!ordinaryHostedBuild && write.kind === "graph" && write.attrsCommand !== undefined) {
          const candidate = candidate_for(library.identity);
          if (!is_aggregate_document_candidate(candidate) || write.operation.op !== "replace-attrs") {
            throw new Error("Bulk attribute commands require a document element.");
          }
          write = { ...write, operation: lower_document_attrs_command(candidate.root, candidate.overlay,
            write.operation.target, write.attrsCommand) };
        }
        const target = aggregate_target(library.identity, write.target.path);
        const incoming = ordinaryHostedBuild || write.kind !== "graph" ? undefined : write.operation.op === "insert-content" ? write.operation.content
          : write.operation.op === "replace-content" ? write.operation.replacement
          : write.operation.op === "replace-root" ? write.operation.root : undefined;
        // Local writes retain complete Part construction evidence. Managed callers
        // still opt into scoped preparation explicitly; replay supplies its own evidence.
        // Installed empty scopes and earlier operations in this batch retain provenance.
        const authoredPart = is_Node(incoming) && has_part_connector(incoming);
        const replacesRoot = write.kind === "graph" && write.operation.op === "replace-root";
        const scoped = receivingScoped?.has(write) || !ordinaryHostedBuild && scopedDocuments && (library.documentScopes !== undefined
          || scopedCandidates?.has(library.identity) || replacesRoot || authoredPart);
        if (!scopedDocuments && !receivingScoped?.has(write) && (library.documentScopes !== undefined || scopedCandidates?.has(library.identity))) {
          throw new Error("Scoped document effects require private Locus/Echo preparation.");
        }
        if (!ordinaryHostedBuild && write.kind === "css" && write.cssCommand !== undefined) {
          if (scoped) {
            assertScopedCurrent();
          }
          if (library.mode !== "document" || target.path.length !== 0) throw new Error("CSS commands require a document Library root.");
          const operation = lower_document_css_command(cssCandidates?.get(library.identity)?.after ?? stylesheet(library.identity), write.cssCommand, name => {
            // Selector lookup borrows the draft when present without creating
            // a graph candidate for a stylesheet-only edit.
            const candidate = candidates.get(library.identity);
            const overlay = candidate !== undefined && is_aggregate_document_candidate(candidate)
              ? candidate.overlay : require_document_overlay(library.documentOverlay);
            const subject = resolve_document_quad(candidate?.root ?? library.root, overlay, library.documentQuads, name, undefined);
            return subject === undefined ? undefined : { subject: css_subject("runtime", subject.quid), steps: [] };
          });
          if (operation === undefined) continue;
          write = { ...write, operation };
        }
        if (scoped && library.mode === "document" && write.kind !== "graph" && write.kind !== "css") {
          throw new Error("Missing scoped evidence for non-graph document operation.");
        }
        if ((write.kind === "graph" || write.kind === "css") && scoped) {
          const before = operations.length;
          apply_scoped_write(library, write);
          if (scopedDocuments === "auto") {
            if (library.documentScopes !== undefined || authoredPart) {
              if (operations.length > before) hasIndependentScopedEffect = true;
            } else if (replacesRoot) {
              preparedPeerRootReplacement = true;
            }
          }
          continue;
        }
        if (write.kind === "css" && receivingFlat.has(library.identity)) {
          // Keep the accepted cross-Library position while deferring correspondence
          // translation until the complete graph candidate has been authenticated.
          receivingFlatCssPositions!.set(library.identity, operations.length);
          append({ target, operation: write.operation });
          continue;
        }
        if (write.kind === "css") {
          if (library.mode !== "document" || target.path.length !== 0) {
            throw new Error("CSS operations require a document Library root.");
          }
          const operation = canonical_portable_document_css_op(write.operation);
          const current = cssCandidates?.get(library.identity)?.after ?? stylesheet(library.identity);
          const next = apply_portable_document_css_op(current, operation);
          if (!portable_document_stylesheet_equal(current, next)) {
            recordReceivingCss(library.identity, submittedIndex, current, next);
            (cssCandidates ??= new Map()).set(library.identity, Object.freeze({
              before: cssCandidates?.get(library.identity)?.before ?? current, after: next,
            }));
            append(Object.freeze({ target, operation }));
          }
          continue;
        }
        const candidate = candidate_for(library.identity);
        if (write.kind === "graph") {
          if (!is_aggregate_document_candidate(candidate)) {
            throw new Error("Aggregate graph operations require a document library.");
          }
          const admittedOperation = write.publicStaged === true
            ? admit_public_document_graph_operation(write.operation)
            : write.operation;
          const incoming = admittedOperation.op === "insert-content" ? admittedOperation.content
            : admittedOperation.op === "replace-content" ? admittedOperation.replacement
            : admittedOperation.op === "replace-root" ? admittedOperation.root : undefined;
          if (is_Node(incoming) && has_part_connector(incoming)) {
            throw new Error("Scoped Part construction requires complete scoped evidence and Echo support.");
          }
          const priorRoot = candidate.root;
          const priorOverlay = candidate.overlay;
          const planned = prepare_document_graph_operation(candidate.root, "document", admittedOperation, candidate.overlay);
          if (!canonical_graph_equal(candidate.root, planned.root)
            || changes_equal_document_subjects(candidate.root, planned.operation)
            || !livemap_document_identity_overlay_equal(planned.overlay, candidate.overlay)) {
            if (planned.operation.op !== "replace-root") {
              stage_candidate_identity(
                livemap_document_identity_quids(candidate.overlay),
                livemap_document_identity_quids(planned.overlay),
              );
            }
            candidate.root = planned.root;
            candidate.overlay = planned.overlay;
            candidate.operations.push(planned.operation);
            candidate.identityEffects.push(...planned.identityEffects);
            recordReceivingGraph(library.identity, planned.operation, priorRoot, planned.root);
            append(Object.freeze({
              target: aggregate_target(library.identity, document_operation_path(planned.operation)),
              operation: planned.operation,
            }));
            stage_interaction_paths(library, priorRoot, priorOverlay, planned.overlay, planned.operation);
          }
          continue;
        }
        if (is_aggregate_document_candidate(candidate)) {
          throw new Error("Aggregate projected operations require a data library.");
        }
        if (write.kind === "ensure-quid") {
          if (ordinaryHostedBuild) throw new Error("Expected a received Document identity operation.");
          if (!is_persisted_quid(write.quid)) {
            throw new Error("Aggregate QUID registration requires a persisted QUID.");
          }
          const candidateRoot = candidate.root;
          apply_livemap_projected_identity_overlay(candidateRoot, candidate.overlay);
          const endpoint = resolve_value_node(candidateRoot, target.path);
          if (endpoint === undefined || !is_livemap_projected_identity_target(endpoint)) {
            throw new Error("Aggregate QUID registration target is ineligible.");
          }
          const existing = candidate.overlay.quidAtPath(target.path);
          if (existing === write.quid) continue;
          if (existing !== undefined || candidate.overlay.pathForQuid(write.quid) !== undefined) {
            throw new Error("Aggregate QUID registration collides with an active library claim.");
          }
          const nextOverlay = register_livemap_projected_identity_at_path(candidate.overlay, write.quid, target.path);
          stage_candidate_identity(
            livemap_projected_identity_quids(candidate.overlay),
            livemap_projected_identity_quids(nextOverlay),
          );
          candidate.overlay = nextOverlay;
          append(Object.freeze({
            target,
            operation: Object.freeze({
              domain: "graph" as const,
              op: "ensure-quid" as const,
              target: Object.freeze({ kind: "path" as const, path: target.path, projected: true as const }),
              quid: write.quid,
            }),
          }));
          continue;
        }
        if (write.kind === "replay-data") {
          if (!ordinaryHostedBuild && (nextMaintainedData?.destinations.has(library.identity)
            || nextOccurrences?.destinations.has(library.identity))) {
            assertIndependentDataWrites(library.identity, [write_op_from_projected_effect(write.operation)]);
          }
          const { localWrite, planned } = plan_received_data_operation(candidate.root, write.operation, operationIndex, "data");
          const nextOverlay = reconcile_livemap_projected_identity_overlay(candidate.overlay, planned.effects);
          if (!(localWrite.kind === "replace" && localWrite.path.length === 0)) {
            stage_candidate_identity(
              livemap_projected_identity_quids(candidate.overlay),
              livemap_projected_identity_quids(nextOverlay),
            );
          }

          candidate.overlay = nextOverlay;
          emit_data(planned, () => target);
          continue;
        }
        if (ordinaryHostedBuild) throw new Error("Expected a received Library operation.");
        else {
          const localWrites = aggregate_write_ops(write, candidate.root);
          assertIndependentDataWrites(library.identity, localWrites);
          apply_data_writes(candidate, localWrites);
        }
      } catch (cause) {
        with_livemap_replay_operation_index(receivingProvenance?.get(submittedWrite)?.operationIndex, () => { throw cause; });
      }
    }

    if (preparedPeerRootReplacement && !hasIndependentScopedEffect) {
      throw new Error('unsupported graph operation "replace-root" without an effective scoped operation');
    }
    submittedIndex = undefined;
    let resourceRegions: Map<LiveMapLibraryIdentity, Array<Readonly<{ path: LiveMapDocumentPath; composition: DocumentComposition }>>> | undefined;
    let nextQueries = queries;
    let nextQueryWork: typeof queryWork;
    const recomposedRegions = new Map<MaintainedDocumentRegion, MaintainedDocumentRegion>();
    const observedRegionInputs = hostedReceiverBuild ? undefined : new Map<MaintainedDocumentRegion, RegionInputs>();
    const retiredIteratorInformation = new Set<LiveMapLibraryIdentity>();
    const withheldDocuments = new Set<LiveMapLibraryIdentity>();
    let iteratorProjections: Map<string, IteratorPublication> | undefined;
    if (!ordinaryHostedBuild) {
      for (const [identity, operations] of withdrawalWrites ?? occurrenceWrites ?? []) {
        const candidate = candidate_for(identity);
        if (is_aggregate_document_candidate(candidate)) throw new Error("Occurrence Data destination is not a Data Library.");
        apply_data_writes(candidate, operations);
      }
      const completedDataRoot = (identity: LiveMapLibraryIdentity) => {
        const installed = survivingQueryRoot!(identity);
        return installed === undefined ? undefined : candidates.get(identity)?.root ?? installed;
      };
      // Effective Data effects carry ordered replacement and movement even when
      // the emitted values compare equal. Source/grant changes use the full pass.
      const dataTurn = !hostedReceiverBuild && withdrawal === undefined && retirement === undefined
        && occurrenceWrites === undefined && !queryChanges?.length && receiving === undefined && partEventUpdate === undefined
        && writes.length !== 0 && writes.every(write => write.kind === "set")
        && operations.every(entry => entry.target.domain === "application" && entry.projected !== undefined);
      const changedData = dataTurn ? new Map<LiveMapLibraryIdentity, LiveMapProjectedDataOp[]>() : undefined;
      const recordDataEffects = (from: number) => {
        if (changedData === undefined) return;
        for (let index = from; index < operations.length; index++) {
          const {target, projected} = operations[index]!;
          if (target.domain !== "application" || projected === undefined) continue;
          let effects = changedData.get(target.library);
          if (effects === undefined) changedData.set(target.library, effects = []);
          effects.push(projected);
        }
      };
      recordDataEffects(0);
      const affectedDataPath = (identity: LiveMapLibraryIdentity, path: LivePath) =>
        changedData?.get(identity)?.some(effect => effect.kind !== "set" || effect.prev === undefined
          || typeof effect.prev === "object" || typeof effect.next === "object" || effect.path.length === 0
          || path_is_prefix(path, effect.path) || path_is_prefix(effect.path, path)) === true;
      const evaluate = changedData === undefined || nextMaintainedData !== maintainedData
        || changedData.size !== 0 && maintained_values_use_data(nextMaintainedData, queries, affectedDataPath);
      const queryEvidence: QueryEvaluationEvidence | undefined = dataTurn && nextMaintainedData === undefined
        && queries.size !== 0 ? {before: queryWork, after: new Map(), affected: affectedDataPath} : undefined;
      if (evaluate) nextQueries = evaluate_maintained_values(nextMaintainedData, queries, completedDataRoot, (identity, key, value, _field, before) => {
        const candidate = candidate_for(identity);
        if (is_aggregate_document_candidate(candidate)) throw new Error("Maintained Data destination is not a Data Library.");
        const write = writeMaintainedField(key, value, before);
        const operation = qualifyWithheldCopy === undefined ? write : qualifyWithheldCopy(identity, candidate.root, write);
        if (operation !== undefined) {
          const before = operations.length;
          apply_data_writes(candidate, [operation]);
          recordDataEffects(before);
        }
      }, queryChanges, undefined, withdrawal, queryEvidence);
      nextQueryWork = evaluate ? queryEvidence?.after : queryWork;
      executableQueries?.validateFallbacks(nextQueries);
      const readText = candidate_maintained_reader!(nextQueries, completedDataRoot);
      function preparePresentation<T>(prepare: (read: ReadMaintainedValue) => T, withhold: () => T): T {
        if (withdrawal === undefined) return prepare(readText);
        let affected = false;
        try {
          return prepare(reference => {
            const identity = reference.member === undefined ? query_data_identity(reference.library) : undefined;
            if (reference.member !== undefined) {
              const name = `${reference.library}/${reference.member}`;
              affected ||= withdrawal!.queries.has(name);
              if (!nextQueries.has(name) && (affected || retiredInformationQueries.has(name))) {
                affected = true;
                return undefined;
              }
            } else if (identity !== undefined) {
              affected ||= withdrawal!.data(identity, reference.path);
              if (completedDataRoot(identity) === undefined && affected) return undefined;
            } else if (retiredInformationLibraries.has(reference.library)) {
              affected = true;
              return undefined;
            }
            return readText(reference);
          });
        } catch (cause) {
          if (!affected) throw cause;
          return withhold();
        }
      }
      const eventSystem = systemCandidate?.system;
      const editsEvents = eventSystem?.key === INTERACTION_RESERVED_LIBRARY_KEY
        && operations.some(({ target }) => target.domain === "system" && target.system === eventSystem.identity);
      // Document effects can relocate installed descriptors before this pass.
      // Those relocations do not submit new Event intent.
      const submittedEventWrites = editsEvents
        && writes.some(({ target }) => target.domain === "system" && target.system === eventSystem.identity);
      // Capture before appending derived operations. Disjoint outermost regions
      // can each explain their own result from the same completed inputs.
      const stableInputs = nextRegions.size !== 0 && retirement === undefined && occurrenceWrites === undefined
        && !queryChanges?.length && receiving === undefined && !replayingSystem && partPlans.size === 0
        && writes.length !== 0 && writes.every(write => write.kind === "set") && stable_composition_inputs(operations, nextQueries);
      const dataEffects = hostedReceiverBuild ? undefined : new Map<LiveMapLibraryIdentity, LiveMapProjectedDataOp[]>();
      const canRefreshHostedCaptures = capturePublication && clientComposition === undefined && retirement === undefined
        && occurrenceWrites === undefined && !queryChanges?.length && receiving === undefined && !replayingSystem
        && partPlans.size === 0 && operations.some(entry => entry.target.domain === "application" && entry.projected !== undefined);
      const qualifyTextSource = !canRefreshHostedCaptures ? undefined : (reference: AuthoredReference) => {
        if (reference.path.some(segment => typeof segment === "number")) return false;
        if (reference.member === undefined) return true;
        const projection = transparent_query_source(nextQueries, `${reference.library}/${reference.member}`);
        return projection !== undefined && !projection.path.some(segment => typeof segment === "number");
      };
      const dataOnlyTurn = operations.length !== 0
        && operations.every(entry => entry.target.domain === "application" && entry.projected !== undefined);
      const hasInformationReviews = !hostedReceiverBuild && [...nextRegions.keys()].some(identity => iteratorInformation.has(identity));
      const reviewedDataChanges = preparedIteratorReviews === undefined && !hasInformationReviews ? undefined : new Set<LiveMapLibraryIdentity>();
      // Editable executable results enter through accepted Data effects.
      // They can prove a selected item's displacement after presentation has
      // qualified, without admitting them to hosted or reviewed iterator plans.
      const editableOccurrenceTurn = occurrenceWrites !== undefined && managementOwner === undefined
        && iteratorReviews === undefined && dataOnlyTurn;
      const collectsDataEffects = dataEffects !== undefined && clientComposition === undefined && retirement === undefined
        && (occurrenceWrites === undefined || editableOccurrenceTurn) && !queryChanges?.length && receiving === undefined && !replayingSystem
        && partPlans.size === 0 && operations.length !== 0 && (iteratorReviews !== undefined || hasInformationReviews || dataOnlyTurn);
      if (collectsDataEffects || reviewedDataChanges !== undefined) {
        for (const entry of operations) {
          if (entry.target.domain !== "application" || entry.projected === undefined) continue;
          const identity = entry.target.library;
          reviewedDataChanges?.add(identity);
          if (collectsDataEffects) {
            const effects = dataEffects.get(identity) ?? [];
            if (!dataEffects.has(identity)) dataEffects.set(identity, effects);
            effects.push(entry.projected);
          }
        }
      }
      const canPlanRegion = !hostedReceiverBuild && collectsDataEffects && dataOnlyTurn;
      const sourceOrdinals = hostedReceiverBuild ? undefined : new Map<LiveMapLibraryIdentity, number>();
      const identifyRegionSource = hostedReceiverBuild ? undefined : (reference: AuthoredReference, former: boolean) => {
        const results = former ? queries : nextQueries;
        const rootForData = former ? survivingQueryRoot! : completedDataRoot;
        const projection = reference.member === undefined ? undefined : indexed_query_source(results,
          `${reference.library}/${reference.member}`, operand => {
            const root = operand.kind === "data" ? rootForData(operand.library) : results.get(operand.name)?.root;
            return root === undefined ? undefined : project_live_path(root, operand.path);
          });
        const library = reference.member === undefined ? query_data_identity(reference.library) : projection?.library;
        if (library === undefined) return;
        const origin = projection === undefined ? reference.path : [...projection.path, ...reference.path];
        let path: LivePath = origin;
        const root = rootForData(library);
        const original = root === undefined ? undefined : resolve_value_node(root, path);
        if (original === undefined) return;
        const container = is_livemap_projected_identity_target(original);
        if (former) for (const effect of dataEffects!.get(library) ?? []) {
          const moved = transform_livemap_projected_identity_path(path, effect);
          // Scalar placement follows its continuing parent when its own
          // ordinal stays put. A move within that collection gives no identity.
          if (moved === undefined || !container && moved.at(-1) !== path.at(-1)) return null;
          path = moved;
        }
        let ordinal = sourceOrdinals!.get(library);
        if (ordinal === undefined) sourceOrdinals!.set(library, ordinal = sourceOrdinals!.size);
        return JSON.stringify([ordinal, container, ...path]);
      };
      const regionParts = !hostedReceiverBuild && (canRefreshHostedCaptures || canPlanRegion)
        ? new Map<string, ReturnType<NonNullable<typeof readPartCandidate>>>() : undefined;
      const readRegionPart = regionParts === undefined ? readPartCandidate! : (collection: string, member: string) => {
        const key = JSON.stringify([collection, member]);
        let part = regionParts.get(key);
        if (part === undefined) {
          part = readPartCandidate!(collection, member);
          regionParts.set(key, part);
        }
        return part;
      };
      for (const [identity, regions] of nextRegions) {
        const library = require_library(identity);
        const preparedCss = cssCandidates?.get(identity);
        const verifyResources = editsEvents || preparedCss !== undefined;
        const canRefreshRegionCaptures = canRefreshHostedCaptures && !submittedEventWrites
          && (preparedCss === undefined || portable_document_stylesheet_equal(preparedCss.before, preparedCss.after));
        for (const region of regions) {
          const current = candidates.get(identity);
          const proof = changedData !== undefined && !verifyResources && current === undefined && !newRegionOwners.has(region.owner)
            && !iteratorReviews?.has(identity) && !iteratorInformation.has(identity) ? regionInputProofs?.get(region) : undefined;
          if (proof !== undefined && readText.charge !== undefined && proof.sources.every(source => {
            const installed = libraryRegistry.namedBinding(source.name)?.identity;
            return installed === source.identity && (installed === undefined
              || libraryRegistry.get(installed)?.root.$_content === source.content?.deref()
                && !source.paths.some(path => affectedDataPath(installed, path)));
          })) {
            readText.charge(proof.inputs.work);
            if (proof.sources.some(({identity}) => identity !== undefined && candidates.has(identity))) observedRegionInputs?.set(region, proof.inputs);
            continue;
          }
          const overlay = current !== undefined && is_aggregate_document_candidate(current)
            ? current.overlay : require_document_overlay(library.documentOverlay);
          const eventText = (nextText.get(identity) ?? []).filter(recipe => recipe.region?.owner === region.owner);
          const canPlanIterator = regions.length === 1
            && !(nextText.get(identity) ?? []).some(recipe => recipe.region?.owner !== region.owner);
          const reviewed = iteratorReviews?.get(identity);
          const informationReview = iteratorInformation.get(identity);
          const reviewedInformation = informationReview?.owner === region.owner;
          const canTrace = !hostedReceiverBuild && library.documentScopes !== undefined
            && (reviewed !== undefined || !editableOccurrenceTurn && !verifyResources && canPlanIterator && (dataEffects?.size ?? 0) !== 0);
          const canPlanStructure = canPlanRegion && current === undefined && !verifyResources
            && canPlanIterator && reviewed === undefined && !reviewedInformation && library.documentScopes !== undefined;
          const candidateSites: CompositionSite[] | undefined = !hostedReceiverBuild && (canRefreshRegionCaptures || canPlanStructure)
            && reviewed === undefined && !reviewedInformation && library.documentScopes !== undefined && !newRegionOwners.has(region.owner) ? [] : undefined;
          const documentInputs = canRefreshRegionCaptures && candidateSites !== undefined ? new WeakMap() : undefined;
          let iteration: { execution: IteratorExecution; actual: HsonNode; expected: HsonNode } | undefined;
          const prepared = preparePresentation(read => {
            const render = (parts: Parameters<typeof prepare_maintained_region>[3], values: ReadMaintainedValue) => prepare_maintained_region(region,
              current?.root ?? library.root, overlay, parts, values,
              stableInputs && !verifyResources, canTrace ? (execution, actual, expected) => { iteration = { execution, actual, expected }; } : undefined,
              candidateSites === undefined ? undefined : { site: site => candidateSites.push(site), documentInputs, qualifyTextSource }, eventText);
            if (observedRegionInputs === undefined || !dataTurn || eventText.length !== 0) return render(readRegionPart, read);
            const { value, inputs } = observe_region_inputs(readRegionPart, read, render);
            if (inputs !== undefined && value.composition.interactions.length === 0 && !value.composition.executions?.length
              && value.composition.textRecipes.every(recipe => recipe.region === undefined)) observedRegionInputs.set(region, inputs);
            return value;
          },
          () => undefined);
          if (prepared === undefined) {
            const path = overlay.pathForQuid(region.owner)!;
            const operation: LiveMapGraphOp = { domain: "graph", op: "remove-content",
              target: { kind: "path", path: validate_document_path(path.slice(0, -1)) }, index: path.at(-1)! };
            withheldDocuments.add(identity);
            apply_scoped_write(library, { target: aggregate_target(identity, document_operation_path(operation)), kind: "graph", operation }, region);
            continue;
          }
          if (reviewed !== undefined && (iteration === undefined || reviewed.owner !== region.owner)) {
            throw new Error("Reviewed iterator lost its authored registration owner.");
          }
          const name = libraryRegistry.binding(identity)!.name;
          const eventRoot = () => systemCandidate?.root ?? interaction_state().root;
          const relocate = (path: LiveMapDocumentPath) => validate_document_path([...prepared.path, ...path.slice(1)]);
          function completedEventText(root: HsonNode, candidateOverlay: LiveMapDocumentIdentityOverlay) {
            const recipes = prepared!.composition.textRecipes.filter(recipe => recipe.region !== undefined)
              .map(recipe => relocate_maintained_text(recipe, relocate));
            return attach_maintained_document_text(recipes, root, candidateOverlay, readText, region.owner);
          }
          // Recomposition can use a new rendering function for the same authored
          // relationship. Carry its sample only through the exact surviving receiver.
          function installEventText(recipes: readonly MaintainedDocumentText[]) {
            if (eventText.length === 0 && recipes.length === 0) return;
            const previous = new Map<string, Map<string, EventSite>>();
            for (const recipe of eventText) for (const { site, receiver } of recipe.eventSources ?? []) {
              let at = previous.get(receiver);
              if (at === undefined) previous.set(receiver, at = new Map());
              at.set(event_site_attachment(site), site);
            }
            for (const recipe of recipes) for (const { site, receiver } of recipe.eventSources ?? []) {
              const former = previous.get(receiver)?.get(event_site_attachment(site));
              if (former === undefined) continue;
              const packet = readPartEventPacket(former);
              if (packet !== undefined) transferredPartEventPackets.set(site, packet);
            }
            const updated = new Map(nextText);
            const text = [...(nextText.get(identity) ?? []).filter(recipe => recipe.region?.owner !== region.owner), ...recipes];
            if (text.length) updated.set(identity, text);
            else updated.delete(identity);
            nextText = updated;
          }
          let predecessor: { composition: DocumentComposition; sites: CompositionSite[] } | undefined;
          let attemptedPredecessor = false;
          const qualifyPredecessor = () => {
            if (attemptedPredecessor) return predecessor;
            attemptedPredecessor = true;
            const sites: CompositionSite[] = [];
            const composition = region.recipe.render(readRegionPart, candidate_maintained_reader!(queries), undefined, undefined,
              { site: site => sites.push(site), documentInputs, qualifyTextSource });
            const companions = region_companions(composition);
            const installedPath = require_document_overlay(library.documentOverlay).pathForQuid(region.owner);
            const installed = installedPath === undefined ? undefined : resolve_document_path(library.root, "document", installedPath);
            const rendered = composition.root.$_content[0];
            if (companions.sites === region.companions.sites && companions.captures === region.companions.captures
              && installedPath !== undefined && is_Node(installed) && is_Node(rendered)
              && canonical_graph_equal(region_text_baseline(installed, installedPath,
                (documentText.get(identity) ?? []).filter(recipe => recipe.region?.owner === region.owner)), rendered)) {
              return predecessor = { composition, sites };
            }
          };
          let regionOperations = prepared.operations;
          if (!hostedReceiverBuild && canRefreshRegionCaptures && candidateSites !== undefined
            && (prepared.equalPresentation && prepared.composition.interactions.length !== 0
              || prepared.hostedTextOperations !== undefined)) {
            // An unresolved typed route can supply a new item at the same
            // authored slot. Exact text replay cannot settle its role.
            const textOperations = prepared.hostedTextOperations;
            const qualifiedText = textOperations !== undefined && !candidateSites.some(site =>
              site.unqualifiedStructuredInput && textOperations.some(operation => operation.op === "replace-content"
                && site.path.length + prepared.path.length - 1 <= operation.target.path.length
                && site.path.every((segment, i) => i === 0 || operation.target.path[prepared.path.length + i - 1] === segment)));
            const fixedLayout = iteration !== undefined && !region.omittedSelection && !prepared.composition.omittedSelection
              && !has_document_operands(candidateSites);
            const oldSites = fixedLayout ? undefined : qualifyPredecessor()?.sites;
            const sameLayout = fixedLayout || oldSites !== undefined && oldSites.length === candidateSites.length
              && oldSites.every((site, index) => {
                const candidate = candidateSites[index]!;
                return site.authored === candidate.authored && site.ordinal === candidate.ordinal
                  && site.structural === candidate.structural && site.unqualifiedStructuredInput === candidate.unqualifiedStructuredInput
                  && site.path.length === candidate.path.length && site.path.every((segment, i) => segment === candidate.path[i]);
              });
            if (oldSites !== undefined && !sameLayout && regionOperations.length === 0) {
              // Authored substitution has the same graph consequence whether
              // or not any replaced registration captured an equal value.
              const replacement = prepared.composition.root.$_content[0];
              if (!is_Node(replacement)) throw new Error("Maintained region lost its completed root.");
              regionOperations = [replace_maintained_region(prepared.path, replacement)];
            }
            const descriptors = interaction_descriptors_from_root(project_live_path(eventRoot(), [])!);
            const eventPosition = iterator_event_position(descriptors, name, prepared.path);
            if (eventPosition !== undefined && sameLayout
              && (prepared.capturesOnly || qualifiedText)) {
              // The qualified text edits and capture refresh are independent.
              // Keep the binding IDs at these authored sites. The native
              // fingerprint renews only a changed admitted invocation.
              for (const operation of textOperations ?? []) {
                apply_scoped_write(library, { kind: "graph",
                  target: aggregate_target(identity, document_operation_path(operation)), operation }, region);
              }
              const currentEvents = project_live_path(eventRoot(), ["descriptors"])!;
              const nextEvents = complete_iterator_events(currentEvents, name, prepared.path, eventPosition,
                prepared.composition.interactions, true);
              const result = scopedCandidates?.get(identity);
              const material = borrow_document_scoped_library(result ?? {
                owner: identity, root: library.root, overlay, issued: stagedIssuedLedger,
                scopes: library.documentScopes!, stylesheet: stylesheet(identity), assertCurrent: assertScopedCurrent,
              });
              installEventText(completedEventText(result?.root ?? library.root, result?.overlay ?? overlay));
              verify_restored_region(prepared.path, prepared.composition, {
                document: material, descriptors: descriptor_array(nextEvents), name,
              });
              if (nextEvents !== currentEvents) stage_interaction_descriptors(nextEvents);
              const refreshed = refresh_maintained_document_region(region, prepared.composition);
              nextRegions = new Map(nextRegions).set(identity,
                nextRegions.get(identity)!.map(item => item === region ? refreshed : item));
              recomposedRegions.set(refreshed, region);
              continue;
            }
          }
          if (!hostedReceiverBuild && iteration !== undefined) {
            const reviewedSlots = reviewed === undefined ? undefined
              : qualify_iterator_registration_review(reviewed.review, iteration.execution, prepared.composition, reviewed.width);
            const source = query_data_identity(iteration.execution.site.library);
            const effects = source === undefined ? undefined : dataEffects?.get(source);
            const before = source === undefined ? undefined : survivingQueryRoot!(source);
            const after = source === undefined ? undefined : completedDataRoot(source);
            const descriptors = descriptor_array(project_live_path(eventRoot(), ["descriptors"])!);
            const eventPosition = iterator_event_position(descriptors, name, prepared.path);
            const hasEvents = prepared.composition.interactions.length !== 0 || eventPosition !== descriptors.length;
            const styleSubjects = document_css_subject_identities(encode_portable_document_stylesheet(stylesheet(identity)), "outbound")
              .filter(quid => {
                const path = overlay.pathForQuid(quid);
                return path !== undefined && document_path_is_prefix(prepared.path, path);
              });
            const styles = prepared.composition.styles;
            const hasStyles = styles.length !== 0 || styleSubjects.length !== 0;
            // The alternate uses the stock Document transition. Fixed owner CSS
            // has the same portable representation, but Event identity and order
            // still come from the authority's sole installed interaction root.
            const editable = managementOwner === undefined && clientComposition === undefined;
            const fixedOwnerStyle = styles.length === 1 && styles[0]!.subjects.every(({ path }) => path.length === 1 && path[0] === 0)
              && styleSubjects.every(quid => quid === region.owner);
            if (canPlanIterator && before !== undefined && after !== undefined && effects !== undefined
              && (reviewed !== undefined || dataOnlyTurn || reviewedInformation && current === undefined && !verifyResources)
              && (!reviewedInformation || source === informationReview.source && current === undefined && !verifyResources)
              && (!hasEvents || (editable || reviewed !== undefined || reviewedInformation) && eventPosition !== undefined)
              && (!hasStyles || reviewed === undefined && fixedOwnerStyle)) {
              const slotContinuity = reviewed !== undefined && reviewed.review.role !== "item";
              const plan = plan_complete_iterator(iteration.execution, before, after, effects, iteration.actual, iteration.expected,
                prepared.path, region.owner, overlay, library.documentScopes!, prepared.composition, reviewed?.review.role);
              if (plan !== undefined) {
                const base: PreparedDocumentScopedLibrary = {
                  owner: identity, root: library.root, overlay, issued: stagedIssuedLedger, scopes: library.documentScopes!,
                  stylesheet: stylesheet(identity), assertCurrent: assertScopedCurrent, initialStyles: [], identityEffects: [],
                  steps: [], effects: undefined, changed: false,
                };
                for (const step of plan.steps) {
                  apply_scoped_write(library, { kind: "graph",
                    target: aggregate_target(identity, document_operation_path(step.operation)), operation: step.operation },
                    region, step.incoming);
                }
                const reassociation = plan.changesOccupants && reviewedSlots !== undefined
                  ? { descriptors, slots: reviewedSlots } : undefined;
                let eventsChanged = false;
                if (hasEvents) {
                  const current = project_live_path(eventRoot(), ["descriptors"])!;
                  const next = complete_iterator_events(current, name, prepared.path, eventPosition!,
                    prepared.composition.interactions, slotContinuity, slotContinuity && reassociation === undefined, reassociation);
                  if (next !== current) {
                    stage_interaction_descriptors(next);
                    eventsChanged = true;
                  }
                }
                const result = scopedCandidates?.get(identity) ?? base;
                const material = borrow_document_scoped_library(result);
                const output = resolve_document_path(result.root, "document", prepared.path);
                const text = completedEventText(result.root, result.overlay);
                if (!is_Node(output) || !canonical_graph_equal(region_text_baseline(output, prepared.path, text), iteration.expected)) {
                  throw new Error("Complete iterator disagrees with the completed Document.");
                }
                plan.verify(result.overlay, result.scopes);
                installEventText(text);
                verify_restored_region(prepared.path, prepared.composition, { document: material,
                  descriptors: hasEvents ? interaction_descriptors_from_root(project_live_path(eventRoot(), [])!) : descriptors, name });

                if (capturePublication && plan.steps.length !== 0 && reviewed?.review.role !== "slot") {
                  // Compute the ordinary page-only view from the same completed render.
                  // It uses the installed predecessor and owns no staged identities.
                  // Withheld item correspondence cannot affect the graph consequence,
                  // including on mixed turns that happen to keep their current occupants.
                  const viewOperations: readonly LiveMapGraphOp[] = reviewed === undefined && !reviewedInformation ? regionOperations
                    : canonical_graph_equal(iteration.actual, iteration.expected) ? []
                    : [{ domain: "graph", op: "replace-content", index: prepared.path.at(-1)!, replacement: iteration.expected,
                      target: { kind: "path", path: validate_document_path(prepared.path.slice(0, -1)) } }];
                  const stock = viewOperations.length === 0 ? base
                    : prepare_document_scoped_library_styles(prepare_document_scoped_operations(base, base.scopes,
                      viewOperations, { identityOwner: mapIdentityEpoch.owner, assertCurrent: assertScopedCurrent,
                        readPart: readPartCandidate!, readMaintained: readText }, prepared.composition),
                    base.stylesheet, base, true);
                  const projected = borrow_document_scoped_library(stock);
                  const left = hasStyles ? normalize_document_scoped_library_subjects(material) : material;
                  const right = hasStyles ? normalize_document_scoped_library_subjects(projected) : projected;
                  if (!canonical_graph_equal(result.root, stock.root)
                    || JSON.stringify(left.scopes) !== JSON.stringify(right.scopes)
                    || JSON.stringify(left.css) !== JSON.stringify(right.css)) {
                    throw new Error("Complete iterator publication disagrees with the page-only view.");
                  }
                  if (stock.steps.length > 1) throw new Error("Complete iterator requires a single page-only replacement.");
                  const step = stock.steps[0], effect = stock.effects?.[0];
                  const alternative = step === undefined || effect === undefined ? undefined : {
                    operation: step.operation, effect, before: base.root, after: stock.root,
                  };
                  (iteratorProjections ??= new Map()).set(name, { source: iteration.execution.site.library, alternative,
                    ...(reviewedInformation ? {eventRows: plan.continuing} : {}) });
                }
                // The admitted recipe remains the structural owner. Refresh its
                // existing companion comparison from the same completed render.
                if (plan.steps.length !== 0 || eventsChanged) {
                  const refreshed = refresh_maintained_document_region(region, prepared.composition);
                  nextRegions = new Map(nextRegions).set(identity, [refreshed]);
                  recomposedRegions.set(refreshed, region);
                }
                continue;
              }
            }
          }
          if (reviewedInformation && reviewedDataChanges?.has(informationReview.source)) {
            // Completed presentation can match after an unqualified source change.
            // Retire the review in the same acceptance boundary as that change.
            retiredIteratorInformation.add(identity);
          }
          if (reviewed !== undefined) {
            const before = survivingQueryRoot!(reviewed.source), after = completedDataRoot(reviewed.source);
            // Equal completed presentation does not prove that the source registrations continued.
            if (regionOperations.length !== 0 || reviewedDataChanges?.has(reviewed.source)
              || before === undefined || after === undefined || before !== after && !canonical_graph_equal(before, after)) {
              throw new Error("Reviewed iterator transition lacks qualified source and row correspondence.");
            }
          }
          if (!hostedReceiverBuild && canPlanStructure && candidateSites !== undefined && prepared.retained === undefined
            && (regionOperations.length !== 0 || !capturePublication)) {
            const base: PreparedDocumentScopedLibrary = {
              owner: identity, root: library.root, overlay, issued: stagedIssuedLedger, scopes: library.documentScopes!,
              stylesheet: stylesheet(identity), assertCurrent: assertScopedCurrent, initialStyles: [], identityEffects: [],
              steps: [], effects: undefined, changed: false,
            };
            const old = qualifyPredecessor();
            const descriptors = interaction_descriptors_from_root(project_live_path(eventRoot(), [])!);
            const eventPosition = iterator_event_position(descriptors, name, prepared.path);
            const plan = old === undefined || eventPosition === undefined ? undefined : plan_maintained_region(old,
              { composition: prepared.composition, sites: candidateSites }, prepared.path, base,
              capturePublication ? undefined : identifyRegionSource);
            if (plan === "replace-owner" && regionOperations.length === 0) {
              const replacement = prepared.composition.root.$_content[0];
              if (!is_Node(replacement)) throw new Error("Maintained region lost its completed root.");
              regionOperations = [replace_maintained_region(prepared.path, replacement)];
            } else if (plan !== undefined && plan !== "replace-owner") {
              for (const step of plan.steps) {
                apply_scoped_write(library, { kind: "graph",
                  target: aggregate_target(identity, document_operation_path(step.operation)), operation: step.operation },
                  region, step.incoming);
              }
              if (plan.restoreStyles !== undefined) {
                const result = scopedCandidates?.get(identity) ?? base;
                apply_scoped_write(library, { kind: "css", target: aggregate_target(identity, []),
                  operation: { domain: "css", kind: "replace", stylesheet: plan.restoreStyles(result) } });
              }
              const current = project_live_path(eventRoot(), ["descriptors"])!;
              const next = complete_iterator_events(current, name, prepared.path, eventPosition!,
                prepared.composition.interactions, capturePublication, false);
              if (next !== current) stage_interaction_descriptors(next);
              const result = scopedCandidates?.get(identity) ?? base;
              const output = resolve_document_path(result.root, "document", prepared.path);
              const expected = prepared.composition.root.$_content[0];
              const text = completedEventText(result.root, result.overlay);
              if (!is_Node(output) || !is_Node(expected) || !canonical_graph_equal(region_text_baseline(output, prepared.path, text), expected)) {
                throw new Error("Maintained region plan disagrees with the completed Document.");
              }
              plan.verify(result.overlay, result.scopes);
              installEventText(text);
              verify_restored_region(prepared.path, prepared.composition, { document: borrow_document_scoped_library(result),
                descriptors: descriptor_array(next), name });
              const refreshed = refresh_maintained_document_region(region, prepared.composition);
              nextRegions = new Map(nextRegions).set(identity, [refreshed]);
              recomposedRegions.set(refreshed, region);
              continue;
            }
          }
          if (regionOperations.length !== 0) {
            if (newRegionOwners.has(region.owner)) throw new Error("New Part region must already match the completed candidate.");
            // One completed proof per region. Each scoped step consumes the
            // previous private successor, including its publication digest.
            for (const operation of regionOperations) {
              apply_scoped_write(library, { kind: "graph",
                target: aggregate_target(identity, document_operation_path(operation)), operation },
              prepared.retained, prepared.retained === undefined ? prepared.composition : undefined);
            }
            if (prepared.retained === undefined) {
              const successorOverlay = scopedCandidates!.get(identity)!.overlay;
              const successor = nextRegions.get(identity)?.find(item =>
                document_path_equal(successorOverlay.pathForQuid(item.owner)!, prepared.path));
              // The original recipe itself produced this successor.
              if (successor !== undefined) recomposedRegions.set(successor, region);
            }
          } else if (region.omittedSelection !== prepared.composition.omittedSelection) {
            // An omitted invocation and an invocation with an omitted root
            // can have identical output. Refresh only the private evidence.
            const refreshed = Object.freeze({ ...region, omittedSelection: prepared.composition.omittedSelection });
            nextRegions = new Map(nextRegions).set(identity,
              nextRegions.get(identity)!.map(item => item === region ? refreshed : item));
            recomposedRegions.set(refreshed, region);
          }
          if ((regionOperations.length === 0 || prepared.retained !== undefined) && (operations.length !== 0 || queryChanges?.length)) {
            const result = scopedCandidates?.get(identity);
            installEventText(completedEventText(result?.root ?? current?.root ?? library.root, result?.overlay ?? overlay));
          }
          if (verifyResources) {
            resourceRegions ??= new Map();
            let expected = resourceRegions.get(identity);
            if (expected === undefined) resourceRegions.set(identity, expected = []);
            expected.push({ path: prepared.path, composition: prepared.composition });
          }
        }
      }
      for (const [identity, recipes] of nextText) {
        const library = require_library(identity);
        for (const recipe of recipes) {
          const current = candidates.get(identity)?.root ?? library.root;
          const occurrence = part_event_reader(recipe, scopedCandidates?.get(identity)?.overlay ?? library.documentOverlay,
            readPartEventPacket, systemCandidate?.root ?? systemState?.root);
          const operation = preparePresentation(read => prepare_maintained_text_operation(recipe, current, read, undefined, occurrence), () => {
            withheldDocuments.add(identity);
            return prepare_maintained_text_operation(recipe, current, readText, {value: recipe.attribute === undefined ? "" : undefined});
          });
          if (operation !== undefined) {
            if (newTextOwners.has(recipe.owner) && recipe.region === undefined) {
              throw new Error("New maintained text must already match the completed candidate.");
            }
            apply_scoped_write(library, { target: aggregate_target(identity, document_operation_path(operation)), kind: "graph", operation }, recipe);
          }
        }
      }

    }

    const retiredOccurrences = !retiredIdentities || maintainedOccurrences === undefined ? []
      : [...maintainedOccurrences.sources.keys()].filter(id => !nextOccurrences?.sources.has(id));
    if ((retiredLibraries?.some(binding => binding.mode === "document") || retiredOccurrences.length > 0)
      && systemState?.key === INTERACTION_RESERVED_LIBRARY_KEY) {
      const retiredNames = new Set(retiredLibraries?.filter(binding => binding.mode === "document").map(binding => binding.name));
      const descriptors = validate_interaction_state_internal(systemCandidate?.root ?? systemState.root);
      const retained = descriptors.filter(descriptor => {
        const name = ordered_projected_value_at(descriptor, ["subject", "library"]);
        const id = ordered_projected_value_at(descriptor, ["id"]);
        return typeof name === "string" && !retiredNames.has(name)
          && (typeof id !== "string" || !retiredOccurrences.includes(id));
      });
      if (retained.length !== descriptors.length) {
        // Removal of the descriptors is implicit in local topology, just like the removed stylesheet.
        plan_write_ops(system_candidate().root, [{ kind: "replace", path: ["descriptors"], value: ordered_projected_array(retained) }], "system");
      }
    }

    // Authenticate every completed flat candidate before any receiving identity demand.
    for (const [identity, effect] of receivingFlat) {
      with_livemap_replay_operation_index(receivingProvenance?.get(effect)?.operationIndex, () => {
        const candidate = candidate_for(identity);
        if (!is_aggregate_document_candidate(candidate)) throw new Error("Flat effect requires a document.");
        const final = canonical_flat_correspondence(candidate.root, effect.css, effect.subjects);
        if (JSON.stringify(final) !== JSON.stringify({ css: effect.css, subjects: effect.subjects })
          || flat_document_fingerprint(candidate.root, final) !== effect.after) throw new Error("Invalid final flat correspondence.");
        const authored = [...(retain_document_quad_bindings(candidate.library.documentQuads, candidate.overlay)?.byName ?? [])]
          .map(([name, quid]) => ({ name, path: candidate.overlay.pathForQuid(quid)! })).sort((a,b) => a.name < b.name ? -1 : 1);
        if (JSON.stringify(authored) !== JSON.stringify(effect.subjects.filter(s => document_quad_disposition(s) === "authored"))) throw new Error("Flat replay cannot introduce or reassign authored QUADs.");
        if (candidate.library.hsonSchema !== undefined) must_hson_schema_root(candidate.library.hsonSchema, candidate.root);
      });
    }
    for (const [identity, effect] of receivingFlat) {
      with_livemap_replay_operation_index(receivingProvenance?.get(effect)?.operationIndex, () => {
        const candidate = candidate_for(identity);
        if (!is_aggregate_document_candidate(candidate)) throw new Error("Flat effect requires a document.");
        const foreign = new Set(effect.subjects.filter(s => document_quad_disposition(s) === "disposable").map(s => s.name.slice(1)));
        const associations = effect.subjects.map(subject => {
          let quid = candidate.overlay.quidAtPath(subject.path);
          if (quid === undefined) {
            quid = allocate_livemap_quid(mapIdentityEpoch.owner,
              value => stagedIssuedLedger.has(value) || foreign.has(value) || livemap_document_identity_quid_unavailable(identity, value),
              value => ({ claimed: true, value }));
            if (quid === undefined) throw new Error("No available receiving flat subject identity.");
            const registered = register_livemap_document_identity_at_path(candidate.overlay, quid, subject.path);
            candidate.overlay = registered.overlay;
            candidate.identityEffects.push(...registered.effects);
            candidate.operations.push({ domain: "graph", op: "ensure-quid", target: { kind: "path", path: subject.path }, quid });
            stagedIssuedLedger = merge_issued_ledgers(stagedIssuedLedger, make_livemap_issued_quid_ledger([quid]));
            constructionClaims.push({ library: identity, quid });
          } else if (!stagedIssuedLedger.has(quid)) throw new Error("Flat correspondence requires active receiving issuance.");
          return { ...subject, quid, disposition: document_quad_disposition(subject) };
        });
        const translated = translate_document_css_identities(effect.css, "inbound", { associations, assertCurrent: assertPreparationCurrent }, true);
        const after = decode_portable_document_stylesheet(translated);
        (cssCandidates ??= new Map()).set(identity, { before: stylesheet(identity), after });
        const position = receivingFlatCssPositions!.get(identity);
        if (position === undefined) throw new Error("Flat correspondence requires its accepted CSS operation.");
        recordReceivingCss(identity, operations[position]?.submittedIndex, stylesheet(identity), after);
        operations[position] = { ...operations[position]!, operation: { domain: "css", kind: "replace", stylesheet: translated } };
      });
    }

    // Final validation still observes only the complete proposed candidate.
    // Attribution reads the authenticated writes and their existing P2 mapping;
    // it never validates or accepts intermediate operation states.
    const candidate_source = (target: LiveMapAggregateWrite["target"], dependency: LivePath): number | undefined => {
      if (receivingProvenance === undefined) return undefined;
      const sources = new Set<number>();
      let uncertain = false;
      for (const write of writes) {
        const sameCandidate = target.domain === "system"
          ? write.target.domain === "system" && write.target.system === target.system
          : write.target.domain !== "system" && write.target.library === target.library;
        if (!sameCandidate) continue;
        if (write.kind !== "replay-data") return undefined;
        const provenance = receivingProvenance.get(write);
        if (provenance === undefined) return undefined;
        // Echo's complete-descriptor replacement carries inherited fields.
        // Attribute from its submitted contribution, never that synthetic value.
        const operation = provenance.projected;
        if (operation === undefined) return undefined;
        const source = provenance.operationIndex;
        // Overlap is with a governing contract's dependency, not an arbitrary
        // prefix of the diagnostic path (unions and refinements may read siblings).
        if (!path_is_prefix(operation.path, dependency) && !path_is_prefix(dependency, operation.path)) continue;
        if (path_is_prefix(operation.path, dependency) && operation.path.length < dependency.length) {
          const coordinate = dependency[operation.path.length];
          // Only authenticated ranges/keys prove a structural edit cannot
          // affect this descendant. Leaf equality proves no continuity.
          if (operation.kind === "move" && typeof coordinate === "number"
            && (coordinate < Math.min(operation.from, operation.to) || coordinate > Math.max(operation.from, operation.to))) continue;
          if (operation.kind === "splice" && typeof coordinate === "number"
            && (coordinate < operation.start || operation.removed.length === operation.inserted.length
              && coordinate >= operation.start + operation.removed.length)) continue;
          if (operation.kind === "rename" && coordinate !== operation.from && coordinate !== operation.to) continue;
        }
        // Authorship comes only from a submitted scalar assignment at or
        // inside the dependency. Containers of every shape remain opaque.
        if ((operation.kind === "set" || operation.kind === "replace")
          && !Array.isArray(operation.next) && !is_ordered_projected_object(operation.next)
          && path_is_prefix(dependency, operation.path)) {
          if (operation.path.length === dependency.length) {
            sources.clear();
            uncertain = false;
          }
          sources.add(source);
        } else uncertain = true;
      }
      return !uncertain && sources.size === 1 ? sources.values().next().value : undefined;
    };
    const validate_final_schema = (schema: QualifiedHsonSchema, root: HsonNode, target: LiveMapAggregateWrite["target"]): void => {
      try { must_hson_schema_root(schema, root); }
      catch (cause) {
        let source: number | undefined;
        if (cause instanceof HsonSchemaError && cause.issues.length !== 0) {
          const sources = cause.issues.flatMap(issue => [issue.path, ...(issue.relatedPath === undefined ? [] : [issue.relatedPath])])
            .map(path => candidate_source(target, schema_validation_dependency(schema, path)));
          if (sources.every(index => index !== undefined && index === sources[0])) source = sources[0];
        }
        with_livemap_replay_operation_index(source, () => { throw cause; });
      }
    };
    for (const candidate of candidates.values()) {
      aggregateSchemaValidations += 1;
      if (is_aggregate_document_candidate(candidate)) {
        if (!receivingFlat.has(candidate.library.identity) && !withheldDocuments.has(candidate.library.identity)
          && candidate.library.hsonSchema !== undefined) {
          must_hson_schema_root(candidate.library.hsonSchema, candidate.root);
        }
      } else {
        if (candidate.library.validation === PART_COLLECTION_VALIDATION) {
          assert_part_members_preserved(part_library_name(candidate.library),
            must_projected_root_value(candidate.baseRoot), must_projected_root_value(candidate.root), "transition");
        }
        const root = candidate.root;
        qualify_livemap_data(root, "LiveMap Data candidate");
        const identity = candidate.library.identity;
        const withheld = nextWithheld?.get(identity);
        const schema = candidate.library.hsonSchema ?? broad_data_schema_facts();
        try { validate_final_schema(schema, root, aggregate_target(identity, [])); }
        catch (cause) {
          if (!schemaFailureIsWithheld(cause, schema, withheld, withdrawingInformation)) throw cause;
        }
        const nextMode = classify_data_root_mode(root);
        if (nextMode !== candidate.library.mode) {
          throw new Error(`LiveMap data root mode is fixed at construction: expected ${candidate.library.mode}; observed ${nextMode}.`);
        }
        apply_livemap_projected_identity_overlay(root, candidate.overlay);
      }
    }
    if (systemCandidate !== undefined) {
      if (systemCandidate.system.key === INTERACTION_RESERVED_LIBRARY_KEY) {
        const descriptors = project_live_path(systemCandidate.root, ["descriptors"]);
        const target = aggregate_system_target(systemCandidate.system.identity, []);
        with_livemap_replay_operation_index(candidate_source(target, ["descriptors"]),
          () => validate_interaction_descriptor_ids(descriptors));
        // IDs are checked globally first, just as in validate_interaction_subjects.
        // Each subject contract then reads only its final descriptor's subject.
        if (Array.isArray(descriptors)) for (const [index, descriptor] of descriptors.entries()) {
          let dependency: LivePath = ["descriptors", index, "subject"];
          try {
            validate_interaction_subjects(ordered_projected_array([descriptor]), name => {
              const valid = lookupBinding(name)?.mode === "document";
              if (!valid) dependency = [...dependency, "library"];
              return valid;
            });
          } catch (cause) {
            if (cause instanceof LiveMapDocumentPathError) {
              dependency = ["descriptors", index, "subject", "path",
                ...(cause.segmentIndex === undefined ? [] : [cause.segmentIndex])];
            }
            with_livemap_replay_operation_index(candidate_source(target, dependency), () => { throw cause; });
          }
          try { validate_descriptor_event_plan(descriptor); }
          catch (cause) { with_livemap_replay_operation_index(candidate_source(target, ["descriptors", index]), () => { throw cause; }); }
        }
        if (descriptors === undefined) throw new Error("Canonical interaction descriptors are unavailable.");
        const partitions = {
          before: partition_interaction_descriptors(interaction_descriptors_from_graph(systemCandidate.system.root),
            name => document_event_partition(libraryRegistry.namedBinding(name))),
          after: partition_interaction_descriptors(descriptors, name => document_event_partition(lookupBinding(name))),
        };
        localEvents = { before: partitions.before.local, after: partitions.after.local };
        if (clientComposition !== undefined) {
          const { before, after } = partitions;
          const managed = transitionController.managedExecutionOwner() !== undefined;
          if (!ordered_projected_value_equal(ordered_projected_array(before.shared), ordered_projected_array(after.shared)) && !managed) {
            throw new Error("Shared canonical interactions require Locus library mutation authority.");
          }
          if (!ordered_projected_value_equal(ordered_projected_array(before.local), ordered_projected_array(after.local)) && managed) {
            throw new Error("Local canonical interactions require client authority.");
          }
          if (!ordered_projected_value_equal(descriptors, merge_interaction_descriptors(after.shared, after.local))) {
            throw new Error("Composed interaction descriptors must retain shared then local partition order.");
          }
          if (observingReceiving && (receiving?.eventOperations?.length
            || !ordered_projected_value_equal(ordered_projected_array(before.shared), ordered_projected_array(after.shared)))) {
            receivingEvents = Object.freeze({ before: Object.freeze(before.shared), after: Object.freeze(after.shared),
              operations: receiving?.eventOperations });
          }
        }
      }
      aggregateSchemaValidations += 1;
      const root = systemCandidate.root;
      qualify_livemap_data(root, "LiveMap system candidate");
      validate_final_schema(systemCandidate.system.key === INTERACTION_RESERVED_LIBRARY_KEY
        ? interaction_schema_facts_internal() : systemCandidate.system.hsonSchema, root, aggregate_system_target(systemCandidate.system.identity, []));
      if (systemCandidate.system.key === INTERACTION_RESERVED_LIBRARY_KEY) {
        // Legacy history and detached receiving still guarantee their exact-root representation.
        if (hostedIncremental) encode_hosted_root(root);
      } else {
        // Detached, unnamed registry engines may exercise a broad Data Schema.
        const value = root.$_tag === ROOT_TAG ? root.$_content[0] : root;
        if (is_Node(value) && value.$_tag !== OBJ_TAG && value.$_tag !== ARR_TAG) {
          qualify_exact_hson_graph(root, "prepare_livemap_root", "document-source", true);
          assert_complete_document(root);
          throw new Error("Transactional Hson system state cannot own QUID identity.");
        }
      }
    }

    if (systemCandidate !== undefined || retiredIdentities !== undefined) {
      verify_occurrence_sources(nextOccurrences, systemCandidate?.root ?? systemState?.root);
    }
    const beforeActive = initialActiveQuids;
    const survivors = libraryRegistry.all().filter(library => !retiredIdentities?.has(library.identity));
    const afterStates = survivors.map((library) => {
      const candidate = candidates.get(library.identity);
      return {
        ...library,
        ...(candidate === undefined ? {} : is_aggregate_document_candidate(candidate)
          ? { root: candidate.root, documentOverlay: candidate.overlay,
            documentQuads: retain_document_quad_bindings(library.documentQuads, candidate.overlay),
            documentScopes: scopedCandidates?.get(library.identity)?.scopes ?? library.documentScopes,
            projectedOverlay: undefined }
          : { root: candidate.root, documentOverlay: undefined, projectedOverlay: candidate.overlay }),
        ...(cssCandidates?.has(library.identity) ? { stylesheet: cssCandidates?.get(library.identity)!.after } : {}),
      };
    });
    // Admit unused additions at the existing final validation boundary. A
    // composition read has already admitted its complete pending collection.
    for (const state of afterStates) {
      admitPendingParts(state.identity);
      if (state.mode === "document" && !is_complete_livemap_document(state.root) && has_part_connector(state.root)) {
        throw new Error("Canonical document state cannot contain construction connectors.");
      }
    }
    for (const state of afterStates) {
      if (state.mode !== "document" || !candidates.has(state.identity) || state.stylesheet === undefined) continue;
      if (scopedCandidates?.has(state.identity)) continue;
      const next = retire_part_styles(state.stylesheet, new Set(livemap_document_identity_quids(require_document_overlay(state.documentOverlay))));
      if (!portable_document_stylesheet_equal(next, state.stylesheet)) {
        const before = cssCandidates?.get(state.identity)?.before ?? stylesheet(state.identity);
        (cssCandidates ??= new Map()).set(state.identity, { before, after: next });
        recordReceivingCss(state.identity, undefined, state.stylesheet!, next);
        state.stylesheet = next;
        append({ target: aggregate_target(state.identity, []), operation: { domain: "css", kind: "replace", stylesheet: encode_portable_document_stylesheet(next) } });
      }
    }
    for (const state of afterStates) {
      if (state.mode === "document" && (candidates.has(state.identity) || cssCandidates?.has(state.identity))) {
        const css = render_portable_document_stylesheet_carriers(state.stylesheet ?? empty_portable_document_stylesheet());
        if (css.length || !is_complete_livemap_document(state.root)) assert_complete_document(state.root, css);
        const candidate = candidates.get(state.identity);
        if (candidate !== undefined && candidate.root !== candidate.baseRoot) record_complete_livemap_document(state.root);
      }
    }
    if (!ordinaryHostedBuild && scopedCandidates !== undefined) {
      for (const [identity, completed] of scopedCandidates) {
        const library = require_library(identity);
        if (library.documentScopes === undefined) continue;
        const beforeOverlay = require_document_overlay(library.documentOverlay);
        const originalText = documentText.get(identity);
        const text: Array<readonly [DocumentTextRecipe, DocumentTextRecipe]> = [];
        if (originalText !== nextText.get(identity)) {
          const originalByRender = new Map<MaintainedDocumentText["render"], Map<string, MaintainedDocumentText>>();
          for (const recipe of originalText ?? []) {
            if (recipe.region !== undefined) continue;
            let owners = originalByRender.get(recipe.render);
            if (owners === undefined) originalByRender.set(recipe.render, owners = new Map());
            owners.set(recipe.owner, recipe);
          }
          for (const recipe of nextText.get(identity) ?? []) {
            const original = originalByRender.get(recipe.render)?.get(recipe.owner);
            if (original === undefined || document_path_equal(original.path, recipe.path)) continue;
            text.push([{ path: original.path, render: original.render, owner: beforeOverlay.pathForQuid(original.owner)! },
              { path: recipe.path, render: recipe.render, owner: completed.overlay.pathForQuid(recipe.owner)! }]);
          }
        }
        const originalRegions = new Set(documentRegions.get(identity));
        const regions: Array<readonly [DocumentRegionRecipe, DocumentRegionRecipe]> = [];
        for (const region of nextRegions.get(identity) ?? []) {
          const original = recomposedRegions.get(region) ?? region;
          if (!originalRegions.has(original)) continue;
          const before = beforeOverlay.pathForQuid(original.owner)!;
          const after = completed.overlay.pathForQuid(region.owner)!;
          if (!document_path_equal(before, after)) regions.push([{ ...original.recipe, path: before }, { ...region.recipe, path: after }]);
        }
        if (text.length === 0 && regions.length === 0) continue;
        try {
          verify_maintained_relocations(text, regions, encode_document_scoped_quads(library.documentScopes, {
            owner: identity, root: library.root, overlay: beforeOverlay, issued: mapIdentityEpoch.issued(),
          }, []), encode_document_scoped_quads(completed.scopes, completed, []));
        } catch (cause) {
          const input = writes.find(write => write.kind === "graph" && write.target.domain === "application"
            && write.target.library === identity && document_path_effect_for_graph_operation(write.operation) !== undefined);
          const operation = input?.kind === "graph" ? input.operation.op : "move-content";
          throw new LiveMapDocumentMutationError("DOCUMENT_IDENTITY_DIFFERENT", operation,
            cause instanceof Error ? cause.message : String(cause), { cause });
        }
      }
    }
    if (!ordinaryHostedBuild && resourceRegions !== undefined) {
      // Read final ownership after independent writes and derived replacements.
      // Use the same resource comparison as restore without rerendering recipes.
      const descriptors = interaction_descriptors_from_root(project_live_path(systemCandidate?.root ?? interaction_state().root, [])!);
      for (const state of afterStates) {
        const regions = resourceRegions.get(state.identity);
        if (regions === undefined) continue;
        const name = libraryRegistry.binding(state.identity)?.name;
        if (name === undefined || state.documentScopes === undefined) throw new Error("Maintained Document resource scope is unavailable.");
        const document = borrow_document_scoped_library({ owner: state.identity, root: state.root,
          scopes: state.documentScopes, overlay: require_document_overlay(state.documentOverlay), issued: stagedIssuedLedger,
          stylesheet: state.stylesheet ?? empty_portable_document_stylesheet(), assertCurrent: assertScopedCurrent });
        for (const { path, composition } of regions) {
          verify_maintained_region_resources(path, composition, { name, document, descriptors },
            `Document ${JSON.stringify(name)} maintained Part at ${JSON.stringify(path)}`);
        }
      }
    }
    const afterActive = aggregate_quid_locations(afterStates);
    const nextQuadBindings = new Map([...candidates.values()].flatMap(candidate => is_aggregate_document_candidate(candidate)
      ? [[candidate.library.identity, scopedCandidates?.has(candidate.library.identity) ? scoped_aliases(scopedCandidates?.get(candidate.library.identity)!)
        : retain_document_quad_bindings(candidate.library.documentQuads, candidate.overlay)] as const] : []));
    for (const [quid, beforeTarget] of beforeActive) {
      const afterTarget = afterActive.get(quid);
      if (afterTarget !== undefined && afterTarget.library !== beforeTarget.library) {
        throw new Error(
          "Cross-library QUID movement requires an explicit LiveMap transfer semantic.",
        );
      }
    }
    const replacesRoot = operations.some((entry) => entry.target.domain === "application"
      && "kind" in entry.operation && entry.operation.kind === "replace" && "path" in entry.operation && entry.operation.path.length === 0)
      || [...candidates.values()].some((candidate) => is_aggregate_document_candidate(candidate)
        && candidate.operations.some((operation) => operation.op === "replace-root")
        && !scopedCandidates?.has(candidate.library.identity));
    // Hosted replay applies a qualified Library effect in the replica's own
    // epoch. The other Libraries and the receiver's issued ledger still belong
    // to this runtime after the displaced root's claims retire.
    const resetsIdentityEpoch = replacesRoot && !hostedIncremental;
    if (resetsIdentityEpoch && libraryRegistry.size() !== 1) {
      throw new Error("Whole-root replacement cannot reset a map-global QUID epoch across multiple application Libraries.");
    }
    const validatedLedger = resetsIdentityEpoch
      ? undefined
      : stage_livemap_identity_epoch(
        mapIdentityEpoch.issued(),
        beforeActive.keys(),
        afterActive.keys(),
      );
    const nextLedger = validatedLedger === undefined
      ? undefined
      : merge_issued_ledgers(validatedLedger, stagedIssuedLedger);
    const finalLedger = nextLedger ?? make_livemap_issued_quid_ledger(afterActive.keys());
    for (const state of afterStates) {
      const scoped = scopedCandidates?.get(state.identity);
      if (scoped !== undefined) {
        if (!capturePublication && scoped.effects === undefined) assert_runtime_scoped_stylesheet({ ...scoped, issued: finalLedger });
        continue;
      }
      if (state.mode !== "document" || !(candidates.has(state.identity) || cssCandidates?.has(state.identity))) continue;
      const final = portable_quads(state, finalLedger);
      if ((capturePublication || hostedIncremental || receivingFlat.has(state.identity))
        && (receivingFlat.has(state.identity) || [state.stylesheet, require_library(state.identity).stylesheet].some(css => css !== undefined
          && document_css_subject_identities(encode_portable_document_stylesheet(css), "outbound").length > 0))) {
        const index = operations.findIndex(entry => entry.target.domain === "application" && entry.target.library === state.identity);
        // Planning can touch a styled document without accepting any operation.
        // Received correspondence still has to reproduce an accepted effect.
        if (index < 0 && !receivingFlat.has(state.identity)) continue;
        if (hostedIncremental && !receivingFlat.has(state.identity)) throw new Error("Hosted incremental subject-owned CSS requires authenticated flat correspondence.");
        const graphs = operations.filter(entry => entry.target.domain === "application" && entry.target.library === state.identity)
          .flatMap(entry => "domain" in entry.operation && entry.operation.domain === "graph" && entry.operation.op !== "ensure-quid"
            ? [encode_scoped_effect_graph_operation(entry.operation)] : []);
        const correspondence = canonical_flat_correspondence(state.root, final.css!, final.quads);
        let effect = receivingFlat.get(state.identity);
        if (effect === undefined) {
          const previous = require_library(state.identity), before = portable_quads(previous);
          effect = { kind: "flat", before: flat_document_fingerprint(previous.root, canonical_flat_correspondence(previous.root, before.css!, before.quads)),
            after: flat_document_fingerprint(state.root, correspondence), graphs, ...correspondence };
        } else {
          // Both graph commitments already matched. Authenticate what actually
          // survived operation normalization and local CSS identity binding.
          const received = effect;
          with_livemap_replay_operation_index(receivingProvenance?.get(received)?.operationIndex, () => {
            if (JSON.stringify({ kind: "flat", before: received.before, after: received.after, graphs, ...correspondence }) !== JSON.stringify(received)) {
              throw new Error("Flat replay does not reproduce accepted transaction effects.");
            }
          });
        }
        if (index < 0) throw new Error("Flat correspondence requires an accepted document operation.");
        if (!ordinaryHostedBuild && capturePublication) (publicationEffects ??= new Map()).set(index, { flat: effect });
      }
    }
    assertPreparationCurrent();
    const changed = operations.length > 0 || retiredIdentities !== undefined;
    const rev = changed ? prevRev + 1 : prevRev;
    // Capture final semantic descriptions once, after planning. These copies
    // belong to publication, never to a mutable candidate or installed graph.
    const documentDescriptions = new Map<object, LiveMapGraphOp>();
    for (const candidate of candidates.values()) {
      if (!is_aggregate_document_candidate(candidate)) continue;
      for (const operation of candidate.operations) documentDescriptions.set(operation, own_commit_description(operation));
    }
    const publishedOperations = Object.freeze(operations.map(entry => Object.freeze({
      ...entry, operation: documentDescriptions.get(entry.operation) ?? own_commit_description(entry.operation),
    })));
    const commit: LiveMapAggregateCommit = Object.freeze({
      kind: "aggregate",
      changed,
      prevRev,
      rev,
      operations: publishedOperations,
      ...(retirement === undefined ? {} : { retirement }),
    });
    const documentCommits = new Map<LiveMapLibraryIdentity, LiveMapGraphCommit<LiveMapGraphOp>>();
    for (const candidate of candidates.values()) {
      if (!is_aggregate_document_candidate(candidate) || candidate.operations.length === 0) continue;
      const documentCommit: LiveMapGraphCommit<LiveMapGraphOp> = Object.freeze({
        changed,
        prevRev,
        rev: commit.rev,
        ops: Object.freeze(candidate.operations.map(operation => documentDescriptions.get(operation)!)),
      });
      register_livemap_document_identity_effects(documentCommit, candidate.identityEffects);
      documentCommits.set(candidate.library.identity, documentCommit);
      aggregateByDocumentCommit.set(documentCommit, commit);
    }
    if (documentCommits.size > 0) documentCommitByAggregate.set(commit, documentCommits);
    let publishRetirement: (() => void) | undefined;
    let publicationQueued = false;
    const nextSystemRoot = systemCandidate === undefined ? systemState?.root : seal_livemap_graph(systemCandidate.root);
    let started = false;
    const prepared = transitionController.prepareAuthority({
      commit,
      privateChanged: nextQueries !== queries || nextText !== documentText || nextRegions !== documentRegions || nextWithheld !== withheldMembers || partEventUpdate !== undefined,
      assertManagementCurrent: !ordinaryHostedBuild && receivingComposition !== undefined && managementOwner === undefined
        ? () => { assertManagementCurrent?.(); localReception!.assertLocal(); }
        : assertManagementCurrent,
      libraryModes: Object.freeze([...candidates.values()].map((candidate) => candidate.library.mode)),
      release: () => {
        if (!publicationQueued) documentStateByAggregate.delete(commit);
        preparedSystemRoots.delete(prepared);
        pendingHostedPublication.delete(prepared);
        candidates.clear(); partCandidates.clear(); partPlans.clear(); pendingPartAdmissions.clear();
        cssCandidates?.clear(); scopedCandidates?.clear(); scopedOrdinals?.clear();
        receivingGraph?.clear(); receivingCss?.clear();
        constructionClaims.length = 0;
        systemCandidate = undefined;
      },
      baseStillCurrent: () => {
        try { assertPreparationCurrent(); } catch { return false; }
        return mapRevision === prevRev
        && identityGeneration === preparedIdentityGeneration
        && constructionClaims.every(({ library, quid }) => !livemap_document_identity_quid_unavailable(library, quid))
        && [...candidates.values()].every((candidate) => is_aggregate_document_candidate(candidate)
          ? candidate.library.root === candidate.baseRoot
          : canonical_graph_equal(candidate.library.root, candidate.baseRoot))
        && [...(cssCandidates ?? [])].every(([identity, candidate]) => stylesheet(identity) === candidate.before)
        && (systemCandidate === undefined
          || systemCandidate.system.root === systemCandidate.baseRoot);
      },
      installationStarted: () => started,
      install: () => {
        // A reservation retains the candidate, not a revoked management grant.
        assertManagementCurrent?.();
        assertPreparationCurrent();
        const previous = observingReceiving ? receiving_position(receivingComposition!) : undefined;
        const successorStates = previous === undefined && localDocumentObservers.size === 0 && queryRealization === undefined ? undefined
          : new Map(afterStates.map(state => [state.identity, state] as const));
        let derived: ReturnType<NonNullable<typeof prepare_query_realization>> | undefined;
        if (!hostedReceiverBuild && queryRealization !== undefined) {
          const state = (identity: LiveMapLibraryIdentity) => successorStates?.get(identity);
          const data = (identity: LiveMapLibraryIdentity) => eligible_query_data(state(identity)) ? state(identity)?.root : undefined;
          const lifetimes = new Set([...nextQueries.values()].map(query => query.lifetime));
          const answers = new Map([...queryRealization.answers].filter(([lifetime]) => lifetimes.has(lifetime)));
          const events = systemCandidate?.root ?? systemState?.root;
          try { derived = prepare_query_realization!(answers, nextQueries, nextText, data, state, readPartEventPacket, events); }
          catch {
            // A retained local answer cannot veto acceptance of a successor.
            derived = prepare_query_realization!(new Map(), nextQueries, nextText, data, state, readPartEventPacket, events);
          }
        }
        const documents: ReceivingDocumentConsequence[] = [];
        if (previous !== undefined) for (const binding of receivingComposition!.bindings.values()) {
          const identity = binding.identity as LiveMapLibraryIdentity;
          if (binding.mode !== "document" || !candidates.has(identity) && !cssCandidates?.has(identity)) continue;
          const state = successorStates?.get(identity);
          if (state === undefined) throw new Error("Receiving Document successor is unavailable.");
          documents.push(Object.freeze({
            before: receiving_document_version(binding),
            after: receiving_document_version(binding, state),
            graph: Object.freeze(receivingGraph?.get(identity) ?? []),
            css: Object.freeze(receivingCss?.get(identity) ?? []),
          }));
        }
        // Consequences borrow the predecessor and the prepared successor.
        // Selecting Events or qualifying a Document version may still fail.
        const localPublications = [...localDocumentObservers].flatMap(([identity, observer]) => {
          if (!candidates.has(identity) && !cssCandidates?.has(identity) && localEvents === undefined && !derived?.steps.has(identity)) return [];
          const before = local_document_version(identity);
          const state = successorStates?.get(identity);
          if (before === undefined || state === undefined) return [];
          const after = effective_document(receiving_document_version(before.binding, state), derived?.realization);
          const nextEvents = localEvents === undefined ? local_document_events(after.binding.name)
            : select_document_events(localEvents.after, after.binding.name);
          const events = localEvents === undefined ? undefined
            : { before: select_document_events(localEvents.before, after.binding.name), after: nextEvents };
          const change: ReceivingDocumentConsequence = {
            before, after, graph: [...receivingGraph?.get(identity) ?? [], ...derived?.steps.get(identity) ?? []],
            css: [...receivingCss?.get(identity) ?? []],
            ...(resetsIdentityEpoch ? { reset: true as const } : {}),
          };
          const predecessor = typeof observer.receive === "function" ? commit.prevRev : observer.dispatchRevision;
          const affectsDispatch = before.root !== after.root || candidates.has(identity) || cssCandidates?.has(identity) === true
            || events !== undefined && !ordered_projected_value_equal(
              ordered_projected_array(events.before), ordered_projected_array(events.after));
          const kind = typeof observer.receive !== "function" && !affectsDispatch ? "progress" : "update";
          return [{ identity, before: before.root, observer, affectsDispatch, publish: prepare_local_document_publication(identity, change,
            local_document_position(identity, predecessor), commit.rev, kind, kind === "progress" ? undefined : events,
            nextEvents, observer) }];
        });
        if (localPublications.length !== 0) {
          publishLocal = () => deliver_livemap_observers(localPublications, entry => entry.publish(), "commit");
        }
        const nextComposition = receivingRevision === undefined || clientComposition === undefined ? clientComposition
          : Object.freeze({ ...clientComposition, revision: receivingRevision });
        if (previous !== undefined && receiving !== undefined && nextComposition !== undefined) {
          publishReceiving = seal_receiving_publication("update", previous, documents, receivingEvents,
            receiving.checkGrant, receiving.delivery, { composition: nextComposition, mapRevision: commit.rev });
        }
        const observedDocuments = capture_observed_documents(afterStates);
        const nativePredecessors = !ordinaryHostedBuild && localPublications.length !== 0
          ? new Map(localPublications.map(({ identity, before }) => [identity, before])) : undefined;
        // Observation preparation and the acceptance hook may reenter. Recheck
        // the exact authority and local claims before the first installed write.
        assertPreparationCurrent();
        receiving?.checkGrant();
        if (constructionClaims.some(({ library, quid }) => livemap_document_identity_quid_unavailable(library, quid))) {
          throw new Error("A reserved Document identity became unavailable before installation.");
        }

        started = true;
        if (executableRetirement) {
          remember_executable_withdrawal(retiringSites);
          retiringGraph!.retire(retiringSites);
          for (const name of retiringQueryNames!) retiredInformationQueries.add(name);
          for (const binding of retiredLibraries ?? []) retiredInformationLibraries.add(binding.name);
        }
        if (resetsIdentityEpoch) mapIdentityEpoch.replace(afterActive.keys());
        else mapIdentityEpoch.install(nextLedger!);
        for (const candidate of candidates.values()) {
          if (is_aggregate_document_candidate(candidate)) {
            const root = candidate.root;
            Object.assign(candidate.library, {
              root,
              documentOverlay: candidate.overlay,
              documentQuads: nextQuadBindings.get(candidate.library.identity),
              ...(scopedCandidates?.has(candidate.library.identity) ? { documentScopes: scopedCandidates?.get(candidate.library.identity)!.scopes } : {}),
              projectedOverlay: undefined,
            });
            mark_quad_document_root(root, candidate.library.documentQuads);
          } else {
            overwrite_hson_node(candidate.library.root, candidate.root);
            Object.assign(candidate.library, {
              documentOverlay: undefined,
              projectedOverlay: candidate.overlay,
            });
          }
        }
        for (const identity of withheldDocuments) withheldDocumentRelationships.add(libraryRegistry.binding(identity)!.name);
        for (const [identity, candidate] of cssCandidates ?? []) require_library(identity).stylesheet = candidate.after;
        if (systemCandidate !== undefined) {
          systemCandidate.system.root = systemCandidate.root;
        }
        queries = nextQueries;
        queryWork = nextQueryWork;
        queryRealization = derived?.realization;
        withheldMembers = nextWithheld;
        if (withdrawal !== undefined) hasUnavailableQueries = [...nextQueries.values()].some(query => query.root === undefined);
        maintainedData = nextMaintainedData;
        maintainedOccurrences = nextOccurrences;
        documentText = nextText;
        documentRegions = nextRegions;
        if (observedRegionInputs?.size) for (const regions of nextRegions.values()) for (const region of regions) {
          const origin = recomposedRegions.get(region) ?? region;
          const inputs = observedRegionInputs.get(origin);
          if (inputs !== undefined && region.recipe === origin.recipe) rememberRegionInputs(region, inputs);
        }
        for (const identity of retiredIteratorInformation) iteratorInformation.delete(identity);
        for (const query of retirement?.queries ?? []) retiredQueryLifetimes.add(query.lifetime);
        if (retiredIdentities !== undefined) {
          libraryRegistry.replace(survivors);
          libraryRegistry.installBindings(survivingBindings!);
          hostedRegistry = retirementRegistry;
          for (const identity of retiredIdentities) {
            projectedCaptureContinuity.delete(identity);
            release_library_subscriptions(identity);
          }
          publishRetirement = installRetirement?.(retiredLibraries!);
        }
        mapRevision = commit.rev;
        for (const { observer, affectsDispatch } of localPublications) {
          if (affectsDispatch) observer.dispatchRevision = commit.rev;
        }
        if (receivingRevision !== undefined) clientComposition = nextComposition;
        documentStateByAggregate.set(commit, { documents: observedDocuments, nativePredecessors });
        for (const [site, packet] of transferredPartEventPackets) partEventPackets.set(site, packet);
        if (partEventUpdate !== undefined) for (const site of partEventUpdate.sites) partEventPackets.set(site, partEventUpdate.packet);
        executableInstalled?.();
      },
      observeInstalled: !ordinaryHostedBuild && receivingComposition !== undefined ? undefined : publishInstalledPosition,
      notify: (acceptedCommit) => {
        publicationQueued = true;
        enqueuePublication(() => {
          try {
            aggregateAcceptedTransitions += 1;
            aggregatePublications += 1;
            publishRetirement?.();
            publishLocal?.();
            publishLocal = undefined;
            if (!ordinaryHostedBuild) {
              deliver_livemap_observers(aggregateWatches, watch => {
                if (!acceptedCommit.operations.some((operation) => (
                  operation.target.library === watch.library && paths_overlap(watch.path, operation.target.path)
                ))) return;
                // An earlier listener may retire this identity during publication.
                const library = libraryRegistry.get(watch.library);
                if (library === undefined || library.mode === "document") return;
                watch.listener(aggregate_snap(watch.library, watch.path));
              }, "watch");
              deliver_livemap_observers(aggregateFeeds, feed => {
                const operations = acceptedCommit.operations.filter((operation) => (
                  operation.target.library === feed.library && paths_overlap(feed.path, operation.target.path)
                ));
                if (operations.length === 0) return;
                const library = libraryRegistry.get(feed.library);
                if (library === undefined || library.mode === "document") return;
                feed.listener(Object.freeze({
                  commit: acceptedCommit,
                  path: feed.path,
                  operations: Object.freeze(operations),
                }));
              }, "feed");
              deliver_livemap_observers(aggregateObservers, observer => observer(acceptedCommit), "commit");
            }
            publishAuthorityPosition(acceptedCommit.rev);
            publishReceiving?.();
          } finally {
            publishReceiving = undefined;
            documentStateByAggregate.delete(acceptedCommit);
          }
        }, !ordinaryHostedBuild && receivingComposition !== undefined ? publishInstalledPosition : undefined);
      },
    });
    if (closedGraph !== undefined) closedPublicationGraphs.set(prepared, closedGraph);
    if (nextSystemRoot !== undefined) preparedSystemRoots.set(prepared, nextSystemRoot);
    if (!ordinaryHostedBuild && capturePublication) {
      let hosted: HostedAggregateCommit | undefined;
      pendingHostedPublication.set(prepared, () => {
        if (hosted === undefined) {
          if (systemCandidate !== undefined) encode_hosted_root(systemCandidate.root);
          if (survivingBindings === undefined) hosted = buildHostedCommit!(commit, publicationEffects);
          else {
            const previous = require_hosted_state();
            retirementRegistry = make_hosted_registry([...survivingBindings, system_binding(interaction_state())]);
            hosted = make_hosted_commit(previous.fence, retirementRegistry, previous.byIdentity, {
              ...commit,
              operations: commit.operations.map((entry, index) => ({ ...entry, ...publicationEffects?.get(index) })),
            });
          }
          if (!hostedReceiverBuild && iteratorProjections !== undefined) iteratorPublication.set(hosted, iteratorProjections);
        }
        return hosted;
      });
    }
    assertPreparationCurrent();
    return prepared;
  }

  function document_operation_path(operation: LiveMapGraphOp): LivePath {
    return operation.op === "replace-root" ? [] : operation.target.path;
  }

  function make_internal_path_authority(
    libraryIdentity: LiveMapLibraryIdentity,
    pathInput: LivePath,
  ): Readonly<{
    target: LiveMapStructuralTarget;
    at: (path: LivePath) => ReturnType<typeof make_internal_path_authority>;
    snap: () => JsonValue | undefined;
  }> {
    const library = require_library(libraryIdentity);
    require_projected_library(library);
    const target = aggregate_target(libraryIdentity, pathInput);
    const cache = internalPathAuthorities.get(libraryIdentity)
      ?? (() => {
        const next = new Map<string, ReturnType<typeof make_internal_path_authority>>();
        internalPathAuthorities.set(libraryIdentity, next);
        return next;
      })();
    const key = live_path_key(target.path);
    const existing = cache.get(key);
    if (existing !== undefined) return existing;
    const authority = Object.freeze({
      target,
      at: (path: LivePath) => make_internal_path_authority(
        libraryIdentity,
        clone_live_path([...target.path, ...must_live_path(path)]),
      ),
      snap: () => aggregate_snap(libraryIdentity, target.path),
    });
    cache.set(key, authority);
    return authority;
  }

  function configure_libraries(names: readonly string[]): void {
    transitionController.assertPublicMutationAllowed();
    if (libraryRegistry.bindings().length !== 0 || hostedRegistry !== undefined || mapRevision !== 0) {
      throw new Error("LiveMap Library names must be installed before the first transition.");
    }
    const states = libraryRegistry.all();
    if (names.length !== states.length) throw new Error("LiveMap registry must name each Library.");
    const bindings = states.map((state, index): LiveMapLibraryBinding => {
      const name = names[index];
      if (name === undefined || name === INTERACTION_RESERVED_LIBRARY_KEY || state.hsonSchema === undefined) {
        throw new Error("LiveMap Library registry binding is invalid.");
      }
      assert_livemap_library_name(name);
      return Object.freeze({ name, identity: state.identity, mode: state.mode, schema: state.hsonSchema,
        ...(state.validation === undefined ? {} : { validation: state.validation }) });
    });
    if (systemState !== undefined) {
      validate_interaction_subjects(project_live_path(systemState.root, ["descriptors"]),
        name => bindings.some(binding => binding.name === name && binding.mode === "document"));
    }
    libraryRegistry.installBindings(bindings);
  }

  function configure_client_composition(snapshot: PortableAggregateSnapshot | ClientProjectionInstallation, scoped = false): void {
    if (clientComposition !== undefined || clientManagementOwner !== undefined || mapRevision !== 0) {
      throw new Error("Client LiveMap ownership must be fixed before its first transition.");
    }
    // Editable plans own derived Library writes and can veto a transition.
    // They cannot be carried into a receiver as local obligations.
    if (!ordinaryHostedBuild && (queries.size || maintainedData || maintainedOccurrences || documentText.size || documentRegions.size)) {
      throw new Error("Client composition cannot adopt editable maintained relationships.");
    }
    const admitted = is_client_projection_installation(snapshot) ? snapshot : undefined;
    if (admitted === undefined) assert_portable_aggregate_snapshot_shape(snapshot, scoped);
    const hosted = portable_registry_state();
    const systemState = interaction_state();
    const projected = new Set<LiveMapLibraryIdentity>();
    const bindings = new Map<string, HostedRegistryBinding>();
    for (let index = 0; index < snapshot.registry.libraries.length; index += 1) {
      const entry = snapshot.registry.libraries[index];
      const root = snapshot.libraries[index];
      if (entry === undefined || root === undefined || entry.name !== root.name) {
        throw new Error("Client projection registry and roots disagree.");
      }
      const binding = hosted.byName.get(entry.name);
      const fullEntry = hosted.registry.libraries.find((candidate) => candidate.name === entry.name);
      if (binding === undefined || binding.mode !== entry.mode
        || binding.scope !== entry.scope || binding.validation !== own_data_library_validation(entry)
        || hson_schema_digest(binding.schema) !== (typeof root.schema === "string"
          ? hson_schema_source_digest(entry.schema) : hson_schema_digest(root.schema))
        || fullEntry?.schemaDigest !== entry.schemaDigest || fullEntry.rootCodec !== entry.rootCodec) {
        throw new Error("Client projection contract disagrees with the composed registry.");
      }
      const current = binding.scope === "hson-internal"
        ? systemState.root
        : require_library(binding.identity as LiveMapLibraryIdentity).root;
      const expected = admitted?.libraries[index]?.root ?? decode_hosted_root(root.root, HOSTED_MAX_SNAPSHOT_BYTES);
      if (current === undefined || !canonical_graph_equal(current, expected)) {
        throw new Error("Client projection initial root disagrees with the composed registry.");
      }
      bindings.set(entry.name, binding);
      if (binding.scope !== "hson-internal") {
        const identity = binding.identity as LiveMapLibraryIdentity;
        // The initial registry admitted graph, associations and CSS together.
        projected.add(identity);
      }
    }
    if (!ordinaryHostedBuild) {
      // Editable candidates prepared before this ownership transfer may
      // target the projection. Refuse reservations, stale all other plans.
      transitionController.invalidate();
      localReception = make_receiving_data_control(enqueuePublication);
    }
    for (const identity of projected) projectedCaptureContinuity.set(identity, Object.freeze({}));
    clientComposition = Object.freeze({
      authority: Object.freeze({ ...snapshot.authority }),
      registry: snapshot.registry,
      revision: snapshot.revision,
      projected,
      bindings,
    });
    hostedFence = documentAuthorityFence = clientComposition.authority;
    retain_initial_document_handoff(snapshot);
  }

  /** Capture only admitted original correspondence, never regenerate labels from the receiver.
   * The enclosing aggregate's existing revision/identity fences bound this one installation. */
  function retain_initial_document_handoff(snapshot: Pick<PortableAggregateSnapshot | ClientProjectionInstallation, "libraries">): void {
    const composition = clientComposition!, checkInstallation = capture_fence();
    const epoch = mapIdentityEpoch.current(), ledger = mapIdentityEpoch.issued();
    let admission: readonly Readonly<{
      name: string; identity: LiveMapLibraryIdentity; quads: PortableDocumentQuads | undefined;
      scopes: DocumentScopedQuadRecord | undefined;
      css: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
    }>[] | undefined = snapshot.libraries.flatMap(entry => {
      const binding = composition.bindings.get(entry.name);
      if (binding?.scope !== undefined || entry.mode !== "document") return [];
      if (binding === undefined) throw new Error("Receiving handoff Library is unavailable.");
      const identity = binding.identity as LiveMapLibraryIdentity, state = require_library(identity);
      const scopes = entry.scopes === undefined ? undefined : decode_document_scoped_quads(entry.scopes, state.root);
      const markers = scopes === undefined ? own_document_quads(entry)
        : scopes.subjects.length === 0 ? undefined : [...scopes.subjects].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      const quads = decode_document_quads(markers, state.root, "document");
      return [Object.freeze({ name: entry.name, identity, quads, scopes, css: decode_portable_document_stylesheet(entry.css) })];
    });
    let claimed = false;
    releaseInitialHandoff = () => { admission = undefined; };
    claimInitialHandoff = (owner, projection) => {
      const checkManagement = transitionController.captureManagementFence(owner);
      if (claimed || admission === undefined || clientManagementOwner !== owner) throw new Error("Initial receiving handoff is unavailable.");
      checkInstallation();
      const issued = new WeakMap<object, string>();
      const assertCurrent = () => {
        try {
          projection.assertCurrent();
          checkManagement(); checkInstallation();
          if (admission === undefined || composition !== clientComposition
            || epoch !== mapIdentityEpoch.current() || ledger !== mapIdentityEpoch.issued()) throw new Error("Receiving handoff has expired.");
        } catch (cause) { releaseInitialHandoff(); throw cause; }
      };
      const capability: ReceivingDocumentHandoffOwner = Object.freeze({
        prepare: (name) => {
          assertCurrent();
          const entry = admission?.find(entry => entry.name === name);
          if (entry === undefined) throw new Error("Receiving handoff requires an initially projected document Library.");
          const state = require_library(entry.identity), overlay = require_document_overlay(state.documentOverlay);
          const identityAt = (path: LiveMapDocumentPath): string => {
            const quid = overlay.quidAtPath(path), currentPath = quid === undefined ? undefined : overlay.pathForQuid(quid);
            if (quid === undefined || !mapIdentityEpoch.issued().has(quid)
              || currentPath === undefined || !document_path_equal(currentPath, path)
              || !is_ordinary_element_node(resolve_document_path(state.root, "document", path))) {
              throw new Error("Receiving handoff requires an installed owner-issued subject at its exact path.");
            }
            return quid;
          };
          const subjects = Object.freeze((entry.quads ?? []).map(entry => {
            const quid = identityAt(entry.path);
            const disposition = document_quad_disposition(entry);
            if (disposition === "disposable" && quid === entry.name.slice(1)) throw new Error("A portable label cannot supply receiving identity.");
            return Object.freeze({ name: entry.name, path: entry.path, quid, disposition });
          }));
          if (entry.scopes !== undefined) {
            if (state.documentScopes === undefined || !document_scoped_quads_semantically_equal(entry.scopes,
              encode_document_scoped_quads(state.documentScopes, { owner: entry.identity, root: state.root, overlay,
                issued: mapIdentityEpoch.issued() }, subjects.map(subject => subject.quid)))) {
              throw new Error("Receiving handoff scoped associations disagree with admission.");
            }
          } else {
            if (state.documentScopes !== undefined) throw new Error("Receiving handoff document contract changed.");
            for (const subject of subjects) {
              const authored = resolve_document_quad(state.root, overlay, state.documentQuads, subject.name, undefined);
              if (subject.disposition === "authored" ? authored?.quid !== subject.quid
                : authored !== undefined || state.documentQuads?.byQuid.has(subject.quid)) {
                throw new Error("Receiving handoff authored association disagrees with admission.");
              }
            }
          }
          const paths = [...subjects.map(subject => subject.path), ...(entry.scopes?.document.map(binding => binding.path) ?? []),
            ...(entry.scopes?.occurrences.flatMap(scope => [scope.root, ...scope.bindings.map(binding => binding.path)]) ?? [])];
          const identities = Object.freeze([...new Map(paths.map(path => [JSON.stringify(path), path])).values()]
            .map(path => Object.freeze({ path, quid: identityAt(path) })));
          const portable = encode_portable_document_stylesheet(entry.css);
          const translated = document_css_mentions_subject_identity(portable)
            ? translate_document_css_identities(portable, "inbound", { associations: subjects, assertCurrent }, true) : portable;
          if (!portable_document_stylesheet_equal(stylesheet(entry.identity), decode_portable_document_stylesheet(translated))) {
            throw new Error("Receiving handoff stylesheet disagrees with admission.");
          }
          const evidence: ReceivingDocumentHandoff = Object.freeze({ libraryName: name, authority: composition.authority,
            revision: composition.revision, registryDigest: composition.registry.digest, projectionDigest: projection.digest,
            quads: document_css_subject_identities(portable, "inbound").length ? entry.quads : undefined,
            subjects, identities, scopes: entry.scopes, portableCss: render_portable_document_stylesheet_carriers(entry.css),
            receivingCss: render_portable_document_stylesheet_carriers(stylesheet(entry.identity)), assertCurrent });
          assertCurrent();
          issued.set(evidence, name);
          return evidence;
        },
        assert: (candidate, name) => {
          if (typeof candidate !== "object" || candidate === null || issued.get(candidate) !== name) {
            throw new Error("Receiving handoff belongs to another owner or Library.");
          }
          assertCurrent();
        },
        release: releaseInitialHandoff,
      });
      claimed = true;
      assertCurrent();
      return capability;
    };
  }

  type LibraryAddition = Readonly<{
    name: string;
    authored?: boolean;
    root: HsonNode;
    hsonSchema: QualifiedHsonSchema;
    family: "data" | "document";
    validation?: DataLibraryValidation;
    quads?: PortableDocumentQuads;
    css?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
    compositionStyles?: readonly DocumentCompositionStyle[];
    compositionScopes?: DocumentScopedQuadRecord;
    compositionInteractions?: readonly DocumentCompositionInteraction[];
    compositionText?: readonly DocumentTextRecipe[];
    compositionRegions?: readonly DocumentRegionRecipe[];
    dataFields?: readonly AuthoredDataField[];
    dataMembers?: readonly string[];
    documentInteractions?: readonly OrderedProjectedObject[];
    scopes?: DocumentScopedQuadRecord;
  }>;

  const assert_region_budget = ordinaryHostedBuild ? undefined :
    (regions: ReadonlyMap<LiveMapLibraryIdentity, readonly MaintainedDocumentRegion[]>): void => {
    let count = 0;
    for (const entries of regions.values()) {
      count += entries.length;
      if (count > MAX_MAINTAINED_REGIONS) throw new Error("Maintained Part region count exceeds the LiveMap limit.");
    }
  };

  function eligible_query_data(library: LiveMapLibraryState | undefined): library is LiveMapLibraryState {
    return library !== undefined && library.mode !== "document" && library.validation === undefined;
  }

  function query_data_identity(name: string): LiveMapLibraryIdentity | undefined {
    const binding = libraryRegistry.namedBinding(name);
    const library = binding === undefined ? undefined : libraryRegistry.get(binding.identity);
    return eligible_query_data(library) ? library.identity : undefined;
  }

  function query_data_root(identity: LiveMapLibraryIdentity): HsonNode | undefined {
    const library = libraryRegistry.get(identity);
    return eligible_query_data(library) ? library.root : undefined;
  }

  const candidate_maintained_reader = ordinaryHostedBuild ? undefined : (results: QueryResults,
    root: (identity: LiveMapLibraryIdentity) => HsonNode | undefined = query_data_root,
    withholding?: (reference: AuthoredReference) => boolean): ReadMaintainedValue => {
    return maintained_value_reader(results, name => {
      const identity = query_data_identity(name);
      return identity === undefined ? undefined : root(identity);
    }, reference => withholding?.(reference) === true || (reference.member === undefined
      ? retiredInformationLibraries.has(reference.library)
      : retiredInformationQueries.has(`${reference.library}/${reference.member}`)));
  };

  function stylesheet(libraryIdentity: LiveMapLibraryIdentity) {
    const state = require_library(libraryIdentity);
    if (state.mode !== "document" || state.stylesheet === undefined) {
      throw new Error("Document stylesheet requires a document Library.");
    }
    return state.stylesheet;
  }

  function restore_client_projection(
    snapshot: PortableAggregateSnapshot | ClientProjectionInstallation,
    prepareTopology?: (projected: readonly Readonly<{ name: string; identity: LiveMapLibraryIdentity }>[]) =>
      () => () => void,
    scoped = false,
    assertAcceptance?: () => void,
    delivery?: ReceivingDelivery,
  ): void {
    // Capture the authentic grant before any caller-controlled snapshot access.
    const owner = transitionController.managedExecutionOwner();
    if (owner === undefined) throw new Error("Client restoration requires management.");
    const checkGrant = transitionController.captureManagementFence(owner);
    const position = capture_fence(), generation = transitionController.generation;
    const composition = clientComposition;
    const checkRestore = () => {
      checkGrant(); position(); assertAcceptance?.(); checkGrant(); position();
      if (composition !== clientComposition || generation !== transitionController.generation) {
        throw new Error("Restoration preparation changed.");
      }
    };
    if (composition === undefined) throw new Error("Client projection is not configured.");
    if (clientManagementOwner === undefined
      || transitionController.managedExecutionOwner() !== clientManagementOwner) {
      throw new Error("Client projection restore requires Echo management.");
    }
    const admitted = is_client_projection_installation(snapshot) ? snapshot : undefined;
    const portable = admitted === undefined;
    if (!is_client_projection_installation(snapshot)) {
      snapshot = own_portable_aggregate_snapshot(snapshot, scoped);
      assert_portable_aggregate_snapshot_shape(snapshot, scoped);
    }
    checkRestore();
    // Echo validates projection/registry changes against the authorized session plan.
    // Within an incarnation, restoration still cannot move its authority cursor back.
    if (scoped && snapshot.authority.incarnationId === composition.authority.incarnationId
      && snapshot.revision < composition.revision) {
      throw new Error("Scoped restoration cannot regress its current authority revision.");
    }
    if (snapshot.authority.logicalMapId !== composition.authority.logicalMapId) {
      throw new Error("Client projection snapshot authority is incompatible.");
    }
    const crossesHistory = snapshot.revision !== composition.revision
      || snapshot.authority.incarnationId !== composition.authority.incarnationId;
    const continuing = new Set(delivery?.continuity?.libraries);
    const hosted = require_hosted_state();
    const systemState = interaction_state();
    const localStates = libraryRegistry.all().filter((state) => !composition.projected.has(state.identity));
    const localBindings = localStates.map((state) => {
      const binding = hosted.byIdentity.get(state.identity);
      if (binding === undefined) throw new Error("Client-local Library binding is unavailable.");
      return binding;
    });
    const candidates: Array<Readonly<{
      name: string;
      state: LiveMapLibraryState;
      root: HsonNode;
      documentQuads?: DocumentQuadBindings;
      documentScopes?: import("./livemap.document.scoped-quad.js").DocumentScopedQuads;
      documentOverlay?: import("./livemap.document.identity.js").LiveMapDocumentIdentityOverlay;
      projectedOverlay?: LiveMapProjectedIdentityOverlay;
      css?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
      retained: boolean;
      continues: boolean;
      graphChanged: boolean;
      changed: boolean;
      binding: HostedRegistryBinding;
    }>> = [];
    const reserved = new Set<string>();
    const foreignPayloads = new Set([...disposable_document_quad_payloads(snapshot.libraries.map(entry => own_document_quads(entry))),
      ...snapshot.libraries.flatMap(entry => entry.scopes?.subjects.map(subject => subject.name.slice(1)) ?? [])]);
    const scopedAuthority = { identityOwner: mapIdentityEpoch.owner, assertCurrent: checkRestore, };
    let stagedIssued = mapIdentityEpoch.issued();
    let nextSystemRoot: HsonNode | undefined;
    let systemBinding: HostedRegistryBinding | undefined;
    for (let index = 0; index < snapshot.registry.libraries.length; index += 1) {
      const entry = snapshot.registry.libraries[index];
      const encoded = snapshot.libraries[index];
      if (entry === undefined || encoded === undefined || entry.name !== encoded.name || entry.mode !== encoded.mode) {
        throw new Error("Client projection snapshot Library metadata is incompatible.");
      }
      const suppliedSchema = typeof encoded.schema === "string" ? undefined : encoded.schema;
      const contractDigest = portable ? hson_schema_source_digest(entry.schema) : entry.schemaDigest;
      if (typeof encoded.schema === "string"
        ? hson_schema_source_digest(encoded.schema) !== contractDigest || !("schemaDigest" in encoded) || encoded.schemaDigest !== entry.schemaDigest
        : hson_schema_digest(encoded.schema) !== contractDigest) {
        throw new Error("Client projection snapshot Library metadata is incompatible.");
      }
      const oldBinding = composition.bindings.get(entry.name);
      if (oldBinding?.validation !== undefined && oldBinding.validation !== own_data_library_validation(entry)) {
        throw new Error("Reconciliation cannot remove an existing Part collection validation contract.");
      }
      const established = entry.scope === "hson-internal" ? systemState.hsonSchema
        : oldBinding === undefined ? undefined : require_library(oldBinding.identity).hsonSchema;
      if (oldBinding !== undefined && (oldBinding.scope !== entry.scope || oldBinding.mode !== entry.mode
        || oldBinding.validation !== own_data_library_validation(entry))
        || established !== undefined && hson_schema_digest(established) !== contractDigest) {
        throw new Error("Restoration cannot replace an established Library contract; its governing Schema is immutable after admission.");
      }
      if (entry.scope !== "hson-internal" && oldBinding === undefined && hosted.byName.has(entry.name)) {
        throw new Error("Client-local Library collides with the authority projection.");
      }
      const schema = established ?? suppliedSchema ?? qualify_portable_schema(entry.schema);
      const root = admitted?.libraries[index]?.root ?? decode_hosted_root(encoded.root, HOSTED_MAX_SNAPSHOT_BYTES);
      admit_portable_hson_node(root, "Client projection snapshot");
      const prepared = prepare_livemap_root(root, entry.mode === "document" ? "document" : "data");
      if (prepared.mode !== entry.mode) throw new Error("Client projection snapshot root mode is incompatible.");
      if (!ordinaryHostedBuild && oldBinding?.validation === PART_COLLECTION_VALIDATION
        && snapshot.authority.incarnationId === composition.authority.incarnationId) {
        preserve_part_members(require_library(oldBinding.identity), prepared, "receiving reconciliation");
      }
      if (entry.scope === "hson-internal") {
        if (portable) validate_interaction_state_internal(prepared.root);
      } else {
        must_hson_schema_root(schema, prepared.root);
        const validation = own_data_library_validation(entry);
        if (validation !== undefined) validate_data_library(prepared.root, prepared.mode, validation);
      }
      if (entry.scope === "hson-internal") {
        if (nextSystemRoot !== undefined || entry.name !== systemState.transportName
          || entry.mode !== "data-object" || (prepared.projectedOverlay?.size ?? 0) !== 0) {
          throw new Error("Client projection has an incompatible canonical interaction binding.");
        }
        nextSystemRoot = prepared.root;
        systemBinding = system_binding(systemState);
      } else {
        const retained = oldBinding !== undefined && oldBinding.scope === undefined
          && oldBinding.mode === entry.mode && oldBinding.validation === own_data_library_validation(entry) && hson_schema_digest(oldBinding.schema) === contractDigest;
        const previous = retained ? require_library(oldBinding.identity as LiveMapLibraryIdentity) : undefined;
        const state = previous ?? make_livemap_library(prepared, schema, own_data_library_validation(entry));
        if (!scoped && previous?.documentScopes !== undefined) throw new Error("Scoped restoration requires private admission.");
        if (previous?.documentScopes !== undefined && encoded.scopes === undefined) {
          throw new Error("Scoped restoration requires complete scoped evidence.");
        }
        const scopeInput = own_document_scopes(encoded);
        const quads = own_document_quads(encoded);
        const equalRoot = previous !== undefined && canonical_graph_equal(previous.root, prepared.root);
        let continues = continuing.has(entry.name) && equalRoot
          && snapshot.authority.incarnationId === composition.authority.incarnationId;
        let scopedCandidate: PreparedDocumentScopedLibrary | undefined;
        if (scopeInput !== undefined) {
          if (prepared.mode !== "document" || !canonical_graph_equal(root, prepared.root)) {
            throw new Error("Scoped restoration requires canonical graph coordinates.");
          }
          const portable = qualify_document_scoped_companions(prepared.root, scopeInput, encoded.css);
          if (continues && previous?.documentScopes !== undefined) {
            const retainedMaterial = borrow_document_scoped_library({ owner: previous.identity, root: previous.root,
              overlay: require_document_overlay(previous.documentOverlay), issued: mapIdentityEpoch.issued(),
              scopes: previous.documentScopes, stylesheet: stylesheet(previous.identity), assertCurrent: checkRestore });
            const before = normalize_document_scoped_library_subjects(retainedMaterial);
            const after = normalize_document_scoped_library_subjects(portable);
            continues = JSON.stringify(before.scopes) === JSON.stringify(after.scopes)
              && portable_document_stylesheet_equal(before.css, after.css);
          } else continues = false;
          if (!continues) {
            scopedCandidate = reconstruct_prepared_scoped_library(state, prepared, portable, scopedAuthority,
              make_livemap_issued_quid_ledger([...enumerate_livemap_issued_quids(stagedIssued), ...reserved]), foreignPayloads);
          }
        } else if (continues && previous?.mode === "document") {
          const retainedMaterial = portable_quads(previous);
          const before = canonical_flat_correspondence(previous.root, retainedMaterial.css!, retainedMaterial.quads);
          const after = canonical_flat_correspondence(prepared.root, decode_portable_document_stylesheet(encoded.css), quads);
          continues = JSON.stringify(before.subjects) === JSON.stringify(after.subjects)
            && portable_document_stylesheet_equal(before.css, after.css);
        }
        if (scopedCandidate !== undefined) {
          stagedIssued = scopedCandidate.issued;
          for (const quid of enumerate_livemap_issued_quids(stagedIssued)) reserved.add(quid);
        }
        const graphChanged = !continues && (scopedCandidate !== undefined || previous?.documentScopes !== undefined
          || !equalRoot || crossesHistory && (entry.mode === "document" || (previous?.projectedOverlay?.size ?? 0) > 0)
          || quads !== undefined || (previous?.documentQuads?.byName.size ?? 0) > 0);
        const addressState = scopedCandidate !== undefined
          ? { documentOverlay: scopedCandidate.overlay, documentQuads: scoped_aliases(scopedCandidate), stylesheet: scopedCandidate.stylesheet }
          : graphChanged ? reconstruct_document(prepared, quads, encoded.css, reserved, [], foreignPayloads)
          : { documentOverlay: state.documentOverlay, documentQuads: state.documentQuads, stylesheet: state.stylesheet };
        const css = graphChanged || continues ? addressState.stylesheet : entry.mode === "document"
          ? decode_portable_document_stylesheet(encoded.css) : undefined;
        const changed = graphChanged
          || (css !== undefined && !portable_document_stylesheet_equal(stylesheet(state.identity), css));
        const binding: HostedRegistryBinding = Object.freeze({ name: entry.name, identity: state.identity,
          mode: entry.mode, schema: state.hsonSchema!, ...(own_data_library_validation(entry) === undefined ? {} : { validation: own_data_library_validation(entry) }) });
        candidates.push(Object.freeze({
          name: entry.name, state, binding, retained, continues, graphChanged, changed,
          root: scopedCandidate?.root ?? (graphChanged ? prepared.root : state.root),
          documentOverlay: addressState.documentOverlay, documentQuads: addressState.documentQuads,
          documentScopes: continues ? state.documentScopes : scopedCandidate?.scopes,
          projectedOverlay: graphChanged ? prepared.projectedOverlay : state.projectedOverlay,
          css,
        }));
      }
    }
    const projectedBindings = candidates.map((candidate) => candidate.binding);
    const localDocumentNames = new Set(localBindings.filter((binding) => binding.mode === "document")
      .map((binding) => binding.name));
    const projectedDocumentNames = new Set(projectedBindings.filter((binding) => binding.mode === "document")
      .map((binding) => binding.name));
    const currentClassify = (name: string): "shared" | "local" | undefined => {
      const binding = hosted.byName.get(name);
      if (binding?.mode !== "document") return undefined;
      return composition.bindings.has(name) ? "shared" : "local";
    };
    const previousDescriptors = partition_interaction_descriptors(
      interaction_descriptors_from_graph(systemState.root), currentClassify);
    const incomingDescriptors = nextSystemRoot === undefined ? [] : interaction_descriptors_from_graph(nextSystemRoot);
    const incoming = partition_interaction_descriptors(ordered_projected_array(incomingDescriptors), (name) =>
      projectedDocumentNames.has(name) ? "shared" : localDocumentNames.has(name) ? "local" : undefined);
    if (incoming.local.length > 0) throw new Error("Authority interaction snapshot contains a local subject.");
    const composedRoot = projected_value_to_hson_root(ordered_projected_object([["descriptors",
      merge_interaction_descriptors(incoming.shared, previousDescriptors.local)]]));
    validate_interaction_state_internal(composedRoot);
    seal_livemap_graph(composedRoot);
    encode_hosted_root(composedRoot);
    // Only the authority cursor omits the binding when the session lacks the
    // feature. The composed map always owns its local canonical store.
    const nextBindings: readonly HostedRegistryBinding[] = [...localBindings, ...projectedBindings, system_binding(systemState)];
    const nextRegistry = make_hosted_registry(nextBindings);
    const nextProjectedRegistry = make_hosted_registry([...projectedBindings,
      ...(systemBinding === undefined ? [] : [systemBinding])]);
    if (nextProjectedRegistry.digest !== snapshot.registry.digest
      || !is_client_projection_installation(snapshot) && nextProjectedRegistry.digest !== registry_from_entries(snapshot.registry.libraries).digest) {
      throw new Error("Client projection snapshot registry is inconsistent.");
    }
    const projected = new Set(candidates.map((candidate) => candidate.state.identity));
    const retired = [...composition.projected].filter((identity) => !projected.has(identity));
    const beforeActive = aggregate_quid_locations(libraryRegistry.all());
    const projectedStates = candidates.map((candidate) => candidate.changed ? {
      ...candidate.state, root: candidate.root,
      documentOverlay: candidate.documentOverlay, projectedOverlay: candidate.projectedOverlay,
      documentQuads: candidate.documentQuads, documentScopes: candidate.documentScopes,
      ...(candidate.css === undefined ? {} : { stylesheet: candidate.css }),
    } : candidate.state);
    const afterStates = [...localStates, ...projectedStates];
    const afterActive = aggregate_quid_locations(afterStates);
    const ledger = stage_livemap_identity_epoch(mapIdentityEpoch.issued(), beforeActive.keys(), afterActive.keys());
    const previousRevision = mapRevision;
    const changedLibraries = Object.freeze(candidates
      .filter((candidate) => candidate.graphChanged)
      .map((candidate) => candidate.state.identity));
    const continuedEvents = new Set(delivery?.continuity?.events);
    const resetEvents = new Set<string>();
    const eventHistoryGap = crossesHistory || delivery !== undefined
      && (delivery.before.digest !== delivery.after.digest || delivery.before.sequence !== delivery.after.sequence);
    if (eventHistoryGap) {
      for (const descriptor of previousDescriptors.shared) {
        const name = ordered_projected_value_at(descriptor, ["subject", "library"]);
        if (typeof name === "string" && !continuedEvents.has(name)) resetEvents.add(name);
      }
    }
    const semanticChanged = retired.length > 0 || candidates.some((candidate) => candidate.changed)
      || !canonical_graph_equal(systemState.root, composedRoot) || resetEvents.size !== 0;
    const revision = previousRevision + Number(semanticChanged);
    const nextFence = Object.freeze({ ...snapshot.authority });
    const nextComposition = Object.freeze({ authority: nextFence, revision: snapshot.revision,
      registry: snapshot.registry, projected,
      bindings: new Map([...projectedBindings, ...(systemBinding === undefined ? [] : [systemBinding])]
        .map((binding) => [binding.name, binding])) });
    const previous = ordinaryHostedBuild && receivingObservers.size === 0 ? undefined : receiving_position(composition);
    const beforeDocuments = new Map(previous === undefined ? [] : [...composition.bindings.values()]
      .filter(binding => binding.mode === "document")
      .map(binding => [binding.identity, receiving_document_version(binding)] as const));
    const documents = capture_observed_documents(afterStates);
    const documentState: LiveMapAggregateRestore["documentState"] = identity => documents.get(identity);
    let publishReceiving: (() => void) | undefined;
    if (previous !== undefined) {
      const changes: ReceivingDocumentConsequence[] = [];
      const graph = Object.freeze([]), css = Object.freeze([]);
      for (const [index, binding] of projectedBindings.entries()) {
        const state = projectedStates[index];
        if (binding.mode !== "document" || state === undefined) continue;
        const before = beforeDocuments.get(binding.identity), after = receiving_document_version(binding, state);
        beforeDocuments.delete(binding.identity);
        const reset = before === undefined || before.root !== after.root || before.overlay !== after.overlay
          || previous.authority.incarnationId !== snapshot.authority.incarnationId;
        changes.push(Object.freeze({ before, after, graph, css, ...(reset ? { reset: true as const } : {}) }));
      }
      for (const before of beforeDocuments.values()) changes.push(Object.freeze({ before, graph, css, reset: true }));
      const events = Object.freeze({ before: Object.freeze(previousDescriptors.shared), after: Object.freeze(incoming.shared),
        resetLibraries: Object.freeze([...resetEvents]) });
      publishReceiving = seal_receiving_publication(delivery?.terminalWithdrawal ? "withdrawal" : "cut",
        previous, changes, events, checkGrant, delivery, { composition: nextComposition, mapRevision: revision,
          strict: { generation: generation + 1, identity: identityGeneration + 1 } });
    }
    const installTopology = prepareTopology?.(projectedBindings);
    const event = Object.freeze({
      previousRevision,
      revision,
      libraries: Object.freeze(candidates.filter(candidate => candidate.retained && !candidate.continues)
        .map(candidate => candidate.state.identity)),
      changedLibraries, documentState,
      continuity: "same-epoch" as const,
    });
    const installedStates = [...localStates, ...candidates.map(candidate => candidate.state)];
    const applicationBindings = nextBindings.filter(binding => binding.scope === undefined);
    const continuity = candidates.filter(candidate => !candidate.continues)
      .map(({ state }) => [state.identity, Object.freeze({})] as const);

    // Finish consequence and facade preparation before changing either cursor.
    checkRestore();
    transitionController.invalidate();
    mapIdentityEpoch.install(ledger);
    identityGeneration += 1;
    for (const [index, candidate] of candidates.entries()) {
      if (candidate.changed) Object.assign(candidate.state, projectedStates[index]);
    }
    for (const [identity, token] of continuity) projectedCaptureContinuity.set(identity, token);
    for (const identity of retired) {
      projectedCaptureContinuity.delete(identity);
      release_library_subscriptions(identity);
    }
    libraryRegistry.replace(installedStates);
    systemState.root = composedRoot;
    hostedRegistry = nextRegistry;
    libraryRegistry.installBindings(applicationBindings);
    mapRevision = revision;
    hostedFence = documentAuthorityFence = nextFence;
    clientComposition = nextComposition;
    for (const state of installedStates) mark_quad_document_root(state.root, state.documentQuads);
    const installed = () => {
      const publishRetirements = installTopology?.();
      publishInstalledPosition();
      if (publishRetirements !== undefined) transitionController.runUnmanaged(publishRetirements);
    };
    const deliver = () => {
      if (semanticChanged) deliver_livemap_observers(aggregateRestoreObservers, observer => observer(event), "restore");
      publishAuthorityPosition(event.revision);
      publishReceiving?.();
    };
    if (!ordinaryHostedBuild && publishReceiving !== undefined) localReception!.publish(installed, deliver);
    else enqueuePublication(deliver, installed);
  }

  function replay_client_hosted_aggregate(input: PortableAggregateCommit | PrivateScopedAggregateCommit,
    authorityRev?: number, scoped = false, assertAcceptance?: () => void, delivery?: ReceivingDelivery): LiveMapAggregateCommit {
    // Capture before any input traps, getters, enumeration or serialization.
    const managementOwner = transitionController.managedExecutionOwner();
    const checkManagement = managementOwner === undefined ? undefined
      : transitionController.captureManagementFence(managementOwner);
    const composition = clientComposition;
    const assertManagementCurrent = () => {
      checkManagement?.();
      assertAcceptance?.();
      checkManagement?.();
      if (composition !== clientComposition) throw new Error("Echo receiving authority position changed during preparation.");
    };
    if (composition === undefined || managementOwner === undefined || managementOwner !== clientManagementOwner) {
      throw new Error("Hosted receiving requires the managed Echo projection.");
    }
    const hosted = require_hosted_state();
    const systemState = interaction_state();
    let decoded: readonly (import("./livemap.hosted.js").DecodedHostedOperation & Readonly<{
      scoped?: import("./livemap.document.scoped-effects.js").DocumentScopedEffect;
      flat?: DocumentFlatEffect;
    }>)[];
    if (scoped) {
      if ("format" in input) throw new Error("Invalid private scoped receiving envelope.");
      decoded = decode_private_scoped_aggregate_commit(input, composition.registry, composition.bindings);
    } else {
      if (!("format" in input)) throw new Error("Private scoped delivery remains inactive.");
      decoded = decode_portable_aggregate_commit(input, composition.registry, composition.bindings);
    }
    if (input.authority.logicalMapId !== hosted.fence.logicalMapId
      || input.authority.incarnationId !== hosted.fence.incarnationId) {
      throw new Error("Hosted client commit authority fence is incompatible.");
    }
    if (authorityRev !== composition.revision || input.prevRev !== authorityRev) {
      throw new LiveMapRevError(input.prevRev, authorityRev ?? -1);
    }
    let replaySharedRoot: HsonNode | undefined;
    let replayComposedDescriptors: OrderedProjectedValue | undefined;
    const receivingEffects = new Map<LiveMapAggregateWrite, import("./livemap.document.scoped-effects.js").DocumentScopedEffect>();
    const receivingFlat = new Map<LiveMapLibraryIdentity, DocumentFlatEffect>();
    const receivingProvenance = new Map<LiveMapAggregateWrite | DocumentFlatEffect, ReceivingReplayProvenance>();
    const writes: LiveMapAggregateWrite[] = decoded.map((entry): LiveMapAggregateWrite =>
      with_livemap_replay_operation_index(entry.operationIndex, () => {
        const operationIndex = entry.operationIndex;
        if (entry.flat !== undefined) {
          receivingFlat.set(entry.library.identity as LiveMapLibraryIdentity, entry.flat);
          receivingProvenance.set(entry.flat, Object.freeze({ operationIndex }));
        }
        if (entry.css !== undefined) {
          const write: LiveMapAggregateWrite = Object.freeze({ target: aggregate_target(entry.library.identity as LiveMapLibraryIdentity, []),
            kind: "css", operation: entry.css });
          if (entry.scoped !== undefined) receivingEffects.set(write, entry.scoped);
          return write;
        }
        const path = "path" in entry.semantic ? entry.semantic.path : (
          "target" in entry.semantic ? entry.semantic.target.path : []
        );
        const target = entry.library.scope === "hson-internal"
          ? aggregate_system_target(entry.library.identity as LiveMapSystemIdentity, path)
          : aggregate_target(entry.library.identity as LiveMapLibraryIdentity, path);
        if (entry.library.scope === "hson-internal" && entry.projected !== undefined) {
          const current = replayComposedDescriptors ?? project_live_path(systemState.root, ["descriptors"]);
          if (current === undefined) throw new Error("Client interaction descriptors are unavailable.");
          const classify = (name: string): "shared" | "local" | undefined => {
            const binding = hosted.byName.get(name);
            if (binding?.mode !== "document" || binding.scope !== undefined) return undefined;
            return composition.bindings.has(name) ? "shared" : "local";
          };
          const partitions = partition_interaction_descriptors(current, classify);
          replaySharedRoot ??= projected_value_to_hson_root(ordered_projected_object([["descriptors", ordered_projected_array(partitions.shared)]]));
          plan_received_data_operation(replaySharedRoot, entry.projected, operationIndex, "system");
          const incoming = project_live_path(replaySharedRoot, ["descriptors"]);
          if (incoming === undefined) throw new Error("Authority interaction descriptors are unavailable.");
          const incomingPartition = partition_interaction_descriptors(incoming, classify);
          if (incomingPartition.local.length > 0) throw new Error("Authority interaction replay contains a local subject.");
          const merged = merge_interaction_descriptors(incomingPartition.shared, partitions.local);
          const transformed: LiveMapProjectedDataOp = Object.freeze({
            kind: "replace", path: ["descriptors"], prev: current, next: merged,
          });
          replayComposedDescriptors = merged;
          return Object.freeze({ target: aggregate_system_target(systemState.identity, ["descriptors"]),
            kind: "replay-data", operation: transformed });
        }
        if (entry.projected !== undefined) return Object.freeze({ target, kind: "replay-data", operation: entry.projected });
        if (entry.graph === undefined || entry.graph.op === "ensure-quid") {
          throw new Error("Hosted client event contains an identity-only operation.");
        }
        const write: LiveMapAggregateWrite = Object.freeze({ target, kind: "graph", operation: entry.graph });
        if (entry.scoped !== undefined) receivingEffects.set(write, entry.scoped);
        return write;
      }));
    writes.forEach((write, index) => {
      const { operationIndex, projected } = decoded[index]!;
      // Composition changes the prepared instruction, not the submitted
      // contribution. Keep both bound to the same authenticated source record.
      receivingProvenance.set(write, Object.freeze({ operationIndex, projected }));
    });
    if (composition !== clientComposition) throw new Error("Echo receiving projection changed during decoding.");
    const receiving = ordinaryHostedBuild && receivingObservers.size === 0 ? undefined : {
      checkGrant: checkManagement!, delivery,
      eventOperations: Object.freeze(decoded.flatMap(({ library, projected, operationIndex: index }) =>
        library.scope === "hson-internal" && projected !== undefined ? [Object.freeze({ index, effect: projected })] : [])),
    };
    const transition = prepare_authority_transition(writes, true, false, receivingEffects,
      input.rev, assertManagementCurrent, receivingFlat, receivingProvenance, undefined, receiving);
    return transitionController.acceptAuthority(transition).commit;
  }

  if (names !== undefined) configure_libraries(names);
  const initialReserved = new Set<string>();
  const initialPayloads = document_material_payloads(registry.flatMap(entry => entry.document === undefined ? [] : [entry.document]));
  registry.forEach((entry, index) => {
    const state = states[index];
    if (state === undefined) throw new Error("Incomplete initial Library registry.");
    if (entry.document === undefined) return;
    bind_initial_document(state, entry.document, initialReserved, { identityOwner: mapIdentityEpoch.owner, assertCurrent: capture_fence() }, initialPayloads);
    mark_quad_document_root(state.root, state.documentQuads);
  });
  if (initialReserved.size) {
    mapIdentityEpoch.install(stage_livemap_identity_epoch(mapIdentityEpoch.issued(), [], initialReserved));
    identityGeneration += 1;
  }

  const receivingAuthority: ReceivingLiveMapAuthority = {
    libraries: () => Object.freeze(libraryRegistry.all().map((library) => library.identity)),
    revision: () => mapRevision,
    libraryBindings: libraryRegistry.bindings,
    libraryBinding: libraryRegistry.binding,
    interactionSystem: () => {
      const state = interaction_state();
      if (state.key !== INTERACTION_RESERVED_LIBRARY_KEY) throw new Error("LiveMap lacks the required canonical interaction binding.");
      return state.identity;
    },
    systemRoot: (system) => require_system(system).root,
    hostedRegistry: () => portable_registry_state().registry,
    hostedPosition: () => {
      const hosted = require_hosted_state();
      return Object.freeze({ authority: hosted.fence, revision: mapRevision, registryDigest: hosted.registry.digest });
    },
    captureManagementFence: (owner) => transitionController.captureManagementFence(owner),
    captureManagedRestorationFence: capture_managed_restoration_fence,
    configureClientComposition: configure_client_composition,
    clientProjection: () => clientComposition === undefined ? undefined : Object.freeze({
      authority: clientComposition.authority,
      registry: clientComposition.registry,
      revision: clientComposition.revision,
      libraries: Object.freeze([...clientComposition.bindings.keys()]),
    }),
    stylesheet,
    claimClientDocumentHandoff: (owner, projection) => {
      if (claimInitialHandoff === undefined) throw new Error("Receiving handoff requires an initial client composition.");
      return claimInitialHandoff(owner, projection);
    },
    restoreClientHostedManaged: (owner, snapshot, prepareTopology, scoped, assertAcceptance, delivery) => transitionController.runManaged(
      owner,
      () => restore_client_projection(snapshot, prepareTopology, scoped, assertAcceptance, delivery),
    ),
    replayClientHostedManaged: (owner, commit, authorityRev, scoped, assertAcceptance, delivery) => transitionController.runManaged(
      owner,
      () => replay_client_hosted_aggregate(commit, authorityRev, scoped, assertAcceptance, delivery),
    ),
    publishReceivingTopology: (owner, token, delivery) => {
      try {
        const checkGrant = transitionController.captureManagementFence(owner);
        const topology = current_receiving_topology(token);
        receivingTopologies.delete(token);
        if (topology !== undefined) {
          const deliver = seal_receiving_publication("topology", topology.before, topology.documents, topology.events, checkGrant, delivery);
          if (!ordinaryHostedBuild) localReception!.publish(() => {}, deliver);
          else enqueuePublication(deliver);
        }
      } catch (cause) {
        report_livemap_observer_failure("receiving-topology", cause);
      }
    },
    advanceHostedProgressManaged: (owner, input, assertAcceptance, delivery, token) => transitionController.runManaged(owner, () => {
      const assertCurrent = capture_managed_restoration_fence(owner);
      const checkGrant = transitionController.captureManagementFence(owner);
      const composition = clientComposition;
      if (composition === undefined) throw new Error("Hosted progress requires a composed receiver.");
      const { fence } = require_hosted_state();
      const progress = Object.freeze({ logicalMapId: input.logicalMapId, incarnationId: input.incarnationId,
        registryDigest: input.registryDigest, prevRev: input.prevRev, rev: input.rev });
      if (progress.logicalMapId !== fence.logicalMapId || progress.incarnationId !== fence.incarnationId
        || progress.registryDigest !== composition.registry.digest) {
        throw new Error("Hosted authority progress fence is incompatible.");
      }
      if (!Number.isSafeInteger(progress.prevRev) || !Number.isSafeInteger(progress.rev) || progress.prevRev !== composition.revision
        || progress.rev !== progress.prevRev + 1) {
        throw new LiveMapRevError(progress.prevRev, composition.revision);
      }
      assertAcceptance?.();
      assertCurrent();
      const topology = current_receiving_topology(token);
      const publicationKind = token === undefined ? "progress" : "topology";
      const previous = ordinaryHostedBuild && receivingObservers.size === 0 ? undefined
        : token === undefined ? receiving_position(composition) : topology?.before;
      const nextComposition = Object.freeze({ ...composition, revision: progress.rev });
      const publishReceiving = previous === undefined ? undefined : seal_receiving_publication(publicationKind,
        previous, topology?.documents ?? [], topology?.events, checkGrant, delivery,
        { composition: nextComposition, mapRevision,
          strict: { generation: transitionController.generation, identity: identityGeneration } });
      assertAcceptance?.();
      assertCurrent();
      if (token != null) receivingTopologies.delete(token);
      clientComposition = nextComposition;
      if (!ordinaryHostedBuild && publishReceiving !== undefined) {
        localReception!.publish(publishInstalledPosition, publishReceiving);
        return progress.rev;
      }
      publishInstalledPosition();
      if (publishReceiving !== undefined) enqueuePublication(publishReceiving);
      return progress.rev;
    }),
    currentReceivingDocument: name => {
      const composition = clientComposition;
      const binding = composition?.bindings.get(name);
      if (composition === undefined || clientManagementOwner === undefined || binding?.mode !== "document") return undefined;
      return { position: receiving_position(composition), document: receiving_document_version(binding) };
    },
    observeReceivingConsequences: observer => {
      receivingObservers.add(observer);
      return () => { receivingObservers.delete(observer); };
    },
    observeAuthorityPosition: (listener, phase = "published", library) => subscribe(aggregatePositionObservers,
      Object.freeze({ phase, listener: revision => {
        if (library === undefined || libraryRegistry.get(library) !== undefined) listener(revision);
      } }), library),
    claimManagement: (owner) => {
      if (executableQueries !== undefined) throw new Error("Release executable Queries before assigning a LiveMap authority.");
      transitionController.claimManagement(owner, () => Promise.reject(new LiveMapTransitionError(
        "LIVEMAP_MANAGED_MUTATION_REJECTED",
        "Aggregate LiveMap mutation is controlled by an exclusive Locus authority.",
      )));
      if (clientComposition !== undefined) clientManagementOwner = owner;
    },
    releaseManagement: (owner) => {
      transitionController.releaseManagement(owner);
      if (!ordinaryHostedBuild && clientManagementOwner === owner) localReception!.endTurn();
      if (clientManagementOwner === owner) { releaseInitialHandoff(); clientManagementOwner = undefined; }
    },
  };
  if (!ordinaryHostedBuild) {
    const requalify: NonNullable<ReceivingLiveMapAuthority["requalify"]> =
      (borrow, previous, prior, version, observe) => localReception?.requalify(borrow, previous, prior, version, observe);
    Object.assign(receivingAuthority, { requalify });
  }
  let aggregateAuthority: ReceivingLiveMapAuthority;
  if (ordinaryHostedBuild || receivingOnly) {
    aggregateAuthority = Object.freeze(receivingAuthority);
  } else {


    /** Read the stable candidate only while its original preparation is current. */
    function prepare_hosted_publication(transition: PreparedLiveMapAuthorityTransition,
      receiveTopology?: HostedTopologyPreparation["receive"]): HostedAggregateCommit {
      const assertCurrent = () => transitionController.assertPreparedAuthority(transition);
      assertCurrent();
      if (clientComposition !== undefined) throw new Error("Receiving transitions cannot publish Locus authority evidence.");
      const hosted = pendingHostedPublication.get(transition)?.(receiveTopology === undefined ? undefined
        : { assertCurrent, receive: receiveTopology });
      if (hosted === undefined) throw new Error("Prepared Locus publication evidence is unavailable.");
      transitionController.assertPreparedAuthority(transition);
      return hosted;
    }

    function assert_uncomposed_mutation_allowed(): void {
      // Client composition survives release of the temporary management lease.
      if (clientComposition !== undefined) throw new LiveMapTransitionError(
        "LIVEMAP_MANAGED_MUTATION_REJECTED",
        "Client-composed LiveMap mutation requires Echo authority.",
      );
      transitionController.assertPublicMutationAllowed();
    }

    /** One map-wide, non-revisioned identity installation shared by every Library. */
    function transact_local_identity(
      library: LiveMapLibraryState,
      quid: string,
      installOverlay: () => void,
      restoreOverlay: () => void,
      participant?: LiveMapRuntimeIdentityParticipant,
    ): void {
      if (clientComposition !== undefined) localReception!.assertLocal();
      transitionController.assertLocalIdentityAllowed();
      if (library.validation !== undefined) throw new Error("Part definitions cannot acquire runtime subject identity.");
      if (localIdentityTransactionActive) throw new Error("A LiveMap local identity transaction is already active.");
      const before = aggregate_quid_locations(libraryRegistry.all());
      if (before.has(quid) || mapIdentityEpoch.issued().has(quid)) {
        throw new Error("LiveMap-wide local QUID candidate was already issued.");
      }
      const nextLedger = stage_livemap_identity_epoch(
        mapIdentityEpoch.issued(),
        before.keys(),
        [...before.keys(), quid],
      );
      const revision = mapRevision;
      const generation = identityGeneration;
      const currentRoot = library.root;
      const currentOverlay = library.documentOverlay ?? library.projectedOverlay;
      localIdentityTransactionActive = true;
      let reservation: ReturnType<LiveMapRuntimeIdentityParticipant["preflight"]> | undefined;
      let overlayInstalled = false;
      let claimApplied = false;
      try {
        reservation = participant?.preflight();
        if (mapRevision !== revision || identityGeneration !== generation
          || library.root !== currentRoot
          || (library.documentOverlay ?? library.projectedOverlay) !== currentOverlay) {
          throw new Error("LiveMap local identity preflight became stale.");
        }
        reservation?.apply();
        claimApplied = reservation !== undefined;
        installOverlay();
        overlayInstalled = true;
        participant?.realize();
        // All fallible local claims and projections are complete before the
        // monotonic issued ledger and generation become visible.
        mapIdentityEpoch.install(nextLedger);
        identityGeneration += 1;
      } catch (cause) {
        if (overlayInstalled) restoreOverlay();
        reservation?.rollback();
        if (claimApplied) participant?.rollbackRealization();
        throw cause;
      } finally {
        reservation?.release();
        localIdentityTransactionActive = false;
      }
    }

    function acquire_local_document_identity(
      libraryIdentity: LiveMapLibraryIdentity,
      path: LiveMapDocumentPath,
      quid: string,
      participant?: LiveMapRuntimeIdentityParticipant,
    ): void {
      const library = require_library(libraryIdentity);
      if (library.mode !== "document") throw new Error("Local document identity requires a document Library.");
      const endpoint = resolve_document_path(library.root, "document", path);
      if (!is_ordinary_element_node(endpoint)) throw new Error("Local document identity target is ineligible.");
      const previous = require_document_overlay(library.documentOverlay);
      if (previous.quidAtPath(path) !== undefined) throw new Error("Local document identity target is already claimed.");
      const next = register_livemap_document_identity_at_path(previous, quid, path).overlay;
      const amendments: Array<readonly [ObservedDocuments, NonNullable<ReturnType<LiveMapAggregateRestore["documentState"]>>]> = [];
      const observed = participant?.documentPosition;
      if (observed !== undefined) {
        // A settled unrelated commit may have advanced the map without touching
        // the mount. Start from the exact realized root, then require every
        // pending transition to link that root and the next revision.
        let position: number | undefined;
        let lastRoot = observed.root;
        for (const [commit, { documents, nativePredecessors }] of documentStateByAggregate) {
          if (commit.rev <= observed.revision) continue;
          const state = documents.get(libraryIdentity);
          if (state === undefined || (position !== undefined && commit.prevRev !== position)
            || (nativePredecessors?.get(libraryIdentity) ?? state.root) !== lastRoot) break;
          for (const operation of documentCommitByAggregate.get(commit)?.get(libraryIdentity)?.ops ?? []) {
            const effect = document_path_effect_for_graph_operation(operation);
            if (effect !== undefined && transform_document_path(path, effect).kind !== "unchanged") {
              throw new Error("Local Document identity requires current subject correspondence.");
            }
          }
          const overlay = state.overlay === previous ? next : register_livemap_document_identity_at_path(state.overlay, quid, path).overlay;
          amendments.push([documents, Object.freeze({ root: state.root, overlay })]);
          position = commit.rev;
          lastRoot = state.root;
        }
        if ((position ?? observed.revision) !== mapRevision || lastRoot !== library.root) {
          throw new Error("Local Document identity requires current subject correspondence.");
        }
      }
      transact_local_identity(
        library,
        quid,
        () => { library.documentOverlay = next; },
        () => { library.documentOverlay = previous; },
        participant,
      );
      for (const [documents, state] of amendments) documents.set(libraryIdentity, state);
    }

    function acquire_local_projected_identity(
      libraryIdentity: LiveMapLibraryIdentity,
      path: LivePath,
      quid: string,
    ): void {
      const library = require_library(libraryIdentity);
      if (library.mode === "document") throw new Error("Local data identity requires a data Library.");
      const endpoint = resolve_value_node(library.root, path);
      if (endpoint === undefined || !is_livemap_projected_identity_target(endpoint)) {
        throw new Error("Local data identity target is ineligible.");
      }
      const previous = require_projected_overlay(library.projectedOverlay);
      if (previous.quidAtPath(path) !== undefined) throw new Error("Local data identity target is already claimed.");
      const next = register_livemap_projected_identity_at_path(previous, quid, path);
      transact_local_identity(
        library,
        quid,
        () => { library.projectedOverlay = next; },
        () => { library.projectedOverlay = previous; },
      );
    }

    function prepare_retirement(selection: LiveMapRetirementSelection,
      writes: readonly LiveMapAggregateWrite[] = [], owner?: object): PreparedLiveMapAuthorityTransition {
      assert_uncomposed_mutation_allowed();
      const management = owner === undefined ? transitionController.captureManagementPosition()
        : transitionController.captureManagementFence(owner);
      const position = capture_fence(), generation = transitionController.generation;
      const assertCurrent = () => {
        management(); position();
        if (owner === undefined) transitionController.runUnmanaged(assert_uncomposed_mutation_allowed);
        else transitionController.runManaged(owner, assert_uncomposed_mutation_allowed);
        if (generation !== transitionController.generation) throw new Error("LiveMap retirement preparation is stale.");
      };
      const selectedLibraries = selection.libraries, selectedQueries = selection.queries;
      const libraryCount = selectedLibraries.length, queryCount = selectedQueries.length;
      if (!Number.isSafeInteger(libraryCount) || libraryCount < 0 || libraryCount > libraryRegistry.size()
        || !Number.isSafeInteger(queryCount) || queryCount < 0 || queryCount > QUERY_MAX_MEMBERS
        || libraryCount + queryCount === 0) throw new Error("LiveMap retirement selection is outside its allowed bounds.");
      const libraries = new Map<LiveMapLibraryIdentity, LiveMapLibraryBinding>();
      for (let index = 0; index < libraryCount; index += 1) {
        const binding = selectedLibraries[index];
        if (binding === undefined || libraryRegistry.namedBinding(binding.name) !== binding || libraries.has(binding.identity)) {
          throw new Error("LiveMap retirement requires a distinct current Library binding.");
        }
        libraries.set(binding.identity, binding);
      }
      const queryChanges: Extract<QueryChange, { kind: "retire" }>[] = [];
      for (let index = 0; index < queryCount; index += 1) {
        const query = selectedQueries[index];
        if (query === undefined) throw new Error("LiveMap retirement requires a current Query lifetime.");
        queryChanges.push(Object.freeze({ kind: "retire", name: query.name, lifetime: query.lifetime }));
      }
      const retirement = Object.freeze({
        libraries: Object.freeze([...libraries.values()]),
        queries: Object.freeze(queryChanges.map(({ name, lifetime }) => Object.freeze({ name, lifetime }))),
      });
      const suffix = Object.freeze([...writes]);
      assertCurrent();
      return prepare_authority_transition(suffix, false, true, undefined, undefined, assertCurrent,
        undefined, undefined, queryChanges, undefined, retirement);
    }

    function commit_document_operation<TOp extends LiveMapGraphOp>(
      libraryIdentity: LiveMapLibraryIdentity,
      operation: TOp,
    ): LiveMapGraphCommit<TOp> {
      const library = require_library(libraryIdentity);
      if (library.mode !== "document" || library.documentOverlay === undefined) {
        throw new Error("Aggregate document mutation requires one document library.");
      }
      let transition: PreparedLiveMapAuthorityTransition;
      try {
        transition = prepare_authority_transition([{
          target: aggregate_target(libraryIdentity, document_operation_path(operation)), kind: "graph", operation,
        }]);
      } catch (cause) {
        if (cause instanceof LiveMapIdentityEpochError && cause.code === "SAME_EPOCH_QUID_REUSE") {
          throw new LiveMapDocumentMutationError(
            "DOCUMENT_IDENTITY_REUSE",
            operation.op,
            "a retired QUID cannot identify unrelated content in the same LiveMap epoch",
            { cause },
          );
        }
        throw cause;
      }
      const accepted = transitionController.acceptAuthority(transition).commit;
      const documentCommit = documentCommitByAggregate.get(accepted)?.get(library.identity);
      if (documentCommit !== undefined) return documentCommit as LiveMapGraphCommit<TOp>;
      return Object.freeze({
        changed: false,
        prevRev: accepted.prevRev,
        rev: accepted.rev,
        ops: Object.freeze([]),
      });
    }

    function read_installed_part(collection: string, member: string) {
      const binding = libraryRegistry.namedBinding(collection);
      const selected = binding?.validation === PART_COLLECTION_VALIDATION
        ? read_admitted_part_member(project_installed_data(binding.identity, [member]), member) : undefined;
      if (selected === undefined) throw new Error(`Unknown Part member ${JSON.stringify([collection, member])}.`);
      return selected;
    }

    function prepare_query_members(members: readonly AuthoredQueryMember[],
      pending: ReadonlyMap<string, LiveMapLibraryState> = new Map()): readonly QueryChange[] {
      return establish_authored_queries(members, name => {
        const binding = libraryRegistry.namedBinding(name);
        const state = pending.get(name) ?? (binding === undefined ? undefined : libraryRegistry.get(binding.identity));
        return eligible_query_data(state) ? state.identity : undefined;
      });
    }

    function prepare_add_libraries(definitions: readonly LibraryAddition[], clientLocal = false, entryManagementFence?: () => void,
      parts: readonly (PartLibraryCandidate | undefined)[] = [],
      replayedInteractions?: LiveMapLibraryAddOperation["operation"]["interactionAdds"],
      queryMembers: readonly AuthoredQueryMember[] = []): Readonly<{
      transition: PreparedLiveMapAuthorityTransition;
      identities: readonly LiveMapLibraryIdentity[];
    }> {
      if (clientLocal) {
        localReception?.assertLocal();
        if (clientComposition === undefined) throw new Error("Client-local topology admission requires a composed LiveMap.");
      } else transitionController.assertPublicMutationAllowed();
      const executionOwner = transitionController.managedExecutionOwner();
      const assertManagementCurrent = entryManagementFence ?? (executionOwner === undefined
        ? transitionController.captureManagementPosition()
        : transitionController.captureManagementFence(executionOwner));
      assertManagementCurrent?.();
      const managementGeneration = transitionController.generation;
      const prevRev = mapRevision;
      if (queryMembers.length !== 0 && clientComposition !== undefined) {
        throw new Error("Query admission requires the originating LiveMap authority.");
      }
      if (definitions.length === 0) {
        if (queryMembers.length === 0) throw new Error("LiveMap topology batch is empty.");
        const changes = prepare_query_members(queryMembers);
        return Object.freeze({
          transition: prepare_authority_transition([], false, undefined, undefined, undefined, assertManagementCurrent,
            undefined, undefined, changes),
          identities: Object.freeze([]),
        });
      }
      assert_livemap_library_count(libraryRegistry.size() + definitions.length);
      for (const { name } of definitions) assert_livemap_library_name(name);
      const generation = identityGeneration;
      const reserved = new Set<string>();
      // The managed source-definition entry marks authored ingress. Canonical
      // topology replay/projection never carries that private marker.
      const assertSourcesCurrent = capture_fence();
      const defined = new Map(definitions.map((definition, index) => [definition.name, { definition, part: parts[index] }]));
      const readPart = (collection: string, member: string) => {
        const pending = defined.get(collection), definition = pending?.definition;
        const binding = libraryRegistry.namedBinding(collection);
        const source = definition === undefined ? binding === undefined ? undefined : require_library(binding.identity) : definition;
        const mode = definition === undefined ? binding?.mode : classify_live_root_mode(definition.root, definition.family);
        if (source === undefined) throw new Error(`Unknown Part collection ${JSON.stringify(collection)}.`);
        if (mode !== "data-object" || source.validation === undefined) {
          throw new Error(`Library ${JSON.stringify(collection)} is not a governed Part collection; register it with definition: { parts }.`);
        }
        const part = pending?.part !== undefined ? read_admitted_part(pending.part.value, member)
          : definition === undefined && binding !== undefined ? read_admitted_part_member(project_installed_data(binding.identity, [member]), member)
          : validate_data_library(source.root, mode, source.validation)?.find(part => part.key === member);
        if (part === undefined) throw new Error(`Unknown Part member ${JSON.stringify([collection, member])}.`);
        return part;
      };
      let preview: ReadMaintainedValue | undefined;
      const dataDefinitions = definitions.filter(definition => definition.family === "data" && definition.validation === undefined);
      definitions = definitions.map(definition => {
        if (definition.authored !== true || definition.family !== "document") return definition;
        const sourceAuthoring = authoring?.();
        if (sourceAuthoring === undefined) throw new Error("Document source authoring is unavailable for this Library.");
        const quads = own_document_quads(definition);
        const { quads: _quads, ...ordinary } = definition;
        return { ...ordinary, ...sourceAuthoring.realize(definition.name, { root: definition.root, quads }, readPart, reference =>
          (preview ??= preview_maintained_values(queryMembers, queries, dataDefinitions, query_data_identity, query_data_root))(reference)) };
      });
      assertSourcesCurrent();
      const candidateAuthority = { identityOwner: mapIdentityEpoch.owner, assertCurrent: () => {
        assertManagementCurrent?.();
        assertSourcesCurrent();
        if (transitionController.generation !== managementGeneration) throw new Error("Library admission management changed.");
      } };
      const qualifiedDocuments = definitions.map(definition => definition.family !== "document" ? undefined
        : take_qualified_document_material(qualify_document_material(definition, `LiveMap Library ${JSON.stringify(definition.name)}`,
          "portable", { css: definition.css === undefined ? undefined : encode_portable_document_stylesheet(definition.css) })));
      const foreignPayloads = document_material_payloads(qualifiedDocuments.filter(document => document !== undefined));
      const prepared = definitions.map((definition, index) => {
        const { name, root, hsonSchema, family } = definition;
        const validation = own_data_library_validation(definition);
        const document = qualifiedDocuments[index];
        if (document !== undefined) {
          assert_data_library_validation(validation, "document", undefined, hsonSchema);
          const state = make_livemap_library(document.graph, hsonSchema);
          const css = bind_initial_document(state, document, reserved, candidateAuthority, foreignPayloads);
          candidateAuthority.assertCurrent();
          return Object.freeze({ name, state, hsonSchema, css });
        }
        const part = parts[index];
        const operation = `LiveMap Library ${JSON.stringify(name)}`;
        const qualifiedData = validation === undefined
          ? take_qualified_data_material(qualify_data_material(root, hsonSchema, operation, true)) : undefined;
        const graph = qualifiedData ?? part?.graph ?? prepare_livemap_root(admit_public_livemap_root(root, family, operation), family);
        if (qualifiedData === undefined) {
          must_hson_schema_family(hsonSchema, family);
          must_hson_schema_root(hsonSchema, graph.root);
        }
        if (part === undefined) validate_data_library(graph.root, graph.mode, validation);
        assert_data_library_validation(validation, graph.mode, undefined, hsonSchema);
        if (has_part_connector(graph.root)) throw new Error("Canonical Library admission cannot contain construction connectors.");
        if (definition.compositionStyles !== undefined || definition.compositionScopes !== undefined) {
          throw new Error("Part styles require a document candidate.");
        }
        if (own_document_scopes(definition) !== undefined) throw new TypeError("Initial scopes require a document Library.");
        if (definition.css !== undefined) throw new TypeError("Initial CSS requires a document Library.");
        decode_document_quads(own_document_quads(definition), graph.root, graph.mode);
        candidateAuthority.assertCurrent();
        return Object.freeze({ name, state: make_livemap_library(graph, hsonSchema, validation), hsonSchema, css: undefined });
      });
      const existingBindings = libraryRegistry.all().map((state) => {
        const binding = libraryRegistry.binding(state.identity);
        if (binding === undefined) throw new Error("LiveMap Library binding is unavailable.");
        return binding;
      });
      const newBindings = prepared.map(({ name, state, hsonSchema }): LiveMapLibraryBinding => Object.freeze({
        name, identity: state.identity, mode: state.mode, schema: hsonSchema,
        ...(state.validation === undefined ? {} : { validation: state.validation }),
      }));
      const application = [...existingBindings, ...newBindings];
      const names = new Set(application.map(binding => binding.name));
      if (names.size !== application.length || names.has(INTERACTION_RESERVED_LIBRARY_KEY)) {
        throw new Error("LiveMap Library name is duplicated or reserved.");
      }
      const pendingStates = new Map(prepared.map(({ name, state }) => [name, state]));
      const queryNames = new Set([...queries].filter(([, query]) => query.plan.kind !== "information").map(([name]) => name)
        .concat(queryMembers.filter(member => !("information" in member)).map(member => member.name)));
      const nextMaintainedData = bind_maintained_data(definitions, name => {
        const pending = pendingStates.get(name);
        return pending === undefined ? query_data_identity(name) : eligible_query_data(pending) ? pending.identity : undefined;
      }, queryNames, maintainedData);
      const nextOccurrences = bind_data_occurrences(definitions,
        name => pendingStates.get(name)?.identity ?? libraryRegistry.namedBinding(name)?.identity, queryNames, maintainedOccurrences);
      assert_occurrence_query_names(nextOccurrences, queryNames);
      let nextQueries = queries;
      if (nextMaintainedData !== maintainedData || queryMembers.length > 0) {
        const roots = new Map([...pendingStates.values()].filter(eligible_query_data).map(state => [state.identity, state.root]));
        nextQueries = verify_maintained_values(nextMaintainedData, queries, identity => roots.get(identity) ?? query_data_root(identity),
          prepare_query_members(queryMembers, pendingStates));
        executableQueries?.validateFallbacks(nextQueries);
      }
      let nextText: Map<LiveMapLibraryIdentity, readonly MaintainedDocumentText[]> | undefined;
      let nextRegions: Map<LiveMapLibraryIdentity, readonly MaintainedDocumentRegion[]> | undefined;
      const initialRegionInputs = hostedReceiverBuild ? undefined : new Map<MaintainedDocumentRegion, RegionInputs>();
      const pendingRoots = new Map(prepared.filter(({ state }) => eligible_query_data(state)).map(({ name, state }) => [name, state.root]));
      const readText = maintained_value_reader(nextQueries, name => {
        const identity = query_data_identity(name);
        return pendingRoots.get(name) ?? (identity === undefined ? undefined : query_data_root(identity));
      });
      for (const [index, definition] of definitions.entries()) {
        if (!definition.compositionText?.length && !definition.compositionRegions?.length) continue;
        const { state } = prepared[index]!;
        const overlay = require_document_overlay(state.documentOverlay);
        if (definition.compositionText?.length) {
          (nextText ??= new Map(documentText)).set(state.identity,
            attach_maintained_document_text(definition.compositionText, state.root, overlay, readText));
        }
        if (definition.compositionRegions?.length) {
          (nextRegions ??= new Map(documentRegions)).set(state.identity,
            attach_maintained_document_regions(definition.compositionRegions, state.root, overlay, readPart, readText, undefined,
              initialRegionInputs === undefined ? undefined : (region, inputs) => initialRegionInputs.set(region, inputs)));
        }
      }
      if (nextRegions !== undefined) assert_region_budget!(nextRegions);
      const attachments = definitions.flatMap(definition => (definition.compositionInteractions ?? [])
        .map(attachment => ({ library: definition.name, attachment })));
      const documentInteractions = definitions.flatMap(definition => definition.documentInteractions ?? []);
      const nextSystem = systemState ?? (prepared.some(({ state }) => state.mode === "document") ? new_system_state() : undefined);
      let nextSystemRoot = nextSystem?.root;
      let interactionAdds: LiveMapLibraryAddOperation["operation"]["interactionAdds"];
      if (attachments.length > 0 || documentInteractions.length > 0 || replayedInteractions !== undefined) {
        if (replayedInteractions !== undefined && !clientLocal && clientComposition !== undefined
          && !clientComposition.bindings.has(INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME)) {
          throw new Error("Projected Library interaction additions require the interactions feature.");
        }
        let additions: readonly OrderedProjectedValue[];
        if (replayedInteractions === undefined) {
          additions = [...documentInteractions, ...attachments.map(({ library, attachment }) => composed_interaction_value(library, attachment))];
        } else {
          if (attachments.length > 0 || documentInteractions.length > 0) throw new Error("Replayed Library interactions cannot carry authored sources.");
          const root = decode_hosted_root(replayedInteractions);
          admit_portable_hson_node(root, "Library interaction additions");
          additions = validate_interaction_state_internal(root);
          if (additions.length === 0) throw new Error("Library interaction additions are empty.");
        }
        const newDocuments = new Map(prepared.filter(({ state }) => state.mode === "document").map(({ name, state }) => [name, state.root]));
        const appended = ordered_projected_array(additions);
        validate_interaction_subjects(appended, name => newDocuments.has(name), (name, path) => {
          const root = newDocuments.get(name)!;
          if (!is_ordinary_element_node(resolve_document_path(root, "document", path))) {
            throw new Error("Library interaction subject must resolve to an admitted Document element.");
          }
        });
        const current = ordered_projected_array(interaction_descriptors_from_graph(nextSystemRoot!));
        const { shared, local } = partition_interaction_descriptors(current, name =>
          clientComposition === undefined || clientComposition.bindings.has(name) ? "shared" : "local");
        const combined = clientLocal ? merge_interaction_descriptors(shared, [...local, ...additions])
          : merge_interaction_descriptors([...shared, ...additions], local);
        const applicationByName = new Map(application.map(binding => [binding.name, binding]));
        validate_interaction_subjects(combined, name => applicationByName.get(name)?.mode === "document");
        nextSystemRoot = seal_livemap_graph(projected_value_to_hson_root(ordered_projected_object([["descriptors", combined]])));
        validate_interaction_state_internal(nextSystemRoot);
        if (replayedInteractions !== undefined) encode_hosted_root(nextSystemRoot);
        interactionAdds = encode_hosted_root(projected_value_to_hson_root(ordered_projected_object([["descriptors", appended]])));
      }
      if (nextOccurrences !== maintainedOccurrences || nextSystemRoot !== nextSystem?.root) {
        verify_occurrence_sources(nextOccurrences, nextSystemRoot);
      }
      let nextRegistry: HostedRegistry | undefined;
      const beforeActive = aggregate_quid_locations(libraryRegistry.all());
      const afterActive = aggregate_quid_locations([...libraryRegistry.all(), ...prepared.map((item) => item.state)]);
      const nextLedger = stage_livemap_identity_epoch(mapIdentityEpoch.issued(), beforeActive.keys(), afterActive.keys());
      const first = prepared[0];
      if (first === undefined) throw new Error("LiveMap topology batch is empty.");
      const topology = own_commit_description({
        library: first.name,
        operation: Object.freeze({ kind: "library-add" as const,
          libraries: Object.freeze(prepared.map(({ name, state, hsonSchema, css }) => Object.freeze({
            name,
            mode: state.mode,
            schema: hsonSchema.toHson(),
            ...(state.validation === undefined ? {} : { validation: state.validation }),
            root: encode_hosted_root(clone_hson_graph_without_quids(state.root)),
            ...(state.documentScopes === undefined ? (() => {
              const captured = portable_quads(state, nextLedger, css !== undefined);
              if (captured.css === undefined) return captured;
              const normalized = canonical_flat_correspondence(state.root, captured.css, captured.quads);
              return { css: normalized.css, ...(normalized.subjects.length ? { quads: normalized.subjects } : {}) };
            })()
              : (() => {
                const captured = capture_document_scoped_library({ owner: state.identity, root: state.root,
                  overlay: require_document_overlay(state.documentOverlay), issued: nextLedger, scopes: state.documentScopes,
                  stylesheet: state.stylesheet!, identityEffects: [], initialStyles: [], steps: [], changed: false,
                  effects: undefined, assertCurrent: candidateAuthority.assertCurrent });
                const portable = normalize_document_scoped_library_subjects(captured);
                return { documentContract: "scoped" as const, scopes: portable.scopes, css: portable.css };
              })()),
          }))),
          ...(interactionAdds === undefined ? {} : { interactionAdds }),
        }),
      });
      const buildTopology = (prepareTopology?: HostedTopologyPreparation): HostedAggregateCommit => {
        const hosted = require_hosted_state();
        const registry = make_hosted_registry([...application, system_binding(nextSystem ?? interaction_state())]);
        const result = make_hosted_topology_commit(hosted.fence, hosted.registry, registry, topology, prevRev, prepareTopology);
        nextRegistry = registry;
        return result;
      };
      const commit: LiveMapAggregateCommit = Object.freeze({
        kind: "aggregate", changed: true, prevRev, rev: prevRev + 1,
        operations: Object.freeze([]), topology,
      });
      let publicationQueued = false;
      const transition = transitionController.prepareAuthority({
        commit,
        assertManagementCurrent: clientLocal ? () => { assertManagementCurrent?.(); localReception!.assertLocal(); }
          : assertManagementCurrent,
        libraryModes: Object.freeze(prepared.map(({ state }) => state.mode)),
        release: () => {
          if (!publicationQueued) documentStateByAggregate.delete(commit);
          preparedSystemRoots.delete(transition);
          pendingHostedPublication.delete(transition);
        },
        baseStillCurrent: () => mapRevision === prevRev && identityGeneration === generation,
        install: () => {
          let realization: typeof queryRealization;
          if (!hostedReceiverBuild && queryRealization !== undefined) {
            const additions = new Map(prepared.map(({state}) => [state.identity, state]));
            realization = prepare_query_realization!(queryRealization.answers, nextQueries, nextText ?? documentText,
              identity => additions.get(identity)?.root ?? query_data_root(identity),
              identity => additions.get(identity) ?? libraryRegistry.get(identity)).realization;
          }
          mapIdentityEpoch.install(nextLedger);
          identityGeneration += 1;
          libraryRegistry.add(prepared.map(({ state }) => { mark_quad_document_root(state.root, state.documentQuads); return state; }));
          hostedRegistry = nextRegistry;
          libraryRegistry.installBindings(application);
          queries = nextQueries;
          queryWork = undefined;
          queryRealization = realization;
          maintainedData = nextMaintainedData;
          maintainedOccurrences = nextOccurrences;
          if (nextText !== undefined) documentText = nextText;
          if (nextRegions !== undefined) documentRegions = nextRegions;
          for (const [region, inputs] of initialRegionInputs ?? []) rememberRegionInputs(region, inputs);
          if (nextSystem !== undefined && nextSystemRoot !== undefined) {
            systemState = nextSystem;
            systemState.root = nextSystemRoot;
          }
          mapRevision = commit.rev;
          documentStateByAggregate.set(commit, { documents: capture_observed_documents() });
        },
        notify: (acceptedCommit) => {
          publicationQueued = true;
          // Additive projection evidence is sealed by afterInstall, before
          // these observers and the subsequent topology or progress message.
          const deliver = () => {
            try {
              aggregateAcceptedTransitions += 1;
              aggregatePublications += 1;
              deliver_livemap_observers(aggregateObservers, observer => observer(acceptedCommit), "commit");
              publishAuthorityPosition(acceptedCommit.rev);
            } finally { documentStateByAggregate.delete(acceptedCommit); }
          };
          if (!clientLocal && localReception && receivingObservers.size) localReception.publish(() => {}, deliver);
          else enqueuePublication(deliver);
        },
      });
      // The transition controller diagnoses a stale revision before the remaining
      // capture and management freshness checks.
      try { candidateAuthority.assertCurrent(); }
      catch (cause) { transitionController.discardAuthority(transition); throw cause; }
      if (nextSystemRoot !== undefined) preparedSystemRoots.set(transition, nextSystemRoot);
      if (executionOwner !== undefined && clientComposition === undefined) {
        let hosted: HostedAggregateCommit | undefined;
        pendingHostedPublication.set(transition, prepareTopology => {
          if (hosted === undefined) {
            if (nextSystemRoot !== undefined && nextSystemRoot !== systemState?.root) encode_hosted_root(nextSystemRoot);
            hosted = buildTopology(prepareTopology);
          }
          return hosted;
        });
      }
      return Object.freeze({ transition, identities: Object.freeze(prepared.map(({ state }) => state.identity)) });
    }

    function add_libraries(definitions: readonly LibraryAddition[], afterInstall?: (identities: readonly LiveMapLibraryIdentity[]) => void,
      beforeInstall?: () => void, parts: readonly (PartLibraryCandidate | undefined)[] = [],
      interactionAdds?: LiveMapLibraryAddOperation["operation"]["interactionAdds"],
      queryMembers: readonly AuthoredQueryMember[] = []): LiveMapAggregateCommit {
      assert_uncomposed_mutation_allowed();
      if (definitions.length === 0 && queryMembers.length === 0) return Object.freeze({
        kind: "aggregate", changed: false, prevRev: mapRevision, rev: mapRevision, operations: Object.freeze([]),
      });
      const prepared = prepare_add_libraries(definitions, false, undefined, parts, interactionAdds, queryMembers);
      // A source-derived candidate retains its original capture fence through all admission validation.
      beforeInstall?.();
      // Serialization may acquire exclusive management after the initial admission permission check.
      assert_uncomposed_mutation_allowed();
      return transitionController.acceptAuthority(prepared.transition, () =>
        afterInstall?.(prepared.identities)).commit;
    }

    function add_client_local_libraries(definitions: readonly LibraryAddition[], afterInstall?: (identities: readonly LiveMapLibraryIdentity[]) => void,
      assertAcceptance?: () => void, interactionAdds?: LiveMapLibraryAddOperation["operation"]["interactionAdds"]): LiveMapAggregateCommit {
      const prepared = prepare_add_libraries(definitions, true, undefined, [], interactionAdds);
      try { assertAcceptance?.(); }
      catch (cause) { transitionController.discardAuthority(prepared.transition); throw cause; }
      return transitionController.acceptAuthority(prepared.transition, () =>
        afterInstall?.(prepared.identities)).commit;
    }

    function use_library_schema(
      libraryIdentity: LiveMapLibraryIdentity,
      schema: HsonSchema,
      expectedPreviousSchemaDigest?: string,
    ): LiveMapAggregateCommit {
      const state = require_library(libraryIdentity);
      if (clientComposition !== undefined) {
        if (clientComposition.projected.has(libraryIdentity)) {
          throw new LiveMapTransitionError(
            "LIVEMAP_MANAGED_MUTATION_REJECTED",
            "Shared LiveMap Library Schema attachment requires Locus authority.",
          );
        }
      } else transitionController.assertPublicMutationAllowed();
      if (state.validation === PART_COLLECTION_VALIDATION) {
        throw new TypeError("Part collections do not support supplemental Schema attachment.");
      }
      if (!(schema instanceof HsonSchemaHandle)) throw new TypeError("LiveMap Library Schema attachment requires a genuine HsonSchema.");
      const family = state.mode === "document" ? "document" as const : "data" as const;
      must_hson_schema_family(schema, family);
      const current = state.hsonSchema;
      if (current === undefined) throw new Error("LiveMap Library governing Schema is unavailable.");
      const currentDigest = hson_schema_digest(current);
      if (expectedPreviousSchemaDigest !== undefined && expectedPreviousSchemaDigest !== currentDigest) {
        throw new Error("LiveMap Library Schema replay prior-contract digest is incompatible.");
      }
      const prevRev = mapRevision;
      if (currentDigest === hson_schema_digest(schema)) {
        return Object.freeze({ kind: "aggregate", changed: false, prevRev, rev: prevRev,
          operations: Object.freeze([]) });
      }
      // Admission fixes even a family-top binding for this Library's lifetime.
      // Reject before preparing a transition or touching graph/identity evidence.
      throw new Error("LiveMap Library governing Schema is immutable after admission.");
    }

    function commit_stylesheet(libraryIdentity: LiveMapLibraryIdentity, operation: LiveMapCssOp): LiveMapAggregateCommit {
      if (clientComposition === undefined) transitionController.assertPublicMutationAllowed();
      else if (clientComposition.projected.has(libraryIdentity)) {
        throw new Error("Projected document CSS requires authority authoring.");
      }
      const assertCurrent = capture_fence();
      const normalized = canonical_portable_document_css_op(operation);
      if (new TextEncoder().encode(JSON.stringify(normalized)).byteLength > HOSTED_MAX_SNAPSHOT_BYTES) {
        throw new TypeError("Document CSS operation exceeds the snapshot bound.");
      }
      assertCurrent();
      const prepared = prepare_authority_transition([{
        target: aggregate_target(libraryIdentity, []), kind: "css", operation: normalized,
      }]);
      return transitionController.acceptAuthority(prepared).commit;
    }

    function maintained_recipe_coordinates() {
      const recipes = new Map<LiveMapLibraryIdentity, DocumentRecipes>();
      for (const identity of new Set([...documentText.keys(), ...documentRegions.keys()])) {
        const state = require_library(identity);
        const overlay = require_document_overlay(state.documentOverlay);
        const text = documentText.get(identity) ?? [];
        const ownerPath = (owner: string) => {
          const path = overlay.pathForQuid(owner);
          if (path === undefined) throw new Error("Maintained Part owner is unavailable during capture.");
          return path;
        };
        recipes.set(identity, {
          text: text.map(({ eventSources, executionOwners, region, ...recipe }) => ({ ...recipe, owner: ownerPath(recipe.owner),
            ...(executionOwners === undefined ? {} : { executionOwners: executionOwners.map(({declaration, owner}) => ({declaration, path: ownerPath(owner)})) }),
            ...(region === undefined ? {} : { region: ownerPath(region.owner) }),
            ...(eventSources === undefined ? {} : { eventSources: eventSources.map(({site, receiver}) => ({site, path: ownerPath(receiver)})) }),
          })),
          regions: (documentRegions.get(identity) ?? []).map(region => ({ ...region.recipe, path: ownerPath(region.owner) })),
          ...(state.documentScopes === undefined ? {} : {
            scopes: encode_document_scoped_quads(state.documentScopes, {
              owner: identity, root: state.root, overlay, issued: mapIdentityEpoch.issued(),
            }, []),
          }),
        });
      }
      return recipes;
    }

    function capture_scoped_library(state: LiveMapLibraryState, assertCurrent: () => void): PortableDocumentScopedLibrary {
      if (state.documentScopes === undefined) throw new Error("Document lacks scoped capture evidence.");
      return capture_document_scoped_library({ owner: state.identity, root: state.root,
        overlay: require_document_overlay(state.documentOverlay), issued: mapIdentityEpoch.issued(),
        scopes: state.documentScopes, stylesheet: stylesheet(state.identity), identityEffects: [], initialStyles: [], steps: [],
        changed: false, effects: undefined, assertCurrent });
    }

    function capture_libraries_aggregate(): LiveMapSnapshot {
      const checkCapture = capture_fence();
      const hosted = portable_registry_state();
      const systemState = interaction_state();
      const recipes = maintained_recipe_coordinates();
      const libraries = hosted.registry.libraries.map((entry) => {
        const binding = hosted.byName.get(entry.name);
        if (binding === undefined) throw new Error("Hosted registry binding is unavailable during aggregate capture.");
        const state = binding.scope === "hson-internal"
          ? (() => {
            if (binding.identity !== systemState.identity) {
              throw new Error("Hosted system-state binding is unavailable during aggregate capture.");
            }
            return systemState;
          })()
          : require_library(binding.identity as LiveMapLibraryIdentity);
        const document = binding.scope === "hson-internal" ? undefined : require_library(binding.identity as LiveMapLibraryIdentity);
        const captured = recipes.size > 0 && document?.documentScopes !== undefined
          ? normalize_document_scoped_library_subjects(capture_scoped_library(document, checkCapture)) : undefined;
        return Object.freeze({
          name: entry.name,
          mode: entry.mode,
          schema: entry.schema,
          schemaDigest: entry.schemaDigest,
          root: encode_hosted_root(captured?.root ?? clone_hson_graph_without_quids(state.root)),
          ...(captured !== undefined ? { scopes: captured.scopes, css: captured.css }
            : document === undefined ? {} : portable_quads(document)),
        });
      });
      const snapshot: LiveMapSnapshot = Object.freeze({
        format: LIVEMAP_LIBRARIES_SNAPSHOT_FORMAT,
        revision: mapRevision,
        registry: hosted.registry,
        registryDigest: hosted.registry.digest,
        libraries: Object.freeze(libraries),
      });
      checkCapture();
      assert_libraries_snapshot_bound(snapshot);
      if (recipes.size > 0) capturedDocumentRecipes.set(snapshot, recipes);
      capturedTopology.set(snapshot, { libraries: libraryRegistry.bindings().map(binding => binding.identity), queries: [...queries.values()].map(query => query.lifetime) });
      return snapshot;
    }

    function capture_selected_libraries(names: readonly string[], includeSystem: boolean, scoped = false) {
      const checkCapture = capture_fence();
      const revision = mapRevision;
      const authority = hostedFence;
      const libraries = names.map((name) => {
        const binding = libraryRegistry.namedBinding(name);
        if (binding === undefined) {
          throw new Error("Selected hosted Library is unavailable.");
        }
        const state = require_library(binding.identity as LiveMapLibraryIdentity);
        if (scoped && state.documentScopes !== undefined) {
          return Object.freeze({ name, ...capture_scoped_library(state, checkCapture) });
        }
        return Object.freeze({ name, root: clone_hson_graph_without_quids(state.root),
          ...portable_quads(state) });
      });
      const system = includeSystem ? clone_hson_graph_without_quids(interaction_state().root) : null;
      // The synchronous structural capture admits no policy or application callbacks.
      if (mapRevision !== revision || hostedFence !== authority) {
        throw new Error("Selected hosted authority changed during capture.");
      }
      checkCapture();
      return Object.freeze({ authority, revision, libraries: Object.freeze(libraries), system });
    }

    function capture_selected_hosted(names: readonly string[], includeSystem: boolean, scoped = false,
      projectSystem?: (root: HsonNode) => HsonNode) {
      const { fence: authority } = require_hosted_state();
      const { revision, libraries, system } = capture_selected_libraries(names, includeSystem, scoped);
      return Object.freeze({ authority, revision,
        libraries: Object.freeze(libraries.map(library => Object.freeze({
          ...library, root: encode_hosted_root(library.root, HOSTED_MAX_SNAPSHOT_BYTES),
        }))),
        system: system === null ? null : encode_hosted_root(projectSystem === undefined ? system : projectSystem(system), HOSTED_MAX_SNAPSHOT_BYTES),
      });
    }

    function restore_local_topology(
      snapshot: LiveMapSnapshot,
      afterTopologyInstall?: (identities: readonly LiveMapLibraryIdentity[]) => void,
      checkRestore = capture_fence(),
      expectedQueries?: QueryRestoreEvidence,
    ): PortableQuadRestoration {
      if (clientComposition !== undefined) {
        throw new Error("Client projection topology requires hosted synchronization.");
      }
      if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0
        || snapshot.registryDigest !== snapshot.registry.digest
        || snapshot.libraries.length !== snapshot.registry.libraries.length) {
        throw new Error("LiveMap topology snapshot envelope is malformed.");
      }
      const hosted = portable_registry_state();
      const systemState = interaction_state();
      for (const binding of hosted.byName.values()) {
        if (binding.validation !== PART_COLLECTION_VALIDATION) continue;
        if (!snapshot.registry.libraries.some(entry => entry.name === binding.name)) {
          assert_part_write(require_library(binding.identity), [], "topology restoration removing Library");
        }
      }
      const candidates: Array<Readonly<{
        state: LiveMapLibraryState;
        prepared: ReturnType<typeof prepare_livemap_root>;
        addressState: ReturnType<typeof reconstruct_quads>;
        css?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
        newlyInstalled: boolean;
        schema: QualifiedHsonSchema;
        name: string;
      }>> = [];
      const reserved = new Set<string>();
      const foreignPayloads = disposable_document_quad_payloads(snapshot.libraries.map(entry => own_document_quads(entry)));
      const associations: PortableQuadRestoration["associations"][number][] = [];
      const portableStylesheets = new Map<LiveMapLibraryIdentity, import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheetRecord>();
      let systemRoot: HsonNode | undefined;
      for (let index = 0; index < snapshot.registry.libraries.length; index += 1) {
        const entry = snapshot.registry.libraries[index];
        const encoded = snapshot.libraries[index];
        if (entry === undefined || encoded === undefined || entry.name !== encoded.name
          || entry.mode !== encoded.mode) {
          throw new Error("LiveMap topology snapshot Library metadata is malformed.");
        }
        const schema = qualify_snapshot_schema(entry, encoded, "LiveMap topology snapshot Library metadata is malformed.");
        const schemaDigest = hson_schema_digest(schema);
        const validation = own_data_library_validation(entry);
        const root = decode_hosted_root(encoded.root, HOSTED_MAX_SNAPSHOT_BYTES);
        admit_portable_hson_node(root, "LiveMap topology snapshot");
        const prepared = prepare_livemap_root(root, entry.mode === "document" ? "document" : "data");
        if (prepared.mode !== entry.mode) throw new Error("LiveMap topology snapshot root mode disagrees with registry.");
        const prior = hosted.byName.get(entry.name);
        if (entry.scope !== "hson-internal") assert_executable_restore(entry.name, prior?.identity, prepared.root);
        if (prior?.validation === PART_COLLECTION_VALIDATION) {
          preserve_part_members(require_library(prior.identity), prepared, "topology restoration");
        }
        must_hson_schema_family(schema, entry.mode === "document" ? "document" : "data");
        if (entry.scope === "hson-internal") validate_interaction_state_internal(prepared.root);
        else must_hson_schema_root(schema, prepared.root);
        validate_data_library(prepared.root, prepared.mode, validation);
        if (entry.scope === "hson-internal") {
          if (systemState.transportName !== entry.name
            || hson_schema_digest(systemState.hsonSchema) !== schemaDigest || entry.mode !== "data-object") {
            throw new Error("LiveMap topology snapshot system state is incompatible.");
          }
          systemRoot = seal_livemap_graph(prepared.root);
        } else {
          const old = hosted.byName.get(entry.name);
          if (old?.validation !== undefined && old.validation !== validation) {
            throw new Error("Restoration cannot remove an existing Part collection validation contract.");
          }
          const compatible = old !== undefined && old.scope === undefined
            && old.mode === entry.mode && old.validation === validation && hson_schema_digest(old.schema) === schemaDigest;
          if (old !== undefined && !compatible) {
            throw new Error("Restoration cannot replace an established Library contract; its governing Schema is immutable after admission.");
          }
          const state = compatible
            ? require_library(old.identity as LiveMapLibraryIdentity)
            : make_livemap_library(prepared, schema, validation);
          const correspondence: DocumentQuadCorrespondence[] = [];
          const portableCss = prepared.mode === "document" ? decode_portable_document_stylesheet(encoded.css) : undefined;
          const addressState = reconstruct_document(prepared, own_document_quads(encoded), portableCss, reserved, correspondence, foreignPayloads);
          if (portableCss !== undefined) portableStylesheets.set(state.identity, portableCss);
          associations.push(...correspondence.map(subject => Object.freeze({ ...subject, library: state.identity, libraryName: entry.name })));
          candidates.push(Object.freeze({ name: entry.name, state, prepared, schema: state.hsonSchema!, newlyInstalled: !compatible,
            addressState,
            ...(entry.mode === "document" ? { css: addressState.stylesheet } : {}) }));
        }
      }
      if (systemRoot === undefined) {
        throw new Error("LiveMap topology snapshot omitted configured system state.");
      }
      validate_interaction_subjects(project_live_path(systemRoot, ["descriptors"]),
        (name) => snapshot.registry.libraries.some((entry) => entry.name === name && entry.mode === "document"
          && entry.scope === undefined));
      assert_withdrawn_capture_restore(systemRoot);
      encode_hosted_root(systemRoot);
      const bindings: HostedRegistryBinding[] = candidates.map(({ name, state, schema }) => Object.freeze({
        name, identity: state.identity, mode: state.mode, schema,
        ...(state.validation === undefined ? {} : { validation: state.validation }),
      }));
      bindings.push(system_binding(systemState));
      const registry = make_hosted_registry(bindings);
      if (registry.digest !== snapshot.registry.digest
        || registry.digest !== registry_from_entries(snapshot.registry.libraries).digest) {
        throw new Error("LiveMap topology snapshot registry is inconsistent.");
      }
      const previousRevision = mapRevision;
      const changedLibraries = Object.freeze(candidates
        .filter(({ state, prepared, newlyInstalled, css }) => newlyInstalled || !canonical_graph_equal(state.root, prepared.root)
          || (css !== undefined && !portable_document_stylesheet_equal(stylesheet(state.identity), css)))
        .map(({ state }) => state.identity));
      const roots = new Map(candidates.filter(({ state }) => eligible_query_data(state))
        .map(({ state, prepared }) => [state.identity, prepared.root]));
      const nextMaintainedData = surviving_maintained_data(maintainedData, identity => roots.has(identity));
      const nextOccurrences = surviving_data_occurrences(maintainedOccurrences,
        identity => candidates.some(({ state }) => state.identity === identity));
      verify_occurrence_sources(nextOccurrences, systemRoot);
      verify_occurrence_data(nextOccurrences, nextMaintainedData?.destinations, identity => roots.get(identity));
      const nextQueries = verify_maintained_values(nextMaintainedData, queries, identity => roots.get(identity), undefined, expectedQueries);
      // Portable restoration starts a fresh identity epoch. Existing shared
      // records remain live; removed/replaced identities disappear from lookup.
      checkRestore();
      mapIdentityEpoch.replace(reserved);
      identityGeneration += 1;
      for (const { state, prepared, css, addressState } of candidates) {
        Object.assign(state, {
          root: prepared.root,
          ...addressState,
          projectedOverlay: prepared.projectedOverlay,
          ...(css === undefined ? {} : { stylesheet: css }),
        });
      }
      const restoredIdentities = new Set(candidates.map(({ state }) => state.identity));
      for (const { identity } of libraryRegistry.all()) {
        if (!restoredIdentities.has(identity)) release_library_subscriptions(identity);
      }
      libraryRegistry.replace(candidates.map(({ state }) => state));
      systemState.root = systemRoot;
      hostedRegistry = registry;
      libraryRegistry.installBindings(bindings.filter(binding => binding.scope === undefined));
      queries = nextQueries;
      queryWork = undefined;
      maintainedData = nextMaintainedData;
      maintainedOccurrences = nextOccurrences;
      mapRevision = snapshot.revision;
      for (const state of libraryRegistry.all()) mark_quad_document_root(state.root, state.documentQuads);
      transitionController.invalidate();
      const documents = capture_observed_documents();
      const documentState: LiveMapAggregateRestore["documentState"] = identity => documents.get(identity);
      publishInstalledPosition();
      const restored = Object.freeze(candidates.map(({ state }) => state.identity));
      const correspondence = Object.freeze({ associations: Object.freeze(associations), assertCurrent: capture_fence() });
      portableRestorations.set(correspondence, portableStylesheets);
      afterTopologyInstall?.(restored);
      const event = Object.freeze({ previousRevision, revision: snapshot.revision, libraries: restored,
        changedLibraries, documentState, continuity: "new-epoch" as const });
      enqueuePublication(() => {
        deliver_livemap_observers(aggregateRestoreObservers, observer => observer(event), "restore");
        publishAuthorityPosition(event.revision);
      });
      return correspondence;
    }

    function restore_libraries_aggregate(
      snapshot: LiveMapSnapshot,
      afterTopologyInstall?: (identities: readonly LiveMapLibraryIdentity[]) => void,
      currentTopologyOnly = false,
      expectedQueries?: QueryRestoreEvidence,
    ): PortableQuadRestoration {
      const position = capture_fence(), generation = transitionController.generation;
      const owner = transitionController.managedExecutionOwner();
      const grant = owner === undefined ? transitionController.captureManagementPosition()
        : transitionController.captureManagementFence(owner);
      const checkRestore = () => {
        position(); grant?.();
        assert_uncomposed_mutation_allowed();
        transitionController.assertLocalIdentityAllowed();
        if (generation !== transitionController.generation) throw new Error("Restoration authority changed during preparation.");
      };
      checkRestore();
      if (executableReceiving !== undefined) throw new Error("Restoring Data requires releasing its executable receiving scope.");
      if (executableQueries !== undefined) throw new Error("Restoring a LiveMap requires releasing its executable Query scope.");
      const captured = capturedTopology.get(snapshot);
      const capturedRecipes = capturedDocumentRecipes.get(snapshot);
      const configuredRecipes = capturedRecipes ?? maintained_recipe_coordinates();
      const scopedRestore = configuredRecipes.size > 0;
      const hosted = portable_registry_state();
      const systemState = interaction_state();
      snapshot = migrate_detached_interaction_schema(own_libraries_snapshot(snapshot, scopedRestore));
      checkRestore();
      assert_full_hosted_registry(snapshot.registry.libraries);
      for (const entry of snapshot.registry.libraries) {
        const binding = hosted.byName.get(entry.name);
        if (binding === undefined || binding.scope === "hson-internal") continue;
        // Topology restoration checks immutable Part members before binding compatibility.
        if (binding.validation === PART_COLLECTION_VALIDATION) continue;
        const established = hson_schema_state(binding.schema);
        if (entry.schema !== established.source && established.digest !== hson_schema_source_digest(entry.schema)) {
          throw new Error("Restoration cannot replace an established Library contract; its governing Schema is immutable after admission.");
        }
      }
      if ((currentTopologyOnly && snapshot.registry.digest !== hosted.registry.digest)
        || captured?.libraries.some(identity => libraryRegistry.binding(identity) === undefined)) {
        throw new Error("LiveMap restore requires the current Library topology; install a different capture in a fresh map.");
      }
      if (captured?.queries.some(lifetime => retiredQueryLifetimes.has(lifetime))) {
        throw new Error("LiveMap restore requires current captured Query lifetimes.");
      }
      if (snapshot.registry.digest !== hosted.registry.digest) {
        if (scopedRestore) throw new Error("Maintained Part restoration requires compatible Library topology.");
        return restore_local_topology(snapshot, afterTopologyInstall, checkRestore, expectedQueries);
      }
      if (snapshot.format !== LIVEMAP_LIBRARIES_SNAPSHOT_FORMAT
        || snapshot.registryDigest !== hosted.registry.digest
        || snapshot.registry.digest !== hosted.registry.digest
        || registry_from_entries(snapshot.registry.libraries, hosted.byName).digest !== hosted.registry.digest) {
        throw new Error("Hosted aggregate snapshot registry is incompatible with this LiveMap.");
      }
      if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0
        || snapshot.libraries.length !== hosted.registry.libraries.length) {
        throw new Error("Hosted aggregate snapshot envelope is malformed.");
      }

      const candidates: Array<Readonly<{
        library: LiveMapLibraryState;
        root: HsonNode;
        mode: LiveMapLibraryState["mode"];
        css?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
        documentQuads?: DocumentQuadBindings;
        documentScopes?: LiveMapLibraryState["documentScopes"];
        portable?: PortableDocumentScopedLibrary;
        documentOverlay?: import("./livemap.document.identity.js").LiveMapDocumentIdentityOverlay;
        projectedOverlay?: LiveMapProjectedIdentityOverlay;
      }>> = [];
      const reserved = new Set<string>();
      const foreignPayloads = new Set([...disposable_document_quad_payloads(snapshot.libraries.map(entry => own_document_quads(entry))),
        ...snapshot.libraries.flatMap(entry => entry.scopes?.subjects.map(subject => subject.name.slice(1)) ?? [])]);
      const scopedAuthority = { identityOwner: mapIdentityEpoch.owner, assertCurrent: checkRestore };
      const previousIssued = enumerate_livemap_issued_quids(mapIdentityEpoch.issued());
      const associations: PortableQuadRestoration["associations"][number][] = [];
      const portableStylesheets = new Map<LiveMapLibraryIdentity, import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheetRecord>();
      let systemCandidate: Readonly<{
        state: LiveMapSystemState;
        root: HsonNode;
      }> | undefined;
      for (let index = 0; index < snapshot.libraries.length; index += 1) {
        const encoded = snapshot.libraries[index];
        const entry = hosted.registry.libraries[index];
        if (encoded === undefined || entry === undefined
          || encoded.name !== entry.name || encoded.mode !== entry.mode
          || encoded.schemaDigest !== entry.schemaDigest
          || (encoded.schema !== entry.schema && hson_schema_source_digest(encoded.schema) !== entry.schemaDigest)) {
          throw new Error("Hosted aggregate snapshot Library metadata disagrees with its registry.");
        }
        const binding = hosted.byName.get(entry.name);
        if (binding === undefined) throw new Error("Hosted aggregate snapshot Library binding is unavailable.");
        const root = decode_hosted_root(encoded.root, HOSTED_MAX_SNAPSHOT_BYTES);
        admit_portable_hson_node(root, "LiveMap Libraries snapshot");
        const prepared = prepare_livemap_root(root, entry.mode === "document" ? "document" : "data");
        if (prepared.mode !== entry.mode) throw new Error("Hosted aggregate snapshot root mode disagrees with its registry.");
        if (binding.scope !== "hson-internal") {
          assert_executable_restore(entry.name, binding.identity, prepared.root);
          preserve_part_members(require_library(binding.identity), prepared, "snapshot restoration");
        }
        if (binding.scope === "hson-internal") validate_interaction_state_internal(prepared.root);
        else must_hson_schema_root(binding.schema, prepared.root);
        validate_data_library(prepared.root, prepared.mode, binding.validation);
        if (entry.scope === "hson-internal") {
          if (binding.identity !== systemState.identity
            || prepared.mode === "document" || (prepared.projectedOverlay?.size ?? 0) !== 0) {
            throw new Error("Hosted aggregate snapshot system state is incompatible.");
          }
          systemCandidate = Object.freeze({
            state: systemState,
            root: seal_livemap_graph(prepared.root),
          });
          continue;
        }
        const library = require_library(binding.identity as LiveMapLibraryIdentity);
        const correspondence: DocumentQuadCorrespondence[] = [];
        const scopeInput = own_document_scopes(encoded);
        if (scopeInput === undefined && library.documentScopes !== undefined) {
          throw new Error("Scoped restoration requires complete scoped evidence.");
        }
        const portable = scopeInput === undefined ? undefined : qualify_document_scoped_companions(prepared.root, scopeInput, encoded.css);
        const local = portable === undefined ? undefined : reconstruct_prepared_scoped_library(library, prepared, portable,
          scopedAuthority, make_livemap_issued_quid_ledger([...previousIssued, ...reserved]), foreignPayloads);
        const portableCss = prepared.mode === "document" ? decode_portable_document_stylesheet(encoded.css) : undefined;
        const addressState = local === undefined
          ? reconstruct_document(prepared, own_document_quads(encoded), portableCss, reserved, correspondence, foreignPayloads)
          : { documentOverlay: local.overlay, documentQuads: scoped_aliases(local), stylesheet: local.stylesheet };
        if (local !== undefined) for (const quid of livemap_document_identity_quids(local.overlay)) reserved.add(quid);
        if (portableCss !== undefined) portableStylesheets.set(library.identity, portableCss);
        associations.push(...correspondence.map(subject => Object.freeze({ ...subject, library: library.identity, libraryName: entry.name })));
        candidates.push(Object.freeze({
          library,
          root: local?.root ?? prepared.root,
          mode: prepared.mode,
          ...(prepared.mode === "document" ? { css: addressState.stylesheet } : {}),
          ...addressState,
          ...(local === undefined ? {} : { documentScopes: local.scopes, portable }),
          projectedOverlay: prepared.projectedOverlay,
        }));
      }
      const candidateStates = candidates.map((candidate) => ({
        ...candidate.library,
        root: candidate.root,
        mode: candidate.mode,
        documentOverlay: candidate.documentOverlay,
        documentQuads: candidate.documentQuads,
        projectedOverlay: candidate.projectedOverlay,
        ...(candidate.css === undefined ? {} : { stylesheet: candidate.css }),
      }));
      if (systemCandidate !== undefined) {
        validate_interaction_subjects(project_live_path(systemCandidate.root, ["descriptors"]),
          (name) => hosted.registry.libraries.some((entry) => entry.name === name && entry.mode === "document"
            && entry.scope === undefined));
      }
      const active = aggregate_quid_locations(candidateStates);
      for (const quid of active.keys()) {
        if (!reserved.has(quid)) {
          throw new Error("Hosted aggregate snapshot active QUID is absent from its issued ledger.");
        }
      }

      // All fallible decoding, compilation, Schema, mode, identity, and bound checks
      // are complete before this single installation section begins.
      const previousRevision = mapRevision;
      const changedLibraries = Object.freeze(candidates
        .filter((candidate) => !canonical_graph_equal(candidate.library.root, candidate.root)
          || (candidate.documentOverlay !== undefined && !livemap_document_identity_overlay_equal(
            require_document_overlay(candidate.library.documentOverlay), candidate.documentOverlay))
          || (candidate.css !== undefined && !portable_document_stylesheet_equal(stylesheet(candidate.library.identity), candidate.css)))
        .map((candidate) => candidate.library.identity));
      if (systemCandidate === undefined) {
        throw new Error("Hosted aggregate snapshot omitted configured transactional system state.");
      }
      assert_withdrawn_capture_restore(systemCandidate.root);
      encode_hosted_root(systemCandidate.root);
      const dataRoots = new Map(candidates.filter(({ library }) => eligible_query_data(library))
        .map(({ library, root }) => [library.identity, root]));
      verify_occurrence_sources(maintainedOccurrences, systemCandidate.root);
      verify_occurrence_data(maintainedOccurrences, maintainedData?.destinations, identity => dataRoots.get(identity));
      const nextQueries = verify_maintained_values(maintainedData, queries, identity => dataRoots.get(identity), undefined, expectedQueries);
      const restoredText = new Map<LiveMapLibraryIdentity, readonly MaintainedDocumentText[]>();
      const restoredRegions = new Map<LiveMapLibraryIdentity, readonly MaintainedDocumentRegion[]>();
      if (configuredRecipes.size > 0) {
        const roots = new Map(candidates.map(candidate => [candidate.library.identity, candidate.root]));
        const read = candidate_maintained_reader!(nextQueries, identity => roots.get(identity));
        const descriptors = interaction_descriptors_from_root(project_live_path(systemCandidate.root, [])!);
        const readPart = (collection: string, member: string) => {
          const binding = hosted.byName.get(collection);
          const root = binding?.validation === PART_COLLECTION_VALIDATION ? roots.get(binding.identity as LiveMapLibraryIdentity) : undefined;
          const selected = root === undefined ? undefined : read_admitted_part_member(project_live_path(root, [member]), member);
          if (selected === undefined) throw new Error(`Restored Part ${collection}/${member} is unavailable.`);
          return selected;
        };
        for (const [identity, recipes] of configuredRecipes) {
          const candidate = candidates.find(item => item.library.identity === identity);
          if (candidate?.documentOverlay === undefined || candidate.portable === undefined) {
            throw new Error("Restored maintained Part requires complete scoped material.");
          }
          if (recipes.scopes === undefined) throw new Error("Configured maintained Part scope is unavailable.");
          const matched = restore_maintained_recipes(recipes.text, recipes.regions, recipes.scopes,
            candidate.portable.scopes, capturedRecipes === undefined);
          if (matched.text.length > 0) {
            restoredText.set(identity, attach_maintained_document_text(matched.text, candidate.root, candidate.documentOverlay, read));
          }
          if (matched.regions.length > 0) {
            restoredRegions.set(identity, attach_maintained_document_regions(
              matched.regions, candidate.root, candidate.documentOverlay, readPart, read,
              { name: hosted.byIdentity.get(identity)!.name, document: candidate.portable, descriptors }));
          }
        }
        assert_region_budget!(restoredRegions);
      }
      checkRestore();
      for (const candidate of candidates) {
        Object.assign(candidate.library, {
          root: candidate.root,
          documentOverlay: candidate.documentOverlay,
          documentQuads: candidate.documentQuads,
          documentScopes: candidate.documentScopes,
          projectedOverlay: candidate.projectedOverlay,
          ...(candidate.css === undefined ? {} : { stylesheet: candidate.css }),
        });
      }
      systemCandidate.state.root = systemCandidate.root;
      mapIdentityEpoch.replace(reserved);
      identityGeneration += 1;
      queries = nextQueries;
      queryWork = undefined;
      documentText = restoredText;
      documentRegions = restoredRegions;
      mapRevision = snapshot.revision;
      transitionController.invalidate();
      for (const state of libraryRegistry.all()) mark_quad_document_root(state.root, state.documentQuads);
      const documents = capture_observed_documents();
      const documentState: LiveMapAggregateRestore["documentState"] = identity => documents.get(identity);
      publishInstalledPosition();
      // A hosted recovery snapshot is an atomic replacement boundary, not a
      // fabricated operation commit.  Selected document libraries use this to
      // deliver their normal in-place snapshot observation to Document observers while
      // retained data/document handles continue to resolve through the same
      // stable library records above.
      const restored = Object.freeze(libraryRegistry.all().map((library) => library.identity));
      const correspondence = Object.freeze({ associations: Object.freeze(associations), assertCurrent: capture_fence() });
      portableRestorations.set(correspondence, portableStylesheets);
      const event = Object.freeze({
        previousRevision,
        revision: snapshot.revision,
        libraries: restored,
        changedLibraries, documentState,
        continuity: "new-epoch" as const,
      });
      enqueuePublication(() => {
        deliver_livemap_observers(aggregateRestoreObservers, observer => observer(event), "restore");
        publishAuthorityPosition(event.revision);
      });
      return correspondence;
    }

    const editableAuthority: InternalLiveMapAggregateAuthority = {
      ...receivingAuthority,
      systemState: (key) => systemState?.key === key ? systemState.identity : undefined,
      systemTarget: aggregate_system_target,
      configureLibraries: configure_libraries,
      admit: add_libraries,
      addOwnedLibraries: (definitions, afterInstall, beforeInstall, interactionAdds, queryMembers) =>
        add_libraries(definitions, afterInstall, beforeInstall, definitions.map(own_part_candidate), interactionAdds, queryMembers),
      addClientLocalLibraries: add_client_local_libraries,
      assertPublicMutationAllowed: () => transitionController.runUnmanaged(assert_uncomposed_mutation_allowed),
      captureFence: capture_fence,
      captureAdmissionFence: () => {
        const position = capture_fence(), generation = transitionController.generation;
        const management = transitionController.captureManagementPosition();
        return () => {
          position(); management();
          if (generation !== transitionController.generation) throw new Error("LiveMap admission obligations changed.");
        };
      },
      captureDocumentSsr: (identity, demanded) => {
        const assertCurrent = capture_fence(), state = require_library(identity);
        if (state.mode !== "document") throw new Error("SSR subject capture requires a document Library.");
        if (state.documentScopes !== undefined) throw new Error("Scoped document SSR remains inactive.");
        const overlay = require_document_overlay(state.documentOverlay);
        const quads = project_document_correspondence(state.root, overlay, state.documentQuads,
          mapIdentityEpoch.issued(), demanded);
        const correspondence: DocumentQuadCorrespondence[] = (quads ?? []).map(entry => {
          const quid = overlay.quidAtPath(entry.path);
          if (quid === undefined || !mapIdentityEpoch.issued().has(quid)) throw new Error("SSR subject requires active owner issuance.");
          return Object.freeze({ name: entry.name, path: entry.path, quid, disposition: document_quad_disposition(entry) });
        });
        const root = clone_hson_graph_without_quids(state.root);
        const authoredCss = encode_portable_document_stylesheet(stylesheet(identity));
        const css = document_css_mentions_subject_identity(authoredCss)
          ? translate_document_css_identities(authoredCss, "outbound", { associations: correspondence, assertCurrent })
          : authoredCss;
        assertCurrent();
        return Object.freeze({ revision: mapRevision, root, css,
          ...(quads === undefined ? {} : { quads }), correspondence: Object.freeze(correspondence) });
      },
      documentQuad: (identity: LiveMapLibraryIdentity, name: string | undefined, quid: string | undefined) => {
        const state = require_library(identity);
        return resolve_document_quad(state.root, require_document_overlay(state.documentOverlay), state.documentQuads, name, quid);
      },
      projectDocumentCorrespondence: (identity, quids) => {
        const check = capture_fence(), state = require_library(identity);
        if (state.mode !== "document") throw new Error("Correspondence requires a document Library.");
        const result = project_document_correspondence(state.root, require_document_overlay(state.documentOverlay),
          state.documentQuads, mapIdentityEpoch.issued(), quids);
        check();
        return result;
      },
      prepareAddOwnedLibrariesManaged: (owner, definitions, assertEntryCurrent, interactionAdds, queryMembers) => {
        const assertManagedEntryCurrent = capture_managed_restoration_fence(owner);
        const assertCurrent = () => { assertEntryCurrent?.(); assertManagedEntryCurrent(); };
        assertCurrent();
        return transitionController.runManaged(owner, () => prepare_add_libraries(definitions, false, assertCurrent,
          definitions.map(own_part_candidate), interactionAdds, queryMembers));
      },
      prepareAddLibrariesManaged: (owner, definitions, assertEntryCurrent) => {
        const assertManagedEntryCurrent = capture_managed_restoration_fence(owner);
        const assertCurrent = () => { assertEntryCurrent?.(); assertManagedEntryCurrent(); };
        assertCurrent();
        return transitionController.runManaged(owner, () => prepare_add_libraries(definitions, false, assertCurrent));
      },
      useLibrarySchema: use_library_schema,
      librarySchema: (library) => {
        const schema = require_library(library).hsonSchema;
        if (schema === undefined) throw new Error("LiveMap Library governing Schema is unavailable.");
        return nominal_hson_schema(schema);
      },
      documentAuthority: (identity) => {
        if (require_library(identity).mode !== "document") throw new Error("Document authority requires a document Library.");
        return clientComposition !== undefined && !clientComposition.projected.has(identity) ? undefined : documentAuthorityFence;
      },
      setInitialHostedAuthority: (authority, owner) => {
        if (owner === undefined) transitionController.assertPublicMutationAllowed();
        else transitionController.runManaged(owner, transitionController.assertPublicMutationAllowed);
        const hosted = require_hosted_state();
        if (mapRevision !== 0 || typeof authority.logicalMapId !== "string" || !authority.logicalMapId
          || typeof authority.incarnationId !== "string" || !authority.incarnationId) {
          throw new Error("A hosted authority identity may be set only before its first transition.");
        }
        transitionController.invalidate();
        const sameAuthority = hosted.fence.logicalMapId === authority.logicalMapId && hosted.fence.incarnationId === authority.incarnationId;
        if (!sameAuthority) documentAuthorityFence = Object.freeze({ ...authority });
        hostedFence = Object.freeze({ ...authority });
        authorityInstallation += 1;
        const documents = capture_observed_documents();
        const documentState: LiveMapAggregateRestore["documentState"] = identity => documents.get(identity);
        const continuity = sameAuthority ? "same-epoch" as const : "new-epoch" as const;
        const event = Object.freeze({ previousRevision: mapRevision, revision: mapRevision,
          libraries: Object.freeze(libraryRegistry.all().map((library) => library.identity)),
          changedLibraries: Object.freeze([]), documentState, continuity });
        publishInstalledPosition();
        enqueuePublication(() => {
          deliver_livemap_observers(aggregateRestoreObservers, observer => observer(event), "restore");
          publishAuthorityPosition(event.revision);
        });
      },
      captureSelectedLibraries: capture_selected_libraries,
      captureSelectedHosted: capture_selected_hosted,
      extendClientProjectionManaged: (owner, names, expectedDigest) => transitionController.runManaged(owner, () => {
        const composition = clientComposition;
        const hosted = require_hosted_state();
        if (composition === undefined || clientManagementOwner !== owner) {
          throw new Error("Client projection topology requires Echo management.");
        }
        const bindings = new Map(composition.bindings);
        const projected = new Set(composition.projected);
        for (const name of names) {
          if (bindings.has(name)) throw new Error("Client projection already owns the Library.");
          const binding = hosted.byName.get(name);
          if (binding === undefined || binding.scope === "hson-internal") {
            throw new Error("Client projection topology is unavailable.");
          }
          bindings.set(name, binding);
          projected.add(binding.identity as LiveMapLibraryIdentity);
        }
        const application = [...bindings.values()].filter((binding) => binding.scope !== "hson-internal")
          .sort((a, b) => a.name.localeCompare(b.name));
        const system = [...bindings.values()].filter((binding) => binding.scope === "hson-internal");
        const registry = make_hosted_registry([...application, ...system]);
        if (registry.digest !== expectedDigest) throw new Error("Client projection registry digest is incompatible.");
        for (const name of names) {
          const binding = bindings.get(name);
          if (binding !== undefined) projectedCaptureContinuity.set(binding.identity as LiveMapLibraryIdentity, Object.freeze({}));
        }
        clientComposition = Object.freeze({ ...composition, registry, projected, bindings });
      }),
      prepareClientProjectionSystemManaged: (owner, root, newSharedDocuments) => transitionController.runManaged(owner, () => {
        if (clientComposition === undefined || clientManagementOwner !== owner) {
          throw new Error("Client projected system state is unavailable.");
        }
        admit_portable_hson_node(root, "Client projected system root");
        const prepared = prepare_livemap_root(root, "data");
        if (prepared.mode !== "data-object") throw new Error("Client projected system root mode is incompatible.");
        const descriptors = validate_interaction_state_internal(prepared.root);
        const hosted = require_hosted_state();
        const classify = (name: string): "shared" | "local" | undefined => {
          const binding = hosted.byName.get(name);
          if (binding?.mode !== "document" || binding.scope !== undefined) return undefined;
          return clientComposition?.bindings.has(name) ? "shared" : "local";
        };
        const local = partition_interaction_descriptors(
          interaction_descriptors_from_graph(interaction_state().root), classify).local;
        const projectedDocuments = new Set([...clientComposition.bindings.values()]
          .filter((binding) => binding.mode === "document").map((binding) => binding.name));
        for (const name of newSharedDocuments) projectedDocuments.add(name);
        const incoming = partition_interaction_descriptors(descriptors, (name) =>
          projectedDocuments.has(name) ? "shared" : undefined);
        const merged = merge_interaction_descriptors(incoming.shared, local);
        const composedValue = ordered_projected_object([["descriptors", merged]]);
        const composedRoot = seal_livemap_graph(projected_value_to_hson_root(composedValue));
        validate_interaction_state_internal(composedRoot);
        encode_hosted_root(composedRoot);
        return () => { interaction_state().root = composedRoot; };
      }),
      captureLibraries: capture_libraries_aggregate,
      commitStylesheet: commit_stylesheet,
      restoreLibraries: (snapshot, afterTopologyInstall, currentTopologyOnly, expectedQueries) => transitionController.runUnmanaged(
        () => restore_libraries_aggregate(snapshot, afterTopologyInstall, currentTopologyOnly, expectedQueries)),
      restorePortableLibraries: (snapshot) => restore_libraries_aggregate(snapshot),
      restorePortableLibrariesWithCorrespondence: (snapshot) => {
        return restore_libraries_aggregate(snapshot);
      },
      assertPortableDocumentHandoff: (candidate) => {
        if (!portableHandoffs.has(candidate)) throw new Error("Portable handoff candidate belongs to another Library authority.");
        candidate.assertCurrent();
      },
      preparePortableDocumentHandoff: (identity, restoration) => {
        // The installation capability proves completeness, including disposable
        // subjects that deliberately have no retained authored QUAD registration.
        if (!portableRestorations.has(restoration)) throw new Error("Portable correspondence belongs to another restoring authority.");
        restoration.assertCurrent();
        transitionController.assertPublicMutationAllowed();
        if (clientComposition !== undefined) throw new Error("Portable document handoff requires an ordinary local Library.");
        const state = require_library(identity), binding = libraryRegistry.binding(identity);
        if (state.mode !== "document" || binding === undefined) throw new Error("Portable handoff requires the selected document Library.");
        const overlay = require_document_overlay(state.documentOverlay);
        const associations = restoration.associations.filter(entry => entry.library === identity);
        const entries = associations.map((entry): PortableDocumentQuads[number] => {
          const currentPath = overlay.pathForQuid(entry.quid);
          if (entry.libraryName !== binding.name || overlay.quidAtPath(entry.path) !== entry.quid
            || currentPath === undefined || !document_path_equal(currentPath, entry.path)
            || !mapIdentityEpoch.issued().has(entry.quid)
            || !is_ordinary_element_node(resolve_document_path(state.root, "document", entry.path))) {
            throw new Error("Portable handoff subject does not match its owning Library and exact path.");
          }
          const authored = resolve_document_quad(state.root, overlay, state.documentQuads, entry.name, undefined);
          if (entry.disposition === "authored" ? authored?.quid !== entry.quid
            : entry.disposition !== "disposable" || authored !== undefined || state.documentQuads?.byQuid.has(entry.quid)) {
            throw new Error("Portable handoff disposition conflicts with authored Library associations.");
          }
          return entry.disposition === "disposable"
            ? { name: entry.name, path: entry.path, disposition: "disposable" }
            : { name: entry.name, path: entry.path };
        });
        const quads = entries.length === 0 ? undefined : decode_document_quads(entries, state.root, "document");
        const portable = portableRestorations.get(restoration)?.get(identity);
        if (portable === undefined) throw new Error("Portable restoration stylesheet evidence is unavailable.");
        const translated = document_css_mentions_subject_identity(portable)
          ? translate_document_css_identities(portable, "inbound", { associations, assertCurrent: restoration.assertCurrent }, true)
          : portable;
        if (!portable_document_stylesheet_equal(stylesheet(identity), decode_portable_document_stylesheet(translated))) {
          throw new Error("Portable restoration CSS evidence disagrees with the current receiving Library.");
        }
        const portableCss = render_portable_document_stylesheet_carriers(decode_portable_document_stylesheet(portable));
        const receivingCss = render_portable_document_stylesheet_carriers(decode_portable_document_stylesheet(translated));
        restoration.assertCurrent();
        let check = capture_fence(), accepted = false;
        const root = state.root;
        const candidate: PortableDocumentHandoff = Object.freeze({ owner: aggregateAuthority, library: identity, libraryName: binding.name,
          quads, portableCss, receivingCss, assertCurrent: () => check(),
          acceptCss: () => {
            check();
            if (accepted) return;
            const before = mapRevision, generation = identityGeneration, authority = hostedFence, registry = hostedRegistry;
            const commit = commit_stylesheet(identity, { domain: "css", kind: "replace", stylesheet: translated });
            // Publication can reenter. Only this exact accepted CSS transition
            // earns a new fence; any other graph/identity/authority change rejects.
            if (mapRevision !== commit.rev || commit.prevRev !== before || identityGeneration !== generation
              || hostedFence !== authority || hostedRegistry !== registry || state.root !== root || state.documentOverlay !== overlay
              || !portable_document_stylesheet_equal(stylesheet(identity), decode_portable_document_stylesheet(translated))) {
              throw new Error("Receiving authority changed during portable CSS acceptance.");
            }
            accepted = true;
            check = capture_fence();
          },
        });
        portableHandoffs.add(candidate);
        return candidate;
      },
      prepareReceivingTopology: owner => {
        if (receivingObservers.size === 0 || clientComposition === undefined) return undefined;
        const checkGrant = transitionController.captureManagementFence(owner);
        const original = clientComposition, generation = transitionController.generation, identity = identityGeneration;
        const before = receiving_position(original);
        const sharedDescriptors = (composition: NonNullable<typeof clientComposition>) => systemState === undefined ? []
          : partition_interaction_descriptors(interaction_descriptors_from_graph(systemState.root), name =>
            composition.bindings.has(name) ? "shared" : "local").shared;
        const beforeDescriptors = sharedDescriptors(original);
        return names => {
          // Complete only the immediately following additive installation, before
          // the existing aggregate observers receive its commit.
          const composition = clientComposition;
          if (composition === undefined || mapRevision !== before.mapRevision + 1
            || generation + 1 !== transitionController.generation || identity + 1 !== identityGeneration
            || original.authority !== composition.authority || original.revision !== composition.revision
            || composition.bindings.size !== original.bindings.size + names.length
            || [...original.bindings].some(([name, binding]) => composition.bindings.get(name) !== binding)) return undefined;
          try { checkGrant(); } catch { return undefined; }
          const documents = names.flatMap(name => {
            const binding = composition.bindings.get(name);
            return binding?.mode !== "document" ? [] : [Object.freeze({
              after: receiving_document_version(binding), graph: Object.freeze([]), css: Object.freeze([]), reset: true as const,
            })];
          });
          const after = sharedDescriptors(composition);
          const events = ordered_projected_value_equal(ordered_projected_array(beforeDescriptors), ordered_projected_array(after))
            ? undefined : Object.freeze({ before: Object.freeze(beforeDescriptors), after: Object.freeze(after) });
          const token: ReceivingTopologyToken = Object.freeze({});
          receivingTopologies.set(token, Object.freeze({ before, documents, events,
            assertCurrent: capture_managed_restoration_fence(owner) }));
          return token;
        };
      },
      currentLocalDocument: identity => {
        const document = local_document_version(identity);
        if (document === undefined) return undefined;
        return { position: local_document_position(identity), document,
          dispatchRevision: localDocumentObservers.get(identity)?.dispatchRevision ?? mapRevision };
      },
      observeLocalDocument: (identity, receive) => {
        if (localDocumentObservers.has(identity) || local_document_version(identity) === undefined) {
          throw new Error("Local Document realization authority is unavailable.");
        }
        const observer = { receive, dispatchRevision: mapRevision };
        localDocumentObservers.set(identity, observer);
        const restore = (event: LiveMapAggregateRestore): void => {
          if (!event.libraries.includes(identity) || mapRevision !== event.revision) return;
          const after = local_document_version(identity);
          if (after === undefined) return;
          observer.dispatchRevision = event.revision;
          prepare_local_document_publication(identity, { after, reset: true, graph: [], css: [] },
            local_document_position(identity, event.previousRevision), event.revision, "cut", undefined,
            local_document_events(after.binding.name), observer)();
        };
        const offRestore = subscribe(aggregateRestoreObservers, restore, identity);
        return () => {
          offRestore();
          if (localDocumentObservers.get(identity) === observer) localDocumentObservers.delete(identity);
        };
      },
      target: aggregate_target,
      root: (identity) => {
        const library = require_library(identity);
        if (library.validation !== PART_COLLECTION_VALIDATION) return library.root;
        const assertCurrent = capture_fence();
        // Internal observations cannot hand out writable installed Part storage.
        const root = clone_live_root(library.root);
        assertCurrent();
        return root;
      },
      projectData: project_installed_data,
      dataKind: (identity, path) => kind_live_path(installed_data_root(identity), must_live_path(path)),
      dataKeys: (identity, path) => keys_live_path(installed_data_root(identity), must_live_path(path)),
      dataArrayRange: (identity, path, bounds) => snap_live_array_range(installed_data_root(identity), must_live_path(path), bounds),
      dataLength: (identity, path) => length_live_path(installed_data_root(identity), must_live_path(path)),
      documentOverlay: (library) => {
        const overlay = require_library(library).documentOverlay;
        if (overlay === undefined) throw new Error("Selected LiveMap library is not a document library.");
        return overlay;
      },
      projectedOverlay: (library) => {
        const overlay = require_library(library).projectedOverlay;
        if (overlay === undefined) throw new Error("Selected LiveMap library is not a data library.");
        return overlay;
      },
      documentCaptureContinuity: (library) => projectedCaptureContinuity.get(require_library(library).identity),
      identityEpoch: () => mapIdentityEpoch,
      acquireLocalDocumentIdentity: acquire_local_document_identity,
      acquireLocalProjectedIdentity: acquire_local_projected_identity,
      snap: aggregate_snap,
      handle: make_internal_path_authority,
      resolveQuid: (quid) => aggregate_quid_locations(libraryRegistry.all()).get(quid),
      prepare: prepare_authority_transition,
      maintainedCoordinates: name => {
        const binding = libraryRegistry.namedBinding(name);
        if (binding === undefined) return undefined;
        const text = documentText.get(binding.identity);
        const regions = documentRegions.get(binding.identity);
        if (text === undefined && regions === undefined) return undefined;
        const overlay = require_document_overlay(require_library(binding.identity).documentOverlay);
        return Object.freeze({
          text: Object.freeze(text?.map(recipe => recipe.path) ?? []),
          /* browser-maintained-proof:start */
          textProofs: Object.freeze([
            ...(text?.map(({path, attribute, owner, region, render, eventSources, executionOwners}) => {
              const occurrences = eventSources === undefined ? undefined : new Map(eventSources.map(({site, receiver}) => {
                const subject = overlay.pathForQuid(receiver);
                const registration = subject === undefined ? undefined : descriptor_array(project_live_path(interaction_state().root, ["descriptors"])!)
                  .map(fromEventCarrier).find(spec => spec.subject.library === name && spec.subject.path !== undefined
                    && document_path_equal(subject, validate_document_path(spec.subject.path))
                    && owns_authored_event_occurrence(spec.id, name)
                    && authored_event_attachment(spec.id) === event_site_attachment(site));
                if (registration === undefined) return undefined;
                return [site, { id: registration.id, proof: sha256_sync(eventFingerprint(registration)),
                  templateProof: sha256_sync(eventFingerprint({ ...registration, id: event_site_attachment(site) })),
                  subject: subject!, receiver }] as const;
              }).filter(entry => entry !== undefined));
              return Object.freeze({
                path, attribute, owner, region: region?.owner, direct: render.direct, fragments: render.fragments, lexicalText: render.lexicalText,
                presentation: render.presentation, resultExpression: render.resultExpression, attributeScalar: render.attributeScalar, optionalAttribute: render.optionalAttribute, authoredStyle: render.authoredStyle,
                eventSources: render.eventSites === undefined ? undefined : new Map(render.eventSites.flatMap(site => {
                  const evidence = occurrences?.get(site);
                  return evidence === undefined ? [] : [[site, evidence] as const];
                })),
                ...(executionOwners === undefined ? {} : {
                  partResult: render.partResult, resultLiterals: render.resultLiterals,
                  executionEvents: occurrences,
                  executionOwners: executionOwners.flatMap(({declaration, owner}) => {
                    const path = overlay.pathForQuid(owner);
                    return path === undefined ? [] : [{declaration, owner, path}];
                  }),
                }),
                ...(render.direct === undefined && render.fragments === undefined && render.presentation === undefined ? {
                  inspectReferences(visit: (reference: AuthoredReference) => void) {
                    const read = candidate_maintained_reader!(queries);
                    render(Object.assign((reference: AuthoredReference) => { visit(reference); return read(reference); },
                      {qualify: read.qualify}));
                  },
                } : {}),
              });
            }) ?? []),
            ...(regions?.flatMap(region => {
              const base = overlay.pathForQuid(region.owner);
              if (base === undefined) throw new Error("Maintained Part owner is unavailable during cut.");
              return (region.optionalLeaves ?? []).map(leaf => Object.freeze({
                path: Object.freeze([...base, ...leaf.path]), direct: leaf.direct, optionalLeaf: true as const,
              }));
            }) ?? []),
          ]),
          /* browser-maintained-proof:end */
          regions: Object.freeze(regions?.map(region => {
            const path = overlay.pathForQuid(region.owner);
            if (path === undefined) throw new Error("Maintained Part owner is unavailable during cut.");
            return path;
          }) ?? []),
        });
      },
      provisionIteratorRegistrations: hostedReceiverBuild ? () => {
        throw new Error("Iterator registration review must precede hosted delivery.");
      } : reviews => {
        if (ordinaryHostedBuild || clientComposition !== undefined || mapRevision !== 0
          || iteratorReviews !== undefined || !reviews.length) throw new Error("Iterator registration review must precede hosted delivery.");
        const assertCurrent = capture_fence();
        const next = new Map<LiveMapLibraryIdentity, InstalledIteratorReview>();
        const sources = new Map<string, string>();
        const descriptors = interaction_descriptors_from_root(project_live_path(interaction_state().root, [])!);
        const read = candidate_maintained_reader!(queries);
        for (const review of reviews) {
          const binding = libraryRegistry.namedBinding(review.document);
          const source = query_data_identity(review.source);
          if (binding === undefined || source === undefined || next.has(binding.identity)) {
            throw new Error("Reviewed iterator names unavailable or duplicate Libraries.");
          }
          const library = require_library(binding.identity);
          const overlay = require_document_overlay(library.documentOverlay);
          const [region, ...others] = documentRegions.get(binding.identity) ?? [];
          if (region === undefined || others.length || documentText.has(binding.identity) || library.documentScopes === undefined
            || document_css_subject_identities(encode_portable_document_stylesheet(stylesheet(binding.identity)), "outbound").length) {
            throw new Error("Reviewed registration requires one fixed complete iterator with unscoped presentation CSS.");
          }
          let iteration: { execution: IteratorExecution; actual: HsonNode; expected: HsonNode } | undefined;
          const prepared = prepare_maintained_region(region, library.root, overlay, read_installed_part, read, false,
            (execution, actual, expected) => { iteration = { execution, actual, expected }; });
          if (iteration === undefined || prepared.operations.length) throw new Error("Reviewed iterator lacks an installed complete composition.");
          const { execution, actual, expected } = iteration;
          const width = execution.keys.length;
          qualify_iterator_registration_review(review, execution, prepared.composition, width);
          const documentEvents = descriptors.filter(event => ordered_projected_value_at(event, ["subject", "library"]) === review.document);
          if (documentEvents.length !== prepared.composition.interactions.length
            || iterator_event_position(descriptors, review.document, prepared.path) === undefined) {
            throw new Error("Reviewed iterator requires every installed Event in one ordered Document block.");
          }
          const installedSource = require_library(source).root;
          const plan = plan_complete_iterator(execution, installedSource, installedSource, [], actual, expected,
            prepared.path, region.owner, overlay, library.documentScopes, prepared.composition, review.role);
          if (plan === undefined || plan.steps.length) throw new Error("Reviewed iterator lacks qualified source and row correspondence.");
          plan.verify(overlay, library.documentScopes);
          verify_restored_region(prepared.path, prepared.composition, { name: review.document, descriptors,
            document: borrow_document_scoped_library({ owner: binding.identity, root: library.root, overlay,
              issued: mapIdentityEpoch.issued(), scopes: library.documentScopes, stylesheet: stylesheet(binding.identity), assertCurrent }) });
          const partCollection = libraryRegistry.namedBinding(prepared.composition.selections[0]!.collection);
          if (partCollection?.validation !== PART_COLLECTION_VALIDATION) throw new Error("Unqualified reviewed iterator Part collection.");
          next.set(binding.identity, { review, owner: region.owner, parts: partCollection.identity, source, width });
          // Source disclosure can govern argument publication for either role.
          // It never changes which correspondence the authority prepares.
          if (review.role !== "slot" || execution.site.capturesSourceMember) sources.set(review.document, review.source);
        }
        assertCurrent();
        iteratorReviews = next;
        reviewedEventSources = sources.size ? sources : undefined;
      },
      reviewIteratorInformation: hostedReceiverBuild ? () => undefined : name => {
        const binding = libraryRegistry.namedBinding(name);
        if (binding === undefined || ordinaryHostedBuild || clientComposition !== undefined) return undefined;
        const {identity} = binding;
        const [region, ...others] = documentRegions.get(identity) ?? [];
        const text = documentText.get(identity) ?? [];
        const library = require_library(identity);
        if (region === undefined || others.length || !text.length || iteratorReviews?.has(identity)
          || text.some(recipe => recipe.region?.owner !== region.owner || !recipe.eventSources?.length)
          || library.documentScopes === undefined) return undefined;
        const overlay = require_document_overlay(library.documentOverlay);
        let iteration: { execution: IteratorExecution; actual: HsonNode; expected: HsonNode } | undefined;
        const prepared = prepare_maintained_region(region, library.root, overlay, read_installed_part, candidate_maintained_reader!(queries),
          false, (execution, actual, expected) => { iteration = {execution, actual, expected}; }, undefined, text);
        if (iteration === undefined || prepared.operations.length || prepared.composition.styles.length
          || prepared.composition.interactions.some(event => event.kind !== "browser" || event.listener.target !== "element" || event.outcomes.length)
          || document_css_subject_identities(encode_portable_document_stylesheet(stylesheet(identity)), "outbound").length) return undefined;
        const { execution, actual, expected } = iteration;
        const source = query_data_identity(execution.site.library);
        if (source === undefined || execution.site.capturesSourceMember) return undefined;
        const installed = require_library(source).root;
        const plan = plan_complete_iterator(execution, installed, installed, [], actual, expected,
          prepared.path, region.owner, overlay, library.documentScopes, prepared.composition);
        if (plan === undefined || plan.steps.length) return undefined;
        const rowDepth = prepared.path.length + 2;
        if (text.some(recipe => recipe.path.length < rowDepth || recipe.eventSources?.some(({receiver}) => {
          const subject = overlay.pathForQuid(receiver);
          return subject === undefined || subject.length < rowDepth
            || recipe.path.slice(0, rowDepth).some((part, index) => part !== subject[index]);
        }))) return undefined;
        plan.verify(overlay, library.documentScopes);
        const descriptors = interaction_descriptors_from_root(project_live_path(interaction_state().root, [])!);
        if (iterator_event_position(descriptors, name, prepared.path) === undefined) return undefined;
        verify_restored_region(prepared.path, prepared.composition, { name, descriptors,
          document: borrow_document_scoped_library({owner: identity, root: library.root, overlay,
            issued: mapIdentityEpoch.issued(), scopes: library.documentScopes, stylesheet: stylesheet(identity), assertCurrent: capture_fence()}) });
        const review = Object.freeze({owner: region.owner, source});
        iteratorInformation.set(identity, review);
        return {row: rowDepth - 1, owner: region.owner, nested: execution.site.fixedParts, current: () => iteratorInformation.get(identity) === review
          && query_data_identity(execution.site.library) === source};
      },
      iteratorEventSources: () => reviewedEventSources,
      establishInitialComposition: (documents, saved) => {
        if (!documents.some(document => document.compositionText?.length || document.compositionRegions?.length)) return;
        assert_uncomposed_mutation_allowed();
        const position = capture_fence(), management = transitionController.captureManagementPosition();
        const read = candidate_maintained_reader!(queries);
        const next = new Map(documentText);
        const regions = new Map(documentRegions);
        const descriptors = saved === undefined ? [] : interaction_descriptors_from_root(project_live_path(interaction_state().root, [])!);
        for (const document of documents) {
          if (!document.compositionText?.length && !document.compositionRegions?.length) continue;
          const binding = libraryRegistry.namedBinding(document.name);
          if (binding === undefined) throw new Error("Maintained initial Document is unavailable.");
          const state = require_library(binding.identity);
          const overlay = require_document_overlay(state.documentOverlay);
          const capture = saved?.get(document.name);
          if (capture !== undefined && (capture.scopes === undefined || document.compositionScopes === undefined)) {
            throw new Error("Saved maintained Part requires scoped material.");
          }
          if (document.compositionText?.length) {
            next.set(state.identity, attach_maintained_document_text(document.compositionText, state.root, overlay, read));
          }
          if (document.compositionRegions?.length) {
            const evidence = capture === undefined ? undefined : { name: document.name, descriptors,
              document: qualify_document_scoped_companions(state.root, capture.scopes, capture.css) };
            regions.set(state.identity, attach_maintained_document_regions(document.compositionRegions, state.root, overlay, read_installed_part, read, evidence));
          }
        }
        assert_region_budget!(regions);
        position(); management();
        transitionController.acceptAuthority(transitionController.prepareAuthority({
          commit: Object.freeze({ kind: "aggregate", changed: false, prevRev: mapRevision, rev: mapRevision, operations: Object.freeze([]) }),
          privateChanged: true, libraryModes: [], assertManagementCurrent: management,
          baseStillCurrent: () => { position(); return true; },
          install: () => { documentText = next; documentRegions = regions; }, notify: () => {},
        }));
      },
      hasMaintainedData: identity => maintainedData?.destinations.has(identity) === true
        || maintainedOccurrences?.destinations.has(identity) === true
        || executableReceiving?.destinations.destinations.has(identity) === true,
      previewMaintainedDefinitions: (definitions, members) => {
        assert_occurrence_query_names(maintainedOccurrences, members.filter(member => !("information" in member)).map(member => member.name));
        return realize_maintained_definitions(definitions, members, queries, query_data_identity, query_data_root);
      },
      establishInitialData: (definitions, members) => {
        assert_uncomposed_mutation_allowed();
        const queryNames = new Set(members.filter(member => !("information" in member)).map(member => member.name));
        const next = bind_maintained_data(definitions, query_data_identity, queryNames);
        const hosted = new Set(members.flatMap(member => "information" in member && !member.information.owned ? [member.information.id] : []));
        const occurrences = bind_data_occurrences(definitions, name => libraryRegistry.namedBinding(name)?.identity, queryNames, undefined, hosted);
        assert_occurrence_query_names(occurrences, queryNames);
        verify_occurrence_sources(occurrences, systemState?.root);
        verify_occurrence_data(occurrences, next?.destinations, query_data_root);
        queries = verify_maintained_values(next, queries, query_data_root, prepare_query_members(members));
        queryWork = undefined;
        maintainedData = next;
        maintainedOccurrences = occurrences;
      },
      resolveDocumentOccurrence: (owner, id, path) => {
        if (ordinaryHostedBuild || clientComposition !== undefined) return undefined;
        if (path !== undefined) {
          if (transitionController.managedExecutionOwner() !== undefined) return undefined;
          const library = libraryRegistry.binding(owner);
          if (library === undefined || !owns_authored_event_occurrence(id, library.name)) return undefined;
          const attachment = authored_event_attachment(id);
          const currentRegistration = () => {
            const entry = descriptor_array(project_live_path(interaction_state().root, ["descriptors"])!)
              .find(candidate => descriptor_id(candidate) === id);
            if (entry === undefined) return;
            const spec = fromEventCarrier(entry);
            if (spec.subject.library === library.name && spec.subject.path !== undefined) return spec;
          };
          const registration = currentRegistration();
          const overlay = require_library(owner).documentOverlay;
          const receiver = registration?.subject.path === undefined ? undefined : overlay?.quidAtPath(validate_document_path(registration.subject.path));
          if (registration === undefined || receiver === undefined) return undefined;
          const fingerprint = eventFingerprint(registration);
          const linked = () => new Set((documentText.get(owner) ?? []).flatMap(recipe => (recipe.eventSources ?? [])
            .filter(source => source.receiver === receiver && attachment === event_site_attachment(source.site)).map(source => source.site)));
          if (!linked().size) return undefined;
          return data => {
            if (data === undefined || libraryRegistry.binding(owner) === undefined) return;
            const sites = linked();
            if (sites.size === 0) return;
            const value = hson_data_value(data);
            transitionController.runUnmanaged(() => {
              const current = currentRegistration();
              if (current?.subject.path === undefined || eventFingerprint(current) !== fingerprint
                || require_library(owner).documentOverlay?.quidAtPath(validate_document_path(current.subject.path)) !== receiver) return;
              const packet = { id, fingerprint, value };
              const prepared = prepare_authority_transition([], false, undefined, undefined, undefined,
                undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, false, { packet, sites });
              transitionController.acceptAuthority(prepared);
            });
          };
        }
        const bound = maintainedOccurrences?.sources.get(id);
        if (bound === undefined || bound.owner !== owner) return undefined;
        const source = bound.source;
        const installed = occurrenceTransfers.get(bound);
        if (installed !== undefined) return installed;
        const transfer = (packet: HsonDataValue | undefined) => {
          const plan = maintainedOccurrences;
          const current = plan?.sources.get(id);
          if (plan === undefined || current !== bound) return;
          if (packet === undefined) throw new Error(`Informational Event ${source.address} requires a captured packet.`);
          transitionController.runUnmanaged(() => {
            const writes = occurrence_writes(current, hson_data_value(packet), plan.destinations,
              maintainedData?.destinations, query_data_root);
            const information = queries.get(source.address);
            const changes: readonly QueryChange[] | undefined =
              information?.plan.kind !== "information" || information.plan.id !== id ? undefined
                : [{ kind: "sample", name: source.address, lifetime: information.lifetime, id, value: packet }];
            const prepared = prepare_authority_transition([], false, undefined, undefined, undefined,
              undefined, undefined, undefined, changes, undefined, undefined, writes);
            transitionController.acceptAuthority(prepared);
          });
        };
        occurrenceTransfers.set(bound, transfer);
        return transfer;
      },
      establishExecutableReceiving: (definitions, authorization) => {
        assert_uncomposed_mutation_allowed();
        if (executableReceiving !== undefined) throw new Error("Executable receiving scope is already installed.");
        function prepare(writes: ReadonlyMap<LiveMapLibraryIdentity, readonly LiveMapCoreWriteOp[]>,
          assertCurrent: () => void, installed?: () => void, withdrawing = false) {
          const position = transitionController.captureManagementPosition();
          return prepare_authority_transition([], false, undefined, undefined, undefined, () => {
            position();
            assertCurrent();
          }, undefined, undefined, undefined, undefined, undefined, writes, installed, withdrawing);
        }
        const linked = bind_executable_receiving(definitions, authorization, query_data_identity, query_data_root, () => queries,
          maintainedData, (writes, assertCurrent, installed) => transitionController.runUnmanaged(() => {
            let reported = false;
            const accept = () => { reported = true; installed(); };
            const prepared = prepare(writes, assertCurrent, accept);
            transitionController.acceptAuthority(prepared);
            if (!reported) accept();
          }));
        if (linked === undefined) return undefined;
        executableReceiving = linked;
        const stop = subscribe(aggregatePositionObservers, { phase: "installed", listener: linked.refresh });
        linked.refresh();
        return Object.freeze({
          current: linked.graph.current,
          dispose() {
            if (executableReceiving !== linked) return;
            // Revoke publication rights and displace outstanding candidates
            // before planning any fallback or notifying a receiving observer.
            linked.dispose();
            transitionController.fenceWithdrawal();
            stop();
            const release = () => { if (executableReceiving === linked) executableReceiving = undefined; };
            transitionController.runUnmanaged(() => {
              remember_executable_withdrawal(linked.sites());
              const writes = linked.fallbackWrites();
              const pending = prepare(writes, () => {}, release, true);
              transitionController.acceptAuthority(pending);
              release();
            });
          },
        });
      },
      establishExecutableQueries: authorization => {
        if (hostedReceiverBuild) throw new Error("Executable Queries require editable LiveMap authoring.");
        assert_uncomposed_mutation_allowed();
        if (executableQueries !== undefined) throw new Error("Executable Query scope is already installed.");
        const linked = bind_executable_queries(queries, authorization, () => queryRealization?.results ?? queries,
          query_data_root, (lifetime, answer, assertCurrent, installed) => {
            const answers = new Map(queryRealization?.answers);
            answers.set(lifetime, answer);
            publish_query_realization!(answers, assertCurrent, installed);
          });
        if (linked === undefined) return;
        executableQueries = linked;
        const stop = subscribe(aggregatePositionObservers, { phase: "installed", listener: linked.refresh });
        linked.refresh();
        return Object.freeze({
          dispose() {
            if (executableQueries !== linked) return;
            assert_uncomposed_mutation_allowed();
            stop();
            linked.dispose();
            publish_query_realization!(new Map(), () => {}, () => { executableQueries = undefined; });
          },
        });
      },
      establishInitialQueries: members => {
        if (members.length === 0) return;
        assert_uncomposed_mutation_allowed();
        const changes = prepare_query_members(members);
        transitionController.acceptAuthority(prepare_authority_transition([], false, undefined, undefined, undefined,
          undefined, undefined, undefined, changes));
      },
      prepareRetirement: (selection, writes) =>
        transitionController.runUnmanaged(() => prepare_retirement(selection, writes)),
      prepareRetirementManaged: (owner, selection, writes) =>
        transitionController.runManaged(owner, () => prepare_retirement(selection, writes, owner)),
      prepareQueryChanges: (changes, writes = [], owner) => {
        const prepare = () => {
          assert_uncomposed_mutation_allowed();
          return prepare_authority_transition(writes, false, undefined, undefined, undefined, undefined, undefined, undefined, changes);
        };
        return owner === undefined ? transitionController.runUnmanaged(prepare) : transitionController.runManaged(owner, prepare);
      },
      queryNames: () => Object.freeze([...queries.keys()].sort()),
      queryDefinitions: () => new Map(queries),
      readQuery: (name, path = []) => {
        const selected = (queryRealization?.results ?? queries).get(name)?.value;
        if (selected === undefined) return undefined;
        const checked = must_live_path(path);
        if (checked.length === 0) return selected;
        const value = ordered_projected_value_at(hson_data_value(selected), checked);
        return value === undefined ? undefined : hson_data_from_value(value);
      },
      queryLifetime: name => queries.get(name)?.lifetime,
      withPublicBatch: transitionController.withPublicBatch,
      prepareManaged: (owner, writes, scopedDocuments) => transitionController.runManaged(
        owner,
        () => prepare_authority_transition(writes, false, scopedDocuments),
      ),
      documentScopes: (identity) => require_library(identity).documentScopes,
      scopedDocumentState: (identity) => {
        const library = require_library(identity), assertCurrent = capture_fence();
        const context = { owner: identity, root: library.root, overlay: require_document_overlay(library.documentOverlay), issued: mapIdentityEpoch.issued() };
        return capture_document_scoped_library({ ...context,
          scopes: library.documentScopes ?? make_document_scoped_quads(context,
            [...(library.documentQuads?.byName ?? [])].map(([name, quid]) => ({ name, quid, kind: "element" })), []),
          stylesheet: stylesheet(identity), effects: undefined, identityEffects: [], initialStyles: [], steps: [], changed: false, assertCurrent });
      },
      prepareHostedPublication: prepare_hosted_publication,
      preparedSystemRoot: (transition) => {
        const root = preparedSystemRoots.get(transition);
        if (root === undefined) throw new Error("Unknown prepared authority transition.");
        return root;
      },
      accept: transitionController.acceptAuthority,
      reserve: transitionController.reserveAuthority,
      assertPrepared: transitionController.assertPreparedAuthority,
      discard: transitionController.discardAuthority,
      // Direct Data, interaction and Document commits never enter as replay.
      commit: (writes) => transitionController.runUnmanaged(
        () => transitionController.acceptAuthority(prepare_authority_transition(writes)).commit),
      commitDocumentOperation: (library, operation) => transitionController.runUnmanaged(
        () => commit_document_operation(library, operation)),
      documentCommitFor: (library, commit) => documentCommitByAggregate.get(commit)?.get(library),
      documentStateFor: (library, commit) => documentStateByAggregate.get(commit)?.documents.get(library),
      aggregateCommitForDocument: (commit) => aggregateByDocumentCommit.get(commit),
      observe: (listener, library) => subscribe(aggregateObservers, commit => {
        if (library === undefined || libraryRegistry.get(library) !== undefined) listener(commit);
      }, library),
      observeRestore: (listener, library) => subscribe(aggregateRestoreObservers, event => {
        if (library === undefined || libraryRegistry.get(library) !== undefined) listener(event);
      }, library),
      watch: (library, path, listener) => {
        const watch: AggregateWatch = Object.freeze({
          library: require_library(library).identity,
          path: clone_live_path(must_live_path(path)),
          listener,
        });
        return subscribe(aggregateWatches, watch, library);
      },
      feed: (library, path, listener) => {
        const feed: AggregateFeed = Object.freeze({
          library: require_library(library).identity,
          path: clone_live_path(must_live_path(path)),
          listener,
        });
        return subscribe(aggregateFeeds, feed, library);
      },
      inspect: () => Object.freeze({
        revision: mapRevision,
        libraries: Object.freeze(libraryRegistry.all().map((library) => Object.freeze({
          identity: library.identity,
          mode: library.mode,
          root: clone_live_root(library.root),
          hsonSchemaAttached: library.hsonSchema !== undefined,
        }))),
      }),
      telemetry: () => Object.freeze({
        candidateRootsCloned: aggregateCandidateRootsCloned,
        schemaValidations: aggregateSchemaValidations,
        aggregatePublications,
        acceptedTransitions: aggregateAcceptedTransitions,
      }),
    };
    aggregateAuthority = Object.freeze(editableAuthority);
  }

  return aggregateAuthority;
}

function document_material_payloads(documents: readonly QualifiedDocument[]): ReadonlySet<string> {
  const flat = documents.flatMap(({ companions }) => companions.kind === "portable-scoped" ? [] : [companions.flat.quads]);
  const scoped = documents.flatMap(({ companions }) => companions.kind === "portable-scoped"
    ? companions.portable.scopes.subjects.map(subject => subject.name.slice(1)) : []);
  return new Set([...disposable_document_quad_payloads(flat), ...scoped]);
}

function require_projected_overlay(
  overlay: LiveMapProjectedIdentityOverlay | undefined,
): LiveMapProjectedIdentityOverlay {
  if (overlay !== undefined) return overlay;
  throw new Error("Projected LiveMap identity overlay is unavailable.");
}

function require_document_overlay(
  overlay: import("./livemap.document.identity.js").LiveMapDocumentIdentityOverlay | undefined,
): import("./livemap.document.identity.js").LiveMapDocumentIdentityOverlay {
  if (overlay !== undefined) return overlay;
  throw new Error("LiveMap document mode is missing its identity overlay.");
}

function must_replay_value(
  path: LivePath,
  expected: OrderedProjectedValue | undefined,
  actual: OrderedProjectedValue | undefined,
  opIndex?: number,
): void {
  if (optional_ordered_projected_value_equal(expected, actual)) return;

  throw new LiveMapReplayError(
    path,
    expected,
    actual,
    opIndex,
  );
}

/** Independently reproduce an admitted received effect against this candidate. */
function plan_received_data_operation(
  root: HsonNode,
  expected: LiveMapProjectedDataOp,
  index: number,
  domain: "data" | "system",
) {
  must_replay_value(expected.path, expected.prev, project_live_path(root, expected.path), index);
  const localWrite = write_op_from_projected_effect(expected);
  const planned = plan_write_ops(root, [localWrite], domain);
  must_replay_value(expected.path, expected.next, project_live_path(root, expected.path), index);
  must_replay_operation(expected, planned.effects, index, domain === "system");
  return { localWrite, planned };
}

function must_replay_operation(
  submitted: LiveMapProjectedDataOp,
  planned: readonly LiveMapProjectedDataOp[],
  opIndex: number,
  system = false,
): void {
  const actual = planned[0];
  // Systems have no identity retirement: emitted move evidence alone is not a change.
  if (planned.length !== 1 || actual === undefined
    || system && optional_ordered_projected_value_equal(actual.prev, actual.next)) {
    throw new LiveMapReplayInputError("Hosted replay operation did not produce one exact authority operation.",
      opIndex, "UNCHANGED_STAGED_OPERATION");
  }
  if (!livemap_projected_operation_equal(submitted, actual)) {
    throw new LiveMapReplayInputError("Hosted replay operation disagrees with its complete planned evidence.", opIndex);
  }
}

/** Enforce the sole public Schema authority against one complete canonical root. */
function must_hson_schema_family(schema: QualifiedHsonSchema, family: "data" | "document"): void {
  const kind = compiled_hson_schema_of(schema).semantic.kind;
  const schemaFamily = kind === "document" || kind === "document-element" ? "document" : "data";
  if (schemaFamily !== family) throw new Error(`LiveMap ${family} Library requires a ${family} Schema.`);
}

/** Small conservative dependency rule for final Data Schema diagnostics.
 * Plain structural contracts validate children independently. A union, literal,
 * or refinement may govern several children, so retain that whole subtree.
 * In particular, a configured unique issue's relatedPath is not a local scalar
 * constraint, even though its reported path ends at one conflicting selector.
 */
function schema_validation_dependency(schema: QualifiedHsonSchema, path: LivePath): LivePath {
  const graph = compiled_hson_schema_of(schema).graph;
  let ref = graph.capabilities.projectedRoot;
  let depth = 0;
  const visited = new Set<string>();
  while (ref !== undefined && depth < path.length) {
    const key = `${ref}:${depth}`;
    if (visited.has(key)) break;
    visited.add(key);
    const node = graph.nodes[ref], part = path[depth];
    if (node?.kind === "projected-ref") { ref = node.target; continue; }
    if (node?.kind === "projected-optional" || node?.kind === "projected-nullable") { ref = node.base; continue; }
    const child = node?.kind === "projected-object" && typeof part === "string"
      ? node.properties.find(([name]) => name === part)?.[1] ?? node.additional
      : node?.kind === "projected-record" && typeof part === "string" ? node.value
      : node?.kind === "projected-array" && typeof part === "number" ? node.item
      : node?.kind === "projected-tuple" && typeof part === "number" ? node.items[part] : undefined;
    if (child === undefined) break;
    ref = child;
    depth += 1;
  }
  return path.slice(0, depth);
}

function must_hson_schema_root(schema: QualifiedHsonSchema, root: HsonNode): void {
  validate_hson_schema_graph(schema, root);
}

function interaction_descriptors_from_graph(root: HsonNode): readonly OrderedProjectedValue[] {
  return must_core_array_value(project_live_path(root, ["descriptors"]), ["descriptors"]);
}

function must_projected_root_value(root: HsonNode): OrderedProjectedValue {
  const value = project_live_path(root, []);
  if (value !== undefined) return value;
  throw new Error("LiveMap data root does not resolve.");
}

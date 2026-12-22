import type { DocumentRegionRecipe, DocumentTextRecipe, ReadMaintainedValue } from "./livemap.document.composition.js";
import type { PortableAggregateSnapshot } from "./livemap.hosted.internal.types.js";
import type { HsonDataValue } from "../data/hson-data.js";
import type { AuthoredQueryMember, QueryChange, QueryRestoreEvidence } from "./livemap.queries.js";
import type { HsonNode, JsonValue } from "../../core/types.js";
import type { LocalDocumentRealizationObserver, ReceivingConsequenceObserver, ReceivingDelivery, ReceivingTopologyToken } from "./livemap.receiving-consequence.js";
import type { HsonSchema } from "../transform/transform.types.js";
import type { LiveMapGraphCommit, LiveMapGraphOp, LiveMapSnapshot, LivePath } from "../../types/livemap.types.js";
import type { LiveMapIdentityEpochController } from "./livemap.identity-epoch.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import type { LiveMapProjectedIdentityOverlay } from "./livemap.projected.identity.js";
import type {
  LiveMapAggregateCommit,
  LiveMapAggregateWrite,
  LiveMapLibraryIdentity,
  LiveMapLibraryState,
  LiveMapRetirementSelection,
  LiveMapStructuralTarget,
} from "./livemap.library.js";
import type { LiveMapSystemIdentity } from "./livemap.system.js";
import type {
  PreparedLiveMapAuthorityTransition,
  LiveMapTransitionController,
} from "./livemap.authority.js";
import type { LiveMapRuntimeIdentityParticipant } from "./livemap.runtime-identity.js";
import type { LiveMapDocumentPath } from "../../types/livemap.types.js";
import type {
  HostedAggregateCommit,
  PortableAggregateCommit,
  HostedRegistry,
  HostedRegistryBinding,
  HostedAuthorityFence,
} from "./livemap.hosted.js";

/** Private same-process cut evidence, without portable occurrence identities. */
export type MaintainedDocumentCoordinates = Readonly<{
  text: readonly LiveMapDocumentPath[];
  regions: readonly LiveMapDocumentPath[];
  textProofs?: readonly Readonly<{
    path: readonly number[];
    attribute?: string;
    attributeScalar?: true;
    optionalAttribute?: true;
    authoredStyle?: true;
    presentation?: DocumentTextRecipe["render"]["presentation"];
    direct: DocumentTextRecipe["render"]["direct"];
    fragments?: readonly import("../../internal/browser-maintained-proof.js").MaintainedTextFragment[];
    lexicalText?: DocumentTextRecipe["render"]["lexicalText"];
    owner?: string;
    region?: string;
    eventSources?: ReadonlyMap<import("./livemap.part-operand.js").PartEventSite, Readonly<{ id: string; proof: string; templateProof: string; subject: readonly number[]; receiver: string }>>;
    partResult?: DocumentTextRecipe["render"]["partResult"];
    resultLiterals?: DocumentTextRecipe["render"]["resultLiterals"];
    executionOwners?: readonly Readonly<{
      declaration: import("./livemap.document.composition.js").PartExecutionDeclaration;
      owner: string;
      path: LiveMapDocumentPath;
    }>[];
    executionEvents?: ReadonlyMap<import("./livemap.document.composition.js").PartEventSite, Readonly<{id: string; proof: string}>>;
    inspectReferences?: (visit: (reference: import("../../internal/maintained-reference.js").AuthoredReference) => void) => void;
    optionalLeaf?: true;
  }>[];
}>;

/** Detached graph and Document companions shared by selected cuts. @internal */
export type SelectedLibraryState = Readonly<{
  name: string;
  root: HsonNode;
  quads?: import("../../types/livemap.types.js").PortableDocumentQuads;
  scopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
  css?: import("../../types/document-css.types.js").DocumentCssRecord;
}>;

type InternalLiveMapOwner = Readonly<{
  root: () => HsonNode;
}>;

/** One detached SSR candidate, captured and translated under one aggregate fence. @internal */
export type DocumentSsrCandidate = Readonly<{
  revision: number;
  root: HsonNode;
  css: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheetRecord;
  quads?: import("../../types/livemap.types.js").PortableDocumentQuads;
  correspondence: readonly import("./livemap.document.quad.js").DocumentQuadCorrespondence[];
}>;

/** One installation's correspondence. Consumers must check its fence before use. @internal */
export type PortableQuadRestoration = Readonly<{
  associations: readonly (import("./livemap.document.quad.js").DocumentQuadCorrespondence & Readonly<{
    library: LiveMapLibraryIdentity;
    libraryName: string;
  }>)[];
  /** Invalid after any identity, graph, registry or authority change, including publication reentrancy. */
  assertCurrent: () => void;
}>;

/** Local, single-document handoff prepared by the restoring Library owner. @internal */
export type PortableDocumentHandoff = Readonly<{
  owner: ReceivingLiveMapAuthority;
  library: LiveMapLibraryIdentity;
  libraryName: string;
  quads: import("../../types/livemap.types.js").PortableDocumentQuads | undefined;
  portableCss: readonly string[];
  receivingCss: readonly string[];
  assertCurrent: () => void;
  /** Accept Library CSS once; refresh the fence only for this owned transition. */
  acceptCss: () => void;
}>;

/** Original SSR correspondence backed by one receiving installation. No mutation authority.
 * Authenticate through the issuing owner's assert before use, and recheck after any await.
 * Aggregate position, management, identity or attachment changes permanently expire it. @internal */
export type ReceivingDocumentHandoff = Readonly<{
  libraryName: string;
  authority: HostedAuthorityFence;
  revision: number;
  registryDigest: string;
  projectionDigest: string;
  /** Exactly the marker table used by hosted SSR; absent without CSS subject demand. */
  quads: import("../../types/livemap.types.js").PortableDocumentQuads | undefined;
  subjects: readonly import("./livemap.document.quad.js").DocumentQuadCorrespondence[];
  /** Includes unmarked authored subjects and occurrence roots at canonical content paths. */
  identities: readonly Readonly<{ path: LiveMapDocumentPath; quid: string }>[];
  /** Original namespaces also identify authored subjects without HTML markers. */
  scopes: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord | undefined;
  portableCss: readonly string[];
  receivingCss: readonly string[];
  assertCurrent: () => void;
}>;

/** Single receiving owner's bounded admission lifetime, never a label registry. @internal */
export type ReceivingDocumentHandoffOwner = Readonly<{
  prepare: (libraryName: string) => ReceivingDocumentHandoff;
  assert: (candidate: unknown, libraryName: string) => void;
  /** Forget admission evidence when the handoff finishes or is abandoned; never renew it. */
  release: () => void;
}>;

const INTERNAL_OWNERS = new WeakMap<object, InternalLiveMapOwner>();

const INTERNAL_AUTHORITY_POSITION_OBSERVERS = new WeakMap<object, (listener: (revision: number) => void) => () => void>();

/** Selected managed libraries can follow map-wide authority position without a mutation event. @internal */
export function register_internal_authority_position_observer(
  owner: object,
  observe: (listener: (revision: number) => void) => () => void,
): void {
  INTERNAL_AUTHORITY_POSITION_OBSERVERS.set(owner, observe);
}

/** Present on map-backed selected libraries when their owner reports position. @internal */
export function internal_authority_position_observer(
  owner: object,
): ((listener: (revision: number) => void) => () => void) | undefined {
  return INTERNAL_AUTHORITY_POSITION_OBSERVERS.get(owner);
}

export type LiveMapAggregateRestore = Readonly<{
  previousRevision: number;
  revision: number;
  libraries: readonly LiveMapLibraryIdentity[];
  changedLibraries: readonly LiveMapLibraryIdentity[];
  continuity: "same-epoch" | "new-epoch";
  documentState: (library: LiveMapLibraryIdentity) => Readonly<{
    root: HsonNode;
    overlay: LiveMapDocumentIdentityOverlay;
  }> | undefined;
}>;

/** Non-public aggregate capability used only by architecture acceptance tests. @internal */
export type InternalLiveMapAggregateAuthority = Readonly<{
  bindReceivingSelection?: import("./livemap.receiving-data.js").BindReceivingSelection;
  requalify?: ReturnType<typeof import("./livemap.receiving-data.js").make_receiving_data_control>["requalify"];
  resolveDocumentOccurrence: (owner: LiveMapLibraryIdentity, id: string, path?: readonly number[]) =>
    ((packet: import("../data/hson-data.js").HsonDataValue | undefined) => void) | undefined;
  /** Insertion-ordered opaque identities; this is an in-package test seam, not a selector API. */
  libraries: () => readonly LiveMapLibraryIdentity[];
  systemState: (key: string) => LiveMapSystemIdentity | undefined;
  systemRoot: (system: LiveMapSystemIdentity) => HsonNode;
  systemTarget: (system: LiveMapSystemIdentity, path: LivePath) => import("./livemap.library.js").LiveMapSystemTarget;
  revision: () => number;
  libraryBindings: () => readonly import("./livemap.library.js").LiveMapLibraryBinding[];
  libraryBinding: (identity: LiveMapLibraryIdentity) => import("./livemap.library.js").LiveMapLibraryBinding | undefined;
  interactionSystem: () => LiveMapSystemIdentity;
  configureLibraries: (names: readonly string[]) => void;
  /** Accept one locally prepared, portable batch as one topology transition. @internal */
  admit: (definitions: readonly Readonly<{
    name: string;
    root: HsonNode;
    hsonSchema: HsonSchema;
    family: "data" | "document";
    validation?: import("./livemap.parts.js").DataLibraryValidation;
    scopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
    compositionScopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
    quads?: import("../../types/livemap.types.js").PortableDocumentQuads;
    css?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
    compositionStyles?: readonly import("./livemap.document.composition.js").DocumentCompositionStyle[];
    compositionInteractions?: readonly import("./livemap.document.composition.js").DocumentCompositionInteraction[];
    documentInteractions?: readonly import("../../core/ordered-projected-value.js").OrderedProjectedObject[];
  }>[], afterInstall?: (identities: readonly LiveMapLibraryIdentity[]) => void,
    beforeInstall?: () => void) => LiveMapAggregateCommit;
  /** Same-admission storage from the private source owner; raw inputs use admit. */
  addOwnedLibraries: (definitions: readonly (Parameters<InternalLiveMapAggregateAuthority["admit"]>[0][number]
    & Readonly<{ part?: import("./livemap.parts.js").PartLibraryCandidate; dataFields?: readonly import("./livemap.data.maintained.js").AuthoredDataField[]; dataMembers?: readonly string[]; compositionText?: readonly DocumentTextRecipe[]; compositionRegions?: readonly DocumentRegionRecipe[] }>)[],
    afterInstall?: (identities: readonly LiveMapLibraryIdentity[]) => void, beforeInstall?: () => void,
    interactionAdds?: import("../../types/livemap.types.js").LiveMapLibraryAddOperation["operation"]["interactionAdds"], queries?: readonly AuthoredQueryMember[]) => LiveMapAggregateCommit;
  /** Admit authorized client-local initializers through the private composition path. @internal */
  addClientLocalLibraries: (definitions: readonly Readonly<{
    name: string;
    root: HsonNode;
    hsonSchema: HsonSchema;
    family: "data" | "document";
    validation?: import("./livemap.parts.js").DataLibraryValidation;
    scopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
    compositionScopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
    quads?: import("../../types/livemap.types.js").PortableDocumentQuads;
    css?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
  }>[], afterInstall?: (identities: readonly LiveMapLibraryIdentity[]) => void, assertAcceptance?: () => void, interactionAdds?: import("../../types/livemap.types.js").LiveMapLibraryAddOperation["operation"]["interactionAdds"]) => LiveMapAggregateCommit;
  /** Enforce the public mutation fence before decoding a public topology request. @internal */
  assertPublicMutationAllowed: () => void;
  /** Existing aggregate capture fence, also covering non-revisioned identity state. @internal */
  captureFence: () => () => void;
  captureAdmissionFence: () => () => void;
  /** Explicit bounded SSR subject demand; never reads LiveTree CSS or acquires identity. */
  captureDocumentSsr: (library: LiveMapLibraryIdentity, demanded: readonly string[]) => DocumentSsrCandidate;
  /** Private initial receiver installation after owner-proven sparse acquisition. @internal */
  /** Current Library-local authored correspondence; no graph capture. @internal */
  documentQuad: (library: LiveMapLibraryIdentity, name: string | undefined, quid: string | undefined) => import("./livemap.document.quad.js").DocumentQuadSubject | undefined;
  /** Observational projection using the current owning overlay; includes unchanged authored bindings. */
  projectDocumentCorrespondence: (library: LiveMapLibraryIdentity, quids: readonly string[]) => import("../../types/livemap.types.js").PortableDocumentQuads | undefined;
  /** Fresh portable restoration with disposable operation-local associations for a future consumer. */
  restorePortableLibrariesWithCorrespondence: (snapshot: LiveMapSnapshot) => PortableQuadRestoration;
  assertPortableDocumentHandoff: (candidate: PortableDocumentHandoff) => void;
  preparePortableDocumentHandoff: (library: LiveMapLibraryIdentity, restoration: PortableQuadRestoration) => PortableDocumentHandoff;
  /** Transfer initial correspondence once to the original Echo management lease. */
  claimClientDocumentHandoff: (owner: object, projection: Readonly<{ digest: string; assertCurrent: () => void }>) => ReceivingDocumentHandoffOwner;
  /** Stage one topology batch under Locus management without installing it. @internal */
  prepareAddLibrariesManaged: (owner: object, definitions: readonly Readonly<{
    name: string;
    root: HsonNode;
    hsonSchema: HsonSchema;
    family: "data" | "document";
    validation?: import("./livemap.parts.js").DataLibraryValidation;
    scopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
    compositionScopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
    quads?: import("../../types/livemap.types.js").PortableDocumentQuads;
    css?: import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
  }>[], assertEntryCurrent?: () => void) => Readonly<{
    transition: PreparedLiveMapAuthorityTransition;
    identities: readonly LiveMapLibraryIdentity[];
  }>;
  /** Continue owned source admission under the same exact management grant. */
  prepareAddOwnedLibrariesManaged: (owner: object, definitions: readonly (
    Parameters<InternalLiveMapAggregateAuthority["prepareAddLibrariesManaged"]>[1][number]
    & Readonly<{ part?: import("./livemap.parts.js").PartLibraryCandidate; compositionText?: readonly DocumentTextRecipe[]; compositionRegions?: readonly DocumentRegionRecipe[] }>)[], assertEntryCurrent?: () => void,
    interactionAdds?: import("../../types/livemap.types.js").LiveMapLibraryAddOperation["operation"]["interactionAdds"], queries?: readonly AuthoredQueryMember[]) => Readonly<{
    transition: PreparedLiveMapAuthorityTransition; identities: readonly LiveMapLibraryIdentity[];
  }>;
  /** Confirm an unmanaged Library's admitted Schema; different bindings reject. @internal */
  useLibrarySchema: (
    library: LiveMapLibraryIdentity,
    schema: HsonSchema,
    expectedPreviousSchemaDigest?: string,
  ) => LiveMapAggregateCommit;
  /** Current governing Schema object for one selected Library. @internal */
  librarySchema: (library: LiveMapLibraryIdentity) => HsonSchema;
  hostedRegistry: () => HostedRegistry;
  /** Read the hosted identity and revision without capturing roots. @internal */
  hostedPosition: () => Readonly<{ authority: import("./livemap.hosted.js").HostedAuthorityFence; revision: number; registryDigest: string }>;
  /** Current canonical owning hosted identity; client-local Libraries have no remote authority. @internal */
  documentAuthority: (library: LiveMapLibraryIdentity) => import("./livemap.hosted.js").HostedAuthorityFence | undefined;
  /** Set a supplied hosted identity before the first transition without recapturing roots. @internal */
  setInitialHostedAuthority: (authority: import("./livemap.hosted.js").HostedAuthorityFence, owner?: object) => void;
  /** Capture only preselected application names and the requested system root. @internal */
  captureSelectedLibraries: (names: readonly string[], includeSystem: boolean, scoped?: boolean) => Readonly<{
    authority: HostedAuthorityFence | undefined;
    revision: number;
    libraries: readonly SelectedLibraryState[];
    system: HsonNode | null;
  }>;
  captureSelectedHosted: (names: readonly string[], includeSystem: boolean, scoped?: boolean,
    projectSystem?: (root: HsonNode) => HsonNode) => Readonly<{
    authority: import("./livemap.hosted.js").HostedAuthorityFence;
    revision: number;
    libraries: readonly Readonly<{
      name: string;
      scopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
      root: Readonly<{ format: "hson-exact-value"; payload: string }>;
      quads?: import("../../types/livemap.types.js").PortableDocumentQuads;
      css?: import("../../types/document-css.types.js").DocumentCssRecord;
    }>[];
    system: Readonly<{ format: "hson-exact-value"; payload: string }> | null;
  }>;
  captureManagedRestorationFence: (owner: object) => () => void;
  /** Retain the grant across an installation that legitimately changes position. @internal */
  captureManagementFence: (owner: object) => () => void;
  /** Bind a fixed authority-projected subset of this client map. @internal */
  configureClientComposition: (snapshot: import("./livemap.hosted.internal.types.js").PortableAggregateSnapshot
    | import("./livemap.hosted.internal.types.js").ClientProjectionInstallation, scoped?: boolean) => void;
  clientProjection: () => Readonly<{
    authority: import("./livemap.hosted.js").HostedAuthorityFence;
    registry: HostedRegistry;
    revision: number;
    libraries: readonly string[];
  }> | undefined;
  /** Add installed names to the client authority-owned partition. @internal */
  extendClientProjectionManaged: (owner: object, names: readonly string[], expectedDigest: string) => void;
  /** Validate a projected system root now and install it with the next topology transition. @internal */
  prepareClientProjectionSystemManaged: (owner: object, root: HsonNode,
    newSharedDocuments: readonly string[]) => () => void;
  captureLibraries: () => LiveMapSnapshot;
  stylesheet: (library: LiveMapLibraryIdentity) => import("../../internal/css/portable-document-stylesheet.js").PortableDocumentStylesheet;
  commitStylesheet: (library: LiveMapLibraryIdentity, operation: import("../../types/livemap.types.js").LiveMapCssOp) => LiveMapAggregateCommit;
  restoreLibraries: (snapshot: LiveMapSnapshot, afterTopologyInstall?: (identities: readonly LiveMapLibraryIdentity[]) => void,
    currentTopologyOnly?: boolean, expectedQueries?: QueryRestoreEvidence) => void;
  restorePortableLibraries: (snapshot: LiveMapSnapshot) => void;
  /** QUID-free network snapshot; installs a fresh local identity epoch. @internal */
  restoreClientHostedManaged: (owner: object, snapshot: import("./livemap.hosted.internal.types.js").PortableAggregateSnapshot
      | import("./livemap.hosted.internal.types.js").ClientProjectionInstallation,
    prepareTopology?: (projected: readonly Readonly<{ name: string; identity: LiveMapLibraryIdentity }>[]) =>
      () => () => void, scoped?: boolean, assertAcceptance?: () => void, delivery?: ReceivingDelivery) => void;
  /** Apply a transport snapshot while this aggregate is client-managed. @internal */
  replayClientHostedManaged: (owner: object, commit: import("./livemap.hosted.js").PortableAggregateCommit | import("./livemap.hosted.js").PrivateScopedAggregateCommit, authorityRev?: number, scoped?: boolean, assertAcceptance?: () => void, delivery?: ReceivingDelivery) => LiveMapAggregateCommit;
  /** Apply a transport commit while this aggregate is client-managed. @internal */
  /** Advance a managed replica through one effect-free authority revision. @internal */
  advanceHostedProgressManaged: (owner: object, progress: Readonly<{
    logicalMapId: string;
    incarnationId: string;
    registryDigest: string;
    prevRev: number;
    rev: number;
  }>, assertAcceptance?: () => void, delivery?: ReceivingDelivery,
    topology?: ReceivingTopologyToken | null) => number;
  /** Bounded evidence for the separate additive projection path. @internal */
  prepareReceivingTopology: (owner: object) => ((names: readonly string[]) => ReceivingTopologyToken | undefined) | undefined;
  publishReceivingTopology: (owner: object, topology: ReceivingTopologyToken, delivery: ReceivingDelivery) => void;
  /** One synchronous borrow of the complete, current receiving transition. @internal */
  currentReceivingDocument: (name: string) => Readonly<{ position: import("./livemap.receiving-consequence.js").ReceivingPosition; document: import("./livemap.receiving-consequence.js").ReceivingDocumentVersion }> | undefined;
  observeReceivingConsequences: (observer: ReceivingConsequenceObserver) => () => void;
  currentLocalDocument: (identity: LiveMapLibraryIdentity) => (NonNullable<ReturnType<InternalLiveMapAggregateAuthority["currentReceivingDocument"]>>
    & Readonly<{ dispatchRevision: number }>) | undefined;
  observeLocalDocument: (identity: LiveMapLibraryIdentity,
    observer: ReceivingConsequenceObserver | LocalDocumentRealizationObserver) => () => void;
  /**
   * Authority position, including commits, progress, and snapshot installation.
   * The internal installed phase is for lifetime guards only: coherent identity
   * state is visible before any reentrant publication or topology callback.
   * @internal
   */
  observeAuthorityPosition: (listener: (revision: number) => void,
    phase?: "published" | "installed", library?: LiveMapLibraryIdentity) => () => void;
  target: (library: LiveMapLibraryIdentity, path: LivePath) => LiveMapStructuralTarget;
  root: (library: LiveMapLibraryIdentity) => HsonNode;
  /** Temporary canonical projection of the selected installed graph; never retained. */
  projectData: (library: LiveMapLibraryIdentity, path: LivePath) => import("../../core/ordered-projected-value.js").OrderedProjectedValue | undefined;
  dataKind: (library: LiveMapLibraryIdentity, path: LivePath) => import("../../types/livemap.types.js").LiveMapPathKind;
  dataKeys: (library: LiveMapLibraryIdentity, path: LivePath) => readonly string[] | undefined;
  dataArrayRange: (library: LiveMapLibraryIdentity, path: LivePath,
    bounds: (length: number) => readonly [number, number]) => JsonValue[] | undefined;
  dataLength: (library: LiveMapLibraryIdentity, path: LivePath) => number | undefined;
  /** Immutable installed private scope/lifetime evidence; not a public lookup API. */
  documentScopes: (library: LiveMapLibraryIdentity) => import("./livemap.document.scoped-quad.js").DocumentScopedQuads | undefined;
  documentOverlay: (library: LiveMapLibraryIdentity) => LiveMapDocumentIdentityOverlay;
  projectedOverlay: (library: LiveMapLibraryIdentity) => LiveMapProjectedIdentityOverlay;
  /** Exact-capture continuity proof for a projected document Library. @internal */
  documentCaptureContinuity: (library: LiveMapLibraryIdentity) => object | undefined;
  identityEpoch: () => LiveMapIdentityEpochController;
  acquireLocalDocumentIdentity: (
    library: LiveMapLibraryIdentity,
    path: LiveMapDocumentPath,
    quid: string,
    participant?: LiveMapRuntimeIdentityParticipant,
  ) => void;
  acquireLocalProjectedIdentity: (library: LiveMapLibraryIdentity, path: LivePath, quid: string) => void;
  snap: (library: LiveMapLibraryIdentity, path?: LivePath) => JsonValue | undefined;
  handle: (library: LiveMapLibraryIdentity, path: LivePath) => InternalLiveMapPathAuthority;
  resolveQuid: (quid: string) => LiveMapStructuralTarget | undefined;
  prepare: (writes: readonly LiveMapAggregateWrite[]) => PreparedLiveMapAuthorityTransition;
  /** Prepare exact local retirement and optional writes that leave every surviving binding valid. */
  prepareRetirement: (selection: LiveMapRetirementSelection,
    writes?: readonly LiveMapAggregateWrite[]) => PreparedLiveMapAuthorityTransition;
  /** Prepare private Query obligation changes in the existing aggregate controller. */
  maintainedCoordinates: (name: string) => MaintainedDocumentCoordinates | undefined;
  /** Provision authored registration reviews before hosted delivery. @internal */
  provisionIteratorRegistrations: (reviews: readonly import("./livemap.iterator-review.js").IteratorRegistrationReview[]) => void;
  reviewIteratorInformation: (document: string) => Readonly<{row: number; owner: string; nested?: true; current: () => boolean}> | undefined;
  iteratorEventSources: () => ReadonlyMap<string, string> | undefined;
  establishInitialComposition: (documents: readonly Readonly<{ name: string; compositionText?: readonly DocumentTextRecipe[]; compositionRegions?: readonly DocumentRegionRecipe[];
    compositionScopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord }>[], saved?: ReadonlyMap<string, SelectedLibraryState>) => void;
  hasMaintainedData: (identity: LiveMapLibraryIdentity) => boolean;
  previewMaintainedDefinitions: <T extends import("./livemap.data.occurrence.js").OccurrenceDefinition & Readonly<{
    family: "data" | "document"; root: HsonNode; validation?: unknown;
  }>>(definitions: readonly T[], members: readonly AuthoredQueryMember[]) => Readonly<{ definitions: readonly T[]; read: ReadMaintainedValue }>;
  establishInitialData: (definitions: readonly import("./livemap.data.occurrence.js").OccurrenceDefinition[],
    members: readonly AuthoredQueryMember[]) => void;
  establishExecutableReceiving: (definitions: readonly import("./livemap.libraries.js").OwnedLibraryDefinition[],
    authorization: import("./livemap.executable-receiving.js").ExecutableReceivingAuthorization) =>
      import("./livemap.executable-receiving.js").ExecutableReceivingControl | undefined;
  establishExecutableQueries: (authorization: import("./livemap.executable-receiving.js").ExecutableReceivingAuthorization) =>
    import("./livemap.executable-queries.js").ExecutableQueryControl | undefined;
  establishInitialQueries: (members: readonly AuthoredQueryMember[]) => void;
  prepareQueryChanges: (changes: readonly QueryChange[], writes?: readonly LiveMapAggregateWrite[],
    owner?: object) => PreparedLiveMapAuthorityTransition;
  queryNames: () => readonly string[];
  queryDefinitions: () => import("./livemap.queries.js").QueryResults;
  readQuery: (name: string, path?: LivePath) => HsonDataValue | undefined;
  queryLifetime: (name: string) => object | undefined;
  withPublicBatch: <T>(callback: () => T) => T;
  /** The same canonical retirement planner under an exact Locus management grant. @internal */
  prepareRetirementManaged: (owner: object, selection: LiveMapRetirementSelection,
    writes?: readonly LiveMapAggregateWrite[]) => PreparedLiveMapAuthorityTransition;
  /** Prepare through the Locus-owned management claim. @internal */
  prepareManaged: (
    owner: object,
    writes: readonly LiveMapAggregateWrite[],
    scopedDocuments?: true | "auto",
  ) => PreparedLiveMapAuthorityTransition;
  /** Private inspection; unavailable through public snapshots until coordinated recovery. */
  scopedDocumentState: (library: LiveMapLibraryIdentity) => import("./livemap.document.scoped-portable.js").PortableDocumentScopedLibrary;
  /** Bounded representation for a still-pending publication. The accepting turn may request fresh topology encoding. @internal */
  prepareHostedPublication: (transition: PreparedLiveMapAuthorityTransition,
    receiveTopology?: (representation: Omit<PortableAggregateCommit, "format">) => void) => HostedAggregateCommit;
  /** Borrowed immutable system root of one prepared transition, before acceptance. @internal */
  preparedSystemRoot: (transition: PreparedLiveMapAuthorityTransition) => HsonNode;
  accept: LiveMapTransitionController["acceptAuthority"];
  reserve: LiveMapTransitionController["reserveAuthority"];
  assertPrepared: LiveMapTransitionController["assertPreparedAuthority"];
  discard: LiveMapTransitionController["discardAuthority"];
  /** Claim/release the exclusive aggregate mutation boundary. @internal */
  claimManagement: (owner: object) => void;
  releaseManagement: (owner: object) => void;
  commit: (writes: readonly LiveMapAggregateWrite[]) => LiveMapAggregateCommit;
  /** Submit an owned Document instruction to the map-global candidate. */
  commitDocumentOperation: <TOp extends LiveMapGraphOp>(
    library: LiveMapLibraryIdentity,
    operation: TOp,
  ) => LiveMapGraphCommit<TOp>;
  /** Exact selected-document evidence carried by one accepted aggregate commit. */
  documentCommitFor: (
    library: LiveMapLibraryIdentity,
    commit: LiveMapAggregateCommit,
  ) => LiveMapGraphCommit | undefined;
  /** The accepted Document state at this commit, even if later revisions were accepted during publication. */
  documentStateFor: (library: LiveMapLibraryIdentity, commit: LiveMapAggregateCommit) => ReturnType<LiveMapAggregateRestore["documentState"]>;
  /** Recover the aggregate envelope that accepted one selected-document commit. */
  aggregateCommitForDocument: (commit: LiveMapGraphCommit) => LiveMapAggregateCommit | undefined;
  observe: (listener: (commit: LiveMapAggregateCommit) => void, library?: LiveMapLibraryIdentity) => () => void;
  /**
   * Observe one atomic hosted aggregate replacement.  This is deliberately a
   * recovery boundary, not a synthetic commit: a snapshot may jump several
   * global revisions and has no operation sequence to replay.
   * @internal
   */
  observeRestore: (listener: (event: LiveMapAggregateRestore) => void, library?: LiveMapLibraryIdentity) => () => void;
  watch: (
    library: LiveMapLibraryIdentity,
    path: LivePath,
    listener: (next: JsonValue | undefined) => void,
  ) => () => void;
  feed: (
    library: LiveMapLibraryIdentity,
    path: LivePath,
    listener: (event: Readonly<{
      commit: LiveMapAggregateCommit;
      path: LivePath;
      operations: readonly import("./livemap.library.js").LiveMapAggregateOperation[];
    }>) => void,
  ) => () => void;
  /** Detached application-registry evidence. Local document/data captures remain separate facade concerns. */
  inspect: () => Readonly<{
    revision: number;
    libraries: readonly Readonly<{
      identity: LiveMapLibraryIdentity;
      mode: LiveMapLibraryState["mode"];
      root: HsonNode;
      hsonSchemaAttached: boolean;
    }>[];
  }>;
  telemetry: () => Readonly<{
    candidateRootsCloned: number;
    schemaValidations: number;
    aggregatePublications: number;
    acceptedTransitions: number;
  }>;
}>;

/** Opaque internal data handle whose cache identity includes its library. @internal */
export type InternalLiveMapPathAuthority = Readonly<{
  target: LiveMapStructuralTarget;
  at: (path: LivePath) => InternalLiveMapPathAuthority;
  snap: () => JsonValue | undefined;
}>;

/** Managed reception, shared by ordinary and editable peers. @internal */
export type ReceivingLiveMapAuthority = Pick<InternalLiveMapAggregateAuthority,
  | "bindReceivingSelection" | "requalify" | "libraries" | "revision" | "configureClientComposition" | "claimClientDocumentHandoff"
  | "claimManagement" | "releaseManagement" | "captureManagedRestorationFence" | "captureManagementFence"
  | "restoreClientHostedManaged" | "replayClientHostedManaged" | "hostedPosition" | "clientProjection"
  | "advanceHostedProgressManaged" | "publishReceivingTopology" | "observeAuthorityPosition"
  | "currentReceivingDocument" | "observeReceivingConsequences" | "stylesheet" | "hostedRegistry"
  | "libraryBinding" | "libraryBindings" | "interactionSystem" | "systemRoot">;

const INTERNAL_AGGREGATE_OWNERS = new WeakMap<object, ReceivingLiveMapAuthority | InternalLiveMapAggregateAuthority>();

/** Register one in-package canonical-state reader. Never exported publicly. */
export function register_internal_livemap_owner(owner: object, root: () => HsonNode): void {
  INTERNAL_OWNERS.set(owner, Object.freeze({ root }));
}

/** Register the hidden multi-library transition seam; it is intentionally not a package API. */
export function register_internal_livemap_aggregate_owner(
  owner: object,
  authority: ReceivingLiveMapAuthority,
): void {
  INTERNAL_AGGREGATE_OWNERS.set(owner, authority);
}

/** Read the bounded aggregate architecture seam for focused in-package tests. @internal */
export function internal_livemap_aggregate_authority(owner: object): InternalLiveMapAggregateAuthority {
  const authority = INTERNAL_AGGREGATE_OWNERS.get(owner);
  if (authority !== undefined && "prepare" in authority) return authority;
  throw new Error("LiveMap internal aggregate authority is unavailable.");
}

/** Read the managed receiving capability from the same owner registry. @internal */
export function internal_livemap_receiving_authority(owner: object): ReceivingLiveMapAuthority {
  const authority = INTERNAL_AGGREGATE_OWNERS.get(owner);
  if (authority === undefined) throw new Error("LiveMap internal aggregate authority is unavailable.");
  return authority;
}

/** In-package inspection and low-level test seam. Never exported publicly. */
export function internal_livemap_root(owner: object): HsonNode {
  const registered = INTERNAL_OWNERS.get(owner);
  if (registered === undefined) throw new Error("LiveMap internal owner is unavailable.");
  return registered.root();
}

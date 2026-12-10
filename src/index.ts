/**
 * Normal application and high-level composition API.
 *
 * Advanced protocol, replay, inspection, and environment-specific
 * contracts are owned by their explicit package subpaths.
 */

export { Hson, HsonDataValue, type HsonDataInput } from "./hson-authoring.js";
export { ANY_DATA, ANY_DOCUMENT } from "./api/schema/hson-schema.js";
export type {
  AuthorityProjectionSnapshot,
  LocusLocalInitializer,
} from "./types/locus.projection.types.js";
export type { HsonAuthored, HsonCanonical, HsonData, HsonDocument, HsonEventSource, HsonQuerySource, HsonSchemaData, HsonFromSchema, JsonFromSchema } from "./api/transform/transform.types.js";
export {
  hson,
  hsonCalc,
  hsonLiveMap,
  hsonLiveTree,
  hsonLiveHost,
  hsonMirror,
  hsonTransform,
  type HsonFacade,
} from "./hson.js";

export type {
  BinaryDecodeOptions,
  HsonSchema,
  TransformBinarySerialize,
} from "./api/transform/transform.types.js";
export {
  TransformError,
  is_transform_error,
  read_transform_error_details,
} from "./core/errors.js";
export type {
  TransformErrorDetails,
  TransformErrorRelated,
  TransformErrorSource,
} from "./core/errors.js";
export type { HsonNumber } from "./api/transform/hson-number.js";

export { continue_document } from "./api/continuation/continue-document.js";
export { continue_hosted_document } from "./api/continuation/continue-hosted-document.lazy.js";
export { DocumentContinuationError } from "./api/continuation/continuation.error.js";
export type {
  DocumentContinuation,
  HostedDocumentContinuation,
} from "./api/continuation/continuation.types.js";

export {
  activate_interactions,
  add_interaction,
  enable_interactions,
  remove_interaction,
  replace_interaction,
} from "./api/interactions/interactions.js";
export type {
  LocusInteractionDescriptor,
  InteractionActionDispatcher,
  InteractionActivationOptions,
  InteractionDescriptor,
  InteractionFailure,
  InteractionListener,
  BrowserInteractionDescriptor,
} from "./types/interaction.types.js";
export type {
  InteractionLocalBehavior,
  InteractionLocalBehaviors,
  LocalBehaviorContext,
  LocalBehaviorDefinitionOptions,
  LocalBehaviorResult,
} from "./types/local-behavior.types.js";

export {
  decode_ssr_bootstrap,
  DocumentSsrError,
  encode_ssr_bootstrap,
  SsrBootstrapCodecError,
} from "./api/ssr/index.js";
export type {
  BrowserRealizationHtml,
  DecodedSsrBootstrap,
  EncodedSsrBootstrap,
  SsrBootstrapCodecOptions,
  SsrBootstrapKind,
} from "./api/ssr/index.js";

export { LiveTree } from "./api/livetree/livetree.js";
export { TreeSelector } from "./api/livetree/creation/tree-selector.js";
export type {
  AsyncLiveTree,
  AsyncLiveTreeAttrs,
  AsyncLiveTreeClasslist,
  AsyncLiveTreeFlags,
  AsyncLiveTreeForm,
  AsyncLiveTreeId,
  AsyncLiveTreeText,
} from "./api/livetree/async-livetree.js";
export {
  LiveTreeAlreadyAttachedError,
  LiveTreeAttributeError,
  LiveTreeBatchError,
  LiveTreeDisposedError,
  LiveTreeProtectedRootError,
  LiveTreeQuidReuseError,
} from "./api/livetree/livetree.error.js";
export { LiveTreeLinkedIdentityRequiredError } from "./api/livetree/lifecycle/document-binding-state.js";
export type {
  DetachedLiveContent,
  LiveTreeLifecycleResult,
} from "./types/lifecycle.types.js";

export {
  LiveMapDocumentAttributeNotFoundError,
  LiveMapDocumentIdentityProvenanceError,
  LiveMapDocumentIdentityRegistrationError,
  LiveMapDocumentInstallError,
  LiveMapDocumentMutationError,
  LiveMapDocumentStagingError,
} from "./api/livemap/livemap.error.js";
export type {
  DataLiveMapMode,
  LiveMapDocumentMode,
  LiveMap,
  LiveMapStagedWriter,
  LiveMapStagedDataLibrary,
  LiveMapStagedDocumentLibrary,
  LiveMapDataLibrary,
  LiveMapDataLibraryInput,
  LiveMapDocumentLibrary,
  LiveMapDocumentLocation,
  LiveMapDocumentQuadLocation,
  LiveMapDocumentLibraryInput,
  LiveMapInput,
  LiveMapLibraryInput,
  LiveMapDocumentPart,
  LiveMapPartCollection,
  LiveMapPartsLibraryInput,
  LiveMapQueryCollectionInput,
  LiveMapLibraryDefinition,
  LiveMapDefinitions,
  LiveMapLibraryAddOperation,
  LiveMapLibraryAdmission,
  LiveMapAdmittedLibraries,
  LibraryArrayRead,
  LibraryObjectRead,
  LibraryArrayCommands,
  LibraryObjectCommands,
  LiveMapLibrarySchemaUseOperation,
  LiveMapDynamicLibrary,
  LiveMapKnownNames,
} from "./types/livemap.types.js";

export type { Mirror } from "./api/mirror/mirror.facade.js";
export {
  reflect_document,
  type DocumentMirror,
  type DocumentMirrorStatus,
} from "./api/mirror/mirror.document.js";
export { DocumentMirrorError } from "./api/mirror/mirror.document.error.js";

export { EchoSyncError, EchoSessionError } from "./api/echo/echo.error.js";
export type { EchoWebSocketLike, EchoWebSocketConstructor, EchoWebSocketTransport, EchoWebSocketTransportOptions } from "./api/echo/echo.websocket.js";
export type { EchoHttpTransport, EchoHttpTransportOptions } from "./api/echo/echo.http.js";
export type {
  Echo,
  EchoActionFn,
  EchoActionPromise,
  EchoActionRequest,
  EchoActionStatusResult,
  EchoOptions,
  EchoReplicaOptions,
  EchoRetryActionFn,
  EchoSession,
  EchoSessionFailure,
  EchoSessionOptions,
  EchoSessionResult,
  EchoSessionStatus,
  EchoEndpointTransport,
  EchoReplicaTransport,
  EchoSubmission,
  EchoAttachmentEvent,
} from "./types/echo.types.js";

export { bind_locus_websocket } from "./api/locus/locus.websocket.js";
export { bind_locus_http } from "./api/locus/locus.http.js";
export type { LocusHttpBinding } from "./api/locus/locus.http.js";
export type { LocusWebSocketLike } from "./api/locus/locus.websocket.js";
export {
  LocusDisconnectedError,
  LocusDuplicateActionIdError,
} from "./api/locus/locus.error.js";
export { LocusAuthorityError } from "./api/locus/locus.authority.js";
export type {
  LocusActionName,
  LocusActionPayloads,
  LocusActivity,
  LocusActivityKind,
  LocusActivitySnapshot,
  LocusActivityState,
  Locus,
  LocusStage,
  LocusSessionApi,
  LocusSession,
  LocusSessionCreateOptions,
  LocusSessionNow,
  LocusSessionHtmlNow,
  LocusActionContext,
  LocusActionTerminalOutcome,
  LocusLibraryDefinition,
  LocusDefinitions,
  LocusLocalLibraryDefinition,
  LocusDefinitionOptions,
  LocusResult,
} from "./types/locus.types.js";

export { create_livehost_locus_registry } from "./api/livehost/services/livehost.authority-registry.js";
export type { LiveHostCreateInput } from "./api/livehost/livehost.facade.js";
export type {
  LiveHost,
  LiveHostActionAuthorizationContext,
  LiveHostActionCatalog,
  LiveHostActionContext,
  LiveHostActionDefinition,
  LiveHostRuntime,
  LiveHostApplication,
  LiveHostApplicationContext,
  LiveHostConnection,
  LiveHostConnectionRoute,
  LiveHostLocusAcquisition,
  LiveHostLocusEvictionResult,
  LiveHostLocusRegistry,
  LiveHostLocusRegistryOptions,
  LiveHostLocusRegistryResult,
  LiveHostPrincipal,
  LiveHostRequestRoute,
} from "./types/livehost.types.js";

export type { ReadonlyHsonNode } from "./core/types.js";

export type { LocusLibrary, LocusDataLibrary, LocusDataLocation, LocusDocumentLibrary, LocusDocumentLocation, ReadLibrary, ReadDataLibrary, ReadDataLocation, ReadDocumentLibrary } from "./types/governor.types.js";

export type { LibraryFamily, LibraryFamilySelector, LibraryFamilyNamespaces } from "./types/library-selectors.types.js";

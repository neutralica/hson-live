import type { LiveMapHtmlCut } from "hson-live/livemap";
import type { LiveMapDocumentQuadLocation } from "hson-live";
import type { LiveMapDocumentQuadLocation as QuadLocation } from "hson-live/livemap";

function consume_document_quad(location: LiveMapDocumentQuadLocation<"page">): QuadLocation<"page"> {
  const active: boolean = location.active;
  const child: LiveMapDocumentQuadLocation<"page"> | undefined = location.q("child");
  child?.q("nested")?.at([0]).snap();
  location.at([0]).q("child");
  const path: readonly number[] = location.path();
  location.attrs.set("title", "ready"); location.flags.set("disabled");
  location.at([0]).replace("Next"); location.insert(0, "Text"); location.move(0, 1);
  location.snap(); location.delete(); location.dispose();
  void active; void path;
  // @ts-expect-error This bounded identity location has no watch capability.
  location.watch(() => {});
  return location;
}
void consume_document_quad;

const quadLibrary = hsonLiveMap.fromLibraries({ page: { document: "<main/>" }, state: { json: {} } });
const quadLocation: LiveMapDocumentQuadLocation<"page"> | undefined = quadLibrary.doc.must("page").q("unknown");
void quadLocation;
// @ts-expect-error Data Library surfaces remain unchanged.
quadLibrary.data.must("state").q("unknown");
import { configure_scout, type ScoutProvider } from "hson-live/scout";
import {
  ANY_DATA,
  Hson,
  HsonData,
  HsonDataValue,
  HsonDocument,
  hson,
  hsonTransform,
  hsonLiveMap,
  hsonLiveTree,
  hsonCalc,
  activate_interactions,
  add_interaction,
  enable_interactions,
  remove_interaction,
  replace_interaction,
  continue_document,
  continue_hosted_document,
  DocumentContinuationError,
  DocumentSsrError,
  SsrBootstrapCodecError,
  encode_ssr_bootstrap,
  decode_ssr_bootstrap,
  type BrowserRealizationHtml,
  type LocusSessionHtmlNow,
  type SsrBootstrapKind,
  type EncodedSsrBootstrap,
  type DecodedSsrBootstrap,
  type SsrBootstrapCodecOptions,
  type DocumentContinuation,
  type HostedDocumentContinuation,
  type AsyncLiveTree as RootAsyncLiveTree,
  type HsonEventSource,
  type HsonSchema,
  type LiveMapDocumentPart,
  type HsonNumber,
  type InteractionActionDispatcher,
  type InteractionActivationOptions,
  type InteractionDescriptor,
  type InteractionFailure,
  type InteractionListener,
  type InteractionLocalBehavior,
  type InteractionLocalBehaviors,
  type LocalBehaviorContext,
  type LocalBehaviorDefinitionOptions,
  type LocalBehaviorResult,
  type BrowserInteractionDescriptor,
  type LocusInteractionDescriptor,
} from "hson-live";

declare const scoutProvider: ScoutProvider;
const scoutContinuation: Promise<HostedDocumentContinuation> = configure_scout(scoutProvider);
void scoutContinuation;
declare const scoutOptions: Awaited<ReturnType<ScoutProvider>>;
const legacyScoutProvider: ScoutProvider = () => scoutOptions;
const payloadScoutProvider: ScoutProvider = async (payload) => {
  const opaque: string | undefined = payload;
  void opaque;
  return scoutOptions;
};
void legacyScoutProvider;
void payloadScoutProvider;
void scoutProvider();
void scoutProvider("Az09_-");
void scoutProvider(undefined);
// @ts-expect-error Scout delivers opaque transport text, not a decoded record.
void scoutProvider({ now: {} });
// @ts-expect-error Scout's browser registration is deliberately absent from the root entrypoint.
import { configure_scout as rootScoutConfiguration } from "hson-live";
void rootScoutConfiguration;

import type { TransformOutput } from "hson-live/transform";
// @ts-expect-error The retired projected-data options name was hard-removed.
import type { ProjectedLocusOptions } from "hson-live/locus";
// @ts-expect-error The implementation-history Transform output name was hard-removed.
import type { OutputConstructor_2 } from "hson-live/transform";
// @ts-expect-error The encoding-only SSR error name was hard-removed.
import { SsrBootstrapEncodingError as RemovedRootBootstrapError } from "hson-live";
// @ts-expect-error The encoding-only SSR error name was hard-removed from the SSR subpath.
import { SsrBootstrapEncodingError as RemovedSsrBootstrapError } from "hson-live/ssr";

declare const transformOutput: TransformOutput;
// @ts-expect-error HTML trust is selected at ingress; Transform outputs have no universal sanitizer.
transformOutput.sanitizeBEWARE();
// @ts-expect-error Root non-HTML outputs do not expose the removed sanitizer compatibility method.
hson.fromNode({ $_tag: "main", $_content: [] }).sanitizeBEWARE();
// @ts-expect-error The /transform Hson source output also omits the removed compatibility method.
hsonTransform.fromHson(`<main/>`).sanitizeBEWARE();
void transformOutput;
void RemovedRootBootstrapError;
void RemovedSsrBootstrapError;

declare const continuationRegistry: import("hson-live/livemap").LiveMap;
declare const continuationRoot: Element;
const localContinuation: DocumentContinuation = continue_document({
  map: continuationRegistry,
  root: continuationRoot,
});
declare const continuationCut: import("hson-live").LocusSessionNow;
declare const continuationCredential: import("hson-live/locus").LocusSessionCredential;
declare const continuationTransport: import("hson-live").EchoReplicaTransport;
const hostedContinuation: Promise<HostedDocumentContinuation> = continue_hosted_document({ now: continuationCut, credential: continuationCredential, transport: continuationTransport, root: continuationRoot });
void localContinuation.map;
void localContinuation.tree;
void localContinuation.mirror;
localContinuation.dispose();
void hostedContinuation;
void DocumentContinuationError;
const localSsr: LiveMapHtmlCut = continuationRegistry.cut({ html: "page" });
void continuationRegistry.cut().libs;
const encodedSsr: EncodedSsrBootstrap<"libraries"> = encode_ssr_bootstrap(localSsr.libs);
const decodedSsr: Extract<DecodedSsrBootstrap, { kind: "libraries" }> = decode_ssr_bootstrap(encodedSsr);
const ssrKind: SsrBootstrapKind = decodedSsr.kind;
const ssrOptions: SsrBootstrapCodecOptions = { maxEncodedBytes: 1024 };
void ssrKind;
void ssrOptions;
void SsrBootstrapCodecError;
const browserHtml: BrowserRealizationHtml = localSsr.html;
// @ts-expect-error Arbitrary strings are not browser-realization HTML.
const forgedBrowserHtml: BrowserRealizationHtml = "<main></main>";
void browserHtml;
void forgedBrowserHtml;
void DocumentSsrError;
declare const libraries: import("hson-live/livemap").LiveMap;
declare const librariesSnapshot: LiveMapSnapshot;
const installedLibraries = install_libraries_snapshot(librariesSnapshot);
const librariesSsr: LiveMapHtmlCut = libraries.cut({ html: "page" });
void libraries.cut().libs;
declare const librariesAuthority: import("hson-live/locus").Locus;
declare const hostedLibrariesSnapshot: { format: "hson-portable-aggregate-snapshot" };
// @ts-expect-error Complete hosted Libraries state is retired from SSR encoding.
const encodedHostedLibraries = encode_ssr_bootstrap(hostedLibrariesSnapshot);
void encodedHostedLibraries;
const hostedSession = await librariesAuthority.session.create({ libraries: ["page"] });
const hostedLibrariesCut: LocusSessionHtmlNow = hostedSession.now({ html: "page" });
void hostedLibrariesCut.libs;
const dataMap = hsonLiveMap.fromLibraries({ state: { json: { count: 0 }, schema: Hson.schema`<hson:schema:data <object <'count' <number>>>>` } });
void dataMap.cut().libs;
void installedLibraries.map;
void librariesSsr.document;
void hostedLibrariesCut.document;
// @ts-expect-error Continuation requires an explicit Element, never a selector.
continue_document({ map: continuationRegistry, root: "main" });
// @ts-expect-error Hosted authoritative dispatch is derived from Echo.
continue_hosted_document({ now: continuationCut, credential: continuationCredential, transport: continuationTransport, root: continuationRoot, interactions: { dispatch: async () => {} } });
void continue_hosted_document({ now: continuationCut, credential: continuationCredential, transport: continuationTransport,
  root: continuationRoot, interactions: { registerActions: actions => { actions.define("reveal", () => {}); } } });
void continue_hosted_document({ now: continuationCut, credential: continuationCredential, transport: continuationTransport,
  // @ts-expect-error Registration completes synchronously before listener installation.
  root: continuationRoot, interactions: { registerActions: async () => {} } });
void continue_hosted_document({ now: continuationCut, credential: continuationCredential, transport: continuationTransport,
  // @ts-expect-error Only registerActions is available.
  root: continuationRoot, interactions: { registerBehaviors: () => {} } });

declare const genuineHsonData: HsonDataValue;
const retainedHsonData: HsonDataValue = genuineHsonData;
const encodedData: HsonData = retainedHsonData.toHson();
void encodedData.length;
void retainedHsonData.materialize();
type StructuralHsonData = Pick<HsonDataValue, keyof HsonDataValue>;
declare const structuralHsonData: StructuralHsonData;
// @ts-expect-error HsonData retains private instance-side nominality.
const forgedHsonData: HsonDataValue = structuralHsonData;
// @ts-expect-error The nominal authority field is private.
genuineHsonData.hsonDataNominal;
void (0 as unknown as typeof forgedHsonData);

declare const genuineHsonDocument: HsonDocument;
const retainedHsonDocument: HsonDocument = genuineHsonDocument;
void retainedHsonDocument.length;
void Hson.document.toNode(retainedHsonDocument);
type StructuralHsonDocument = Pick<HsonDocument, keyof HsonDocument>;
declare const structuralHsonDocument: StructuralHsonDocument;
// @ts-expect-error HsonDocument retains private instance-side nominality.
const forgedHsonDocument: HsonDocument = structuralHsonDocument;
// @ts-expect-error The private HsonDocument brand cannot be named by consumers.
type HsonDocumentPrivateBrand = HsonDocument["#hsonDocumentNominal"];
void (0 as unknown as typeof forgedHsonDocument);
void (0 as unknown as HsonDocumentPrivateBrand);
import {
  TransformError,
  hsonTransform as transformSubpath,
  is_transform_error,
  read_transform_error_details,
  type HsonCanonical,
  type HsonNumber as TransformHsonNumber,
  type BinaryDecodeOptions,
  type TransformErrorDetails,
  type TransformErrorRelated,
  type TransformErrorSource,
  type TransformOutputRenderFormat,
  type TransformRender,
  type TransformSerialize,
  type TransformBinarySerialize,
} from "hson-live/transform";
import {
  begin_livetree_materialization_profile,
  create_live_trace_collector,
  type LiveTreeMaterializationProfile,
  type LiveTraceCollector,
} from "hson-live/diagnostics";
import {
  TransformError as HsonSubpathTransformError,
  Hson as HsonSubpath,
  type HsonAuthored,
  type HsonCanonical as AuthoringCanonical,
  type HsonEventSource as AuthoringEventSource,
} from "hson-live/hson";
import type { HsonNode, HsonSemanticPrimitive, Primitive } from "hson-live/hson";
// @ts-expect-error The historical broad /types barrel was hard-removed.
import type { LiveMapDocumentTarget } from "hson-live/types";
// D1 tooling is private, including its capability-origin and lifecycle helpers.
// @ts-expect-error Standalone helper is not a public export.
import { validate } from "hson-live";
// @ts-expect-error Shared graph authority stays private.
import { validate_schema_hson_graph } from "hson-live/livemap";
// @ts-expect-error Direct-source associations are private tooling.
import type { TrustedSchemaDirectSource } from "hson-live/types";
declare const standaloneSchema: HsonSchema;
const standaloneCanonical: HsonCanonical = standaloneSchema.certify(Hson.data.parse`37`).toHson();
// @ts-expect-error Hson.validate is absent; Schema objects own certification.
Hson.validate(standaloneSchema, Hson.canonical`37`);
// @ts-expect-error The narrow authoring subpath also exposes certify, not validate.
const narrowStandaloneCanonical: HsonCanonical = HsonSubpath.validate(standaloneSchema, standaloneCanonical);
// @ts-expect-error Arbitrary strings are not branded HsonCanonical.
hson.liveMap.schema.validate(standaloneSchema, "37");
// @ts-expect-error No aliases are approved.
hson.liveMap.schema.check(standaloneSchema, standaloneCanonical);
void narrowStandaloneCanonical;
// @ts-expect-error The D1 wire protocol is not a public value.
import { schema_tooling_fingerprint } from "hson-live";
// @ts-expect-error The runtime host is not a public API.
import { TrustedSchemaDiagnosticRuntime } from "hson-live/hson";
// @ts-expect-error Process supervision is not a library facade.
import { TrustedSchemaNodeSupervisor } from "hson-live/diagnostics";
// @ts-expect-error The development registry remains private.
import { register_trusted_schema_for_development } from "hson-live/livemap";
// @ts-expect-error Capability ownership checks are not public Schema APIs.
import { is_owned_projected_schema } from "hson-live/livemap";
// @ts-expect-error Authored lifecycle capture is not a public tag.
import { capture_trusted_schema_template } from "hson-live/transform";
// @ts-expect-error Protocol requests are not public types.
import type { TrustedSchemaRequest } from "hson-live/types";
// @ts-expect-error Association handles/evidence are private.
import type { TrustedSchemaAssociationEvidence } from "hson-live/types";
// @ts-expect-error Diagnostic sidecars are private.
import type { TrustedSchemaDiagnostic } from "hson-live/types";
// @ts-expect-error Schema registrations and their origin evidence are private.
import type { TrustedSchemaDevRegistration } from "hson-live/types";
// @ts-expect-error Direct map/application captures are private.
import type { TrustedSchemaApplication } from "hson-live/types";
// @ts-expect-error No D1 package subpath exists.
import type { TrustedSchemaResponse } from "hson-live/internal/trusted-schema-diagnostics/protocol";
// @ts-expect-error Canonical-node debug handles are no longer public types.
type RemovedLiveMapDebugApi = import("hson-live/types").LiveMapDebugApi;
// @ts-expect-error Canonical-node handles are no longer public types.
type RemovedLiveMapNodeHandle = import("hson-live/livemap").LiveMapNodeHandle;
// @ts-expect-error The canonical-owner reader is an in-package implementation seam only.
type PrivateInternalLiveMapRoot = typeof import("hson-live/livemap").internal_livemap_root;
import {
  hsonCalc as narrowHsonCalc,
  type HsonNumber as NarrowHsonNumber,
} from "hson-live/number";
// @ts-expect-error Direct numeric admission was consolidated under hsonCalc.
import { hsonNumber as removedRootHsonNumber } from "hson-live";
// @ts-expect-error The numeric subpath exposes hsonCalc only.
import { hsonNumber as removedNarrowHsonNumber } from "hson-live/number";
// @ts-expect-error The private brand symbol is not a Transform export.
import type { HSON_CANONICAL_BRAND } from "hson-live/transform";
// @ts-expect-error The private number brand symbol is not exported.
import type { HSON_NUMBER_BRAND } from "hson-live/transform";
import type { HsonCanonical as RootHsonCanonical } from "hson-live";
import {
  type ContentManager,
  type AsyncLiveTree,
  LIVETREE_LINKED_IDENTITY_REQUIRED_ERROR_CODE,
  LIVETREE_QUID_REUSE_ERROR_CODE,
  LiveTreeLinkedIdentityRequiredError,
  LiveTreeQuidReuseError,
  TreeSelector,
  hsonLiveTree as treeSubpath,
  LiveTree,
  type AttrHandle,
  type CanvasApi,
  type ClassApi,
  type ContentMarkupApi,
  type DataApi,
  type FindMany,
  type FlagHandle,
  type GraftConstructor,
  type IdApi,
  type ListenerBuilder,
  type LiveTreeBindApi,
  type LiveTreeLifecycleResult,
  type PropertyManager,
  type KeyframesManager,
  type PropertyRegistration,
  type TreeEvents,
} from "hson-live/livetree";
import { ContentManager as ContentManagerValue } from "hson-live/livetree";
// @ts-expect-error The runtime stylesheet implementation is not an owning-subpath export.
import { CssRuntimeManager } from "hson-live/livetree";
// @ts-expect-error The CSS manager is internal; global styling is tree.css.global.
import { CssManager as RootCssManager } from "hson-live";
// @ts-expect-error The CSS manager is no longer an owning-subpath export.
import { CssManager as RemovedTreeCssManager } from "hson-live/livetree";
declare const liveTree: LiveTree;
const contentManager: ContentManager = liveTree.content;
void contentManager.count();
// @ts-expect-error Tree-owned content has no independently constructible public manager value.
new ContentManagerValue(liveTree);
const globalCss = liveTree.css.global;
globalCss.sel("body").set.margin("0");
globalCss.rule("entrypoint-shell", ".shell").set.display("grid");
globalCss.var.set("entrypoint-accent", "rebeccapurple");
globalCss.atProperty.register(["--entrypoint-phase", "<number>", "0"]);
globalCss.keyframes.set({
  name: "entrypoint-fade",
  steps: { from: { opacity: "0" }, to: { opacity: "1" } },
});
liveTree.style.set.opacity({ value: 0.5 });
liveTree.style.var.set("inline-accent", "blue");
liveTree.css.set.backgroundColor("black");
liveTree.css.selector("& > .label").set.color("white");
liveTree.css.media({ maxWidth: 700 }).set.display("none");
liveTree.css.supports({ display: "grid" }).set.display("grid");
liveTree.css.layer("components").set.zIndex(1);
const completeCss: string = liveTree.css.snapshot();
void completeCss;
// @ts-expect-error Runtime synchronization is not an application operation.
globalCss.syncNow();
// @ts-expect-error Runtime snapshots are not part of the application facade.
globalCss.renderAll();
// @ts-expect-error Internal selector-owner cleanup is not part of the application facade.
globalCss.dropByPrefix("entrypoint");
// @ts-expect-error Runtime listener disposal is owned by the stylesheet runtime.
globalCss.dispose();
// @ts-expect-error Tree CSS snapshots are diagnostic machinery.
liveTree.css.devSnapshot();
// @ts-expect-error QUID ownership registration is runtime machinery.
liveTree.css.keyframes.setOwned("000000001", { name: "owned", steps: { from: { opacity: "0" } } });
// @ts-expect-error QUID ownership release is runtime machinery.
liveTree.css.keyframes.releaseOwner("000000001");
// @ts-expect-error QUID ownership inspection is runtime machinery.
liveTree.css.keyframes.listOwned("000000001");
// @ts-expect-error Keyframe serialization is an internal stylesheet operation.
liveTree.css.keyframes.renderAll();
// @ts-expect-error Property serialization is an internal stylesheet operation.
liveTree.css.atProperty.renderAll();
const asyncLiveTree: AsyncLiveTree = liveTree.async;
const rootAsyncLiveTree: RootAsyncLiveTree = asyncLiveTree;
const asyncOwner: Promise<AsyncLiveTree> = asyncLiveTree.attrs.set("id", "entrypoint");
const syncOwner: LiveTree = asyncLiveTree.sync;
// @ts-expect-error The LiveTree subpath exports AsyncLiveTree as a non-constructible type view.
new AsyncLiveTree(liveTree);
// @ts-expect-error The package root exports the same non-constructible type view.
new RootAsyncLiveTree(liveTree);
void [rootAsyncLiveTree, asyncOwner, syncOwner];
// @ts-expect-error Deprecated lifecycle compatibility method was hard-removed.
liveTree.removeChildren();
// @ts-expect-error Deprecated lifecycle compatibility method was hard-removed.
liveTree.removeSelf();
// @ts-expect-error The obsolete construction engine is not a public export.
import { construct_tree } from "hson-live/livetree";
import {
  install_libraries_snapshot,
  LiveMapProjectedTransportError,
  LiveMapProjectedValueError,
  LiveMapReplayError,
  LiveMapReplayInputError,
  LiveMapRevError,
  hsonLiveMap as mapSubpath,
  type LiveMap,
  type LiveMapCommit,
  type LiveMapSnapshot,
  type LiveMapDocumentLibrary,
  type LiveMapDataLibrary,
  type LiveMapLibraryPathHandle,
  type LivePath,
  type ProjectedValueAdmissionCode,
  type ProjectedValuePath,
} from "hson-live/livemap";
// @ts-expect-error Document identity handles are package-internal continuity machinery.
import type { LiveMapDocumentIdentityHandle } from "hson-live/livemap";
// @ts-expect-error Identity registration operations are not public root mutation types.
import type { LiveMapGraphEnsureQuidOp } from "hson-live";
void [
  activate_interactions, add_interaction, enable_interactions, remove_interaction, replace_interaction,
];
declare const interactionListener: InteractionListener;
declare const interactionDescriptor: InteractionDescriptor;
declare const localInteractionDescriptor: BrowserInteractionDescriptor;
declare const authoritativeInteractionDescriptor: LocusInteractionDescriptor;
declare const localInteractionBehavior: InteractionLocalBehavior;
declare const localInteractionBehaviors: InteractionLocalBehaviors;
declare const interactionDispatcher: InteractionActionDispatcher;
declare const interactionFailure: InteractionFailure;
declare const interactionActivation: InteractionActivationOptions;
void [interactionListener, interactionDescriptor, localInteractionDescriptor,
  authoritativeInteractionDescriptor, localInteractionBehavior, localInteractionBehaviors,
  interactionDispatcher, interactionFailure, interactionActivation];
const behaviorOptions: LocalBehaviorDefinitionOptions = { args: { required: true, schema: ANY_DATA } };
// @ts-expect-error The pre-release behaviors receiver was removed.
continuationRegistry.behaviors;
const actions: InteractionLocalBehaviors = continuationRegistry.actions;
actions.define("reveal", (context, args) => {
  const ctx: LocalBehaviorContext = context;
  const event: Event | undefined = ctx.event;
  const subject: LiveTree | undefined = ctx.subjectKind === "document" ? undefined : ctx.subject;
  void [ctx.map, event, subject];
  return args;
}, behaviorOptions);
// @ts-expect-error Registered handlers receive two parameters.
actions.define("three", (_context: unknown, _args: unknown, _message: unknown) => {});
// @ts-expect-error The registry options key is args.
actions.define("legacy", () => {}, { input: { required: true } });
const behaviorResult: LocalBehaviorResult = await actions.trigger("reveal", { title: null });
if (behaviorResult.ok) void behaviorResult.result?.scalar();
else void behaviorResult.error.message;
void actions.trigger("reveal");
// @ts-expect-error Triggering accepts HSON Data input.
void actions.trigger("reveal", new Date());
// @ts-expect-error Interaction activation uses its LiveMap's registry.
void activate_interactions({ ...interactionActivation, local: { reveal: localInteractionBehavior } });
// @ts-expect-error Refinement vocabulary was hard-replaced by constraint vocabulary.
import type { LiveMapSchemaRefinement } from "hson-live/livemap";
// @ts-expect-error Named schema definition aliases were hard-removed.
import { define_livemap_schema } from "hson-live/livemap";
// @ts-expect-error Raw schema construction was hard-removed.
import { make_livemap_schema } from "hson-live/livemap";
// @ts-expect-error The persistent raw schema toolkit was hard-removed.
import { LIVEMAP_SCHEMA } from "hson-live/livemap";
// @ts-expect-error Raw callback toolkit types are internal implementation details.
import type { LiveMapSchemaBuilder as RemovedLiveMapSchemaBuilder } from "hson-live/livemap";
// @ts-expect-error Raw schema-expression input types are not a public authoring boundary.
import type { LiveMapSchemaInput as RemovedLiveMapSchemaInput } from "hson-live/livemap";
// @ts-expect-error Token-specific inference was replaced by general defined-schema inference.
import type { InferLiveMapSchemaToken as RemovedInferLiveMapSchemaToken } from "hson-live/livemap";
// @ts-expect-error The types subpath also hides raw schema toolkit types.
import type { LiveMapSchemaBuilder as RemovedTypesSchemaBuilder } from "hson-live/types";
// @ts-expect-error The types subpath also hides raw schema input types.
import type { LiveMapSchemaInput as RemovedTypesSchemaInput } from "hson-live/types";
// @ts-expect-error The types subpath exposes only general defined-schema inference.
import type { InferLiveMapSchemaToken as RemovedTypesSchemaTokenInference } from "hson-live/types";
// @ts-expect-error BindingSource is intentionally not a public export.
import type { BindingSource } from "hson-live/livetree";
// @ts-expect-error Legacy hello messages are not public protocol forms.
import type { LocusClientHelloMessage } from "hson-live/locus";
// @ts-expect-error Legacy subscribe messages are not public protocol forms.
import type { LocusClientSubscribeMessage } from "hson-live/locus";
// @ts-expect-error Legacy unsubscribe messages are not public protocol forms.
import type { LocusClientUnsubscribeMessage } from "hson-live/locus";
// @ts-expect-error DocumentBindingSource is intentionally not a public export.
import type { DocumentBindingSource } from "hson-live/livetree";
import { LocusAuthorityError, type LocusClientId, type LocusAuthorityErrorCode, type Locus, type LocusActionContext } from "hson-live/locus";

void (0 as unknown as LocusClientId);
declare const multiLocus: Locus;
declare const multiActionContext: LocusActionContext;
declare const soloLocus: Locus;
void soloLocus.dispatchAction;
void multiLocus.dispatchAction;
void multiLocus.admit({ "runtimeState": { json: { count: 1 }, access: "shared" } });
void multiLocus.session.get("session")!.update({ libraries: ["runtimeState"] });
void multiLocus.session.get("session")!.update({ libraries: ["runtimeState"] },
  { principalId: "alice" });
// @ts-expect-error Hosted Actions have no transient emitter.
void multiActionContext.emitEvent;
// @ts-expect-error Removed snake_case one-map method has no alias.
void soloLocus.dispatch_action;
// @ts-expect-error Removed snake_case multi-library method has no alias.
void multiLocus.dispatch_action;
// @ts-expect-error Removed snake_case multi-library context method has no alias.
void multiActionContext.emit_event;
// @ts-expect-error Echo construction is owned by hsonLiveMap.echo.
import { create_echo as leakedCreateEcho } from "hson-live/locus";
// @ts-expect-error Architectural endpoint types do not leak through Locus.
import type { Echo as LeakedEcho } from "hson-live/locus";
// @ts-expect-error Endpoint action handles do not leak through Locus.
import type { EchoActionPromise as LeakedEchoActionPromise } from "hson-live/locus";
void leakedCreateEcho;
void (0 as unknown as LeakedEcho);
void (0 as unknown as LeakedEchoActionPromise);
// @ts-expect-error The historical one-map constructor is removed from the root.
import { create_livehost } from "hson-live";
// @ts-expect-error The old host facade spelling is removed from the root.
import { liveHost } from "hson-live";
// @ts-expect-error Locus has no root constructor facade.
import { hsonLocus as removedRootLocus } from "hson-live";
// @ts-expect-error Echo has no root constructor facade.
import { hsonEcho as removedRootEcho } from "hson-live";
// @ts-expect-error Echo construction has no standalone root function.
import { create_echo as removedRootCreateEcho } from "hson-live";
// @ts-expect-error Locus construction no longer has a standalone subpath facade.
import { hsonLocus } from "hson-live/locus";
// @ts-expect-error Echo construction no longer has a standalone subpath facade.
import { hsonEcho } from "hson-live/echo";
// @ts-expect-error The Locus surface exposes no historical LiveHost type aliases.
import type { LiveHost as RemovedLocusLiveHost } from "hson-live/locus";
import type {
  LiveHost,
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
} from "hson-live/livehost";
import {
  DocumentMirrorError,
  hsonMirror as mirrorSubpath,
  type DocumentMirror,
  type DocumentMirrorErrorCode,
  type DocumentMirrorStatus,
  type Mirror as MirrorFacade,
} from "hson-live/mirror";
// @ts-expect-error Collection Mirror has been removed.
import { reflect_collection as RemovedCollectionFactory } from "hson-live/mirror";
// @ts-expect-error Collection Mirror errors have been removed.
import { CollectionMirrorError as RemovedCollectionError } from "hson-live/mirror";
// @ts-expect-error Collection Mirror error codes have been removed.
import { COLLECTION_MIRROR_DISPOSED_ERROR_CODE as RemovedCollectionErrorCode } from "hson-live/mirror";
// @ts-expect-error Collection Mirror types have been removed.
import type { CollectionMirror as RemovedCollectionMirror } from "hson-live/mirror";
// @ts-expect-error Collection Mirror configuration has been removed.
import type { CollectionMirrorOptions as RemovedCollectionOptions } from "hson-live/mirror";
// @ts-expect-error The callable Document Mirror facade has no collection factory.
mirrorSubpath.collection;
// @ts-expect-error The umbrella Mirror facade has no collection factory.
hson.mirror.collection;
// @ts-expect-error Pre-epoch Mirror rename removed the old error class.
import { DocumentReflectError as RemovedDocumentReflectError } from "hson-live/mirror";
// @ts-expect-error Pre-epoch Mirror rename removed the old status type.
import type { DocumentReflectStatus as RemovedDocumentReflectStatus } from "hson-live/mirror";
// @ts-expect-error The old proper subsystem type is absent.
import type { Reflect as RemovedReflectFacade } from "hson-live/mirror";
// @ts-expect-error The retired hosted qualifier is absent.
import type { LocusMultiLibraryOptions as RemovedLocusMultiLibraryOptions } from "hson-live/locus";
// @ts-expect-error Complete-registry hosted installation is internal, not public.
import { install_locus_libraries_snapshot as RemovedHostedInstaller } from "hson-live/locus";
// @ts-expect-error Aggregate composition snapshots are internal.
import type { PortableAggregateSnapshot as RemovedPortableAggregateSnapshot } from "hson-live/livemap";
// @ts-expect-error LiveMap path-handle pseudo-QUID helpers were removed.
import { get_livemap_quid } from "hson-live";
// @ts-expect-error LiveMap path-handle pseudo-QUID helpers were removed.
import { ensure_livemap_quid } from "hson-live/livemap";
// @ts-expect-error Document schema values are inferred; no named annotation type is exported.
import type { LiveMapDocumentSchema } from "hson-live/livemap";
// @ts-expect-error Document logical path resolution remains an internal declaration detail.
import type { LiveMapDocumentPathValue } from "hson-live/livemap";
// @ts-expect-error Document locations remain structural return types, not named exports.
import type { DocumentLocation } from "hson-live/livemap";
// @ts-expect-error Document evidence remains internal to schema-bound map declarations.
import type { DocumentEvidence } from "hson-live/livemap";

void hson;
void transformSubpath;
void mapSubpath;
void treeSubpath;
void mirrorSubpath;
void DocumentMirrorError;
void LiveTree;
void TreeSelector;
void CssRuntimeManager;
void RootCssManager;
void RemovedTreeCssManager;
void TransformError;
void HsonSubpathTransformError;
void is_transform_error;
void read_transform_error_details;
void LiveTreeQuidReuseError;
void LiveTreeLinkedIdentityRequiredError;
void LIVETREE_QUID_REUSE_ERROR_CODE;
void LIVETREE_LINKED_IDENTITY_REQUIRED_ERROR_CODE;
void LiveMapProjectedTransportError;
void LiveMapProjectedValueError;
void LiveMapReplayError;
void LiveMapReplayInputError;
void LiveMapRevError;
void LocusAuthorityError;
void create_livehost;
void liveHost;
void removedRootLocus;
void removedRootEcho;
void removedRootCreateEcho;
void (0 as unknown as RemovedLocusLiveHost);
void (0 as unknown as LiveHost);
void (0 as unknown as LiveHostApplication);
void (0 as unknown as LiveHostApplicationContext);
void (0 as unknown as LiveHostConnection);
void (0 as unknown as LiveHostConnectionRoute);
void (0 as unknown as LiveHostLocusAcquisition);
void (0 as unknown as LiveHostLocusEvictionResult);
void (0 as unknown as LiveHostLocusRegistry);
void (0 as unknown as LiveHostLocusRegistryOptions);
void (0 as unknown as LiveHostLocusRegistryResult<unknown>);
void (0 as unknown as LiveHostPrincipal);
void (0 as unknown as LiveHostRequestRoute);

declare const managedLocus: Locus;
const publicRegistryOptions: LiveHostLocusRegistryOptions = {
  maxLoci: 2,
  idleMs: 100,
  create: () => managedLocus,
};
const manuallySweptRegistryOptions: LiveHostLocusRegistryOptions = {
  ...publicRegistryOptions,
  automaticSweep: false,
};
void manuallySweptRegistryOptions;
const privateClockRegistryOptions: LiveHostLocusRegistryOptions = {
  ...publicRegistryOptions,
  // @ts-expect-error Deterministic clocks are an internal runtime/testing seam.
  now: () => 0,
};
const bodylessRequestRoute: LiveHostRequestRoute = {
  method: "GET",
  path: "/",
  handle: () => new Response(),
  // @ts-expect-error Body suppression is a Node ingress rule, not an application route contract.
  bodyless: true,
};
const binaryConnection: LiveHostConnection = {
  send: (_data: string | Uint8Array) => {},
  close: () => {},
  onMessage: (_listener: (data: string | Uint8Array) => void) => () => {},
  onClose: () => () => {},
};
void publicRegistryOptions;
void privateClockRegistryOptions;
void bodylessRequestRoute;
void binaryConnection;
void get_livemap_quid;
void ensure_livemap_quid;
void construct_tree;
void (0 as unknown as LiveMapDocumentSchema);

// @ts-expect-error LiveMap exposes governance through each map, not a second authoring facade.
hson.liveMap.schema;
declare const publicElementSchema: HsonSchema;
const publicElementCandidate = hson.liveMap.fromLibraries({ page: { document: `<button "Save"/>`, schema: publicElementSchema } });
{
  const schemaBound = publicElementCandidate.doc.must("page");
  const sameSchema = schemaBound.schema;
  const exactSchema: HsonSchema = sameSchema.get();
  // @ts-expect-error Schema detachment is not a governance operation.
  schemaBound.schema.use(undefined);
  // @ts-expect-error LiveMap governance accepts only HsonSchema.
  schemaBound.schema.use({});
  void exactSchema;
  void sameSchema;
}

const mirrorFacade: MirrorFacade = mirrorSubpath;
const umbrellaMirror: MirrorFacade = hson.mirror;
declare const documentMirror: DocumentMirror;
declare const documentMirrorStatus: DocumentMirrorStatus;
declare const documentMirrorErrorCode: DocumentMirrorErrorCode;
void mirrorFacade;
void umbrellaMirror;
void documentMirror;
void documentMirrorStatus;
void documentMirrorErrorCode;
void RemovedCollectionFactory;
void RemovedCollectionError;
void RemovedCollectionErrorCode;
void (0 as unknown as RemovedCollectionMirror);
void (0 as unknown as RemovedCollectionOptions);
void RemovedDocumentReflectError;
void (0 as unknown as RemovedDocumentReflectStatus);
void (0 as unknown as RemovedReflectFacade);
void (0 as unknown as RemovedLocusMultiLibraryOptions);
void RemovedHostedInstaller;
void (0 as unknown as RemovedPortableAggregateSnapshot);
// @ts-expect-error The umbrella namespace exposes mirror only.
void hson.reflect;

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2)
    ? true
    : false;
type Expect<Value extends true> = Value;

const authoredEvent = Hson.event`<hson:event on:click local:RUN <> >`;
const narrowEvent = HsonSubpath.event`<hson:event on:click local:RUN <> >`;
type EventSourceIdentity = [Expect<Equal<HsonEventSource, AuthoringEventSource>>,
  Expect<Equal<typeof authoredEvent, HsonEventSource>>, Expect<Equal<typeof narrowEvent, HsonEventSource>>];
const eventText: string = authoredEvent;
const eventPart = { kind: "document", document: Hson.document`<button hson:part event:click/>`,
  events: { click: narrowEvent, plain: eventText } } satisfies LiveMapDocumentPart;
// @ts-expect-error Raw strings do not carry the validated Event source type.
const unvalidatedEvent: HsonEventSource = eventText;
// @ts-expect-error Event sources and Document sources have separate brands.
const eventDocument: HsonAuthored = authoredEvent;
// @hson-expect-error HSON_TAGGED_TEMPLATE_REQUIRED
// @ts-expect-error Event templates are substitution-free.
Hson.event`<hson:event on:click local:${"RUN"} <> >`;
void [eventPart, unvalidatedEvent, eventDocument];

type ProjectedPathTruth = Readonly<{
  required: Readonly<{ leaf: string }>;
  optional?: Readonly<{ name: string }>;
  nullable: Readonly<{ name: string }> | null;
  optionalNullable?: Readonly<{ name: string }> | null;
  tuple: readonly [string, number?];
  array: readonly Readonly<{ name?: string }>[];
  nestedTuple: readonly [Readonly<{ child?: Readonly<{ value: string }> }>, Readonly<{ leaf: number }>?];
  unionAll: Readonly<{ shared: number }> | Readonly<{ shared: string }>;
  unionSome: Readonly<{ only: boolean }> | Readonly<{ other: number }>;
  unionNone: Readonly<{ left: number }> | Readonly<{ right: string }>;
  dictionary: Readonly<Record<string, Readonly<{ value: number }>>>;
  primitive: number;
  literal: "ready";
  readonlyTuple: readonly [Readonly<{ code: "fixed" }>, 2];
  deep?: Readonly<{
    branch: Readonly<{
      rows: readonly [Readonly<{ value: "tuple" }>] | readonly Readonly<{ value: "array" }>[];
    }>;
  }>;
}>;

declare const projectedPathMap: LiveMapDataLibrary<ProjectedPathTruth>;
declare const bindingTree: LiveTree;

declare const mixedBindingMap: LiveMapDataLibrary<Readonly<{ count: number }>>;
declare const dynamicPath: LivePath;
declare const dynamicObjectKey: string;
declare const dynamicTupleIndex: number;
declare const dynamicArrayIndex: number;

const requiredObjectLeaf = projectedPathMap.at(["required", "leaf"]).snap();
const optionalObjectEndpoint = projectedPathMap.at(["optional"]).snap();
const optionalObjectLeaf = projectedPathMap.at(["optional", "name"]).snap();
const nullableObjectEndpoint = projectedPathMap.at(["nullable"]).snap();
const nullableObjectLeaf = projectedPathMap.at(["nullable", "name"]).snap();
const optionalNullableEndpoint = projectedPathMap.at(["optionalNullable"]).snap();
const optionalNullableLeaf = projectedPathMap.at(["optionalNullable", "name"]).snap();
const requiredTuplePosition = projectedPathMap.at(["tuple", 0]).snap();
const optionalTuplePosition = projectedPathMap.at(["tuple", 1]).snap();
const dynamicTuplePosition = projectedPathMap.at(["tuple", dynamicTupleIndex]).snap();
const literalArrayPosition = projectedPathMap.at(["array", 0]).snap();
const dynamicArrayPosition = projectedPathMap.at(["array", dynamicArrayIndex]).snap();
const nestedArrayOptionalLeaf = projectedPathMap.at(["array", 0, "name"]).snap();
const nestedTupleOptionalLeaf = projectedPathMap.at(["nestedTuple", 0, "child", "value"]).snap();
const optionalNestedTuplePosition = projectedPathMap.at(["nestedTuple", 1, "leaf"]).snap();
const allUnionBranches = projectedPathMap.at(["unionAll", "shared"]).snap();
const someUnionBranches = projectedPathMap.at(["unionSome", "only"]).snap();
const broadDynamicPath = projectedPathMap.at(dynamicPath).snap();
const indexedObjectLiteralKey = projectedPathMap.at(["dictionary", "entry"]).snap();
const broadDynamicObjectKey = projectedPathMap.at(["dictionary", dynamicObjectKey]).snap();
const preservedLiteral = projectedPathMap.at(["literal"]).snap();
const preservedReadonlyTuple = projectedPathMap.at(["readonlyTuple"]).snap();
const deepRepresentativePath = projectedPathMap.at(["deep", "branch", "rows", 0, "value"]).snap();
const relativeRequiredLeaf = projectedPathMap.at(["required"]).at(["leaf"]).snap();
projectedPathMap.at(["required", "leaf"]).watch((next) => {
  type ProjectedWatchValue = Expect<Equal<typeof next, string>>;
  return undefined;
});
type RequiredObjectLeaf = Expect<Equal<typeof requiredObjectLeaf, string>>;
type OptionalObjectEndpoint = Expect<Equal<typeof optionalObjectEndpoint, Readonly<{ name: string }> | undefined>>;
type OptionalObjectLeaf = Expect<Equal<typeof optionalObjectLeaf, string | undefined>>;
type NullableObjectEndpoint = Expect<Equal<typeof nullableObjectEndpoint, Readonly<{ name: string }> | null>>;
type NullableObjectLeaf = Expect<Equal<typeof nullableObjectLeaf, string | undefined>>;
type OptionalNullableEndpoint = Expect<Equal<
  typeof optionalNullableEndpoint,
  Readonly<{ name: string }> | null | undefined
>>;
type OptionalNullableLeaf = Expect<Equal<typeof optionalNullableLeaf, string | undefined>>;
type RequiredTuplePosition = Expect<Equal<typeof requiredTuplePosition, string>>;
type OptionalTuplePosition = Expect<Equal<typeof optionalTuplePosition, number | undefined>>;
type DynamicTuplePosition = Expect<Equal<typeof dynamicTuplePosition, string | number | undefined>>;
type LiteralArrayPosition = Expect<Equal<
  typeof literalArrayPosition,
  Readonly<{ name?: string }> | undefined
>>;
type DynamicArrayPosition = Expect<Equal<
  typeof dynamicArrayPosition,
  Readonly<{ name?: string }> | undefined
>>;
type NestedArrayOptionalLeaf = Expect<Equal<typeof nestedArrayOptionalLeaf, string | undefined>>;
type NestedTupleOptionalLeaf = Expect<Equal<typeof nestedTupleOptionalLeaf, string | undefined>>;
type OptionalNestedTuplePosition = Expect<Equal<typeof optionalNestedTuplePosition, number | undefined>>;
type AllUnionBranches = Expect<Equal<typeof allUnionBranches, string | number>>;
type SomeUnionBranches = Expect<Equal<typeof someUnionBranches, boolean | undefined>>;
type BroadDataRead = import("hson-live/hson").JsonFromSchema<typeof import("hson-live/hson").ANY_DATA>;
type BroadDynamicPath = Expect<Equal<typeof broadDynamicPath, BroadDataRead | undefined>>;
type IndexedObjectLiteralKey = Expect<Equal<
  typeof indexedObjectLiteralKey,
  Readonly<{ value: number }> | undefined
>>;
type BroadDynamicObjectKey = Expect<Equal<typeof broadDynamicObjectKey, BroadDataRead | undefined>>;
type PreservedLiteral = Expect<Equal<typeof preservedLiteral, "ready">>;
type PreservedReadonlyTuple = Expect<Equal<
  typeof preservedReadonlyTuple,
  readonly [Readonly<{ code: "fixed" }>, 2]
>>;
type DeepRepresentativePath = Expect<Equal<typeof deepRepresentativePath, "tuple" | "array" | undefined>>;
type RelativeRequiredLeaf = Expect<Equal<typeof relativeRequiredLeaf, string>>;

bindingTree.bind.path(projectedPathMap.at(["required", "leaf"]), (_tree, value, previous) => {
  type RequiredBindingValue = Expect<Equal<typeof value, string>>;
  type RequiredBindingPrevious = Expect<Equal<typeof previous, string | undefined>>;
  return undefined;
});
bindingTree.bind.text(projectedPathMap.at(["optional", "name"]), (value, previous) => {
  type OptionalBindingValue = Expect<Equal<typeof value, string | undefined>>;
  type OptionalBindingPrevious = Expect<Equal<typeof previous, string | undefined>>;
  return String(value ?? previous ?? "");
});
bindingTree.bind.attrs(projectedPathMap.at(["nullable"]), (value) => {
  type NullableBindingValue = Expect<Equal<typeof value, Readonly<{ name: string }> | null>>;
  return { "data-null": value === null };
});
bindingTree.bind.attr(projectedPathMap.at(["literal"]), "data-state", (value) => {
  type LiteralBindingValue = Expect<Equal<typeof value, "ready">>;
  return value;
});
bindingTree.bind.path(projectedPathMap.at(["array", 0]), (_tree, value) => {
  type ArrayBindingValue = Expect<Equal<typeof value, Readonly<{ name?: string }> | undefined>>;
  return undefined;
});
bindingTree.bind.path(projectedPathMap.at(["tuple", 1]), (_tree, value) => {
  type TupleBindingValue = Expect<Equal<typeof value, number | undefined>>;
  return undefined;
});
bindingTree.bind.path(projectedPathMap.at(["readonlyTuple"]), (_tree, value) => {
  type ReadonlyTupleBindingValue = Expect<Equal<
    typeof value,
    readonly [Readonly<{ code: "fixed" }>, 2]
  >>;
  return undefined;
});
bindingTree.bind.paths([
  projectedPathMap.at(["required", "leaf"]),
  projectedPathMap.at(["optional", "name"]),
  projectedPathMap.at(["nullable"]),
  mixedBindingMap.at(["count"]),
], (_tree, values, previous) => {
  type MultiBindingValues = Expect<Equal<
    typeof values,
    readonly [string, string | undefined, Readonly<{ name: string }> | null, number]
  >>;
  type MultiBindingPrevious = Expect<Equal<
    typeof previous,
    readonly [string, string | undefined, Readonly<{ name: string }> | null, number] | undefined
  >>;
  return undefined;
});
// @ts-expect-error LiveTree.bind hard-replaced the old map-plus-path source form.
bindingTree.bind.text(projectedPathMap, ["required", "leaf"]);
// @ts-expect-error Multi-source binding no longer accepts one map plus path arrays.
bindingTree.bind.paths(projectedPathMap, [["required", "leaf"]], () => undefined);

// @ts-expect-error Exact object keys outside every branch are statically impossible.
projectedPathMap.at(["required", "missing"]);
// @ts-expect-error Exact primitive endpoints cannot be traversed further.
projectedPathMap.at(["primitive", "missing"]);
// @ts-expect-error Position two is outside the known tuple shape.
projectedPathMap.at(["tuple", 2]);
// @ts-expect-error No union member contains the requested key.
projectedPathMap.at(["unionNone", "missing"]);
// @ts-expect-error A missing read branch does not admit undefined as canonical state.
projectedPathMap.at(["optional", "name"]).set(undefined);
// @ts-expect-error Exact replacement also excludes missing-read undefined.
projectedPathMap.at(["array", 0]).replace(undefined);
// @ts-expect-error Updaters cannot turn missing reachability into an undefined write.
projectedPathMap.at(["optional", "name"]).update(() => undefined);

type PublicTransformClosure =
  | TransformErrorDetails
  | TransformErrorRelated
  | TransformErrorSource
  | TransformOutputRenderFormat
  | TransformRender<"json">;
type PublicLiveTreeClosure =
  | AttrHandle<LiveTree>
  | CanvasApi<LiveTree>
  | ClassApi<LiveTree>
  | ContentMarkupApi
  | ContentManager
  | DataApi<LiveTree>
  | FindMany
  | FlagHandle<LiveTree>
  | GraftConstructor
  | IdApi<LiveTree>
  | ListenerBuilder
  | LiveTreeBindApi<LiveTree>
  | PropertyManager
  | KeyframesManager
  | PropertyRegistration
  | TreeEvents;
type PublicLiveMapClosure =
  | ProjectedValueAdmissionCode
  | ProjectedValuePath;
type PublicLocusClosure = LocusAuthorityErrorCode;
declare const publicDeclarationClosure:
  | PublicTransformClosure
  | PublicLiveTreeClosure
  | PublicLiveMapClosure
  | PublicLocusClosure;
void publicDeclarationClosure;

declare const governanceSchema: HsonSchema;
const schemaBoundMap = mapSubpath.fromLibraries({ state: { json: {}, schema: governanceSchema } }).data.must("state");
// @ts-expect-error LiveMap exposes no public live canonical-node debug escape.
schemaBoundMap.debug.node([]);
// @ts-expect-error Schema detachment through undefined is not part of the owner contract.
schemaBoundMap.schema.use(undefined);
// @ts-expect-error Schema owner contracts expose no reset operation.
schemaBoundMap.schema.reset();
const attachedSchema: HsonSchema = schemaBoundMap.schema.get();
void attachedSchema;

declare const node: HsonNode;
declare const arbitrary: string;
declare const arbitraryNumber: number;
declare const genericSerializer: TransformSerialize;
declare const binaryDecodeOptions: BinaryDecodeOptions;

const inferredHsonText = transformSubpath.fromNode(node).toHson().serialize();
const inferredNormalizedHson = hson.transform.fromHson(arbitrary).toHson().serialize();
const inferredRootTaggedHson: HsonCanonical = Hson.canonical`<main/>`;
const inferredHsonSubpathTaggedHson: HsonCanonical = HsonSubpath.canonical`<main/>`;
const inferredTaggedNumber: HsonCanonical = Hson.canonical`${37}`;
const inferredTaggedString: HsonCanonical = Hson.canonical`${"37"}`;
const inferredTaggedBoolean: HsonCanonical = Hson.canonical`${true}`;
const inferredTaggedNull: HsonCanonical = Hson.canonical`${null}`;
// @ts-expect-error Ordinary source-string calls are unsupported.
hson("<foo/>");
// @ts-expect-error Ordinary source-string calls are unsupported.
hson("37");
// @ts-expect-error Ordinary calls are unsupported.
hson(37);
// @ts-expect-error Ordinary calls are unsupported.
hson(true);
// @ts-expect-error Ordinary calls are unsupported.
hson(null);
// @ts-expect-error Ordinary calls are unsupported.
hson({});
// @ts-expect-error Tagged substitutions exclude undefined.
// @hson-expect-error HSON_INTERPOLATION_CANONICAL_STATIC_TYPE
Hson.canonical`${undefined}`;
// @ts-expect-error Tagged substitutions exclude bigint.
// @hson-expect-error HSON_INTERPOLATION_CANONICAL_STATIC_TYPE
Hson.canonical`${1n}`;
// @ts-expect-error Tagged substitutions exclude symbol.
Hson.canonical`${Symbol()}`;
// @ts-expect-error Tagged substitutions exclude objects.
// @hson-expect-error HSON_INTERPOLATION_CANONICAL_STATIC_TYPE
Hson.canonical`${{}}`;
// @ts-expect-error Tagged substitutions exclude arrays.
// @hson-expect-error HSON_INTERPOLATION_CANONICAL_STATIC_TYPE
Hson.canonical`${[]}`;
// @ts-expect-error Tagged substitutions exclude functions.
// @hson-expect-error HSON_INTERPOLATION_CANONICAL_STATIC_TYPE
Hson.canonical`${() => {}}`;
// @ts-expect-error Transform textual admission has no .string surface.
hson.transform.string;
// @ts-expect-error Transform textual admission has no .string surface.
transformSubpath.string;
// @ts-expect-error The authoring facade exposes no Transform subsystem.
HsonSubpath.transform;
// @ts-expect-error Hson finalizers serialize; they do not stringify.
transformSubpath.fromNode(node).toHson().string();
const inferredHtmlText = transformSubpath.fromNode(node).toHtml().serialize();
const inferredJsonText = transformSubpath.fromNode(node).toJson().serialize();
const inferredHsonHash: Promise<string> = transformSubpath.fromNode(node).toHson().sha256();
const inferredHtmlHash: Promise<string> = transformSubpath.fromNode(node).toHtml().sha256();
const inferredJsonHash: Promise<string> = transformSubpath.fromNode(node).toJson().sha256();
const inferredBinary: TransformBinarySerialize = transformSubpath.fromNode(node).toBinary();
const inferredBinaryBytes: Uint8Array = inferredBinary.serialize();
const inferredBinaryHash: Promise<string> = inferredBinary.sha256();
transformSubpath.fromBinary(inferredBinaryBytes, binaryDecodeOptions).toNode();
hson.fromBinary(inferredBinaryBytes, { maxBytes: 1, maxGraphDepth: 1, maxGraphNodes: 1 }).toNode();
// @ts-expect-error Binary Hson admits Uint8Array only, not ArrayBuffer.
transformSubpath.fromBinary(new ArrayBuffer(0));
// @ts-expect-error Binary decode options require numeric limits.
transformSubpath.fromBinary(inferredBinaryBytes, { maxBytes: "1" });
const inferredDynamicHash: Promise<string> = genericSerializer.sha256();
// @ts-expect-error Canonical graph terminals do not represent emitted bytes.
transformSubpath.fromNode(node).toNode().sha256();
const hsonText: HsonCanonical = inferredHsonText;
const normalizedHson: HsonCanonical = inferredNormalizedHson;
const repeatedNormalizedHson: HsonCanonical = hson.fromHson(normalizedHson).toHson().serialize();
const readableHson: HsonCanonical = transformSubpath.fromNode(node).toHson().serialize();
const compactHson: HsonCanonical =
  transformSubpath.fromNode(node).toHson().noBreak().serialize();
const portableHson: HsonCanonical =
  transformSubpath.fromNode(node).toHson().serialize();
const ordinaryText: string = hsonText;
const inferredNamespaceNumber = hson.transform.calc(arbitraryNumber);
const inferredNamedNumber = hsonCalc(arbitraryNumber);
const inferredNamespaceCalc = hson.transform.calc(() => arbitraryNumber);
const inferredNamedCalc = hsonCalc(() => arbitraryNumber);
const admittedNumber: HsonNumber = inferredNamedNumber;
const transformAdmittedNumber: TransformHsonNumber = admittedNumber;
const ordinaryNumber: number = admittedNumber;
const repeatedAdmittedNumber: HsonNumber = hsonCalc(admittedNumber);
const admittedSemanticNumber: HsonSemanticPrimitive = admittedNumber;
void inferredHsonHash;
void inferredHtmlHash;
void inferredJsonHash;
void inferredBinaryHash;
void inferredDynamicHash;

// @ts-expect-error Admitted semantic numeric positions require HsonNumber proof.
const invalidSemanticNumber: HsonSemanticPrimitive = arbitraryNumber;
const narrowAdmittedNumber: NarrowHsonNumber = narrowHsonCalc(arbitraryNumber);
const narrowCalculatedNumber: NarrowHsonNumber = narrowHsonCalc(() => arbitraryNumber);
const candidateNode: HsonNode = { $_tag: "_hson_val", $_content: [arbitraryNumber] };
hson.fromJson(arbitraryNumber);
hson.fromNode(candidateNode);

declare const operationalCommit: LiveMapCommit;
const operationalRevision: number = operationalCommit.rev;
// @ts-expect-error Operational revisions are not semantic HsonNumber values.
const invalidOperationalNumber: HsonNumber = operationalCommit.rev;

// @ts-expect-error Ordinary numbers require runtime admission before branding.
const invalidAdmittedNumber: HsonNumber = arbitraryNumber;

// @ts-expect-error Ordinary strings are not official Hson serializer output.
const invalidHson: HsonCanonical = arbitrary;
// @ts-expect-error HTML output remains a plain string.
const invalidHtmlHson: HsonCanonical = inferredHtmlText;
// @ts-expect-error JSON output remains a plain string.
const invalidJsonHson: HsonCanonical = inferredJsonText;

transformSubpath.fromHson(arbitrary).toNode();
transformSubpath.fromHson(hsonText).toNode();

type HsonFinalizerReturnsHsonCanonical = Expect<
  Equal<typeof inferredHsonText, HsonCanonical>
>;
type HsonCanonicalMethodReturnsHsonCanonical = Expect<
  Equal<typeof inferredNormalizedHson, HsonCanonical>
>;
type RootHasNoUnsafeHsonConstructor = Expect<
  Equal<
    "asHsonCanonical" | "brandHson" | "unsafeHsonCanonical" extends keyof typeof hson
      ? true
      : false,
    false
  >
>;
type RootHasNoTransformAdmissionMethods = Expect<
  Equal<Extract<"string" | "number" | "calc", keyof typeof hson>, never>
>;
type TransformHasNoNumberMethod = Expect<
  Equal<Extract<"number", keyof typeof hson.transform>, never>
>;
type HtmlFinalizerReturnsString = Expect<
  Equal<typeof inferredHtmlText, string>
>;
type JsonFinalizerReturnsString = Expect<
  Equal<typeof inferredJsonText, string>
>;
type GenericSerializerReturnsString = Expect<
  Equal<ReturnType<typeof genericSerializer.serialize>, string>
>;
type ParserAcceptsString = Expect<
  Equal<Parameters<typeof transformSubpath.fromHson>[0], string>
>;
type NamespaceNumberReturnsHsonNumber = Expect<
  Equal<typeof inferredNamespaceNumber, HsonNumber>
>;
type NamedNumberReturnsHsonNumber = Expect<
  Equal<typeof inferredNamedNumber, HsonNumber>
>;
type NamespaceCalcReturnsHsonNumber = Expect<
  Equal<typeof inferredNamespaceCalc, HsonNumber>
>;
type NamedCalcReturnsHsonNumber = Expect<
  Equal<typeof inferredNamedCalc, HsonNumber>
>;
type NumberCandidateIsWelcoming = Expect<
  Equal<Parameters<typeof hson.transform.calc>[0], number | (() => number)>
>;
type CalcCallbackIsFriendly = Expect<
  Equal<Parameters<typeof hsonCalc>[0], number | (() => number)>
>;

void readableHson;
void compactHson;
void portableHson;
void ordinaryText;
void ordinaryNumber;
void transformAdmittedNumber;
void repeatedAdmittedNumber;
void admittedSemanticNumber;
void invalidSemanticNumber;
void narrowAdmittedNumber;
void narrowCalculatedNumber;
void operationalRevision;
void invalidOperationalNumber;
void invalidAdmittedNumber;
void repeatedNormalizedHson;
void inferredRootTaggedHson;
void inferredHsonSubpathTaggedHson;
void invalidHson;
void invalidHtmlHson;
void invalidJsonHson;
void removedRootHsonNumber;
void removedNarrowHsonNumber;
declare const rootHsonCanonical: RootHsonCanonical;
void rootHsonCanonical;

type PublicTypes = LiveTreeLifecycleResult | LiveMapCommit | LiveMapLibraryPathHandle;
declare const publicTypes: PublicTypes;
void publicTypes;
void (0 as unknown as LiveMapDocumentIdentityHandle);
void (0 as unknown as LiveMapGraphEnsureQuidOp);

declare const pathHandle: LiveMapLibraryPathHandle;
// @ts-expect-error LiveMap path handles have no public QUID identity.
void pathHandle.quid;

const publicDocumentMap = mapSubpath.fromLibraries({ page: { document: `<html <head/> <body <main/>/>/>`, schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "empty">]>>]>>` as import("hson-live/hson").HsonSchemaData) } }).doc.must("page");
{
  // @ts-expect-error Document LiveMaps expose no public live canonical-node debug escape.
  publicDocumentMap.debug.node([]);
  const documentAcquisitionIsPublic: "ensureIdentity" extends keyof typeof publicDocumentMap.document ? true : false = false;
  bindingTree.bind.path(publicDocumentMap.at([]), (_tree, value, previous) => {
    type DocumentBindingValue = Expect<Equal<typeof value, string | undefined>>;
    type DocumentBindingPrevious = Expect<typeof previous extends string | undefined ? true : false>;
    return undefined;
  });
  bindingTree.bind.paths([publicDocumentMap.at([]), projectedPathMap.at(["required", "leaf"])], (_tree, values) => {
    type DocumentProjectedTuple = Expect<Equal<
      typeof values,
      readonly [string | undefined, string]
    >>;
    return undefined;
  });
  bindingTree.bind.paths([projectedPathMap.at(["literal"]), publicDocumentMap.at([])], (_tree, values) => {
    type ProjectedDocumentTuple = Expect<Equal<
      typeof values,
      readonly ["ready", string | undefined]
    >>;
    return undefined;
  });
  bindingTree.bind.text(publicDocumentMap.at([]), (value) => String(value ?? ""));
  bindingTree.bind.textPaths([publicDocumentMap.at([])], (values) => String(values[0] ?? ""));
  bindingTree.bind.attr(publicDocumentMap.at([]), "data-document", (value) => String(value ?? ""));
  bindingTree.bind.attrs(publicDocumentMap.at([]), (value) => ({ "data-document": value !== undefined }));
  bindingTree.bind.attrsPaths([publicDocumentMap.at([])], (values) => ({ "data-document": values[0] !== undefined }));
  bindingTree.bind.css(publicDocumentMap.at([]), (value) => ({ opacity: value === undefined ? 0 : 1 }));
  bindingTree.bind.cssPaths([publicDocumentMap.at([])], (values) => ({ opacity: values[0] === undefined ? 0 : 1 }));
  bindingTree.bind.text(publicDocumentMap.at([]));
  bindingTree.bind.attr(publicDocumentMap.at([]), "data-document");
  void documentAcquisitionIsPublic;
}

const projectedHsonLookalike = mapSubpath.fromLibraries({ state: { json: { value: { $_tag: "projected", $_content: [] } }, schema: Hson.schema`<hson:schema:data <object <'value' <any>>>>` } }).data.must("state");
bindingTree.bind.text(projectedHsonLookalike.at(["value"]));
bindingTree.bind.attr(projectedHsonLookalike.at(["value"]), "data-projected");

type PublicDocumentLocation = ReturnType<LiveMapDocumentLibrary["at"]>;
type PrimitiveDocumentLocation = Omit<PublicDocumentLocation, "snap" | "watch"> & Readonly<{
  snap: () => string | undefined;
  watch: (listener: (next: string | undefined) => void) => () => void;
}>;
declare const futurePrimitiveDocumentLocation: PrimitiveDocumentLocation;
bindingTree.bind.text(futurePrimitiveDocumentLocation);
bindingTree.bind.attr(futurePrimitiveDocumentLocation, "data-future");

declare const structurallyFabricatedProjectedLocation: Pick<LiveMapLibraryPathHandle<string>, "snap" | "watch" | "feed">;
// TypeScript remains structural here; runtime authenticity rejects this unsupported fabrication.
bindingTree.bind.path(structurallyFabricatedProjectedLocation, () => undefined);

// Uppercase authoring is the only callable facade; /hson is a narrow boundary.
// @ts-expect-error Retired lowercase tag has no compatibility call signature.
hson`<retired/>`;
// @ts-expect-error The narrow authoring entrypoint does not export the aggregate.
import { hson as retiredSubpathAggregate } from "hson-live/hson";
// @ts-expect-error Subsystems use their own entrypoints or the package root.
import { hsonLiveMap as retiredAuthoringMap } from "hson-live/hson";
// Data certification accepts literal strings.
standaloneSchema.certify("37");
const authoredTypeIdentity: AuthoringCanonical = standaloneCanonical;
const originalTypeIdentity: HsonCanonical = authoredTypeIdentity;
const sameRootMapType: typeof mapSubpath = hsonLiveMap;
const sameRootTreeType: typeof treeSubpath = hsonLiveTree;
const sameRootTransformType: typeof transformSubpath = hsonTransform;
void [originalTypeIdentity, sameRootMapType, sameRootTreeType, sameRootTransformType];
// @ts-expect-error The archaeological inspector is permanently retired.
hson.inspect;
declare const materializationProfile: LiveTreeMaterializationProfile;
const diagnosticCollector: LiveTraceCollector = create_live_trace_collector({ capacity: 8 });
void [begin_livetree_materialization_profile, materializationProfile,
  diagnosticCollector];

// @ts-expect-error HTML parsing is not a LiveMap construction-facade capability.
hson.liveMap.fromTrustedHtml("<main></main>");
// @ts-expect-error Sanitized HTML parsing is owned by Transform, not LiveMap.
hson.liveMap.fromUntrustedHtml("<main></main>");

import type { HsonFromSchema, JsonFromSchema } from "hson-live";
import type { HsonFromSchema as HsonEntryProof, JsonFromSchema as HsonEntryJson } from "hson-live/hson";
// @ts-expect-error Removed public projection name.
import type { SchemaType } from "hson-live";
// @ts-expect-error Removed specialist-entrypoint projection name.
import type { SchemaType as RemovedHsonProjection } from "hson-live/hson";
// @ts-expect-error Document graph evidence is internal.
import type { DocumentSchemaGraph } from "hson-live";
type RootDataProof = HsonFromSchema<typeof import("hson-live").ANY_DATA>;
type RootJson = JsonFromSchema<typeof import("hson-live").ANY_DATA>;
type HsonDataProof = HsonEntryProof<typeof import("hson-live").ANY_DATA>;
type HsonJson = HsonEntryJson<typeof import("hson-live").ANY_DATA>;

// Caller-authored replacement correspondence is absent from the built package.
// @ts-expect-error Removed public type, with no compatibility alias.
import type { LiveMapReplacementLineage } from "hson-live/livemap";
import type { LiveMapGraphOp } from "hson-live/livemap";
function replacement_boundary(page: LiveMapDocumentLibrary, operation: Extract<LiveMapGraphOp, { op: "replace-content" }>): void {
  // @ts-expect-error Replacement accepts exactly target, index and content.
  page.document.content.replace(operation.target, operation.index, operation.replacement, []);
  // @ts-expect-error Private replay correspondence is absent from public instructions.
  void operation.lineage;
}
void replacement_boundary;

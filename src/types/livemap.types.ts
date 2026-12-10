import type { HsonDataInput, HsonDataInputCheck, HsonDataValue } from "../api/data/hson-data.js";
import type { PartsLibrary, DataLocationAt } from "./parts-library.types.js";
import type { LibraryFamilySelector, LibraryFamilyNamespaces } from "./library-selectors.types.js";
import type { LibraryLiteralDefinitions, LibraryCertainNames, LibraryDefinitionEvidence, LibraryRefinedValue } from "./library-evidence.types.js";
import type { InteractionLocalBehaviors } from "./local-behavior.types.js";
import type { DocumentElementListener, DocumentListener, DocumentLibraryListener } from "./interaction.descriptor.types.js";
import type { DocumentCallbackListener } from "./native-listener.types.js";
// livemap.types.ts

import type { DataLibraryProposal, DataSchemaProposal, DataSchemaValue, DocumentSchemaGraph } from "../internal/hson-schema/schema-evidence.types.js";
import type { DataObjectInput, DataObjectRead, DataValueInput, DataValueRead } from "../core/data-value.types.js";

import type { CanonicalPublicAttrs, CanonicalPublicAttrValue, HsonNode, JsonValue, NodeContent, Primitive } from "../core/types.js";
import type { HsonSchema, HsonSchemaMode } from "../api/transform/transform.types.js";
import type { HsonAuthored, HsonCanonical, HsonData, HsonDocument } from "../api/transform/transform.types.js";
import type {
  DocumentAttrsEvidence,
  DocumentAttrValueEvidence,
} from "../api/livemap/livemap.document.schema.js";
import type {
  LiveMapGraphEnsureQuidOp,
  LiveMapProjectedGraphEnsureQuidOp,
} from "../api/livemap/livemap.identity.types.js";


/** Current endpoint reads which reject absence without caching a value. */
export type RequiredReads<TValue, THson> = Readonly<{
  snap: () => Exclude<TValue, undefined>;
  hson: () => Exclude<THson, undefined>;
}>;
/** Representation optionality follows current endpoint evidence. */
export type EndpointRepresentation<TValue, TRepresentation> = undefined extends TValue ? TRepresentation | undefined : TRepresentation;

/**
 * One segment of a projected LiveMap path.
 *
 * Strings address object properties. Numbers address array indexes. This is the
 * canonical internal path representation beneath later ergonomic surfaces such
 * as Proxy access.
 */
export type LivePathPart = string | number;

/**
 * Canonical data path into a LiveMap graph.
 *
 * A LivePath is not a raw Hson node path. It addresses the JSON-facing value
 * projection, so `["user", "name"]` means the `name` value under `user`, not
 * the physical wrapper/content path inside the Hson graph.
 */
export type LivePath = readonly LivePathPart[];

/** Canonical root shape owned by one LiveMap instance. */
export type LiveMapRootMode = DataLiveMapMode | LiveMapDocumentMode;
export type DataLiveMapMode = "data-object" | "data-array" | "data-string" | "data-number" | "data-boolean" | "data-null";
export type LiveMapDocumentMode = "document";

/** One detached semantic snapshot of the complete LiveMap registry at a revision. */
export type LiveMapSnapshot = Readonly<{
  format: "hson-livemap-libraries-snapshot";
  revision: number;
  registry: Readonly<{
    format: "hson-hosted-registry";
    libraries: readonly Readonly<{
      name: string;
      scope?: "hson-internal";
      mode: LiveMapRootMode;
      schema: import("../api/transform/transform.types.js").HsonSchemaData;
      schemaDigest: string;
      rootCodec: "hson-exact-value";
      /** Portable internal data-Library validation contract. @internal */
      validation?: "hson-part-collection-v1";
    }>[];
    digest: string;
  }>;
  registryDigest: string;
  libraries: readonly Readonly<{
    name: string;
    mode: LiveMapRootMode;
    schema: import("../api/transform/transform.types.js").HsonSchemaData;
    schemaDigest: string;
    root: Readonly<{ format: "hson-exact-value"; payload: string }>;
    /** Authored occurrences in this captured document; omitted when unaddressed. */
    quads?: PortableDocumentQuads;
    /** Occurrence and CSS correspondence carried by a scoped Locus Document cut. */
    scopes?: import("../api/livemap/livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
    /** Present exactly for document Libraries; absent for data Libraries. */
    css?: import("./document-css.types.js").DocumentCssRecord;
  }>[];
}>;

/**
 * Runtime Proxy surface for ergonomic projected-path access.
 *
 * Normal property access extends the path. `$_` exits the Proxy surface and
 * returns the existing path handle for the current data path.
 *
 * Schema-aware maps expose known object keys and array indexes as typed child
 * proxies. Unknown property names remain allowed as `unknown` so loose dynamic
 * proxy usage is still possible without widening known schema paths.
 */
export type LiveMapProxy<TValue = JsonValue | undefined, TPath extends LivePath = []> = Readonly<{
  readonly $_: LiveMapPathHandle<LiveMapPathValue<TValue, TPath>>;
}> & LiveMapProxyObjectChildren<TValue, TPath> & LiveMapProxyArrayChildren<TValue, TPath>;

export type LiveMapProxyObjectChildren<TValue, TPath extends LivePath> = NonNullable<LiveMapPathValue<TValue, TPath>> extends readonly unknown[]
  ? Readonly<Record<never, never>>
  : NonNullable<LiveMapPathValue<TValue, TPath>> extends object
  ? Readonly<{
    [TKey in Extract<keyof NonNullable<LiveMapPathValue<TValue, TPath>>, string>]: LiveMapProxy<TValue, [...TPath, TKey]>;
  }>
  : Readonly<Record<never, never>>;

export type LiveMapProxyArrayChildren<TValue, TPath extends LivePath> = NonNullable<LiveMapPathValue<TValue, TPath>> extends readonly unknown[]
  ? Readonly<{
    [index: number]: LiveMapProxy<TValue, [...TPath, number]>;
  }>
  : Readonly<Record<never, never>>;

/**
 * Raw result returned by the editor after a graph mutation.
 *
 * The editor reports the local before/after value at one path. Core turns this
 * into a normalized commit/op record for feeds, links, batching, and later
 * transport.
 */
export type LiveMapEditResult = Readonly<{
  changed: boolean;
  prev: JsonValue | undefined;
  next: JsonValue | undefined;
}>;


/** Property bag accepted by object-shaped `set(...)` and `setMany(...)` calls. */
export type LiveMapSetManyValues = Readonly<Record<string, JsonValue>>;

/** Write intent collected before editor application. */
type LiveMapSetWriteOp = Readonly<{
  kind: "set";
  path: LivePath;
  value: JsonValue;
}>;

/** Delete intent collected before editor application. */
type LiveMapDeleteWriteOp = Readonly<{
  kind: "delete";
  path: LivePath;
}>;

/** Endpoint replacement intent collected before editor application. */
type LiveMapReplaceWriteOp = Readonly<{
  kind: "replace";
  path: LivePath;
  value: JsonValue;
}>;

/** Internal mutation intent consumed by the Core commit pipeline. */
type LiveMapWriteOp = LiveMapSetWriteOp | LiveMapDeleteWriteOp | LiveMapReplaceWriteOp | LiveMapSpliceWriteOp;

export type LiveMapSortDirection = "asc" | "desc";

/** Overloaded snapshot reader: root with no args, data value with a path. */
export type LiveMapCoreSnap<TValue = JsonValue | undefined> = {
  (path: LivePath): JsonValue | undefined;
  (): TValue;
};

export type LiveMapCaptureIdentity = "same-epoch" | "strip";
export type LiveMapCaptureOptions = Readonly<{ identity: LiveMapCaptureIdentity }>;
export type LiveMapRestoreOptions = Readonly<{ identity?: LiveMapCaptureIdentity | "reject" }>;

export type LiveMapCoreReplay = (input: LiveMapReplay) => LiveMapCoreCommit<LiveMapDataOp>;

declare const LIVEMAP_INVALID_STATIC_PATH: unique symbol;
type LiveMapInvalidStaticPath = Readonly<{ [LIVEMAP_INVALID_STATIC_PATH]: true }>;

type LiveMapTupleSegment<TValue extends readonly unknown[], THead extends number> =
  number extends THead
  ? TValue[number] | undefined
  : `${THead}` extends keyof TValue
  ? TValue[THead & keyof TValue]
  : LiveMapInvalidStaticPath;

type LiveMapArraySegment<TValue extends readonly unknown[], THead extends number> =
  number extends TValue["length"]
  ? TValue[number] | undefined
  : LiveMapTupleSegment<TValue, THead>;

/** Named keys survive inspection even when a string index covers them. */
type NamedDataKey<T> = keyof { [K in keyof T as string extends K ? never : K]: T[K] } & string;
type OwnDataMember<TValue, TKey extends keyof TValue, TFallback> = TKey extends NamedDataKey<TValue> ? TValue[TKey]
  : unknown extends TValue[TKey] ? TFallback : TValue[TKey] | undefined;

type LiveMapObjectSegment<TValue extends object, THead, TFallback> =
  THead extends string
  ? string extends THead
  ? TFallback
  : THead extends keyof TValue
  ? OwnDataMember<TValue, THead, TFallback>
  : LiveMapInvalidStaticPath
  : LiveMapInvalidStaticPath;

type LiveMapPathSegmentBranch<TValue, THead, TFallback> =
  unknown extends TValue
  ? TFallback
  : TValue extends null | undefined
  ? LiveMapInvalidStaticPath
  : TValue extends readonly unknown[]
  ? THead extends number
  ? LiveMapArraySegment<TValue, THead>
  : LiveMapInvalidStaticPath
  : TValue extends object
  ? LiveMapObjectSegment<TValue, THead, TFallback>
  : LiveMapInvalidStaticPath;

type LiveMapPathSegmentBranches<TValue, THead, TFallback> =
  TValue extends unknown ? LiveMapPathSegmentBranch<TValue, THead, TFallback> : never;

type LiveMapPathSegmentValue<TBranches> = [Exclude<TBranches, LiveMapInvalidStaticPath>] extends [never]
  ? LiveMapInvalidStaticPath
  : Exclude<TBranches, LiveMapInvalidStaticPath>
    | ([Extract<TBranches, LiveMapInvalidStaticPath>] extends [never] ? never : undefined);

type ResolveLiveMapPathValue<TValue, TPath extends LivePath, TFallback> =
  number extends TPath["length"]
  ? TFallback
  : TPath extends readonly []
  ? TValue
  : TPath extends readonly [infer THead, ...infer TRest]
  ? ResolveLiveMapPathValue<
    LiveMapPathSegmentValue<LiveMapPathSegmentBranches<TValue, THead, TFallback>>,
    Extract<TRest, LivePath>,
    TFallback
  >
  : TFallback;

/**
 * Static value projection for a LivePath.
 *
 * Exact literal paths narrow recursively. Branches that cannot continue below
 * an optional, nullable, union, or indexed ancestor contribute `undefined`.
 * A literal path that cannot traverse any branch resolves to `never`, while a
 * broad runtime `LivePath` uses the ordinary Data read shape.
 */
type PublicLiveMapPathValue<TResult> =
  [TResult] extends [LiveMapInvalidStaticPath]
  ? never
  : TResult;

export type LiveMapPathValue<TValue, TPath extends LivePath> = PublicLiveMapPathValue<
  ResolveLiveMapPathValue<TValue, TPath, DataValueRead | undefined>
>;
export type LiveMapPathProposal<TValue, TPath extends LivePath> = PublicLiveMapPathValue<
  ResolveLiveMapPathValue<TValue, TPath, DataValueInput | undefined>
>;

type IsBroadReadObject<TValue> = string extends keyof TValue
  ? [DataObjectRead] extends [TValue] ? true : false
  : false;

/** Ordinary Data objects have string keys. Array and function types expose
 * symbol members through their prototypes even when their string keys fit. */
type DataProposalObjectCategory = { readonly [key: symbol]: never } & {
  readonly [Symbol.iterator]?: never;
  readonly [Symbol.hasInstance]?: never;
};

/** Preserve Data-compatible shapes, including readonly tuples and recursive aliases.
 * Legacy shapes can expose read uncertainty or input conventions from another
 * API. Their object candidates must also qualify as ordinary Data.
 */
type LiveMapMutationCandidateValue<TValue> =
  [JsonValue] extends [TValue] ? DataValueInput
    : TValue extends unknown
      ? UsesPartCssOmission<TValue> extends true ? DataObjectInput
        : TValue extends Function ? never
          : TValue extends readonly unknown[] ? CandidateMembers<TValue>
            : TValue extends object ? IsBroadReadObject<TValue> extends true ? DataObjectInput
              : CandidateMembers<TValue> & DataProposalObjectCategory & (TValue extends DataValueInput ? TValue : DataObjectInput)
              : TValue extends DataValueInput ? TValue : never
      : never;

type PartCssInput = NonNullable<LiveMapDocumentPart["css"]>;
/** Part CSS has its own omission rules. A generic Data route still takes ordinary Data. */
type UsesPartCssOmission<TValue> = `&${string}` extends keyof TValue
  ? PartCssInput extends TValue ? true : false
  : "css" extends keyof TValue
    ? [PartCssInput] extends [NonNullable<TValue["css"]>]
      ? [NonNullable<TValue["css"]>] extends [PartCssInput] ? true : false
      : false
    : false;
type CandidateMembers<TValue> = { [K in keyof TValue]: LiveMapMutationCandidateValue<Required<TValue>[K]> };

/** Data proposals undergo exact runtime validation. A carrier can forward an exact snapshot. */
export type LiveMapWriteValue<TValue> = HsonDataValue | LiveMapMutationCandidateValue<TValue>;

/** TypeScript supplies Object members even when a Data candidate has no such key.
 * Model missing keys for the assignability check. Explicitly declared keys retain
 * their types, and synthetic optional keys cannot satisfy required Schema members.
 */
type DataProposalOwnKeys<T> = DataObjectInput extends T ? T
  : T extends readonly unknown[] ? readonly DataValueInput[] extends T ? T : { [K in keyof T]: DataProposalOwnKeys<T[K]> }
    : T extends HsonDataValue | Function ? T
      : T extends object
        ? { [K in keyof T]: DataProposalOwnKeys<T[K]> } & { readonly [K in Exclude<keyof Object, keyof T>]?: never }
        : T;

/** Ordinary Data qualification already checks wildcard payloads. Ignore a broad
 * Data index on named shapes here, since loose optional checking can treat the
 * synthetic absent members as undefined values when checking an index signature.
 */
type DataProposalNamedShape<T> = DataValueInput extends T ? T
  : T extends readonly unknown[] ? { [K in keyof T]: DataProposalNamedShape<T[K]> }
    : T extends HsonDataValue | Function ? T
      : T extends object ? [NamedDataKey<T>] extends [never] ? T
        : { [K in keyof T as string extends K ? DataValueInput extends T[K] ? never : K : K]: DataProposalNamedShape<T[K]> }
      : T;

// Only use the inferred shape to repair an assignability failure. Otherwise the
// ordinary signature still performs TypeScript's contextual excess-key checks.
type CheckedDataProposal<TCandidate, TProposal, TInput = HsonDataInputCheck<TCandidate>> = TCandidate & NoInfer<
  [TCandidate] extends [TProposal] ? never
    : [TCandidate] extends [TInput]
      ? [TCandidate] extends [DataProposalNamedShape<TProposal>] ? never
        : [DataProposalOwnKeys<TCandidate>] extends [DataProposalNamedShape<TProposal>] ? unknown : never
      : never
>;

/** Preserve ordinary contextual typing and use the inferred keys for omission checks. */
export type LiveMapProposalCommand<TProposal, TResult, TPrefix extends unknown[] = []> = {
  <const TCandidate>(...args: [...TPrefix, value: CheckedDataProposal<TCandidate, TProposal>]): TResult;
  (...args: [...TPrefix, value: NoInfer<TProposal>]): TResult;
};

type LiveMapProposalUpdate<TRead, TProposal, TResult> = {
  (updater: (value: TRead) => TProposal): TResult;
  <const TCandidate>(updater: (value: TRead) => TProposal | CheckedDataProposal<TCandidate, TProposal>): TResult;
};

export type LiveMapPathWriteValue<TValue, TPath extends LivePath> = LiveMapWriteValue<LiveMapPathProposal<TValue, TPath>>;
/**
 * Value accepted by `set` at one path.
 *
 * Arrays and primitives are written as endpoint values. Object paths accept a
 * shallow object patch shape because runtime `set` preserves unspecified object
 * siblings. Use `replace` for exact object replacement.
 */
export type LiveMapSetValue<TValue> = unknown extends TValue
  ? LiveMapWriteValue<TValue>
  : NonNullable<TValue> extends readonly unknown[]
    ? LiveMapWriteValue<TValue>
    : NonNullable<TValue> extends object
      ? LiveMapObjectSetManyValues<TValue>
      : LiveMapWriteValue<TValue>;
export type LiveMapPathSetValue<TValue, TPath extends LivePath> = LiveMapSetValue<LiveMapPathProposal<TValue, TPath>>;
/** Object patch shape accepted by `setMany` at a data path. */
export type LiveMapPathSetManyValues<TValue, TPath extends LivePath> =
  LiveMapObjectSetManyValues<LiveMapPathProposal<TValue, TPath>>;

export type LiveMapReplaceFn<TValue = JsonValue | undefined> = {
  (value: NoInfer<LiveMapWriteValue<TValue>>): LiveMapCoreCommit<LiveMapDataOp>;
  <const TPath extends LivePath>(
    path: TPath,
    value: NoInfer<LiveMapPathWriteValue<TValue, TPath>>,
  ): LiveMapCoreCommit<LiveMapDataOp>;
};

export type LiveMapCore<
  TValue = JsonValue | undefined,
  TMode extends LiveMapRootMode = LiveMapRootMode,
> = Readonly<{
  /** Canonical capability selected from the validated graph at construction. */
  readonly mode: TMode;
  /** Return a detached structural clone of the complete canonical root graph. */
  root: () => HsonNode;
  snap: LiveMapCoreSnap<TValue>;
  /** Read exact canonical data without ordinary-JavaScript materialization. */
  hson: (path?: LivePath) => HsonData | undefined;
  at: <const TPath extends LivePath>(
    path: TPath & ([LiveMapPathValue<TValue, TPath>] extends [never] ? never : unknown),
  ) => LiveMapPathHandle<LiveMapPathValue<TValue, TPath>>;
  proxy: <const TPath extends LivePath = []>(path?: TPath) => LiveMapProxy<TValue, TPath>;
  /** Set a resolved data path; plain objects expand into shallow child sets. */
  set: <const TPath extends LivePath>(path: TPath, value: NoInfer<LiveMapPathSetValue<TValue, TPath>>) => LiveMapCoreCommit<LiveMapDataOp>;
  /** Shallow object set that expands values into child-path sets and preserves unspecified siblings. */
  setMany: <const TPath extends LivePath>(
    path: TPath,
    values: NoInfer<LiveMapPathSetManyValues<TValue, TPath>>,
  ) => LiveMapCoreCommit<LiveMapDataOp>;
  splice: (path: LivePath, start: number, deleteCount: number, ...items: readonly JsonValue[]) => LiveMapCoreCommit<LiveMapDataOp>;
  /** Exact root or endpoint replacement; object `set` instead preserves unspecified siblings. */
  replace: LiveMapReplaceFn<TValue>;
  delete: (path: LivePath) => LiveMapCoreCommit<LiveMapDataOp>;
  feed: (path: LivePath, listener: LiveMapFeedListener) => LiveMapDisposer;
  commits: LiveMapCommitObserverApi;
  sub: LiveMapSubApi<TValue>;
  readonly rev: number;
  /** Emit the canonical structural-JSON capture with detached graph metadata. */
  capture: {
    (): LiveMapCapture;
    (options: LiveMapCaptureOptions): LiveMapCapture;
  };
  /** Atomically restore one canonical structural-JSON capture. */
  restore: (capture: LiveMapCapture, options?: LiveMapRestoreOptions) => void;
  /** Apply canonical structural-JSON state at one base revision. */
  apply: (input: LiveMapApply) => LiveMapCoreCommit<LiveMapDataOp>;
  /** Replay one canonical structural-JSON operation envelope. */
  replay: LiveMapCoreReplay;
}>;

/** Optimistic revision guard plus explicit complete-root identity admission policy. */
export type LiveMapDocumentInstallOptions = Readonly<{
  expectedRev?: number;
  identity?: "same-epoch" | "strip" | "reject";
}>;

declare const LIVEMAP_DOCUMENT_PATH_BRAND: unique symbol;

/**
 * Validated, detached numeric traversal through canonical document
 * `$_content` arrays. Runtime values remain frozen ordinary arrays.
 */
export type LiveMapDocumentPath = readonly number[] & Readonly<{
  [LIVEMAP_DOCUMENT_PATH_BRAND]: true;
}>;

/** Subject names and reconstruction coordinates within one captured document Library. */
export type PortableDocumentQuads = readonly Readonly<{
  name: string;
  path: LiveMapDocumentPath;
  /** Absence means authored. Disposable names convey correspondence, never QUID authority. */
  disposition?: "disposable";
}>[];

/** Untrusted caller representation accepted at the live request boundary. */
export type LiveMapDocumentPathInput = readonly number[];

/** Path-authoritative target accepted at a live document request boundary. */
export type LiveMapDocumentRequestTarget = Readonly<{
  kind: "path";
  path: LiveMapDocumentPathInput;
}>;

/** Internal same-runtime diagnostic evidence; never a portable routing address. */
export type LiveMapDocumentTargetWitness = Readonly<{ quid: string }>;

/** Path-authoritative target stored by canonical graph operations. */
export type LiveMapDocumentCommitTarget = Readonly<{
  kind: "path";
  path: LiveMapDocumentPath;
  witness?: LiveMapDocumentTargetWitness;
}>;

/** Existing canonical Hson attribute value model; style remains structured. */
export type LiveMapDocumentAttributeValue = CanonicalPublicAttrValue;

/** Detached canonical final-state bag for public ordinary document attributes. */
export type LiveMapDocumentAttrs = CanonicalPublicAttrs;

/** One legal candidate value for a canonical Hson `$_content` slot. */
export type LiveMapDocumentContent = NodeContent[number];

export type LiveMapDocumentAttrsMustApi = Readonly<{
  get: (
    target: LiveMapDocumentRequestTarget,
    name: string,
  ) => LiveMapDocumentAttributeValue;
}>;

export type LiveMapDocumentAttrsReadApi = Readonly<{
  get: (
    target: LiveMapDocumentRequestTarget,
    name: string,
  ) => LiveMapDocumentAttributeValue | undefined;
  has: (
    target: LiveMapDocumentRequestTarget,
    name: string,
  ) => boolean;
  keys: (
    target: LiveMapDocumentRequestTarget,
  ) => readonly string[];
  must: LiveMapDocumentAttrsMustApi;
}>;

export type LiveMapDocumentAttrsMutationApi = Readonly<{
  set: (
    target: LiveMapDocumentRequestTarget,
    name: string,
    value: LiveMapDocumentAttributeValue,
  ) => LiveMapGraphCommit<LiveMapGraphSetAttrOp>;
  drop: (
    target: LiveMapDocumentRequestTarget,
    name: string,
  ) => LiveMapGraphCommit<LiveMapGraphRemoveAttrOp>;
  setMany: (
    target: LiveMapDocumentRequestTarget,
    values: LiveMapDocumentAttrs,
  ) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
  dropMany: (
    target: LiveMapDocumentRequestTarget,
    names: readonly string[],
  ) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
  clear: (
    target: LiveMapDocumentRequestTarget,
  ) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
  replace: (
    target: LiveMapDocumentRequestTarget,
    values: LiveMapDocumentAttrs,
  ) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
}>;

/** Canonical ordinary-attribute read and mutation namespace. */
export type LiveMapDocumentAttrsApi = LiveMapDocumentAttrsReadApi & LiveMapDocumentAttrsMutationApi;

/** Presence-oriented reads over same-name canonical flag-form attributes. */
export type LiveMapDocumentFlagsReadApi = Readonly<{
  has: (
    target: LiveMapDocumentRequestTarget,
    name: string,
  ) => boolean;
}>;

/** Atomic semantic flag transitions over the complete canonical attrs bag. */
export type LiveMapDocumentFlagsMutationApi = Readonly<{
  set: (
    target: LiveMapDocumentRequestTarget,
    ...names: string[]
  ) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
  clear: (
    target: LiveMapDocumentRequestTarget,
    ...names: string[]
  ) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
}>;

export type LiveMapDocumentFlagsApi = LiveMapDocumentFlagsReadApi & LiveMapDocumentFlagsMutationApi;

/** Detached content reader plus atomic single-slot structural mutations.
 * A replacement whose optional Part root is omitted commits a removal. */
export type LiveMapDocumentContentApi = (() => readonly NodeContent[number][]) & Readonly<{
  replace: (
    target: LiveMapDocumentRequestTarget,
    index: number,
    replacement: LiveMapDocumentContent,
  ) => LiveMapGraphCommit<LiveMapGraphReplaceContentOp | LiveMapGraphRemoveContentOp>;
  insert: (
    target: LiveMapDocumentRequestTarget,
    index: number,
    content: LiveMapDocumentContent,
  ) => LiveMapGraphCommit<LiveMapGraphInsertContentOp>;
  remove: (
    target: LiveMapDocumentRequestTarget,
    index: number,
  ) => LiveMapGraphCommit<LiveMapGraphRemoveContentOp>;
  move: (
    target: LiveMapDocumentRequestTarget,
    from: number,
    to: number,
  ) => LiveMapGraphCommit<LiveMapGraphMoveContentOp>;
}>;

/** Shared detached canonical reads for document capabilities. */
export type LiveMapDocumentApi = Readonly<{
  /** Return a detached clone of the complete canonical root. */
  root: () => HsonNode;
  /** Return detached top-level document content in canonical order. */
  content: LiveMapDocumentContentApi;
  /** Resolve a QUID in the current owned graph to a detached element clone. */
  byQuid: (quid: string) => HsonNode | undefined;
  /** Canonical ordinary-attribute mutation namespace. */
  attrs: LiveMapDocumentAttrsApi;
  /** Semantic same-name flag operations over canonical attrs. */
  flags: LiveMapDocumentFlagsApi;
}>;

declare const LIVEMAP_DOCUMENT_INVALID_STATIC_PATH: unique symbol;
type InternalDocumentInvalidStaticPath = Readonly<{
  [LIVEMAP_DOCUMENT_INVALID_STATIC_PATH]: true;
}>;

declare const LIVEMAP_DOCUMENT_MISSING_COORDINATE: unique symbol;
type InternalDocumentMissingCoordinate = Readonly<{
  [LIVEMAP_DOCUMENT_MISSING_COORDINATE]: true;
}>;

declare const LIVEMAP_DOCUMENT_BROAD_SUBTREE: unique symbol;
type InternalDocumentBroadSubtree = Readonly<{
  [LIVEMAP_DOCUMENT_BROAD_SUBTREE]: true;
}>;

declare const LIVEMAP_DOCUMENT_UNSCHEMATIZED: unique symbol;
type InternalDocumentUnschematized = Readonly<{
  [LIVEMAP_DOCUMENT_UNSCHEMATIZED]: true;
}>;

declare const LIVEMAP_DOCUMENT_ROOT_DESCRIPTOR: unique symbol;
type InternalDocumentRootDescriptor<TEvidence> = Readonly<{
  [LIVEMAP_DOCUMENT_ROOT_DESCRIPTOR]: TEvidence;
}>;

type InternalDocumentSchemaEndpoint = string | HsonNode | undefined;
type InternalDocumentLegacyEndpoint = HsonNode | Primitive | undefined;

/** An erased tag supplies no evidence about logical root or child structure. */
type InternalDocumentHasBroadTag<TEvidence> =
  TEvidence extends Readonly<{ $_tag: infer TTag extends string }>
    ? string extends TTag ? true : false
    : false;

type InternalDocumentNormalizeBranches<TResult> = [Exclude<
  TResult,
  InternalDocumentInvalidStaticPath
>] extends [never]
  ? InternalDocumentInvalidStaticPath
  : Exclude<TResult, InternalDocumentInvalidStaticPath>
    | ([Extract<TResult, InternalDocumentInvalidStaticPath>] extends [never]
      ? never
      : InternalDocumentMissingCoordinate);

type InternalDocumentSequenceCoordinate<
  TItems extends readonly unknown[],
  TIndex extends number,
> = number extends TIndex
  ? TItems[number] | InternalDocumentMissingCoordinate
  : `${TIndex}` extends keyof TItems
    ? TItems[TIndex & keyof TItems]
    : number extends TItems["length"]
      ? TItems[number] | InternalDocumentMissingCoordinate
      : InternalDocumentInvalidStaticPath;

type InternalDocumentIndexWithinCount<
  TIndex extends number,
  TCount extends number,
  TCursor extends readonly unknown[] = readonly [],
> = TCursor["length"] extends TIndex
  ? TCursor["length"] extends TCount ? false : true
  : TCursor["length"] extends TCount
    ? false
    : InternalDocumentIndexWithinCount<TIndex, TCount, readonly [...TCursor, unknown]>;

type InternalDocumentCountedCoordinateBranch<
  TCount extends number,
  TItem,
  TIndex extends number,
> = InternalDocumentIndexWithinCount<TIndex, TCount> extends true
  ? TItem
  : InternalDocumentInvalidStaticPath;

type InternalDocumentCountedCoordinateBranches<
  TCount extends number,
  TItem,
  TIndex extends number,
> = TCount extends unknown
  ? InternalDocumentCountedCoordinateBranch<TCount, TItem, TIndex>
  : never;

type InternalDocumentCountedCoordinate<
  TCount extends number,
  TItem,
  TIndex extends number,
> = number extends TCount
  ? TItem | InternalDocumentMissingCoordinate
  : number extends TIndex
    ? TItem | InternalDocumentMissingCoordinate
    : InternalDocumentNormalizeBranches<
      InternalDocumentCountedCoordinateBranches<TCount, TItem, TIndex>
    >;

type InternalDocumentContentCoordinateBranch<
  TContent,
  TIndex extends number,
> = TContent extends Readonly<{
  kind: "sequence";
  items: infer TItems extends readonly unknown[];
}>
  ? InternalDocumentSequenceCoordinate<TItems, TIndex>
  : TContent extends Readonly<{
    kind: "repeat";
    item: infer TItem;
  }>
    ? TItem | InternalDocumentMissingCoordinate
    : TContent extends Readonly<{
      kind: "counted-repeat";
      count: infer TCount extends number;
      item: infer TItem;
    }>
      ? InternalDocumentCountedCoordinate<TCount, TItem, TIndex>
    : TContent extends Readonly<{
      kind: "pick";
      choices: infer TChoices extends readonly unknown[];
    }>
      ? InternalDocumentNormalizeBranches<
        InternalDocumentContentCoordinateBranches<TChoices[number], TIndex>
      >
      : InternalDocumentInvalidStaticPath;

type InternalDocumentContentCoordinateBranches<
  TContent,
  TIndex extends number,
> = TContent extends unknown
  ? InternalDocumentContentCoordinateBranch<TContent, TIndex>
  : never;

type InternalDocumentContentCoordinate<
  TContent,
  TIndex extends number,
> = InternalDocumentNormalizeBranches<
  InternalDocumentContentCoordinateBranches<TContent, TIndex>
>;

type InternalDocumentDescendItemBranch<
  TItem,
  TPath extends readonly number[],
> = TItem extends InternalDocumentBroadSubtree
  ? InternalDocumentBroadSubtree
  : TItem extends InternalDocumentMissingCoordinate
    ? InternalDocumentInvalidStaticPath
    : TItem extends Readonly<{ kind: "text" }>
      ? InternalDocumentInvalidStaticPath
      : TItem extends Readonly<{
        kind: "element";
        content: infer TContent;
      }>
        ? TContent extends "broad"
          ? InternalDocumentBroadSubtree
          : InternalDocumentResolveContentPath<TContent, TPath>
        : TItem extends Readonly<{
          kind: "pick";
          choices: infer TChoices extends readonly unknown[];
        }>
          ? InternalDocumentNormalizeBranches<
            InternalDocumentDescendItemBranches<TChoices[number], TPath>
          >
          : InternalDocumentInvalidStaticPath;

type InternalDocumentDescendItemBranches<
  TItem,
  TPath extends readonly number[],
> = TItem extends unknown
  ? InternalDocumentDescendItemBranch<TItem, TPath>
  : never;

type InternalDocumentDescendItem<
  TItem,
  TPath extends readonly number[],
> = InternalDocumentNormalizeBranches<
  InternalDocumentDescendItemBranches<TItem, TPath>
>;

type InternalDocumentResolveContentPath<
  TContent,
  TPath extends readonly number[],
> = TPath extends readonly [
  infer THead extends number,
  ...infer TRest extends readonly number[],
]
  ? InternalDocumentContentCoordinate<TContent, THead> extends infer TCoordinate
    ? TRest extends readonly []
      ? TCoordinate
      : InternalDocumentDescendItem<TCoordinate, TRest>
    : never
  : InternalDocumentInvalidStaticPath;

type InternalDocumentResolveRootBranch<
  TEvidence,
  TPath extends readonly number[],
> = InternalDocumentHasBroadTag<TEvidence> extends true
  ? InternalDocumentBroadSubtree
  : TEvidence extends Readonly<{
    kind: "document";
    content: infer TContent;
  }>
    ? InternalDocumentResolveContentPath<TContent, TPath>
    : InternalDocumentInvalidStaticPath;

type InternalDocumentResolveRootBranches<
  TEvidence,
  TPath extends readonly number[],
> = TEvidence extends unknown
  ? InternalDocumentResolveRootBranch<TEvidence, TPath>
  : never;

type InternalDocumentMaterializedItem<TItem> =
  TItem extends Primitive
    ? Readonly<{ kind: "text" }>
    : TItem extends Readonly<{ $_tag: "_hson_str" }>
      ? Readonly<{ kind: "text" }>
      : TItem extends Readonly<{
          $_tag: infer TTag extends string;
          $_content: infer TContent extends readonly unknown[];
        }>
        ? InternalDocumentHasBroadTag<TItem> extends true
          ? InternalDocumentBroadSubtree
          : TTag extends "_hson_root" | "_hson_elem"
            ? InternalDocumentBroadSubtree
            : Readonly<{
              kind: "element";
              attrs: "broad";
              content: InternalDocumentMaterializedContent<TContent>;
            }>
        : InternalDocumentBroadSubtree;

type InternalDocumentMaterializedContentItems<TContent extends readonly unknown[]> =
  number extends TContent["length"]
    ? readonly InternalDocumentMaterializedItem<TContent[number]>[]
    : TContent extends readonly [infer THead, ...infer TTail]
      ? THead extends Readonly<{
          $_tag: "_hson_elem";
          $_content: infer TCluster extends readonly unknown[];
        }>
        ? readonly [
            ...InternalDocumentMaterializedContentItems<TCluster>,
            ...InternalDocumentMaterializedContentItems<TTail>,
          ]
        : readonly [
            InternalDocumentMaterializedItem<THead>,
            ...InternalDocumentMaterializedContentItems<TTail>,
          ]
      : readonly [];

type InternalDocumentMaterializedContent<TContent extends readonly unknown[]> = Readonly<{
  kind: "sequence";
  items: InternalDocumentMaterializedContentItems<TContent>;
}>;

type InternalDocumentMaterializedRootDescriptor<TEvidence> =
  TEvidence extends Readonly<{
    $_tag: "_hson_root";
    $_content: infer TContent extends readonly unknown[];
  }>
    ? TContent extends readonly [infer TOnly]
      ? InternalDocumentMaterializedItem<TOnly>
      : InternalDocumentRootDescriptor<Readonly<{
          kind: "document";
          content: InternalDocumentMaterializedContent<TContent>;
        }>>
    : InternalDocumentRootDescriptor<TEvidence>;

type InternalDocumentResolveRootDescriptorPath<
  TDescriptor,
  TPath extends readonly number[],
> = TDescriptor extends InternalDocumentRootDescriptor<infer TEvidence>
  ? InternalDocumentNormalizeBranches<InternalDocumentResolveRootBranches<TEvidence, TPath>>
  : InternalDocumentDescendItem<TDescriptor, TPath>;

type InternalDocumentLogicalPathDescriptor<
  TEvidence,
  TPath extends readonly number[],
> = unknown extends TEvidence
  ? InternalDocumentUnschematized
  : number extends TPath["length"]
    ? InternalDocumentBroadSubtree
    : InternalDocumentMaterializedRootDescriptor<TEvidence> extends infer TRootDescriptor
      ? TPath extends readonly []
        ? TRootDescriptor
        : InternalDocumentResolveRootDescriptorPath<TRootDescriptor, TPath>
      : never;

type InternalDocumentDescriptorEndpoint<TDescriptor> =
  TDescriptor extends InternalDocumentInvalidStaticPath
    ? never
    : TDescriptor extends InternalDocumentMissingCoordinate
      ? undefined
      : TDescriptor extends InternalDocumentUnschematized
        ? InternalDocumentLegacyEndpoint
        : TDescriptor extends InternalDocumentRootDescriptor<unknown>
          ? HsonNode
          : TDescriptor extends InternalDocumentBroadSubtree
            ? InternalDocumentSchemaEndpoint
            : TDescriptor extends Readonly<{ kind: "text" }>
              ? string
              : TDescriptor extends Readonly<{ kind: "element" }>
                ? HsonNode
                : TDescriptor extends Readonly<{
                  kind: "pick";
                  choices: infer TChoices extends readonly unknown[];
                }>
                  ? InternalDocumentDescriptorEndpoint<TChoices[number]>
                  : never;

type InternalDocumentLogicalPathEndpoint<
  TEvidence,
  TPath extends readonly number[],
> = unknown extends TEvidence
  ? InternalDocumentLegacyEndpoint
  : number extends TPath["length"]
    ? InternalDocumentSchemaEndpoint
    : TPath extends readonly []
      ? HsonNode
      : InternalDocumentDescriptorEndpoint<
        InternalDocumentLogicalPathDescriptor<TEvidence, TPath>
      >;

type InternalDocumentResolveDescriptorPath<
  TDescriptor,
  TPath extends readonly number[],
> = unknown extends TDescriptor
  ? InternalDocumentUnschematized
  : [TDescriptor] extends [InternalDocumentUnschematized]
    ? InternalDocumentUnschematized
    : number extends TPath["length"]
      ? InternalDocumentBroadSubtree
      : TPath extends readonly []
        ? TDescriptor
        : [TDescriptor] extends [InternalDocumentRootDescriptor<infer TEvidence>]
          ? InternalDocumentNormalizeBranches<
            InternalDocumentResolveRootBranches<TEvidence, TPath>
          >
          : InternalDocumentDescendItem<TDescriptor, TPath>;

type InternalDocumentWritableItemBranch<TDescriptor> =
  TDescriptor extends InternalDocumentMissingCoordinate
    ? never
    : TDescriptor extends InternalDocumentInvalidStaticPath
      ? never
      : TDescriptor extends InternalDocumentBroadSubtree
        ? string | HsonNode
        : TDescriptor extends Readonly<{ kind: "text" }>
          ? string
          : TDescriptor extends Readonly<{ kind: "element" }>
            ? HsonNode
            : TDescriptor extends Readonly<{
              kind: "pick";
              choices: infer TChoices extends readonly unknown[];
            }>
              ? InternalDocumentWritableItemBranches<TChoices[number]>
              : never;

type InternalDocumentWritableItemBranches<TDescriptor> =
  TDescriptor extends unknown
    ? InternalDocumentWritableItemBranch<TDescriptor>
    : never;

type InternalDocumentWritableItem<TDescriptor> =
  unknown extends TDescriptor
    ? LiveMapDocumentContent
    : TDescriptor extends InternalDocumentUnschematized
      ? LiveMapDocumentContent
      : TDescriptor extends InternalDocumentRootDescriptor<unknown>
        ? LiveMapDocumentContent
        : InternalDocumentWritableItemBranches<TDescriptor>;

type InternalDocumentContentWritableItems<TContent> =
  TContent extends Readonly<{
    kind: "sequence";
    items: infer TItems extends readonly unknown[];
  }>
    ? InternalDocumentWritableItemBranches<TItems[number]>
    : TContent extends Readonly<{
      kind: "repeat";
      item: infer TItem;
    }>
      ? InternalDocumentWritableItemBranches<TItem>
      : TContent extends Readonly<{
        kind: "counted-repeat";
        item: infer TItem;
      }>
        ? InternalDocumentWritableItemBranches<TItem>
      : TContent extends Readonly<{
        kind: "pick";
        choices: infer TChoices extends readonly unknown[];
      }>
        ? InternalDocumentContentWritableItems<TChoices[number]>
        : never;

declare const LIVEMAP_DOCUMENT_CONTENT_OWNER: unique symbol;
type InternalDocumentContentOwner<TItem> = Readonly<{
  [LIVEMAP_DOCUMENT_CONTENT_OWNER]: TItem;
}>;

declare const LIVEMAP_DOCUMENT_NOT_CONTENT_OWNER: unique symbol;
type InternalDocumentNotContentOwner = Readonly<{
  [LIVEMAP_DOCUMENT_NOT_CONTENT_OWNER]: true;
}>;

type InternalDocumentRootInsertOwner<TEvidence> =
  TEvidence extends Readonly<{
      kind: "document";
      content: infer TContent;
    }>
      ? InternalDocumentContentOwner<InternalDocumentContentWritableItems<TContent>>
      : InternalDocumentNotContentOwner;

type InternalDocumentInsertOwnerBranch<TDescriptor> =
  TDescriptor extends InternalDocumentBroadSubtree
    ? InternalDocumentContentOwner<string | HsonNode>
    : TDescriptor extends InternalDocumentRootDescriptor<infer TEvidence>
      ? InternalDocumentRootInsertOwner<TEvidence>
      : TDescriptor extends Readonly<{
        kind: "element";
        content: infer TContent;
      }>
        ? InternalDocumentContentOwner<
          TContent extends "broad"
            ? string | HsonNode
            : InternalDocumentContentWritableItems<TContent>
        >
        : TDescriptor extends Readonly<{
          kind: "pick";
          choices: infer TChoices extends readonly unknown[];
        }>
          ? InternalDocumentInsertOwnerBranches<TChoices[number]>
          : InternalDocumentNotContentOwner;

type InternalDocumentInsertOwnerBranches<TDescriptor> =
  TDescriptor extends unknown
    ? InternalDocumentInsertOwnerBranch<TDescriptor>
    : never;

type InternalDocumentInsertOwnerDomain<TOwners> =
  TOwners extends InternalDocumentContentOwner<infer TItem>
    ? TItem
    : never;

type InternalDocumentInsertItem<TDescriptor> =
  unknown extends TDescriptor
    ? LiveMapDocumentContent
    : TDescriptor extends InternalDocumentUnschematized
      ? LiveMapDocumentContent
      : InternalDocumentInsertOwnerBranches<TDescriptor> extends infer TOwners
        ? [Extract<TOwners, InternalDocumentContentOwner<unknown>>] extends [never]
          ? LiveMapDocumentContent
          : InternalDocumentInsertOwnerDomain<TOwners>
        : LiveMapDocumentContent;

type InternalDocumentAttrsEvidenceBranch<TDescriptor> =
  TDescriptor extends InternalDocumentUnschematized | InternalDocumentBroadSubtree
    ? "broad"
    : TDescriptor extends InternalDocumentRootDescriptor<infer TEvidence>
      ? InternalDocumentAttrsEvidenceBranch<TEvidence>
      : TDescriptor extends Readonly<{
          kind: "element";
          attrs: infer TAttrs;
        }>
        ? TAttrs
        : TDescriptor extends Readonly<{
            kind: "pick";
            choices: infer TChoices extends readonly unknown[];
          }>
          ? InternalDocumentAttrsEvidenceBranches<TChoices[number]>
          : "broad";

type InternalDocumentAttrsEvidenceBranches<TDescriptor> =
  TDescriptor extends unknown ? InternalDocumentAttrsEvidenceBranch<TDescriptor> : never;

type InternalDocumentLocationAttrsEvidence<TDescriptor> =
  unknown extends TDescriptor ? "broad" : InternalDocumentAttrsEvidenceBranches<TDescriptor>;

type InternalAttrsDeclaredKeys<TAttrs> =
  TAttrs extends DocumentAttrsEvidence<infer TShape, boolean> ? keyof TShape & string : never;

type InternalAttrsHasOpenBranch<TAttrs> =
  TAttrs extends unknown
    ? TAttrs extends "broad"
      ? true
      : TAttrs extends DocumentAttrsEvidence<unknown, infer TExact>
        ? TExact extends false ? true : false
        : true
    : never;

type InternalAttrsName<TAttrs> =
  true extends InternalAttrsHasOpenBranch<TAttrs>
    ? string
    : InternalAttrsDeclaredKeys<TAttrs>;

type InternalAttrRuleAt<TAttrs, TName extends string> =
  TAttrs extends DocumentAttrsEvidence<infer TShape, infer TExact>
    ? TName extends keyof TShape
      ? TShape[TName]
      : TExact extends false
        ? DocumentAttrValueEvidence<LiveMapDocumentAttributeValue, true, false>
        : DocumentAttrValueEvidence<never, true, false>
    : TAttrs extends "broad"
      ? DocumentAttrValueEvidence<LiveMapDocumentAttributeValue, true, false>
      : never;

type InternalAttrReadBranch<TRule> =
  TRule extends DocumentAttrValueEvidence<infer TValue, infer TOptional, boolean>
    ? TValue | (TOptional extends true ? undefined : never)
    : undefined;

type InternalAttrRead<TAttrs, TName extends string> =
  TAttrs extends unknown ? InternalAttrReadBranch<InternalAttrRuleAt<TAttrs, TName>> : never;

type InternalAttrWriteValue<TAttrs, TName extends string> =
  TAttrs extends unknown
    ? InternalAttrRuleAt<TAttrs, TName> extends DocumentAttrValueEvidence<infer TValue, boolean, boolean>
      ? TValue
      : never
    : never;

type InternalAttrsRequiredKeys<TShape> = {
  [TKey in keyof TShape]: TShape[TKey] extends DocumentAttrValueEvidence<unknown, false, boolean> ? TKey : never;
}[keyof TShape];

type InternalAttrsOptionalKeys<TShape> = Exclude<keyof TShape, InternalAttrsRequiredKeys<TShape>>;

type InternalAttrsCompleteShape<TShape> = Readonly<
  { [TKey in InternalAttrsRequiredKeys<TShape>]:
      TShape[TKey] extends DocumentAttrValueEvidence<infer TValue, boolean, boolean> ? TValue : never }
  & { [TKey in InternalAttrsOptionalKeys<TShape>]?:
      TShape[TKey] extends DocumentAttrValueEvidence<infer TValue, boolean, boolean> ? TValue : never }
>;

type InternalAttrsPatchShape<TShape> = Readonly<{
  [TKey in keyof TShape]?: TShape[TKey] extends DocumentAttrValueEvidence<infer TValue, boolean, boolean>
    ? TValue
    : never;
}>;

type InternalAttrsSetManyInput<TAttrs> =
  TAttrs extends "broad"
    ? LiveMapDocumentAttrs
    : TAttrs extends DocumentAttrsEvidence<infer TShape, infer TExact>
      ? TExact extends true
        ? InternalAttrsPatchShape<TShape>
        : InternalAttrsPatchShape<TShape> & Readonly<Record<string, LiveMapDocumentAttributeValue>>
      : LiveMapDocumentAttrs;

type InternalAttrsReplaceInput<TAttrs> =
  TAttrs extends "broad"
    ? LiveMapDocumentAttrs
    : TAttrs extends DocumentAttrsEvidence<infer TShape, infer TExact>
      ? TExact extends true
        ? InternalAttrsCompleteShape<TShape>
        : InternalAttrsCompleteShape<TShape> & Readonly<Record<string, LiveMapDocumentAttributeValue>>
      : LiveMapDocumentAttrs;

type InternalAttrsKeys<TAttrs> =
  true extends InternalAttrsHasOpenBranch<TAttrs>
    ? string
    : InternalAttrsDeclaredKeys<TAttrs>;

type InternalFlagNameBranch<TAttrs> =
  TAttrs extends "broad"
    ? string
    : TAttrs extends DocumentAttrsEvidence<infer TShape, infer TExact>
      ? {
          [TKey in keyof TShape & string]: TShape[TKey] extends DocumentAttrValueEvidence<infer TValue, boolean, boolean>
            ? TKey extends TValue ? TKey : never
            : never;
        }[keyof TShape & string] | (TExact extends false ? string : never)
      : string;

type InternalFlagName<TAttrs> = TAttrs extends unknown ? InternalFlagNameBranch<TAttrs> : never;

type InternalFlagNameAllowedBranch<TAttrs, TName extends string> =
  TAttrs extends "broad"
    ? TName
    : TAttrs extends DocumentAttrsEvidence<infer TShape, infer TExact>
      ? TName extends keyof TShape
        ? TShape[TName] extends DocumentAttrValueEvidence<infer TValue, boolean, boolean>
          ? TName extends TValue ? TName : never
          : never
        : TExact extends false ? TName : never
      : TName;

type InternalFlagNameAllowed<TAttrs, TName extends string> =
  TAttrs extends unknown ? InternalFlagNameAllowedBranch<TAttrs, TName> : never;

type InternalLocationAttrsApi<TDescriptor> =
  InternalDocumentLocationAttrsEvidence<TDescriptor> extends infer TAttrs
    ? Readonly<{
        get: <const TName extends InternalAttrsName<TAttrs>>(name: TName) => InternalAttrRead<TAttrs, TName>;
        has: <const TName extends InternalAttrsName<TAttrs>>(name: TName) => boolean;
        keys: () => readonly InternalAttrsKeys<TAttrs>[];
        must: Readonly<{
          get: <const TName extends InternalAttrsName<TAttrs>>(name: TName) => Exclude<InternalAttrRead<TAttrs, TName>, undefined>;
        }>;
        set: <const TName extends InternalAttrsName<TAttrs>>(
          name: TName,
          value: NoInfer<InternalAttrWriteValue<TAttrs, TName>>,
        ) => LiveMapGraphCommit<LiveMapGraphSetAttrOp>;
        drop: <const TName extends InternalAttrsName<TAttrs>>(name: TName) => LiveMapGraphCommit<LiveMapGraphRemoveAttrOp>;
        setMany: (values: InternalAttrsSetManyInput<TAttrs>) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
        dropMany: (names: readonly InternalAttrsName<TAttrs>[]) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
        clear: () => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
        replace: (values: InternalAttrsReplaceInput<TAttrs>) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
      }>
    : never;

type InternalLocationFlagsApi<TDescriptor> =
  InternalDocumentLocationAttrsEvidence<TDescriptor> extends infer TAttrs
    ? Readonly<{
        has: <const TName extends string>(name: TName & InternalFlagNameAllowed<TAttrs, TName>) => boolean;
        set: <const TNames extends string[]>(...names: TNames & {
          [TIndex in keyof TNames]: TNames[TIndex] extends string
            ? InternalFlagNameAllowed<TAttrs, TNames[TIndex]>
            : never;
        }) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
        clear: <const TNames extends string[]>(...names: TNames & {
          [TIndex in keyof TNames]: TNames[TIndex] extends string
            ? InternalFlagNameAllowed<TAttrs, TNames[TIndex]>
            : never;
        }) => LiveMapGraphCommit<LiveMapGraphReplaceAttrsOp>;
      }>
    : never;

/** One explicit initial library input for a public multi-library LiveMap. */
export type LiveMapDataLibraryInput<
  TSchema extends HsonSchema<unknown, HsonSchemaMode> = HsonSchema<unknown, HsonSchemaMode>,
> = Readonly<({
  /** Native Data or an authenticated top-level carrier. Strings remain literal Data. */
  json: HsonDataInput;
  hson?: never;
} | {
  /** HSON source, admitted as Data at runtime regardless of its static brand. */
  hson: string;
  json?: never;
}) & {
  schema: TSchema;
  document?: never;
  parts?: never;
  stylesheet?: never;
}>;

/** One explicit initial document library input for a public multi-library LiveMap. */
export type LiveMapDocumentLibraryInput<
  TSchema extends HsonSchema<unknown, HsonSchemaMode> = HsonSchema<unknown, HsonSchemaMode>,
> = Readonly<{
  /** Hson source text or a canonical node for this named document library. */
  document: string | HsonNode;
  schema: TSchema;
  json?: never;
  hson?: never;
  parts?: never;
  stylesheet?: string | import("../core/style.types.js").CssMap;
  events?: Readonly<Record<string, string>>;
}>;

/** Established data, document, or intrinsically governed Parts input. */
export type LiveMapLibraryInput = LiveMapDataLibraryInput | LiveMapDocumentLibraryInput | LiveMapPartsLibraryInput;

/** One governed Part definition. Admission permanently binds its name and complete value
 * to its authoritative owner. Authored Hson strings, including HsonAuthored, are accepted. */
export type LiveMapDocumentPart = Readonly<{ document: string; css?: import("../core/style.types.js").CssMap | undefined;
  stylesheet?: string; events?: Readonly<Record<string, string>>; schema?: never }>;

/** Append-only governed definitions. Proposals may construct new names atomically;
 * existing members, including nested CSS and document source, cannot be edited or removed. */
export type LiveMapPartCollection = Readonly<Record<string, LiveMapDocumentPart>>;

/** Explicit governed Parts admission; retains the ordinary data-object Library mode. */
export type LiveMapPartsLibraryInput = Readonly<{
  parts: LiveMapPartCollection;
  schema?: never;
  json?: never;
  hson?: never;
  document?: never;
  stylesheet?: never;
}>;

/** A collection of private Query definitions, keyed by their member names. */
export type LiveMapQueryCollectionInput = Readonly<{
  queries: Readonly<Record<string, import("../api/transform/transform.types.js").HsonQuerySource>>;
  schema?: never;
  json?: never;
  hson?: never;
  document?: never;
  parts?: never;
  stylesheet?: never;
  events?: never;
}>;

/** Runtime and construction input; omitted Schema selects the family top. */
export type LiveMapLibraryDefinition =
  | LiveMapPartsLibraryInput
  | OptionalLibrarySchema<LiveMapDataLibraryInput>
  | Readonly<Omit<LiveMapDocumentLibraryInput, "schema"> & { schema?: HsonSchema<unknown, HsonSchemaMode> }>;

type OptionalLibrarySchema<T> = T extends unknown
  ? Readonly<Omit<T, "schema"> & { schema?: HsonSchema<unknown, HsonSchemaMode> }> : never;

type LiveMapAdmissionDefinition = LiveMapLibraryDefinition | LiveMapQueryCollectionInput;
export type LiveMapDefinitions = Readonly<Record<string, LiveMapAdmissionDefinition>>;
/** Inference candidates are checked recursively at every public admission. */
export type LiveMapDefinitionCandidates = Readonly<Record<string,
  | Exclude<LiveMapAdmissionDefinition, { json: unknown }>
  | (Omit<Extract<LiveMapLibraryDefinition, { json: unknown }>, "json"> & { readonly json: unknown })>>;

/** Inferred required keys distinguish presence from optional-never annotations in either compiler mode. */
type LiveMapPartSchemaCheck<TInput> = [Extract<TInput, { readonly schema: unknown }>] extends [never] ? unknown : never;

type UnknownPartKeys<TInput> = TInput extends unknown ? Exclude<keyof TInput, keyof LiveMapDocumentPart> : never;

export type LiveMapPartInputCheck<TInput> = LiveMapPartSchemaCheck<TInput>
  & ([UnknownPartKeys<TInput>] extends [never] ? unknown : never)
  & (TInput extends { readonly css: infer TStyle }
    ? { readonly css: import("../core/style.types.js").CssMapInputCheck<TStyle> } : unknown);
export type LiveMapPartMembersCheck<TParts> = {
  readonly [TKey in keyof TParts]: LiveMapPartInputCheck<TParts[TKey]>;
};

export type LiveMapPartsDefinitionCheck<TInput> = TInput extends { readonly parts: infer TParts }
  ? LiveMapPartSchemaCheck<TInput> & Readonly<{ parts: LiveMapPartMembersCheck<TParts> }>
  : unknown;

export type LiveMapPartsDefinitionsCheck<TDefinitions> = {
  readonly [TName in keyof TDefinitions]: LiveMapPartsDefinitionCheck<TDefinitions[TName]>;
};

export type LiveMapDocumentStylesheetCheck<T> = T extends { readonly stylesheet: infer S }
  ? { readonly stylesheet: S & (S extends string ? unknown : import("../core/style.types.js").CssMapInputCheck<S>) } : unknown;

/** Reject required contradictory family fields even without exact optional properties. */
type RequiredDefinitionKeys<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? never : K }[keyof T];
/** Library-only representation check. Widened strings and any retain runtime literal semantics. */
type LibraryJsonRepresentationCheck<T> = T extends HsonCanonical | HsonAuthored ? never : T;
type LiveMapDefinitionValidity<T, Metadata extends string> = T extends unknown
  ? (Exclude<keyof T, "json" | "hson" | "document" | "parts" | "queries" | "schema" | "stylesheet" | "events" | Metadata> extends never ? unknown : never)
    & ("access" extends Metadata ? T extends { access: infer A } ? [A] extends ["private" | "shared"] ? unknown : never : unknown : unknown)
    & (T extends { json: infer V } ? { readonly json: import("../api/data/hson-data.js").HsonDataInputCheck<V> & LibraryJsonRepresentationCheck<V> } : unknown)
    & LiveMapPartsDefinitionCheck<T> & LiveMapDocumentStylesheetCheck<T> & (
    T extends { queries: unknown } ? Extract<RequiredDefinitionKeys<T>, "json" | "hson" | "document" | "parts" | "schema" | "stylesheet" | "events" | "access"> extends never ? unknown : never
    : T extends { parts: unknown } ? Extract<RequiredDefinitionKeys<T>, "json" | "hson" | "document" | "schema" | "stylesheet" | "events"> extends never ? unknown : never
    : T extends { json: unknown } ? Extract<RequiredDefinitionKeys<T>, "hson" | "document" | "parts" | "queries" | "stylesheet" | "events"> extends never ? unknown : never
    : T extends { hson: string } ? Extract<RequiredDefinitionKeys<T>, "json" | "document" | "parts" | "stylesheet" | "events"> extends never ? unknown : never
    : T extends { document: unknown } ? Extract<RequiredDefinitionKeys<T>, "json" | "hson" | "parts"> extends never ? unknown : never
    : never)
  : never;
type InvalidLiveMapDefinition<T, Metadata extends string> = T extends unknown
  ? T extends LiveMapDefinitionValidity<T, Metadata> ? never : T
  : never;
export type LiveMapDefinitionCheck<T, Metadata extends string = never> = 0 extends (1 & T) ? unknown
  : [InvalidLiveMapDefinition<NonNullable<T>, Metadata>] extends [never] ? unknown : never;
export type LiveMapDefinitionsCheck<T, Metadata extends string = never> = { readonly [K in keyof T]: LiveMapDefinitionCheck<T[K], Metadata> };

/** Only keys named by the type itself establish static topology. */
type AdmittedDefinition<T> = T extends LiveMapAdmissionDefinition ? T
  : T extends { json: infer V } ? Omit<T, "json"> & { readonly json: V & HsonDataInput } : never;
export type LiveMapAdmittedDefinitions<TLibraries extends LiveMapDefinitionCandidates> = {
  readonly [K in keyof TLibraries]: AdmittedDefinition<TLibraries[K]>;
};
type LiveMapTopologyDefinitions<TDefinitions extends LiveMapDefinitions> = {
  readonly [K in keyof TDefinitions as [Exclude<NonNullable<TDefinitions[K]>, LiveMapQueryCollectionInput>] extends [never] ? never : K]:
    Exclude<TDefinitions[K], LiveMapQueryCollectionInput>;
};
export type LiveMapKnownDefinitions<TLibraries extends LiveMapDefinitionCandidates> =
  LibraryLiteralDefinitions<LiveMapTopologyDefinitions<LiveMapAdmittedDefinitions<TLibraries>>>;

/** The shared construction and runtime-admission definition grammar. */
export type LiveMapInput = LiveMapDefinitions;


/** One publicly named operation in the map-wide ordered commit stream. */
export type LiveMapLibraryOperation<
  TLibrary extends string = string,
  TOperation extends LiveMapAnyOp = LiveMapAnyOp,
> = Readonly<{
  library: TLibrary;
  operation: TOperation;
}>;

/** Portable local document stylesheet transition. One operation changes one bounded CSS unit. */
export type LiveMapCssUnitOp = Readonly<
  | { domain: "css"; kind: "rule"; ruleKey: string; scopes: readonly string[]; rule?: import("./document-css.types.js").DocumentCssRuleRecord }
  | { domain: "css"; kind: "property"; name: string; definition?: import("./at-property.types.js").PropertyRegistration }
  | { domain: "css"; kind: "keyframes"; name: string; definition?: import("./document-css.types.js").DocumentCssKeyframesRecord }
  | { domain: "css"; kind: "clear-all" }
>;
export type LiveMapCssOp = LiveMapCssUnitOp
  | Readonly<{ domain: "css"; kind: "batch"; operations: readonly LiveMapCssUnitOp[] }>
  | Readonly<{ domain: "css"; kind: "append"; stylesheet: import("./document-css.types.js").DocumentCssRecord }>
  | Readonly<{ domain: "css"; kind: "replace"; stylesheet: import("./document-css.types.js").DocumentCssRecord }>;

/** Portable, ordered topology admission in the map's semantic stream. */
export type LiveMapLibraryAddOperation = Readonly<{
  /** First admitted name identifies this batch in legacy name-only observers. */
  library: string;
  operation: Readonly<{
    kind: "library-add";
    /** Exact append of canonical Descriptors for the admitted Documents. @internal */
    interactionAdds?: Readonly<{ format: "hson-exact-value"; payload: string }>;
    libraries: readonly Readonly<{
      name: string;
      mode: LiveMapRootMode;
      /** Portable internal data-Library validation contract. @internal */
      validation?: "hson-part-collection-v1";
      schema: import("../api/transform/transform.types.js").HsonSchemaData;
      root: Readonly<{ format: "hson-exact-value"; payload: string }>;
      /** Scoped additions require complete scopes and CSS. Absence retains the historic flat contract. @internal */
      documentContract?: "scoped";
      /** Complete private topology evidence; public transport remains guarded. @internal */
      scopes?: import("../api/livemap/livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
      quads?: PortableDocumentQuads;
      css?: import("./document-css.types.js").DocumentCssRecord;
    }>[];
  }>;
}>;

/** Schema-use replay envelope; replacing an admitted governing binding rejects. */
export type LiveMapLibrarySchemaUseOperation<TLibrary extends string = string> = Readonly<{
  library: TLibrary;
  operation: Readonly<{
    kind: "library-schema-use";
    previousSchemaDigest: string;
    schema: import("../api/transform/transform.types.js").HsonSchemaData;
  }>;
}>;

/**
 * A truthful local multi-library commit. `operations` is one ordered stream;
 * it may contain one or several library names and always advances one map-wide
 * revision.
 */
export type LiveMapCommit<
  TLibrary extends string = string,
  TOperation extends LiveMapAnyOp = LiveMapAnyOp,
> = Readonly<{
  kind: "map";
  changed: boolean;
  prevRev: number;
  rev: number;
  operations: readonly ([LiveMapAnyOp] extends [TOperation]
    ? LiveMapLibraryOperation<TLibrary, TOperation> | LiveMapLibraryAddOperation | LiveMapLibrarySchemaUseOperation<TLibrary> | Readonly<{ library: TLibrary; operation: LiveMapCssOp }>
    : LiveMapLibraryOperation<TLibrary, TOperation>)[];
}>;

/** One selected data handle relative to its Library, never to a library name path segment. */
export type LiveMapLibraryPathHandle<
  TValue = DataValueRead | undefined,
  TLibrary extends string = string,
  TRead = TValue,
  TProposal = TValue,
> = LiveMapLibraryPathHandleBase<TValue, TLibrary, TRead, TProposal> & LiveMapPathCapabilities<
  TValue,
  LiveMapCommit<TLibrary, LiveMapDataOp>,
  LiveMapLibraryPathHandleBase<TValue, TLibrary, TRead, TProposal>,
  TProposal
>;

/** A library-local data change carried by the ordinary map commit stream. */
export type LiveMapLibraryFeedEvent<TLibrary extends string = string> = Readonly<{
  op: LiveMapDataOp;
  ops: readonly LiveMapDataOp[];
  path: LivePath;
  value: DataValueRead | undefined;
  commit: LiveMapCommit<TLibrary, LiveMapDataOp>;
}>;

type LiveMapLibraryPathHandleBase<
  TValue,
  TLibrary extends string,
  TRead = TValue,
  TProposal = TValue,
> = Readonly<{
  readonly rev: number;
  path: () => LivePath;
  snap: () => TRead;
  /** Read this path as exact canonical data. */
  hson: () => EndpointRepresentation<TRead, HsonData>;
  readonly must: RequiredReads<TRead, HsonData>;
  at: DataLocationAt<"local", TValue, TRead, TLibrary, void, undefined, TProposal>;
  set: LiveMapProposalCommand<LiveMapSetValue<TProposal>, LiveMapCommit<TLibrary, LiveMapDataOp>>;
  replace: LiveMapProposalCommand<LiveMapWriteValue<TProposal>, LiveMapCommit<TLibrary, LiveMapDataOp>>;
  delete: () => LiveMapCommit<TLibrary, LiveMapDataOp>;
  update: LiveMapProposalUpdate<TRead, LiveMapSetValue<TProposal>, LiveMapCommit<TLibrary, LiveMapDataOp>>;
  feed: (listener: (event: LiveMapLibraryFeedEvent<TLibrary>) => void) => LiveMapDisposer;
  watch: (listener: (next: TRead) => void) => LiveMapDisposer;
  /** Observe the current runtime endpoint category. This is not permanent proof. */
  kind: () => LiveMapPathKind;
  /** Refine a currently present endpoint. Every acquired capability revalidates before use. */
  present: () => LiveMapLibraryPathHandle<Exclude<TValue, undefined>, TLibrary, LibraryRefinedValue<TRead, Exclude<TValue, undefined>>, Exclude<TProposal, undefined>> | undefined;
  asObject: () => LiveMapLibraryObjectPathHandle<LiveMapObjectBranch<TValue>, TLibrary, LibraryRefinedValue<TRead, LiveMapObjectBranch<TValue>>, LiveMapObjectProposal<TProposal>> | undefined;
  asArray: () => LiveMapLibraryArrayPathHandle<LiveMapArrayBranch<TValue>, TLibrary, LibraryRefinedValue<TRead, LiveMapArrayBranch<TValue>>, LiveMapArrayProposal<TProposal>> | undefined;
  asScalar: () => LiveMapLibraryScalarPathHandle<LiveMapScalarBranch<TValue>, TLibrary, LibraryRefinedValue<TRead, LiveMapScalarBranch<TValue>>, LiveMapScalarBranch<TProposal>> | undefined;
}>;

export type LiveMapLibraryObjectPathHandle<TValue, TLibrary extends string, TRead = TValue, TProposal = TValue> =
  LiveMapLibraryPathHandleBase<TValue, TLibrary, TRead, TProposal>
  & LiveMapPathObjectCapabilities<TValue, LiveMapCommit<TLibrary, LiveMapDataOp>, TProposal>;

export type LiveMapLibraryArrayPathHandle<TValue, TLibrary extends string, TRead = TValue, TProposal = TValue> =
  LiveMapLibraryPathHandleBase<TValue, TLibrary, TRead, TProposal>
  & LiveMapPathArrayCapabilities<TValue, LiveMapCommit<TLibrary, LiveMapDataOp>, TProposal>;

export type LiveMapLibraryScalarPathHandle<TValue, TLibrary extends string, TRead = TValue, TProposal = TValue> =
  LiveMapLibraryPathHandleBase<TValue, TLibrary, TRead, TProposal>;

/** Read authority for one selected data Library. */
export type LiveMapDataLibrary<
  TValue = DataValueRead | undefined,
  TLibrary extends string = string,
  TSchema extends HsonSchema = HsonSchema,
> = Readonly<{
  readonly mode: DataLiveMapMode;
  readonly rev: number;
  root: () => HsonNode;
  snap: {
    (): TValue;
    <const TPath extends LivePath>(
      path: TPath & ([LiveMapPathValue<TValue, TPath>] extends [never] ? never : unknown),
    ): LiveMapPathValue<TValue, TPath>;
  };
  hson: () => EndpointRepresentation<TValue, HsonData>;
  readonly must: RequiredReads<TValue, HsonData>;
  at: DataLocationAt<"local", TValue, TValue, TLibrary, void, undefined, DataLibraryProposal<TSchema, TValue>>;
  schema: Readonly<{
    get: () => LiveMapCurrentDataSchema<TSchema>;
    use: LiveMapSchemaUse<LiveMapDataSchemaUse<TSchema>, TLibrary>;
  }>;
}>;

type LiveMapCurrentDataSchema<TSchema extends HsonSchema> =
  DataValueInput extends DataSchemaProposal<TSchema, DataSchemaValue<TSchema>> ? HsonSchema<unknown, "data"> : TSchema;
type LiveMapDataSchemaUse<TSchema extends HsonSchema> =
  DataValueInput extends DataSchemaProposal<TSchema, DataSchemaValue<TSchema>> ? HsonSchema<unknown, "data"> : TSchema;
type LiveMapSchemaUse<TSchema extends HsonSchema, TLibrary extends string> = {
  /** Canonically equal Schema is a no-op; replacing the admitted binding throws. */
  bivarianceHack(schema: TSchema): LiveMapCommit<TLibrary>;
}["bivarianceHack"];

type LiveMapLibraryDocumentAttrsApi<TLibrary extends string> = LiveMapDocumentAttrsReadApi & Readonly<{
  set: (target: LiveMapDocumentRequestTarget, name: string, value: LiveMapDocumentAttributeValue) =>
    LiveMapCommit<TLibrary>;
  drop: (target: LiveMapDocumentRequestTarget, name: string) =>
    LiveMapCommit<TLibrary>;
  setMany: (target: LiveMapDocumentRequestTarget, values: LiveMapDocumentAttrs) =>
    LiveMapCommit<TLibrary>;
  dropMany: (target: LiveMapDocumentRequestTarget, names: readonly string[]) =>
    LiveMapCommit<TLibrary>;
  clear: (target: LiveMapDocumentRequestTarget) =>
    LiveMapCommit<TLibrary>;
  replace: (target: LiveMapDocumentRequestTarget, values: LiveMapDocumentAttrs) =>
    LiveMapCommit<TLibrary>;
}>;

type LiveMapLibraryDocumentFlagsApi<TLibrary extends string> = LiveMapDocumentFlagsReadApi & Readonly<{
  set: (target: LiveMapDocumentRequestTarget, ...names: string[]) =>
    LiveMapCommit<TLibrary>;
  clear: (target: LiveMapDocumentRequestTarget, ...names: string[]) =>
    LiveMapCommit<TLibrary>;
}>;

type LiveMapLibraryDocumentLocationInternal<
  TLibrary extends string,
  TValue = InternalDocumentLegacyEndpoint,
  TDescriptor = unknown,
  TListen extends boolean = true,
> = Readonly<LiveMapLibraryDocumentLocationBase<TLibrary, TValue, TDescriptor, TListen>
  & ([TDescriptor] extends [Readonly<{ kind: "element" }>]
    ? LiveMapLibraryDocumentElementCapabilities<TLibrary, TDescriptor, TListen>
    : [TDescriptor] extends [InternalDocumentRootDescriptor<unknown>]
      ? LiveMapLibraryDocumentContentCapabilities<TLibrary, TDescriptor>
      : Readonly<Record<never, never>>) >;

type DocumentRefinedRead<TValue, TDescriptor, TShape> = TValue | ([TDescriptor] extends [TShape] ? never : undefined);
type DocumentRootRefinedRead<TValue, TDescriptor> =
  TDescriptor extends InternalDocumentRootDescriptor<{ kind: "document"; content: { kind: "sequence"; items: infer TItems extends readonly unknown[] } }>
    ? number extends TItems["length"] ? TValue | undefined : TItems extends readonly [unknown] ? TValue | undefined : TValue
    : TValue | undefined;
type DocumentChildRead<TValue, TChild> = TChild | (undefined extends TValue ? undefined : never);

interface LiveMapLibraryDocumentLocationBase<
  TLibrary extends string,
  TValue,
  TDescriptor,
  TListen extends boolean = true,
> {
  readonly rev: number;
  path: () => readonly number[];
  snap: () => EndpointRepresentation<TValue, string>;
  hson: () => EndpointRepresentation<TValue, HsonDocument>;
  readonly must: RequiredReads<string, HsonDocument>;
  watch: (listener: (next: EndpointRepresentation<TValue, string>) => void) => LiveMapDisposer;
  at<const TPath extends readonly number[]>(
    path: TPath & ([InternalDocumentDescriptorEndpoint<
      InternalDocumentResolveDescriptorPath<TDescriptor, TPath>
    >] extends [never]
      ? never
      : unknown),
  ): LiveMapLibraryDocumentLocationInternal<
    TLibrary,
    DocumentChildRead<TValue, InternalDocumentDescriptorEndpoint<
      InternalDocumentResolveDescriptorPath<TDescriptor, TPath>
    >>,
    InternalDocumentResolveDescriptorPath<TDescriptor, TPath>,
    TListen
  >;
  id: (value: string) => LiveMapLibraryDocumentLocationInternal<TLibrary> | undefined;
  kind: () => "missing" | "root" | "element" | "text";
  present: () => LiveMapLibraryDocumentLocationInternal<TLibrary, TValue, TDescriptor, TListen> | undefined;
  asElement: () => LiveMapLibraryDocumentElementLocation<TLibrary, DocumentRefinedRead<TValue, TDescriptor, { kind: "element" }>, TDescriptor> | undefined;
  asRoot: () => LiveMapLibraryDocumentRootLocation<TLibrary, DocumentRootRefinedRead<TValue, TDescriptor>, TDescriptor> | undefined;
  asText: () => LiveMapLibraryDocumentTextLocation<TLibrary, DocumentRefinedRead<TValue, TDescriptor, { kind: "text" }>, TDescriptor> | undefined;
  replace: (
    value: InternalDocumentWritableItem<TDescriptor>,
  ) => LiveMapCommit<TLibrary>;
  delete: () => LiveMapCommit<TLibrary>;
}

type LiveMapLibraryDocumentElementCapabilities<
  TLibrary extends string,
  TDescriptor,
  TListen extends boolean = true,
> = LiveMapLibraryDocumentContentCapabilities<TLibrary, TDescriptor>
  & (TListen extends true ? Readonly<{ listen: DocumentElementListener<string> }> : {}) & Readonly<{
  attrs: InternalDocumentLocationAttrsEvidence<TDescriptor> extends infer TAttrs
    ? Readonly<{
        get: <const TName extends InternalAttrsName<TAttrs>>(name: TName) => InternalAttrRead<TAttrs, TName>;
        has: <const TName extends InternalAttrsName<TAttrs>>(name: TName) => boolean;
        keys: () => readonly InternalAttrsKeys<TAttrs>[];
        must: Readonly<{
          get: <const TName extends InternalAttrsName<TAttrs>>(name: TName) => Exclude<InternalAttrRead<TAttrs, TName>, undefined>;
        }>;
        set: <const TName extends InternalAttrsName<TAttrs>>(
          name: TName,
          value: NoInfer<InternalAttrWriteValue<TAttrs, TName>>,
        ) => LiveMapCommit<TLibrary>;
        drop: <const TName extends InternalAttrsName<TAttrs>>(name: TName) =>
          LiveMapCommit<TLibrary>;
        setMany: (values: InternalAttrsSetManyInput<TAttrs>) =>
          LiveMapCommit<TLibrary>;
        dropMany: (names: readonly InternalAttrsName<TAttrs>[]) =>
          LiveMapCommit<TLibrary>;
        clear: () => LiveMapCommit<TLibrary>;
        replace: (values: InternalAttrsReplaceInput<TAttrs>) =>
          LiveMapCommit<TLibrary>;
      }>
    : never;
  flags: InternalDocumentLocationAttrsEvidence<TDescriptor> extends infer TAttrs
    ? Readonly<{
        has: <const TName extends string>(name: TName & InternalFlagNameAllowed<TAttrs, TName>) => boolean;
        set: <const TNames extends string[]>(...names: TNames & {
          [TIndex in keyof TNames]: TNames[TIndex] extends string
            ? InternalFlagNameAllowed<TAttrs, TNames[TIndex]>
            : never;
        }) => LiveMapCommit<TLibrary>;
        clear: <const TNames extends string[]>(...names: TNames & {
          [TIndex in keyof TNames]: TNames[TIndex] extends string
            ? InternalFlagNameAllowed<TAttrs, TNames[TIndex]>
            : never;
        }) => LiveMapCommit<TLibrary>;
      }>
    : never;
}>;

type LiveMapLibraryDocumentContentCapabilities<
  TLibrary extends string,
  TDescriptor,
> = Readonly<{
  insert: (index: number, value: InternalDocumentInsertItem<TDescriptor>) =>
    LiveMapCommit<TLibrary>;
  move: (from: number, to: number) => LiveMapCommit<TLibrary>;
}>;

type LiveMapLibraryDocumentElementLocation<
  TLibrary extends string,
  TValue,
  TDescriptor,
> = Readonly<LiveMapLibraryDocumentLocationBase<TLibrary, TValue, TDescriptor>
  & LiveMapLibraryDocumentElementCapabilities<TLibrary, TDescriptor>>;

type LiveMapLibraryDocumentTextLocation<
  TLibrary extends string,
  TValue,
  TDescriptor,
> = Readonly<LiveMapLibraryDocumentLocationBase<TLibrary, TValue, TDescriptor, false>>;

type LiveMapLibraryDocumentRootLocation<
  TLibrary extends string,
  TValue,
  TDescriptor,
> = Readonly<LiveMapLibraryDocumentLocationBase<TLibrary, TValue, TDescriptor>
  & LiveMapLibraryDocumentContentCapabilities<TLibrary, TDescriptor>>;

/**
 * A public, nameable logical endpoint selected from one document Library.
 * This alias is the declaration-safe representation returned by `.at()`.
 */
export type LiveMapDocumentLocation<
  TEvidence = HsonNode,
  TLibrary extends string = string,
  TPath extends readonly number[] = readonly number[],
> = LiveMapLibraryDocumentLocationInternal<
  TLibrary,
  InternalDocumentLogicalPathEndpoint<TEvidence, TPath>,
  InternalDocumentLogicalPathDescriptor<TEvidence, TPath>
>;

/**
 * An existing QUAD subject lifetime. Each operation resolves its current location.
 * `.at()` children are fixed coordinates relative to that subject, not independent identities.
 * Retired/disposed snapshots return undefined; other reads and edits reject.
 */
export type LiveMapDocumentQuadLocation<TLibrary extends string = string> = Readonly<
  Pick<LiveMapLibraryDocumentElementLocation<TLibrary, HsonNode | Primitive | undefined, unknown>,
    "rev" | "path" | "snap" | "hson" | "must" | "attrs" | "flags" | "replace" | "delete" | "insert" | "move" | "listen">
  & {
    readonly active: boolean;
    /** Enter a selected Part namespace; element bindings have no child namespace.
     * Each successful lookup owns an independent lifetime/disposal family. */
    q: (name: string) => LiveMapDocumentQuadLocation<TLibrary> | undefined;
    /** Fixed relative coordinates retaining this anchor's navigation context and disposal. */
    at: (path: readonly number[]) => LiveMapDocumentQuadLocation<TLibrary>;
    dispose: () => void;
  }
>;

/** One selected named document authority. Its writes retain the map-global commit envelope. */
export type LiveMapDocumentLibrary<
  TEvidence = unknown,
  TLibrary extends string = string,
  TSchema extends HsonSchema = HsonSchema,
> = Readonly<{
  readonly mode: LiveMapDocumentMode;
  readonly rev: number;
  readonly css: import("./document-css.types.js").DocumentCssHandle;
  readonly listen: DocumentLibraryListener<string>;
  snap: () => string;
  hson: () => HsonDocument;
  readonly must: RequiredReads<string, HsonDocument>;
  watch: (listener: (value: string) => void) => LiveMapDisposer;
  root: () => HsonNode;
  /** Observe an authored binding with local precedence and unique unnamed-occurrence traversal.
   * Missing, retired or ambiguous names return undefined without issuing identity. */
  q: (name: string) => LiveMapDocumentQuadLocation<TLibrary> | undefined;
  at<const TPath extends readonly number[]>(
    path: TPath & ([InternalDocumentLogicalPathEndpoint<TEvidence, TPath>] extends [never]
      ? never
      : unknown),
  ): LiveMapDocumentLocation<TEvidence, TLibrary, TPath>;
  proxy: <const TPath extends readonly number[] = []>(
    path?: TPath & ([InternalDocumentLogicalPathEndpoint<TEvidence, TPath>] extends [never]
      ? never
      : unknown),
  ) => Readonly<{
    readonly $_: LiveMapLibraryDocumentLocationInternal<
      TLibrary,
      InternalDocumentDescriptorEndpoint<InternalDocumentLogicalPathDescriptor<TEvidence, TPath>>,
      InternalDocumentLogicalPathDescriptor<TEvidence, TPath>
    >;
  }>;
  render: import("../internal/browser-html-producer.js").BrowserHtmlProducer;
  document: Readonly<{
    root: () => HsonNode;
    content: (() => readonly NodeContent[number][]) & Readonly<{
      replace: (target: LiveMapDocumentRequestTarget, index: number, replacement: LiveMapDocumentContent) =>
        LiveMapCommit<TLibrary>;
      insert: (target: LiveMapDocumentRequestTarget, index: number, content: LiveMapDocumentContent) =>
        LiveMapCommit<TLibrary>;
      remove: (target: LiveMapDocumentRequestTarget, index: number) =>
        LiveMapCommit<TLibrary>;
      move: (target: LiveMapDocumentRequestTarget, from: number, to: number) =>
        LiveMapCommit<TLibrary>;
    }>;
    byQuid: (quid: string) => HsonNode | undefined;
    attrs: LiveMapLibraryDocumentAttrsApi<TLibrary>;
    flags: LiveMapLibraryDocumentFlagsApi<TLibrary>;
  }>;
  /** Global-revision selected-document observations used by one Mirror binding. */
  commits: LiveMapCommitObserverApi;
  schema: Readonly<{
    get: () => LiveMapCurrentDocumentSchema<TSchema>;
    use: LiveMapSchemaUse<LiveMapDocumentSchemaUse<TSchema>, TLibrary>;
  }>;
}>;

type LiveMapCurrentDocumentSchema<TSchema extends HsonSchema> =
  HsonNode extends DocumentSchemaGraph<TSchema> ? HsonSchema<unknown, "document"> : TSchema;
type LiveMapDocumentSchemaUse<TSchema extends HsonSchema> =
  HsonNode extends DocumentSchemaGraph<TSchema> ? HsonSchema<unknown, "document"> : TSchema;

/** Document binding capabilities independent of Schema-specific location writes.
 * A specialized Library need not accept the default Library's replacement inputs. */
export type LiveMapDocumentBindingSource = Pick<LiveMapDocumentLibrary,
  "mode" | "rev" | "root" | "document" | "commits" | "css">;

type LiveMapLibraryFacadeForInput<TInput, TLibrary extends string> =
  LibraryDefinitionEvidence<TInput> extends infer E
    ? E extends { family: infer F; value: infer V; schema: infer S extends HsonSchema }
      ? F extends "parts"
        ? PartsLibrary<TInput, Omit<LiveMapDataLibrary<V, TLibrary, S>, "schema"> & Readonly<{
            schema: Readonly<{ get: () => HsonSchema<unknown, "data"> }>;
          }>, LiveMapLibraryPathHandle<LiveMapDocumentPart | undefined, TLibrary>, "local", TLibrary>
        : F extends "data" ? LiveMapDataLibrary<V, TLibrary, S>
          : LiveMapDocumentLibrary<V, TLibrary, S>
      : never
    : never;

/** Document-root capabilities dispatched and guarded by the selected runtime mode. */
type LiveMapDynamicDocumentCapabilities = Pick<LiveMapDocumentLibrary, "css">;

type LiveMapDynamicSchemaFacade<TLibrary> = TLibrary extends unknown
  ? Omit<TLibrary, "schema"> & Readonly<{
    schema: Readonly<{
      get: () => TLibrary extends Readonly<{ mode: DataLiveMapMode }>
        ? HsonSchema<unknown, "data">
        : TLibrary extends Readonly<{ mode: LiveMapDocumentMode }>
          ? HsonSchema<unknown, "document">
          : HsonSchema;
      /** Confirms only a canonically equal admitted binding. */
      use: (schema: HsonSchema) => LiveMapCommit;
    }>;
  }>
  : never;

/** Schema-neutral selection for names whose mode is not statically established. */
export type LiveMapDynamicLibrary =
  LiveMapDynamicSchemaFacade<LiveMapDataLibrary | LiveMapDocumentLibrary> & LiveMapDynamicDocumentCapabilities;

/** The single global observer surface for a local multi-library LiveMap. */
export type LiveMapRegistryCommitObserverApi<TLibrary extends string = string> = Readonly<{
  observe: (listener: (commit: LiveMapCommit<TLibrary>) => void) => LiveMapDisposer;
}>;

declare const liveMapLibrariesType: unique symbol;

type LiveMapReceiverDefinitions<TMap> = TMap extends Readonly<{
  [liveMapLibrariesType]: infer TLibraries extends LiveMapDefinitions;
}> ? TLibraries : never;

/** Static Library contracts come exclusively from construction and admission. */
export type LiveMapEffectiveDefinitions<TMap> = LiveMapReceiverDefinitions<TMap>;

/** Static topology already established on a LiveMap binding. */
export type LiveMapKnownNames<TMap extends object> = Extract<
  LibraryCertainNames<LiveMapKnownDefinitions<LiveMapReceiverDefinitions<TMap>>>, string
>;

type LiveMapEffectiveKnownNames<TMap> = Extract<
  LibraryCertainNames<LiveMapKnownDefinitions<LiveMapEffectiveDefinitions<TMap>>>, string
>;

/** Write-only data location used while one map-wide transition is being described. */
export type LiveMapStagedDataPath<TValue, TResult> = Readonly<{
  at: <const TPath extends LivePath>(
    path: TPath & ([LiveMapPathValue<TValue, TPath>] extends [never] ? never : unknown),
  ) => LiveMapStagedDataPath<LiveMapPathProposal<TValue, TPath>, TResult>;
  set: LiveMapProposalCommand<LiveMapSetValue<TValue>, TResult>;
  replace: LiveMapProposalCommand<LiveMapWriteValue<TValue>, TResult>;
  delete: () => TResult;
  /** Enqueue a required array assertion at this point in candidate order, not a conditional read. Failure rejects the stage. */
  asArray: () => LiveMapStagedDataPath<LiveMapArrayProposal<TValue>, TResult>;
  /** Enqueue a required object assertion at this point in candidate order, not a conditional read. Failure rejects the stage. */
  asObject: () => LiveMapStagedDataPath<LiveMapObjectProposal<TValue>, TResult>;
}> & LibraryShapeCapabilities<TValue, LibraryArrayCommands<TValue, TResult>, LibraryObjectCommands<TValue, TResult>>;

export type LiveMapStagedDataLibrary<TValue, TResult> = Readonly<{
  readonly mode: DataLiveMapMode;
  at: <const TPath extends LivePath>(
    path: TPath & ([LiveMapPathValue<TValue, TPath>] extends [never] ? never : unknown),
  ) => LiveMapStagedDataPath<LiveMapPathProposal<TValue, TPath>, TResult>;
}>;

type LiveMapStagedDocumentLocation<TDescriptor, TResult> = Readonly<{
  asElement: () => LiveMapStagedDocumentLocation<TDescriptor, TResult> & LiveMapStagedDocumentContent<TDescriptor, TResult> & LiveMapStagedDocumentAttrs<TDescriptor, TResult>;
  asRoot: () => LiveMapStagedDocumentLocation<TDescriptor, TResult> & LiveMapStagedDocumentContent<TDescriptor, TResult>;
  asText: () => LiveMapStagedDocumentLocation<TDescriptor, TResult>;
  at: <const TPath extends readonly number[]>(
    path: TPath & ([InternalDocumentDescriptorEndpoint<InternalDocumentResolveDescriptorPath<TDescriptor, TPath>>] extends [never]
      ? never : unknown),
  ) => LiveMapStagedDocumentLocation<InternalDocumentResolveDescriptorPath<TDescriptor, TPath>, TResult>;
}> & ([TDescriptor] extends [InternalDocumentRootDescriptor<unknown>]
  ? Readonly<Record<never, never>>
  : Readonly<{
      replace: (value: InternalDocumentWritableItem<TDescriptor>) => TResult;
      delete: () => TResult;
    }>) & ([TDescriptor] extends [Readonly<{ kind: "element" }>]
  ? LiveMapStagedDocumentContent<TDescriptor, TResult> & LiveMapStagedDocumentAttrs<TDescriptor, TResult>
  : [TDescriptor] extends [InternalDocumentRootDescriptor<unknown>] ? LiveMapStagedDocumentContent<TDescriptor, TResult>
    : Readonly<Record<never, never>>);

type LiveMapStagedDocumentContent<TDescriptor, TResult> = Readonly<{
  insert: (index: number, value: InternalDocumentInsertItem<TDescriptor>) => TResult;
  move: (from: number, to: number) => TResult;
}>;

type LiveMapStagedDocumentAttrs<TDescriptor, TResult> =
  InternalDocumentLocationAttrsEvidence<TDescriptor> extends infer TAttrs
    ? Readonly<{ attrs: Readonly<{
        set: <const TName extends InternalAttrsName<TAttrs>>(
          name: TName,
          value: NoInfer<InternalAttrWriteValue<TAttrs, TName>>,
        ) => TResult;
        drop: <const TName extends InternalAttrsName<TAttrs>>(name: TName) => TResult;
        replace: (values: InternalAttrsReplaceInput<TAttrs>) => TResult;
        setMany: (values: InternalAttrsSetManyInput<TAttrs>) => TResult;
        dropMany: (names: readonly InternalAttrsName<TAttrs>[]) => TResult;
        clear: () => TResult;
      }>; flags: Readonly<{
        set: <const TNames extends string[]>(...names: TNames & {
          [TIndex in keyof TNames]: TNames[TIndex] extends string ? InternalFlagNameAllowed<TAttrs, TNames[TIndex]> : never;
        }) => TResult;
        clear: <const TNames extends string[]>(...names: TNames & {
          [TIndex in keyof TNames]: TNames[TIndex] extends string ? InternalFlagNameAllowed<TAttrs, TNames[TIndex]> : never;
        }) => TResult;
      }> }>
    : never;

type AuthorityDocumentRead<TDescriptor> = unknown extends TDescriptor ? InternalDocumentLegacyEndpoint : InternalDocumentDescriptorEndpoint<TDescriptor>;
type AuthorityDocumentListenerResult<TResult> = [TResult] extends [never] ? never : Promise<string>;
type AuthorityDocumentListener<TListen> = [TListen] extends [never] ? {}
  : Readonly<{ listen: TListen extends DocumentCallbackListener ? TListen : DocumentListener<TListen> }>;

/** Schema-preserving selected document observations and authority-safe commands. */
export type AuthorityDocumentLocation<TDescriptor = unknown, TResult = Promise<void>, TFlagCommands extends "set" | "clear" = "set" | "clear",
  TRead = AuthorityDocumentRead<TDescriptor>, TListen = AuthorityDocumentListenerResult<TResult>> = Readonly<{
  readonly rev: number;
  path: () => readonly number[];
  snap: () => EndpointRepresentation<TRead, string>;
  hson: () => EndpointRepresentation<TRead, HsonDocument>;
  readonly must: RequiredReads<string, HsonDocument>;
  watch: (listener: (value: EndpointRepresentation<TRead, string>) => void) => LiveMapDisposer;
  kind: () => "missing" | "root" | "element" | "text";
  at: <const TPath extends readonly number[]>(path: TPath &
    ([InternalDocumentDescriptorEndpoint<InternalDocumentResolveDescriptorPath<TDescriptor, TPath>>] extends [never] ? never : unknown)) =>
      AuthorityDocumentLocation<InternalDocumentResolveDescriptorPath<TDescriptor, TPath>, TResult, TFlagCommands,
        DocumentChildRead<TRead, InternalDocumentDescriptorEndpoint<InternalDocumentResolveDescriptorPath<TDescriptor, TPath>>>, TListen>;
  id: (value: string) => AuthorityDocumentLocation<unknown, TResult, TFlagCommands, InternalDocumentLegacyEndpoint, TListen> | undefined;
  present: () => AuthorityDocumentLocation<TDescriptor, TResult, TFlagCommands, TRead, TListen> | undefined;
  asElement: () => AuthorityDocumentLocation<TDescriptor, TResult, TFlagCommands, DocumentRefinedRead<TRead, TDescriptor, { kind: "element" }>, TListen> & AuthorityDocumentElement<TDescriptor, TResult, TFlagCommands, TListen> | undefined;
  asRoot: () => AuthorityDocumentLocation<TDescriptor, TResult, TFlagCommands, DocumentRootRefinedRead<TRead, TDescriptor>, TListen> & AuthorityDocumentContent<TDescriptor, TResult> | undefined;
  asText: () => AuthorityDocumentLocation<TDescriptor, TResult, TFlagCommands, DocumentRefinedRead<TRead, TDescriptor, { kind: "text" }>, never> | undefined;
}> & ([TResult] extends [never] ? {} : Readonly<{ replace: (value: InternalDocumentWritableItem<TDescriptor>) => TResult; delete: () => TResult }>)
  & ([TDescriptor] extends [{ kind: "element" }] ? AuthorityDocumentElement<TDescriptor, TResult, TFlagCommands, TListen>
      : [TDescriptor] extends [InternalDocumentRootDescriptor<unknown>] ? AuthorityDocumentContent<TDescriptor, TResult> : {});

type AuthorityDocumentContent<TDescriptor, TResult> = [TResult] extends [never] ? {}
  : LiveMapStagedDocumentContent<TDescriptor, TResult>;
type AuthorityDocumentElement<TDescriptor, TResult, TFlagCommands extends "set" | "clear", TListen> = AuthorityDocumentContent<TDescriptor, TResult>
  & AuthorityDocumentListener<TListen> & {
  readonly attrs: Pick<LiveMapLibraryDocumentElementCapabilities<string, TDescriptor>["attrs"], "get" | "has" | "keys" | "must">
    & ([TResult] extends [never] ? {} : LiveMapStagedDocumentAttrs<TDescriptor, TResult>["attrs"]);
  readonly flags: Pick<LiveMapLibraryDocumentElementCapabilities<string, TDescriptor>["flags"], "has">
    & ([TResult] extends [never] ? {} : Pick<LiveMapStagedDocumentAttrs<TDescriptor, TResult>["flags"], TFlagCommands>);
};
/** An existing runtime QUAD lifetime; nested navigation remains relative to that subject. */
export type AuthorityDocumentQuadLocation<TResult = Promise<void>, TListen = AuthorityDocumentListenerResult<TResult>> =
  Pick<LiveMapDocumentQuadLocation, "active" | "rev" | "path" | "snap" | "hson" | "must" | "dispose">
  & AuthorityDocumentElement<unknown, TResult, "set" | "clear", TListen>
  & ([TResult] extends [never] ? {} : Readonly<{
    replace: (value: LiveMapDocumentContent) => TResult;
    delete: () => TResult;
  }>) & Readonly<{
    at: (path: readonly number[]) => AuthorityDocumentQuadLocation<TResult, TListen>;
    q: (name: string) => AuthorityDocumentQuadLocation<TResult, TListen> | undefined;
  }>;

export type AuthorityDocumentSelector<TEvidence, TResult = Promise<void>, TFlagCommands extends "set" | "clear" = "set" | "clear",
  TListen = AuthorityDocumentListenerResult<TResult>> =
  <const TPath extends readonly number[]>(path: TPath & ([InternalDocumentLogicalPathEndpoint<TEvidence, TPath>] extends [never] ? never : unknown)) =>
    AuthorityDocumentLocation<InternalDocumentLogicalPathDescriptor<TEvidence, TPath>, TResult, TFlagCommands,
      AuthorityDocumentRead<InternalDocumentLogicalPathDescriptor<TEvidence, TPath>>, TListen>;

type LiveMapStagedDocumentGraphOperation = Exclude<LiveMapGraphOp, Readonly<{ op: "ensure-quid" }>>;

export type LiveMapStagedDocumentLibrary<TEvidence, TResult> = Readonly<{
  readonly mode: "document";
  at: <const TPath extends readonly number[]>(
    path: TPath & ([InternalDocumentLogicalPathEndpoint<TEvidence, TPath>] extends [never] ? never : unknown),
  ) => LiveMapStagedDocumentLocation<InternalDocumentLogicalPathDescriptor<TEvidence, TPath>, TResult>;
  /** Lower-level portable graph operation for authority operations without a selected form. */
  graph: (operation: LiveMapStagedDocumentGraphOperation) => TResult;
  /** Portable target operations needed by hosted document actions. */
  attrs: Readonly<{
    set: (target: LiveMapDocumentRequestTarget, name: string, value: LiveMapDocumentAttributeValue) => TResult;
    drop: (target: LiveMapDocumentRequestTarget, name: string) => TResult;
    replace: (target: LiveMapDocumentRequestTarget, attrs: LiveMapDocumentAttrs) => TResult;
    setMany: (target: LiveMapDocumentRequestTarget, values: LiveMapDocumentAttrs) => TResult;
    dropMany: (target: LiveMapDocumentRequestTarget, names: readonly string[]) => TResult;
    clear: (target: LiveMapDocumentRequestTarget) => TResult;
  }>;
  content: Readonly<{
    replace: (target: LiveMapDocumentRequestTarget, index: number, replacement: LiveMapDocumentContent) => TResult;
    insert: (target: LiveMapDocumentRequestTarget, index: number, content: LiveMapDocumentContent) => TResult;
    remove: (target: LiveMapDocumentRequestTarget, index: number) => TResult;
    move: (target: LiveMapDocumentRequestTarget, from: number, to: number) => TResult;
  }>;
  flags: Readonly<{
    set: (target: LiveMapDocumentRequestTarget, ...names: string[]) => TResult;
    clear: (target: LiveMapDocumentRequestTarget, ...names: string[]) => TResult;
  }>;
  /** Portable CSS operations and complete authored stylesheet replacement. */
  css: ((operation: LiveMapCssOp) => TResult) & import("./document-css.types.js").DocumentCssCommands<TResult>;
}>;

/** One temporary writer; terminal results reflect its execution context. */
export type LiveMapStagedWriter<TMap extends LiveMap, TResult> = LibraryFamilyNamespaces<LiveMapEffectiveDefinitions<TMap>, "stage", TResult>;

/** Synchronous callback whose return cannot contain a Promise. */
export type LiveMapSynchronousAuthoring<TWriter, TResult> = <TCallback extends (writer: TWriter) => unknown>(
  callback: TCallback & (Extract<ReturnType<TCallback>, PromiseLike<unknown>> extends never ? unknown : never),
) => TResult;

type LiveMapKnownFamilyNames<TMap, TFamily extends "data" | "document"> = {
  [TName in LiveMapEffectiveKnownNames<TMap>]: LibraryDefinitionEvidence<LiveMapEffectiveDefinitions<TMap>[TName]> extends
    { family: TFamily | (TFamily extends "data" ? "parts" : never) } ? TName : never;
}[LiveMapEffectiveKnownNames<TMap>];

export type LiveMapCutOptions<TData extends string = string, TDocument extends string = string> = Readonly<{
  data?: readonly TData[];
  documents?: readonly TDocument[];
  html?: TDocument;
}>;

export type LiveMapCut = Readonly<{ libs: LiveMapSnapshot }>;
export type LiveMapHtmlCut<TDocument extends string = string> = LiveMapCut & Readonly<{
  html: import("../api/ssr/ssr.types.js").BrowserRealizationHtml;
  document: TDocument;
}>;

/** Reject provably wrong families while leaving unknown runtime names to admission. */
type LiveMapCutSelection<TMap, TOptions extends LiveMapCutOptions> =
  [Extract<NonNullable<TOptions["data"]>[number], LiveMapKnownFamilyNames<TMap, "document">>
    | Extract<NonNullable<TOptions["documents"]>[number], LiveMapKnownFamilyNames<TMap, "data">>
    | Extract<TOptions["html"], LiveMapKnownFamilyNames<TMap, "data">>
    | Exclude<keyof TOptions, keyof LiveMapCutOptions>] extends [never]
    ? TOptions extends Readonly<{ documents: readonly (infer TDocument extends string)[] }>
      ? string extends TDocument | Extract<TOptions["html"], string> ? unknown
        : [Exclude<Extract<TOptions["html"], string>, TDocument>] extends [never] ? unknown : never
      : unknown
    : never;

type LiveMapCutResult<TOptions extends LiveMapCutOptions> = TOptions extends unknown
  ? "html" extends keyof TOptions
    ? [Extract<TOptions["html"], string>] extends [never] ? LiveMapCut
      : undefined extends TOptions["html"] ? LiveMapCut | LiveMapHtmlCut<Extract<TOptions["html"], string>>
        : LiveMapHtmlCut<Extract<TOptions["html"], string>>
    : LiveMapCut
  : never;

type LiveMapCutApi<TMap> = {
  (options?: undefined): LiveMapCut;
  <const TOptions extends LiveMapCutOptions>(
    options: TOptions & LiveMapCutSelection<TMap, NoInfer<TOptions>>,
  ): LiveMapCutResult<TOptions>;
};

/** Successful admission evidence is limited to literal names in this receipt. */
export type LiveMapAdmittedLibraries<TDefinitions extends LiveMapDefinitions> = Readonly<{
  [TName in keyof TDefinitions as TDefinitions[TName] extends LiveMapQueryCollectionInput ? never
    : TName extends string ? string extends TName ? never : TName : never]:
    LiveMapLibraryFacadeForInput<Exclude<TDefinitions[TName], undefined>, Extract<TName, string>>;
}> & (string extends keyof TDefinitions ? Readonly<Record<string, LiveMapDynamicLibrary | undefined>> : {});
export type LiveMapLibraryAdmission<TDefinitions extends LiveMapDefinitions> = Readonly<{
  commit: LiveMapCommit;
  libraries: LiveMapAdmittedLibraries<TDefinitions>;
}>;

/**
 * A collection of canonical Libraries with a local topology transition.
 */
export interface LiveMap<TLibraries extends LiveMapDefinitions = LiveMapInput> {
  /** Local executable definitions for this map's lifetime. */
  readonly actions: InteractionLocalBehaviors;
  /** Private type evidence; it has no runtime property or public selector. */
  readonly [liveMapLibrariesType]: TLibraries;
  readonly rev: number;
  readonly doc: LibraryFamilySelector<LiveMapEffectiveDefinitions<this>, "local", "doc">;
  readonly data: LibraryFamilySelector<LiveMapEffectiveDefinitions<this>, "local", "data">;
  readonly parts: LibraryFamilySelector<LiveMapEffectiveDefinitions<this>, "local", "parts">;
  /** Inspect the accepted Query results owned by this map. */
  readonly queries: Readonly<{
    /** Established collection/member addresses in lexical order. */
    names(): readonly string[];
    /** Read a detached exact value at the address and an optional Data path. */
    read(name: string, path?: LivePath): import("../api/data/hson-data.js").HsonDataValue | undefined;
  }>;
  /** Describe one synchronous, map-wide atomic transition. */
  batch: LiveMapSynchronousAuthoring<LiveMapStagedWriter<this, void>, LiveMapCommit>;
  /** Admit one atomic batch of new libraries into this map's registry. */
  admit<const TDefinitions extends LiveMapDefinitions>(
    definitions: TDefinitions & LiveMapDefinitionsCheck<NoInfer<TDefinitions>> & (Extract<LibraryCertainNames<LiveMapKnownDefinitions<TDefinitions>>, LibraryCertainNames<LiveMapKnownDefinitions<TLibraries>>> extends never
      ? unknown : never),
    authoring?: import("../api/livemap/livemap.authoring-capability.js").LiveMapAuthoring,
  ): LiveMapLibraryAdmission<TDefinitions>;
  admit<const TDefinitions extends LiveMapDefinitionCandidates>(
    definitions: TDefinitions & LiveMapDefinitionsCheck<NoInfer<TDefinitions>> & (Extract<LibraryCertainNames<LiveMapKnownDefinitions<TDefinitions>>, LibraryCertainNames<LiveMapKnownDefinitions<TLibraries>>> extends never
      ? unknown : never),
    authoring?: import("../api/livemap/livemap.authoring-capability.js").LiveMapAuthoring,
  ): LiveMapLibraryAdmission<LiveMapAdmittedDefinitions<TDefinitions>>;
  /** Replay one portable local library-add commit at its recorded base revision. */
  replay: (commit: LiveMapCommit) => LiveMapCommit;
  /** Capture one detached semantic snapshot of the complete public and hidden registry. */
  capture: () => LiveMapSnapshot;
  /** Restore a local snapshot with the same Library topology at its captured revision. */
  restore: (snapshot: LiveMapSnapshot) => void;
  /** Transfer a coherent selection; omitted families include all their application libraries. */
  cut: LiveMapCutApi<this>;
  commits: LiveMapRegistryCommitObserverApi;
}

/**
 * Normalized set operation emitted by a LiveMap mutation.
 *
 * Ops are intentionally data-shaped and replayable. Primitive/array/null
 * `set(...)`, shallow child writes from object-valued `set(...)` and
 * `setMany(...)`, array helper rewrites, and `update(fn)` commits report `set`
 * ops at the data paths they changed. Whole-root assignments report `set` at
 * the empty path and retain the map's identity epoch.
 */
export type LiveMapSetOp = Readonly<{
  kind: "set";
  path: LivePath;
  prev: JsonValue | undefined;
  next: JsonValue | undefined;
}>;

/**
 * Normalized delete operation emitted by a LiveMap mutation.
 *
 * Delete is distinct from `set(undefined)` because undefined is not a JSON value
 * and should not become part of the set-value surface.
 */
export type LiveMapDeleteOp = Readonly<{
  kind: "delete";
  path: LivePath;
  prev: JsonValue | undefined;
  next: undefined;
}>;

/**
 * Normalized endpoint replacement operation emitted by a LiveMap mutation.
 *
 * Object `set` preserves unspecified siblings; `replace(...)` makes exact
 * root/endpoint overwrite explicit. Explicit root replacement resets the map's
 * identity epoch and requires a single application Library. The runtime
 * overwrites the existing root node in place so existing handles stay attached.
 */
export type LiveMapReplaceOp = Readonly<{
  kind: "replace";
  path: LivePath;
  prev: JsonValue | undefined;
  next: JsonValue | undefined;
}>;

/** Identity-preserving movement of one own object entry to a new key. */
export type LiveMapRenameOp = Readonly<{
  kind: "rename";
  path: LivePath;
  from: string;
  to: string;
  prev: JsonValue;
  next: JsonValue;
}>;

/** Identity-preserving movement of one array item to its final index. */
export type LiveMapMoveOp = Readonly<{
  kind: "move";
  path: LivePath;
  from: number;
  to: number;
  prev: JsonValue;
  next: JsonValue;
}>;

/** Normalized operation emitted by a LiveMap mutation. */
export type LiveMapDataOp =
  | LiveMapSetOp
  | LiveMapDeleteOp
  | LiveMapReplaceOp
  | LiveMapSpliceOp
  | LiveMapRenameOp
  | LiveMapMoveOp;

/** Complete canonical document-root replacement; deliberately not a data op. */
export type LiveMapGraphReplaceRootOp = Readonly<{
  domain: "graph";
  op: "replace-root";
  mode: LiveMapDocumentMode;
  root: HsonNode;
}>;

export type LiveMapGraphSetAttrOp = Readonly<{
  domain: "graph";
  op: "set-attr";
  target: LiveMapDocumentCommitTarget;
  name: string;
  value: LiveMapDocumentAttributeValue;
}>;

export type LiveMapGraphRemoveAttrOp = Readonly<{
  domain: "graph";
  op: "remove-attr";
  target: LiveMapDocumentCommitTarget;
  name: string;
}>;

/** Atomic final-state replacement of one element's complete ordinary attribute bag. */
export type LiveMapGraphReplaceAttrsOp = Readonly<{
  domain: "graph";
  op: "replace-attrs";
  target: LiveMapDocumentCommitTarget;
  attrs: LiveMapDocumentAttrs;
}>;

export type LiveMapGraphReplaceContentOp = Readonly<{
  domain: "graph";
  op: "replace-content";
  target: LiveMapDocumentCommitTarget;
  index: number;
  replacement: LiveMapDocumentContent;
}>;

export type LiveMapGraphInsertContentOp = Readonly<{
  domain: "graph";
  op: "insert-content";
  target: LiveMapDocumentCommitTarget;
  index: number;
  content: LiveMapDocumentContent;
}>;

export type LiveMapGraphRemoveContentOp = Readonly<{
  domain: "graph";
  op: "remove-content";
  target: LiveMapDocumentCommitTarget;
  index: number;
}>;

export type LiveMapGraphMoveContentOp = Readonly<{
  domain: "graph";
  op: "move-content";
  target: LiveMapDocumentCommitTarget;
  from: number;
  to: number;
}>;

/** Canonical graph-domain operations; distinct from projected JSON writes. */
export type LiveMapGraphOp =
  | LiveMapGraphReplaceRootOp
  | LiveMapGraphSetAttrOp
  | LiveMapGraphRemoveAttrOp
  | LiveMapGraphReplaceAttrsOp
  | LiveMapGraphReplaceContentOp
  | LiveMapGraphInsertContentOp
  | LiveMapGraphRemoveContentOp
  | LiveMapGraphMoveContentOp
  | LiveMapGraphEnsureQuidOp;

/** Select a LiveMap operation domain; bare use preserves the existing data domain. */
export type LiveMapOp<TDomain extends "data" | "graph" = "data"> =
  TDomain extends "graph" ? LiveMapGraphOp : LiveMapDataOp;

/** Full shared operation family used by the generic commit envelope. */
export type LiveMapAnyOp = LiveMapOp<"data" | "graph"> | LiveMapProjectedGraphEnsureQuidOp;

type LiveMapObservedOp = LiveMapAnyOp | LiveMapGraphEnsureQuidOp | LiveMapProjectedGraphEnsureQuidOp;
type LiveMapObservedGraphOp = LiveMapGraphOp | LiveMapGraphEnsureQuidOp | LiveMapProjectedGraphEnsureQuidOp;

/**
 * Normalized mutation record returned by Core.
 *
 * A commit can contain zero, one, or many ops. Empty commits represent unchanged
 * writes/deletes. Multi-op commits are used by `setMany(...)`, object-valued
 * `set(...)`, and explicit `batch(...)` calls. Data-mode runtime commits also
 * carry the structural-JSON envelope used by exact replay. The fields remain
 * optional on this shared type because document graph commits do not use it.
 */
export type LiveMapStructuralJsonEnvelope = Readonly<{
  format: "structural-json";
  payload: string;
}>;

type LiveMapCommitFields<TOp extends LiveMapObservedOp> = Readonly<{
  changed: boolean;
  rev: number;
  prevRev: number;
  ops: readonly TOp[];
}>;

export type LiveMapCoreCommit<TOp extends LiveMapObservedOp = LiveMapDataOp> = LiveMapCommitFields<TOp> & ([TOp] extends [LiveMapDataOp]
  ? LiveMapStructuralJsonEnvelope
  : Partial<LiveMapStructuralJsonEnvelope>);

/** Existing commit envelope specialized to graph-domain operations. */
export type LiveMapGraphCommit<TOp extends LiveMapObservedGraphOp = LiveMapObservedGraphOp> =
  LiveMapCommitFields<TOp> & Partial<LiveMapStructuralJsonEnvelope>;

/** Why a canonical commit became visible on one LiveMap instance. */
export type LiveMapCommitOrigin = "authoritative" | "replay";

/** Shared commit observation event across projected and canonical graph modes. */
export type LiveMapCommitObservation<TOp extends LiveMapObservedOp = LiveMapObservedOp> =
  | Readonly<{
    kind: "commit";
    commit: LiveMapCoreCommit<TOp>;
    origin: "authoritative" | "replay";
  }>
  | Readonly<{
    kind: "snapshot";
    origin: "snapshot";
    revision: number;
  }>;

export type LiveMapCommitObserver<TOp extends LiveMapObservedOp = LiveMapObservedOp> = (
  observation: LiveMapCommitObservation<TOp>,
) => void;

export type LiveMapCommitObserverApi<TOp extends LiveMapObservedOp = LiveMapObservedOp> = Readonly<{
  observe: (observer: LiveMapCommitObserver<TOp>) => LiveMapDisposer;
}>;

/**
 * Event delivered to a feed listener.
 *
 * `op` is the first matching op for compatibility. `ops` contains all matching
 * ops from the commit. `path` is the subscriber's path. `value` is the current
 * data value at the subscriber's path after the commit has been applied.
 */
export type LiveMapFeedEvent = Readonly<{
  op: LiveMapDataOp;
  path: LivePath;
  value: JsonValue | undefined;
  ops: readonly LiveMapDataOp[];
  commit: LiveMapCoreCommit<LiveMapDataOp>;
}>;

/** Listener called when a feed receives an overlapping operation. */
export type LiveMapFeedListener = (event: LiveMapFeedEvent) => void;

/** Idempotent cleanup function returned by subscriptions and future bindings. */
export type LiveMapDisposer = () => void;

export type LiveMapStoreEqual<TValue> = (next: TValue, prev: TValue) => boolean;

export type LiveMapStoreSubscribeOptions<TValue> = Readonly<{
  equal?: LiveMapStoreEqual<TValue>;
}>;

export type LiveMapStoreListener<TValue> = (next: TValue) => void;
export type LiveMapStoreDiffListener<TValue> = (next: TValue, prev: TValue) => void;
export type LiveMapStoreSelectedListener<TSelected, TValue> = (next: TSelected, prev: TSelected, state: TValue) => void;
export type LiveMapStorePathListener<TValue, TPath extends LivePath> = (
  next: NoInfer<LiveMapPathValue<TValue, TPath>>,
  prev: NoInfer<LiveMapPathValue<TValue, TPath>>,
  event: LiveMapFeedEvent,
) => void;

export type LiveMapStoreApi<TValue = JsonValue | undefined> = Readonly<{
  snapshot: () => TValue;
  subscribe: (listener: LiveMapStoreListener<TValue>) => LiveMapDisposer;
  subscribeDiff: (listener: LiveMapStoreDiffListener<TValue>) => LiveMapDisposer;
  subscribeSel: <TSelected>(
    selector: (state: TValue) => TSelected,
    listener: LiveMapStoreSelectedListener<TSelected, TValue>,
    options?: LiveMapStoreSubscribeOptions<TSelected>,
  ) => LiveMapDisposer;
  subscribePath: <const TPath extends LivePath>(
    path: TPath,
    listener: LiveMapStorePathListener<TValue, TPath>,
    options?: LiveMapStoreSubscribeOptions<NoInfer<LiveMapPathValue<TValue, TPath>>>,
  ) => LiveMapDisposer;
}>;

export type LiveMapSubApi<TValue = JsonValue | undefined> = LiveMapStoreApi<TValue>["subscribe"] & Readonly<{
  diff: LiveMapStoreApi<TValue>["subscribeDiff"];
  sel: LiveMapStoreApi<TValue>["subscribeSel"];
  path: LiveMapStoreApi<TValue>["subscribePath"];
}>;
/**
 * Options for one-way LiveMap links.
 *
 * `{ path }` is the same-path shorthand: source ops overlapping `path` are
 * replayed at their original op path on the target.
 *
 * `{ from, to }` maps a source path prefix to a target path prefix. For example,
 * an op at `["draft", "name"]` with `{ from: ["draft"], to: ["user"] }`
 * replays to `["user", "name"]`.
 */
export type LiveMapLinkOptions = LiveMapSamePathLinkOptions | LiveMapMappedLinkOptions;

/** One-way link where source and target use the same data path. */
export type LiveMapSamePathLinkOptions = Readonly<{
  path: LivePath;
}>;

/** One-way link where source ops are translated from one path prefix to another. */
export type LiveMapMappedLinkOptions = Readonly<{
  from: LivePath;
  to: LivePath;
}>;


export type LiveMapObjectShape<TValue> = NonNullable<TValue> extends readonly unknown[]
  ? DataObjectRead
  : NonNullable<TValue> extends object
  ? NonNullable<TValue>
  : DataObjectRead;

/** Keys shared by the object branches for statically addressed operations. */
export type LiveMapObjectKey<TValue> = Extract<keyof LiveMapObjectShape<TValue>, string>;


export type LiveMapObjectValue<TValue, TKey extends string> = TKey extends keyof LiveMapObjectShape<TValue>
  ? OwnDataMember<LiveMapObjectShape<TValue>, TKey, DataValueRead | undefined>
  : DataValueRead | undefined;

type ObjectProposalValue<TValue, TKey extends string> =
  TKey extends keyof TValue ? TValue[TKey] : DataValueInput;
export type LiveMapObjectWriteValue<TValue, TKey extends string> = LiveMapWriteValue<ObjectProposalValue<TValue, TKey>>;
export type LiveMapObjectSetValue<TValue, TKey extends string> = LiveMapSetValue<ObjectProposalValue<TValue, TKey>>;

type ObjectPatch<T> = { readonly [K in keyof T]?: LiveMapMutationCandidateValue<Required<T>[K]> };
export type LiveMapObjectSetManyValues<TValue> = HsonDataValue
  | (unknown extends TValue ? DataObjectInput
    : IsBroadReadObject<NonNullable<TValue>> extends true ? DataObjectInput
      : ObjectPatch<NonNullable<TValue>> & DataProposalObjectCategory
        & (string extends keyof NonNullable<TValue> ? DataObjectInput : unknown));

type EnumeratedObjectKey<TObject> = Extract<keyof TObject, string | number>;
type EnumeratedObjectValue<TObject, TKey extends keyof TObject> =
  unknown extends TObject[TKey] ? DataValueRead : TObject[TKey];
/** Enumerate own members of each possible object independently. An open
 * branch contributes a string-key entry with the conservative Data domain. */
type EnumeratedObjectEntry<TObject> = TObject extends unknown ? {
  [TKey in EnumeratedObjectKey<TObject>]-?: readonly [`${TKey}`, EnumeratedObjectValue<TObject, TKey>];
}[EnumeratedObjectKey<TObject>] : never;

export type LiveMapObjectEntry<TValue> = EnumeratedObjectEntry<LiveMapObjectShape<TValue>>;

export type LiveMapArrayShape<TValue> = NonNullable<TValue> extends readonly unknown[]
  ? NonNullable<TValue>
  : readonly DataValueRead[];

export type LiveMapArrayItem<TValue> = LiveMapArrayShape<TValue> extends readonly (infer TItem)[]
  ? TItem
  : DataValueRead;

export type LiveMapArrayWriteItem<TValue> = LiveMapWriteValue<
  NonNullable<TValue> extends readonly (infer TItem)[] ? TItem : DataValueInput
>;
type LiveMapArrayWriteMany<TValue> = HsonDataValue | readonly Exclude<LiveMapArrayWriteItem<TValue>, HsonDataValue>[];

/** A named key is definite only when every list has a slot confined to that key. */
type ListIncludesKey<TKeys extends readonly string[], TKey extends string> =
  TKeys extends readonly [infer THead extends string, ...infer TTail extends readonly string[]]
    ? [THead] extends [TKey] ? true : ListIncludesKey<TTail, TKey>
    : TKeys extends readonly [...infer TInit extends readonly string[], infer TLast extends string]
      ? [TLast] extends [TKey] ? true : ListIncludesKey<TInit, TKey>
      : false;
type DefiniteObjectKeys<TKeys extends readonly string[], TKey extends string> =
  TKey extends unknown ? false extends ListIncludesKey<TKeys, TKey> ? never : TKey : never;
type PossibleObjectKeys<TKeys extends readonly string[], TKey extends string> =
  TKey extends unknown ? [TKey & TKeys[number]] extends [never] ? never : TKey : never;

type ObjectSelection<TObject, TKept, TMaybe> =
  Pick<TObject, Extract<TKept, keyof TObject>>
  & { readonly [K in Extract<TMaybe, string>]?: unknown }
  & (string extends keyof TObject ? DataObjectRead : unknown);

export type LiveMapObjectPick<TObject, TKeys extends readonly string[]> = TObject extends unknown ? ObjectSelection<TObject,
  DefiniteObjectKeys<TKeys, NamedDataKey<TObject>>,
  Exclude<PossibleObjectKeys<TKeys, NamedDataKey<TObject>>, DefiniteObjectKeys<TKeys, NamedDataKey<TObject>>>
> : never;
export type LiveMapObjectOmit<TObject, TKeys extends readonly string[]> = TObject extends unknown ? ObjectSelection<TObject,
  Exclude<NamedDataKey<TObject>, PossibleObjectKeys<TKeys, NamedDataKey<TObject>>>,
  Exclude<PossibleObjectKeys<TKeys, NamedDataKey<TObject>>, DefiniteObjectKeys<TKeys, NamedDataKey<TObject>>>
> : never;

export type LiveMapPathKind = "missing" | "object" | "array" | "scalar";

interface LiveMapPathHandleBase<TValue = JsonValue | undefined, TRead = TValue> {
  /** Current revision of the owning LiveMap. */
  readonly rev: number;
  path: () => LivePath;
  snap: () => TRead;
  /** Read this path as exact canonical data. */
  hson: () => EndpointRepresentation<TRead, HsonData>;
  readonly must: RequiredReads<TRead, HsonData>;
  /** Create a child handle relative to this handle's data path. */
  at: <const TPath extends LivePath>(
    path: TPath & ([LiveMapPathValue<TValue, TPath>] extends [never] ? never : unknown),
  ) => LiveMapPathHandle<LiveMapPathValue<TRead, TPath>>;
  /** Set this resolved handle path; plain objects expand into shallow child sets. */
  set: (value: LiveMapSetValue<TValue>) => LiveMapCoreCommit<LiveMapDataOp>;
  /** Exact replacement at this handle path using replace-shaped commit ops. */
  replace: (value: LiveMapWriteValue<TValue>) => LiveMapCoreCommit<LiveMapDataOp>;
  /** Delete this handle path. */
  delete: () => LiveMapCoreCommit<LiveMapDataOp>;
  update: (updater: (value: TRead) => LiveMapSetValue<TValue>) => LiveMapCoreCommit<LiveMapDataOp>;
  /** Observe the current runtime endpoint category. This is not permanent proof. */
  kind: () => LiveMapPathKind;
  /** Refine a currently present endpoint. Every acquired capability revalidates before use. */
  present: () => LiveMapPathHandle<Exclude<TValue, undefined>, LibraryRefinedValue<TRead, Exclude<TValue, undefined>>> | undefined;
  asObject: () => LiveMapObjectPathHandle<LiveMapObjectBranch<TValue>, LibraryRefinedValue<TRead, LiveMapObjectBranch<TValue>>> | undefined;
  asArray: () => LiveMapArrayPathHandle<LiveMapArrayBranch<TValue>, LibraryRefinedValue<TRead, LiveMapArrayBranch<TValue>>> | undefined;
  asScalar: () => LiveMapScalarPathHandle<LiveMapScalarBranch<TValue>, LibraryRefinedValue<TRead, LiveMapScalarBranch<TValue>>> | undefined;
  feed: (listener: LiveMapFeedListener) => LiveMapDisposer;
  /** Observe future canonical value changes and explicit snapshot replacement. */
  watch: (listener: (next: TRead) => void) => LiveMapDisposer;
  linkTo: (target: LiveMapPathHandleBase) => LiveMapDisposer;
}

type LiveMapCanonicalShape<TValue> =
  TValue extends undefined ? "missing"
    : TValue extends Primitive ? "scalar"
      : TValue extends readonly unknown[] ? "array"
        : TValue extends object ? "object"
          : "scalar";

export type LiveMapObjectBranch<TValue, TFallback = DataObjectRead> = unknown extends TValue ? TFallback : TValue extends Primitive | undefined
  ? never
  : TValue extends readonly unknown[]
    ? never
    : TValue extends object ? TValue : never;

export type LiveMapArrayBranch<TValue, TFallback = readonly DataValueRead[]> = unknown extends TValue ? TFallback : TValue extends readonly unknown[] ? TValue : never;
export type LiveMapObjectProposal<TValue> = LiveMapObjectBranch<TValue, DataObjectInput>;
export type LiveMapArrayProposal<TValue> = LiveMapArrayBranch<TValue, readonly DataValueInput[]>;

export type LiveMapScalarBranch<TValue> = unknown extends TValue ? Primitive : TValue extends Primitive ? TValue : never;

type LiveMapShapeDomain<TValue> = unknown extends TValue
  ? LiveMapPathKind
  : TValue extends unknown ? LiveMapCanonicalShape<TValue> : never;

type LiveMapPathCapabilities<TValue, TCommit, TBase, TProposal = TValue> =
  [LiveMapShapeDomain<TValue>] extends ["object"]
    ? LiveMapPathObjectCapabilities<TValue, TCommit, TProposal>
    : [LiveMapShapeDomain<TValue>] extends ["array"]
      ? LiveMapPathArrayCapabilities<TValue, TCommit, TProposal>
      : TBase;

export type LiveMapArrayMutationName = "push" | "pushMany" | "unshift" | "unshiftMany" | "pop" | "shift" | "clear" | "reverse" | "sortNumbers" | "sortStrings" | "splice" | "insert" | "remove" | "replace" | "move" | "unique" | "removeValue" | "removeAll";
export type LiveMapObjectMutationName = "setKey" | "setMany" | "clear" | "deleteKey" | "deleteMany" | "renameKey";
export type LibraryArrayRead<TValue> = Omit<LiveMapPathArrayApi<TValue>, LiveMapArrayMutationName | "is">;
export type LibraryObjectRead<TValue> = Omit<LiveMapPathObjectApi<TValue>, LiveMapObjectMutationName | "is">;
export type LibraryArrayCommands<TValue, TResult, TProposal = TValue> = Pick<LiveMapPathArrayApi<TValue, TResult, TProposal>, LiveMapArrayMutationName>;
export type LibraryObjectCommands<TValue, TResult, TProposal = TValue> = Pick<LiveMapPathObjectApi<TValue, TResult, TProposal>, LiveMapObjectMutationName>;
export type LibraryShapeCapabilities<TValue, TArray, TObject> =
  [TValue] extends [never] ? {} : [LiveMapShapeDomain<TValue>] extends ["array"] ? Readonly<{ array: TArray }>
    : [LiveMapShapeDomain<TValue>] extends ["object"] ? Readonly<{ object: TObject }> : {};

export type LiveMapPathObjectCapabilities<TValue, TCommit = LiveMapCoreCommit<LiveMapDataOp>, TProposal = TValue> =
  Readonly<{ object: Omit<LiveMapPathObjectApi<TValue, TCommit, TProposal>, "is"> }>;

export type LiveMapPathArrayCapabilities<TValue, TCommit = LiveMapCoreCommit<LiveMapDataOp>, TProposal = TValue> =
  Readonly<{ array: Omit<LiveMapPathArrayApi<TValue, TCommit, TProposal>, "is"> }>;

export type LiveMapObjectPathHandle<TValue = DataObjectRead, TRead = TValue> =
  LiveMapPathHandleBase<TValue, TRead> & LiveMapPathObjectCapabilities<TValue>;

export type LiveMapArrayPathHandle<TValue = readonly DataValueRead[], TRead = TValue> =
  LiveMapPathHandleBase<TValue, TRead> & LiveMapPathArrayCapabilities<TValue>;

export type LiveMapScalarPathHandle<TValue = Primitive, TRead = TValue> = LiveMapPathHandleBase<TValue, TRead>;

export type LiveMapPathHandle<TValue = JsonValue | undefined, TRead = TValue> = Readonly<
  LiveMapPathHandleBase<TValue, TRead>
  & LiveMapPathCapabilities<TValue, LiveMapCoreCommit<LiveMapDataOp>, LiveMapPathHandleBase<TValue, TRead>>
>;

export type LiveMapPathObjectApi<
  TValue = DataValueRead | undefined,
  TCommit = LiveMapCoreCommit<LiveMapDataOp>,
  TProposal = TValue,
> = Readonly<{
  is: () => boolean;
  toObject: () => LiveMapObjectShape<TValue>;
  pick: <const TKeys extends readonly string[]>(keys: TKeys) => LiveMapObjectPick<LiveMapObjectShape<TValue>, TKeys>;
  omit: <const TKeys extends readonly string[]>(keys: TKeys) => LiveMapObjectOmit<LiveMapObjectShape<TValue>, TKeys>;
  hasKey: <const TKey extends string>(key: TKey) => boolean;
  getKey: <const TKey extends string>(key: TKey) => LiveMapObjectValue<TValue, TKey>;
  keys: () => readonly LiveMapObjectEntry<TValue>[0][];
  isEmpty: () => boolean;
  size: () => number;
  values: () => readonly LiveMapObjectEntry<TValue>[1][];
  entries: () => readonly LiveMapObjectEntry<TValue>[];
  /** Set one child key under this object path, creating that key if needed. */
  setKey: {
    <const TKey extends LiveMapObjectKey<TValue>, const TCandidate>(
      key: TKey, value: CheckedDataProposal<TCandidate, LiveMapObjectSetValue<TProposal, TKey>>,
    ): TCommit;
    <const TKey extends LiveMapObjectKey<TValue>>(key: TKey, value: NoInfer<LiveMapObjectSetValue<TProposal, TKey>>): TCommit;
  };
  /** Shallow child-key writes under this object path, preserving unspecified siblings. */
  setMany: LiveMapProposalCommand<LiveMapObjectSetManyValues<TProposal>, TCommit>;
  clear: () => TCommit;
  deleteKey: (key: string) => TCommit;
  deleteMany: (keys: readonly string[]) => TCommit;
  renameKey: (fromKey: string, toKey: string) => TCommit;
}>;
/**
 * Array-scoped helper API.
 *
 * Helpers require the array path itself to resolve. Array move retains semantic
 * movement intent; other whole-array transformations may use endpoint writes.
 */
export type LiveMapPathArrayApi<
  TValue = DataValueRead | undefined,
  TCommit = LiveMapCoreCommit<LiveMapDataOp>,
  TProposal = TValue,
> = Readonly<{
  is: () => boolean;
  toArray: () => LiveMapArrayShape<TValue>;
  slice: (start?: number, end?: number) => readonly LiveMapArrayItem<TValue>[];
  take: (count: number) => readonly LiveMapArrayItem<TValue>[];
  drop: (count: number) => readonly LiveMapArrayItem<TValue>[];
  takeLast: (count: number) => readonly LiveMapArrayItem<TValue>[];
  dropLast: (count: number) => readonly LiveMapArrayItem<TValue>[];
  /** Transform one detached snapshot; this establishes no subscription. */
  map: <TResult>(callback: (value: LiveMapArrayItem<TValue>, index: number, snapshot: readonly LiveMapArrayItem<TValue>[]) => TResult) => TResult[];
  length: () => number;
  isEmpty: () => boolean;
  at: (index: number) => LiveMapArrayItem<TValue>;
  first: () => LiveMapArrayItem<TValue>;
  last: () => LiveMapArrayItem<TValue>;
  includes: (value: HsonDataInput) => boolean;
  indexOf: (value: HsonDataInput) => number;
  push: LiveMapProposalCommand<LiveMapArrayWriteItem<TProposal>, TCommit>;
  pushMany: LiveMapProposalCommand<LiveMapArrayWriteMany<TProposal>, TCommit>;
  unshift: LiveMapProposalCommand<LiveMapArrayWriteItem<TProposal>, TCommit>;
  unshiftMany: LiveMapProposalCommand<LiveMapArrayWriteMany<TProposal>, TCommit>;
  pop: () => TCommit;
  shift: () => TCommit;
  clear: () => TCommit;
  reverse: () => TCommit;
  sortNumbers: (direction?: LiveMapSortDirection) => TCommit;
  sortStrings: (direction?: LiveMapSortDirection) => TCommit;
  splice: {
    <const TItems extends readonly unknown[]>(
      start: number, deleteCount: number, ...items: CheckedDataProposal<TItems, readonly LiveMapArrayWriteItem<TProposal>[],
        { [K in keyof TItems]: HsonDataInputCheck<TItems[K]> }>
    ): TCommit;
    (...args: [start: number] | [start: number, deleteCount: number, ...items: NoInfer<LiveMapArrayWriteItem<TProposal>>[]]): TCommit;
  };
  insert: LiveMapProposalCommand<LiveMapArrayWriteItem<TProposal>, TCommit, [index: number]>;
  remove: (index: number) => TCommit;
  replace: LiveMapProposalCommand<LiveMapArrayWriteItem<TProposal>, TCommit, [index: number]>;
  move: (fromIndex: number, toIndex: number) => TCommit;
  unique: () => TCommit;
  removeValue: (value: HsonDataInput) => TCommit;
  removeAll: (value: HsonDataInput) => TCommit;
}>;

export type HsonSchemaIssueCode =
  | "TYPE_MISMATCH"
  | "MISSING_REQUIRED"
  | "UNKNOWN_PATH"
  | "UNKNOWN_KEY"
  | "INVALID_LITERAL"
  | "INVALID_CONSTRAINT"
  | "INVALID_SCHEMA"
  | "TUPLE_INDEX_OUT_OF_RANGE";

type LiveMapSpliceWriteOp = Readonly<{
  kind: "splice";
  path: LivePath;
  start: number;
  deleteCount: number;
  items: readonly JsonValue[];
}>;

export type LiveMapSpliceOp = Readonly<{
  kind: "splice";
  path: LivePath;
  start: number;
  removed: readonly JsonValue[];
  inserted: readonly JsonValue[];
  prev: JsonValue;
  next: JsonValue;
}>;

/** Canonical projected-state capture; exact identity stays out of band and owner-local. */
export type LiveMapCapture = Readonly<{
  rev: number;
  root: HsonNode;
}> & LiveMapStructuralJsonEnvelope;

export type LiveMapApply = Readonly<{
  prevRev: number;
}> & LiveMapStructuralJsonEnvelope;

export type LiveMapReplay = Readonly<{
  prevRev: number;
}> & LiveMapStructuralJsonEnvelope;

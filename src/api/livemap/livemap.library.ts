import { assert_hson_identifier_name } from "../../core/hson-name.js";
import type { HsonNode } from "../../core/types.js";
import type { HsonSchema } from "../transform/transform.types.js";
import type { LiveMapAnyOp, LiveMapRootMode, LivePath } from "../../types/livemap.types.js";
import type { PreparedLiveMapRoot } from "./livemap.document.js";
import type { LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import type { LiveMapProjectedIdentityOverlay } from "./livemap.projected.identity.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HostedAggregateCommit } from "./livemap.hosted.js";
import type { LiveMapProjectedDataOp } from "./livemap.data-operation.js";
import type { LiveMapSystemIdentity } from "./livemap.system.js";
import type { PortableDocumentStylesheet } from "../../internal/css/portable-document-stylesheet.js";
import type { LiveMapCssOp } from "../../types/livemap.types.js";

/**
 * Opaque, map-local library authority. It intentionally has no string form:
 * public paths stay local to their canonical graph and never encode a library.
 */
export type LiveMapLibraryIdentity = object;

/** Application Library contract installed with the local graph. @internal */
export type LiveMapLibraryBinding = Readonly<{
  name: string;
  identity: LiveMapLibraryIdentity;
  mode: LiveMapRootMode;
  schema: HsonSchema;
  validation?: import("./livemap.parts.js").DataLibraryValidation;
}>;


/** A graph-local coordinate; QUID resolution may later lower to this shape. */
export type LiveMapStructuralTarget = Readonly<{
  domain: "application";
  library: LiveMapLibraryIdentity;
  system?: never;
  path: LivePath;
}>;

/** A coordinate in canonical Hson-owned state, outside application topology. */
export type LiveMapSystemTarget = Readonly<{
  domain: "system";
  system: LiveMapSystemIdentity;
  library?: never;
  path: LivePath;
}>;

export type LiveMapAuthorityTarget = LiveMapStructuralTarget | LiveMapSystemTarget;

/** One library-qualified operation in the map-global internal order. @internal */
export type LiveMapAggregateOperation = Readonly<{
  target: LiveMapAuthorityTarget;
  /** Complete operation-local scoped effects; never graph semantics. @internal */
  scoped?: import("./livemap.document.scoped-effects.js").DocumentScopedEffect;
  flat?: import("./livemap.document.flat-effects.js").DocumentFlatEffect;
  operation: LiveMapAnyOp | LiveMapCssOp;
  /** Carrier-native evidence for exact data transport. @internal */
  projected?: LiveMapProjectedDataOp;
}>;

/**
 * The authoritative internal commit shape for one map-global transition.
 *
 * Its operations carry Library coordinates. Portable projections encode those
 * coordinates as Library names and paths.
 * @internal
 */
export type LiveMapAggregateCommit = Readonly<{
  kind: "aggregate";
  changed: boolean;
  prevRev: number;
  rev: number;
  operations: readonly LiveMapAggregateOperation[];
  /** One local portable stylesheet operation, owned by a document Library. */
  css?: Readonly<{ library: LiveMapLibraryIdentity; operation: LiveMapCssOp }>;
  /** The shared portable topology effect for local and hosted admission. */
  topology?: import("../../types/livemap.types.js").LiveMapLibraryAddOperation;
  /** Exact named replay envelope when this aggregate has a configured hosted registry. @internal */
  hosted?: HostedAggregateCommit;
}>;

/** Narrow internal write request used only by aggregate-library tests. @internal */
export type LiveMapAggregateWrite =
  | Readonly<{
    target: LiveMapSystemTarget;
    kind: "interaction";
    /** Apply canonical interaction intent at this position in the maintained candidate. */
    edit: (current: OrderedProjectedValue) => OrderedProjectedValue;
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "set-key";
    key: string;
    value: OrderedProjectedValue;
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "set" | "replace" | "delete";
    value?: unknown;
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "collection";
    command: import("./livemap.collection-command.js").CollectionCommand;
  }>
  | Readonly<{
    target: LiveMapStructuralTarget;
    kind: "assert-data-location";
    expected: import("./livemap.data-refinement.js").DataLocationRefinement["expected"];
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "splice";
    start: number;
    deleteCount: number;
    items: readonly OrderedProjectedValue[];
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "rename";
    from: string;
    to: string;
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "move";
    from: number;
    to: number;
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "ensure-quid";
    quid: string;
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "graph";
    operation: import("../../types/livemap.types.js").LiveMapGraphOp;
    /** Public staged commands are checked again at the transition boundary. */
    publicStaged?: true;
    /** Selected logical coordinates, lowered against the current candidate. */
    logicalLocation?: readonly number[];
    assertDocumentShape?: "present" | "element" | "root" | "text";
    attrsCommand?: import("./livemap.document.mutation.js").DocumentAttrsCommand;
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "css";
    operation: LiveMapCssOp;
    cssCommand?: import("../../internal/document-css-commands.js").DocumentCssCommand;
  }>
  | Readonly<{
    target: LiveMapAuthorityTarget;
    kind: "replay-data";
    operation: import("./livemap.transport.js").LiveMapProjectedDataOp;
  }>;

/**
 * State owned by one canonical graph under a LiveMap.
 *
 * This deliberately excludes revision, transition, publication, lifecycle, and
 * QUID epoch/issued-ledger authority. Those remain singular and map-global so a
 * future subject move between libraries can retain its raw QUID.
 * @internal
 */
export type LiveMapLibraryState = {
  readonly identity: LiveMapLibraryIdentity;
  readonly mode: LiveMapRootMode;
  root: HsonNode;
  documentOverlay?: LiveMapDocumentIdentityOverlay;
  /** Private hosted state, installed with graph, identity and CSS. */
  documentScopes?: import("./livemap.document.scoped-quad.js").DocumentScopedQuads;
  /** Library-local authored names bound only to legitimate runtime subjects. */
  documentQuads?: import("./livemap.document.quad.js").DocumentQuadBindings;
  projectedOverlay?: LiveMapProjectedIdentityOverlay;
  readonly hsonSchema?: HsonSchema;
  readonly validation?: import("./livemap.parts.js").DataLibraryValidation;
  stylesheet?: PortableDocumentStylesheet;
};

/**
 * Deterministic, map-owned registry for graph-local repositories.
 *
 * Names and opaque identities select the same owned records for the lifetime
 * of the enclosing LiveMap.
 * @internal
 */
export type LiveMapLibraryRegistry = Readonly<{
  add: (libraries: readonly LiveMapLibraryState[]) => void;
  replace: (libraries: readonly LiveMapLibraryState[]) => void;
  get: (identity: LiveMapLibraryIdentity) => LiveMapLibraryState | undefined;
  require: (identity: LiveMapLibraryIdentity) => LiveMapLibraryState;
  all: () => readonly LiveMapLibraryState[];
  size: () => number;
  installBindings: (bindings: readonly LiveMapLibraryBinding[]) => void;
  binding: (identity: LiveMapLibraryIdentity) => LiveMapLibraryBinding | undefined;
  namedBinding: (name: string) => LiveMapLibraryBinding | undefined;
  bindings: () => readonly LiveMapLibraryBinding[];
}>;

const libraryNameEncoder = new TextEncoder();

export function assert_livemap_library_name(name: string): void {
  assert_hson_identifier_name(name, "Library");
  if (name.length === 0 || libraryNameEncoder.encode(name).byteLength > 1_024) {
    throw new TypeError("LiveMap Library name is empty or exceeds its UTF-8 byte bound.");
  }
}

/** Keep the established application Library count bound at local admission. */
export function assert_livemap_library_count(count: number): void {
  if (count > 1_023) throw new RangeError("LiveMap registry library count is outside its supported bound.");
}

/** Create one opaque graph-local library record. @internal */
export function make_livemap_library(
  prepared: PreparedLiveMapRoot,
  hsonSchema?: HsonSchema,
  validation?: import("./livemap.parts.js").DataLibraryValidation,
): LiveMapLibraryState {
  return {
    identity: Object.freeze(Object.create(null)),
    mode: prepared.mode,
    root: prepared.root,
    ...(prepared.documentOverlay === undefined ? {} : { documentOverlay: prepared.documentOverlay }),
    ...(prepared.projectedOverlay === undefined ? {} : { projectedOverlay: prepared.projectedOverlay }),
    ...(hsonSchema === undefined ? {} : { hsonSchema }),
    ...(validation === undefined ? {} : { validation }),
  };
}

/**
 * Make one internal registry with insertion-ordered iteration.
 *
 * Initial records are admitted together, before the map accepts transitions.
 * @internal
 */
export function make_livemap_library_registry(
  initialLibraries: readonly LiveMapLibraryState[],
): LiveMapLibraryRegistry {
  assert_livemap_library_count(initialLibraries.length);
  const entries = new Map<LiveMapLibraryIdentity, LiveMapLibraryState>();
  const ordered: LiveMapLibraryState[] = [];
  let byName = new Map<string, LiveMapLibraryBinding>();
  let byIdentity = new Map<LiveMapLibraryIdentity, LiveMapLibraryBinding>();

  const add = (library: LiveMapLibraryState): void => {
    if (entries.has(library.identity)) {
      throw new Error("LiveMap library registry cannot register one identity twice.");
    }
    entries.set(library.identity, library);
    ordered.push(library);
  };

  for (const library of initialLibraries) add(library);
  return Object.freeze({
    add: (libraries) => {
      const staged = new Set<LiveMapLibraryIdentity>();
      for (const library of libraries) {
        if (entries.has(library.identity) || staged.has(library.identity)) {
          throw new Error("LiveMap library registry cannot register one identity twice.");
        }
        staged.add(library.identity);
      }
      for (const library of libraries) add(library);
    },
    replace: (libraries) => {
      assert_livemap_library_count(libraries.length);
      const identities = new Set(libraries.map((library) => library.identity));
      if (identities.size !== libraries.length) {
        throw new Error("LiveMap replacement registry contains duplicate identities.");
      }
      entries.clear();
      ordered.length = 0;
      for (const library of libraries) add(library);
    },
    get: (identity) => entries.get(identity),
    require: (identity) => {
      const library = entries.get(identity);
      if (library !== undefined) return library;
      throw new Error("LiveMap aggregate target belongs to another map authority.");
    },
    installBindings: (bindings) => {
      const names = new Map(bindings.map(binding => [binding.name, binding]));
      if (names.size !== bindings.length) throw new Error("LiveMap registry contains a duplicate Library.");
      byName = names;
      byIdentity = new Map(bindings.map(binding => [binding.identity, binding]));
    },
    binding: identity => byIdentity.get(identity),
    namedBinding: name => byName.get(name),
    bindings: () => Object.freeze([...byName.values()]),
    all: () => Object.freeze([...ordered]),
    size: () => ordered.length,
  });
}

/** Keep structural targeting separate from a path's public spelling. @internal */
export function livemap_library_target(
  library: LiveMapLibraryState,
  path: LivePath,
): LiveMapStructuralTarget {
  return Object.freeze({ domain: "application", library: library.identity, path });
}

/** Keep system coordinates out of the application Library registry. @internal */
export function livemap_system_target(
  system: LiveMapSystemIdentity,
  path: LivePath,
): LiveMapSystemTarget {
  return Object.freeze({ domain: "system", system, path });
}

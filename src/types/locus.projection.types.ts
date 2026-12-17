import type { LocusConnectionContext } from "./locus.protocol.types.js";
import type { LiveMapRootMode, PortableDocumentQuads } from "./livemap.types.js";

/** Internal deployment/runtime ownership for one application library. Never part of Hson or a Schema. */
export type LocusLibraryOwnership = "private" | "shared" | "local";

/** Internal normalized catalog entry. Local initializers never enter authority state. */
export type LocusLibraryCatalogEntry =
  | Readonly<{
    name: string;
    ownership: "private" | "shared";
    /** Initial authority definition when supplied by grouped construction. */
    definition?: import("./livemap.types.js").LiveMapLibraryDefinition;
    initializer?: never;
    /** Initial document stylesheet; valid only for a document definition. */
    css?: import("./document-css.types.js").DocumentCssRecord;
  }>
  | Readonly<{
    name: string;
    ownership: "local";
    initializer: import("./livemap.types.js").LiveMapLibraryDefinition;
    /** Initial document stylesheet. Invalid for data initializers. */
    css?: import("./document-css.types.js").DocumentCssRecord;
  }>;

/**
 * Canonical, portable, session-authorized initializer definition.
 * Hosted delivery and continuation accept independently owned Data seeds.
 * Explicit Echo.create also accepts local Document and governed Part seeds.
 */
export type LocusLocalInitializer = Readonly<{
  name: string;
  mode: LiveMapRootMode;
  schema: import("../api/transform/transform.types.js").HsonSchemaData;
  schemaDigest: string;
  rootCodec: "hson-exact-value";
  /** Portable internal data-Library validation contract. @internal */
  validation?: "hson-part-collection-v1";
  root: Readonly<{ format: "hson-exact-value"; payload: string }>;
  css?: import("./document-css.types.js").DocumentCssRecord;
  /** Complete authored Document correspondence; empty for unaddressed/Data seeds. */
  quads: PortableDocumentQuads;
  /** Existing occurrence namespaces, never flattened into Document names. */
  scopes?: import("../api/livemap/livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
  /** Canonical Event contributions admitted only when this local Library is first installed. */
  interactionAdds?: Readonly<{ format: "hson-exact-value"; payload: string }>;
  fingerprint: string;
}>;

export type LocusProjectionSystemFeature = "interactions";

/** Portable authority half of a composed client LiveMap; local libraries are separate. */
export type AuthorityProjectionSnapshot = Readonly<{
  format: "hson-authority-projection-snapshot";
  authority: Readonly<{ logicalMapId: string; incarnationId: string }>;
  revision: number;
  projectionDigest: string;
  libraries: readonly Readonly<{
    name: string;
    mode: LiveMapRootMode;
    schema: import("../api/transform/transform.types.js").HsonSchemaData;
    schemaDigest: string;
    rootCodec: "hson-exact-value";
    /** Portable internal data-Library validation contract. @internal */
    validation?: "hson-part-collection-v1";
    root: Readonly<{ format: "hson-exact-value"; payload: string }>;
    quads?: PortableDocumentQuads;
    /** Complete portable scoped topology; runtime QUIDs are reconstructed by Echo. */
    scopes?: import("../api/livemap/livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
    css?: import("./document-css.types.js").DocumentCssRecord;
  }>[];
  systemFeatures: readonly LocusProjectionSystemFeature[];
  writableDocuments: readonly string[];
  system: Readonly<{ interactions: Readonly<{ format: "hson-exact-value"; payload: string }> }> | null;
}>;

/** Libraries and system features requested for one authorized client scope. */
export type LocusRequestedProjection = Readonly<{
  libraries: readonly string[];
  systemFeatures?: readonly LocusProjectionSystemFeature[];
}>;

export type LocusProjectionAuthorizationContext = Readonly<{
  requested: LocusRequestedProjection;
  /** Reviewed local Actions offered for this Document route and their shared input Libraries. */
  localActions?: Readonly<{ document: string; route: string; names: readonly string[]; inputs: readonly string[] }>;
  /** The offered route can disclose continuing authored Event-to-text placements. */
  eventContinuity?: Readonly<{ document: string; route: string }>;
  logicalMapId: string;
  incarnationId: string;
  connection?: LocusConnectionContext;
}>;

/** Read and built-in document-write grants are independent. Omitted grants deny. */
export type LocusProjectionAuthorization = Readonly<{
  libraries?: readonly string[];
  systemFeatures?: readonly LocusProjectionSystemFeature[];
  writableDocuments?: readonly string[];
  /** Allow the offered local Actions to execute for this recipient. Omission denies. */
  localActions?: boolean;
  /** Withhold hosted Event information independently of the local Action grant. Defaults to the interaction disclosure grant. */
  eventInformation?: boolean;
  /** Disclose the offered source-item continuity relationship. Omission denies. */
  eventContinuity?: boolean;
}>;

export type LocusProjectionAuthorizer = (
  context: LocusProjectionAuthorizationContext,
) => LocusProjectionAuthorization | Promise<LocusProjectionAuthorization>;

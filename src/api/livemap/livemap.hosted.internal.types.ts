import type { LiveMapSnapshot } from "../../types/livemap.types.js";

/** Internal QUID-free semantic cut for aggregate composition. */
export type PortableAggregateSnapshot = Readonly<Omit<LiveMapSnapshot, "format" | "libraries"> & {
  format: "hson-portable-aggregate-snapshot";
  /** Private Cut 3F content extension; ordinary snapshot admission rejects it. */
  libraries: readonly (LiveMapSnapshot["libraries"][number] & Readonly<{
    /** @internal */
    scopes?: import("./livemap.document.scoped-quad-codec.js").DocumentScopedQuadRecord;
  }>)[];
  authority: Readonly<{ logicalMapId: string; incarnationId: string }>;
}>;

/** Decoder-owned state carried to fresh installation inside the existing graph owner. @internal */
export type ClientProjectionInstallation = Readonly<Pick<PortableAggregateSnapshot, "authority" | "revision" | "registry"> & {
  libraries: readonly Readonly<Omit<PortableAggregateSnapshot["libraries"][number], "root" | "schema" | "schemaDigest"> & {
    root: import("../../core/types.js").HsonNode;
    validation?: "hson-part-collection-v1";
    scope?: "hson-internal";
    schema: import("../../internal/hson-schema/compiled-handle.js").QualifiedHsonSchema;
  }>[];
}>;

const clientInstallations = new WeakSet<object>();

/** Only the authority snapshot decoder supplies this installation input. @internal */
export function register_client_projection_installation(input: ClientProjectionInstallation): ClientProjectionInstallation {
  const installation = Object.freeze(input);
  clientInstallations.add(installation);
  return installation;
}

/** @internal */
export function is_client_projection_installation(input: unknown): input is ClientProjectionInstallation {
  return typeof input === "object" && input !== null && clientInstallations.has(input);
}

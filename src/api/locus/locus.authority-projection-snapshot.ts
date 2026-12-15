import { decode_document_scoped_library, own_document_scopes, qualify_document_scoped_companions } from "../livemap/livemap.document.scoped-portable.js";
import { own_data_library_validation, validate_data_library } from "../livemap/livemap.parts.js";
import { own_document_quads } from "../livemap/livemap.document.quad.js";
import { assert_document_css_subjects, decode_document_quads } from "../livemap/livemap.document.quad.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { hson_schema_digest, type HsonSchemaFacts } from "../../internal/hson-schema/compiled-handle.js";
import { qualify_portable_schema, hson_schema_source_digest } from "../../internal/hson-schema/qualified-definition.js";
import { register_client_projection_installation, type ClientProjectionInstallation, type PortableAggregateSnapshot } from "../livemap/livemap.hosted.internal.types.js";
import type { HsonNode } from "../../core/types.js";
import type { HsonSchemaData } from "../transform/transform.types.js";
import type { AuthorityProjectionSnapshot, LocusProjectionSystemFeature } from "../../types/locus.projection.types.js";
import type { LocusEffectiveProjection } from "./locus.projection.js";
import { ordinary_event_projection } from "../../internal/ordinary-hosted-locus.js";
import { locus_projection_contract_digest } from "./locus.projection.js";
import { decode_hosted_root, encode_hosted_root, make_hosted_registry, HOSTED_MAX_SNAPSHOT_BYTES } from "../livemap/livemap.hosted.js";
import { classify_live_root_mode } from "../livemap/livemap.document.js";
import { validate_hson_schema_graph } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import { admit_portable_hson_node } from "../transform/utils/hson-utils/quid-ingress.js";
import { iterator_event_documents } from "../livemap/livemap.iterator-review.js";
import { interaction_schema_facts_internal, project_authority_interaction_state_internal, project_interaction_state_internal, type AuthorityEventProjection } from "../interactions/interactions.projection.js";
import { INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../../internal/interaction-storage.js";
import { assert_locus_interaction_binding } from "./locus.projection.js";
import type { LocusSessionManager } from "./locus.session.js";
import type { LiveMap } from "../../types/livemap.types.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import { decode_portable_document_stylesheet } from "../../internal/css/portable-document-stylesheet.js";

const clientProjectionIdentity = new WeakMap<object, Readonly<{
  digest: string;
  incarnationId: string;
  systemFeatures: AuthorityProjectionSnapshot["systemFeatures"];
}>>();
/** Scoped admission view of the shared projection family. @internal */
export type ScopedAuthorityProjectionSnapshot = AuthorityProjectionSnapshot;
type ProjectionAdmission = {
  readonly snapshot: ScopedAuthorityProjectionSnapshot;
  libraries: ClientProjectionInstallation["libraries"] | undefined;
  registry?: ClientProjectionInstallation["registry"];
};
const admittedSnapshots = new WeakMap<object, ProjectionAdmission>();
const admittedScopedSnapshots = new WeakMap<object, ProjectionAdmission>();

/** @internal The client contract digest is independent of its local registry. */
export function bind_client_projection_identity_internal(map: object, snapshot: AuthorityProjectionSnapshot, scoped = false): void {
  const admitted = admit_authority_projection_snapshot(snapshot, scoped);
  const previous = clientProjectionIdentity.get(map);
  if (previous !== undefined && previous.incarnationId === admitted.authority.incarnationId
    && previous.digest !== admitted.projectionDigest) fail();
  clientProjectionIdentity.set(map, Object.freeze({ digest: admitted.projectionDigest,
    incarnationId: admitted.authority.incarnationId, systemFeatures: admitted.systemFeatures }));
}

/** Replace a verified Echo contract after an authorized projected fallback. @internal */
export function replace_client_projection_identity_internal(
  map: object, previousDigest: string | undefined, snapshot: AuthorityProjectionSnapshot, scoped = false,
): void {
  const admitted = admit_authority_projection_snapshot(snapshot, scoped);
  if (clientProjectionIdentity.get(map)?.digest !== previousDigest) fail();
  clientProjectionIdentity.set(map, Object.freeze({ digest: admitted.projectionDigest,
    incarnationId: admitted.authority.incarnationId, systemFeatures: admitted.systemFeatures }));
}

/** @internal */
export function client_projection_identity_internal(map: object): string | undefined {
  return clientProjectionIdentity.get(map)?.digest;
}

/** Canonical feature contract supplied by the admitted initial projection. @internal */
export function client_projection_features_internal(map: object): AuthorityProjectionSnapshot["systemFeatures"] | undefined {
  return clientProjectionIdentity.get(map)?.systemFeatures;
}

/** Advance an existing Echo map's session contract without replacing that map. @internal */
export function advance_client_projection_identity_internal(
  map: object,
  incarnationId: string,
  previousDigest: string,
  nextDigest: string,
  systemFeatures: AuthorityProjectionSnapshot["systemFeatures"],
): void {
  const current = clientProjectionIdentity.get(map);
  if (current?.incarnationId !== incarnationId || current.digest !== previousDigest
    || !/^[a-f0-9]{64}$/u.test(nextDigest)) fail();
  clientProjectionIdentity.set(map, Object.freeze({ digest: nextDigest, incarnationId, systemFeatures }));
}

export const AUTHORITY_PROJECTION_SNAPSHOT_FORMAT: "hson-authority-projection-snapshot" = "hson-authority-projection-snapshot";

type Root = Readonly<{ format: "hson-exact-value"; payload: string }>;
type AuthorityProjectionLibrary = ScopedAuthorityProjectionSnapshot["libraries"][number];

function fail(): never { throw new Error("Authority projection snapshot is malformed."); }
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return fail();
  const actual = Reflect.ownKeys(value);
  if (actual.length !== keys.length || actual.some((key) => typeof key !== "string" || !keys.includes(key))) return fail();
  const output: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (property === undefined || !property.enumerable || !("value" in property)) return fail();
    output[key] = property.value;
  }
  return output;
}
function string(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) return fail();
  return value;
}
function array(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) return fail();
  const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > HOSTED_MAX_SNAPSHOT_BYTES
    || Reflect.ownKeys(value).length !== length + 1) return fail();
  const result: unknown[] = [];
  for (let index = 0; index < length; index++) {
    const field = Object.getOwnPropertyDescriptor(value, String(index));
    if (!field?.enumerable || !Object.hasOwn(field, "value")) return fail();
    result.push(field.value);
  }
  return result;
}
function json_utf8_bytes(value: unknown): number {
  if (value === null) return 4;
  if (typeof value === "string") return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  if (typeof value === "number") return String(value).length;
  if (typeof value === "boolean") return value ? 4 : 5;
  if (Array.isArray(value)) return 2 + Math.max(0, value.length - 1)
    + value.reduce<number>((total, item) => total + json_utf8_bytes(item), 0);
  if (typeof value !== "object") return fail();
  const entries = Object.entries(value);
  return 2 + Math.max(0, entries.length - 1)
    + entries.reduce((total, [key, item]) => total + json_utf8_bytes(key) + 1 + json_utf8_bytes(item), 0);
}
function admit_root(value: unknown, mode: import("../../types/livemap.types.js").LiveMapRootMode): Readonly<{ encoded: Root; decoded: HsonNode }> {
  const raw = record(value, ["format", "payload"]);
  if (raw.format !== "hson-exact-value" || typeof raw.payload !== "string") return fail();
  const decoded = decode_hosted_root(raw, HOSTED_MAX_SNAPSHOT_BYTES);
  admit_portable_hson_node(decoded, "authority projection snapshot");
  if (classify_live_root_mode(decoded, mode === "document" ? "document" : "data") !== mode) return fail();
  return { encoded: Object.freeze({ format: "hson-exact-value", payload: raw.payload }), decoded };
}

/** Only traverse decoder-owned portable CSS, never caller storage. */
function freeze_owned_css(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  for (const child of Object.values(value)) freeze_owned_css(child);
  Object.freeze(value);
}

/** Ordinary Document delivery receives assembled content and ordinary Data. @internal */
export function assert_hosted_projection_without_parts(libraries: readonly Pick<AuthorityProjectionLibrary, "validation">[]): void {
  if (libraries.some(entry => Object.hasOwn(entry, "validation"))) {
    throw new Error("Hosted delivery and continuation require assembled Documents and ordinary Data. Governed Part projections require Echo.create.");
  }
}

/** Decode and validate the entire candidate before any client runtime is constructed. */
export function admit_authority_projection_snapshot(input: unknown): AuthorityProjectionSnapshot;
/** Private scoped admission does not widen the public flat contract. @internal */
export function admit_authority_projection_snapshot(input: unknown, scoped: boolean): ScopedAuthorityProjectionSnapshot;
export function admit_authority_projection_snapshot(input: unknown, scoped = false): ScopedAuthorityProjectionSnapshot {
  return admit_projection(input, scoped).snapshot;
}

function admit_projection(input: unknown, scoped: boolean, forInstallation = false): ProjectionAdmission {
  const cache = scoped ? admittedScopedSnapshots : admittedSnapshots;
  let prior: ProjectionAdmission | undefined;
  if (typeof input === "object" && input !== null) {
    prior = cache.get(input);
    // Only this decoder's fully owned frozen outputs are keys.
    if (prior !== undefined && (!forInstallation || prior.libraries !== undefined)) return prior;
  }
  try {
    const value = record(input, ["format", "authority", "revision", "projectionDigest", "libraries", "systemFeatures", "writableDocuments", "system"]);
    const revision = value.revision;
    if (value.format !== AUTHORITY_PROJECTION_SNAPSHOT_FORMAT || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) return fail();
    const binding = record(value.authority, ["logicalMapId", "incarnationId"]);
    const authority = Object.freeze({ logicalMapId: string(binding.logicalMapId), incarnationId: string(binding.incarnationId) });
    const digest = string(value.projectionDigest);
    if (!/^[a-f0-9]{64}$/.test(digest)) return fail();
    const names = new Set<string>();
    const schemas = new Map<string, HsonSchemaFacts>();
    const installed: Array<ClientProjectionInstallation["libraries"][number]> = [];
    const libraries = array(value.libraries).map((candidate): AuthorityProjectionLibrary => {
      const candidateMode = typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "mode")
        ? Reflect.get(candidate, "mode") : undefined;
      const entry = record(candidate, candidateMode === "document"
        ? ["name", "mode", "schema", "schemaDigest", "rootCodec", "root", "css", ...(typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "validation") ? ["validation"] : []), ...(typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "quads") ? ["quads"] : []), ...(scoped && typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "scopes") ? ["scopes"] : [])]
        : ["name", "mode", "schema", "schemaDigest", "rootCodec", "root", ...(typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "validation") ? ["validation"] : [])]);
      const name = string(entry.name);
      if (names.has(name)) return fail();
      names.add(name);
      const mode = entry.mode;
      if (mode !== "data-object" && mode !== "data-array" && mode !== "data-string" && mode !== "data-number" && mode !== "data-boolean" && mode !== "data-null" && mode !== "document") return fail();
      const suppliedSchema = string(entry.schema);
      let schema = schemas.get(suppliedSchema);
      if (schema === undefined) {
        schema = qualify_portable_schema(suppliedSchema);
        schemas.set(suppliedSchema, schema);
      }
      const schemaSource: HsonSchemaData = schema.toHson();
      const schemaDigest = hson_schema_digest(schema);
      if (entry.schemaDigest !== schemaDigest || entry.rootCodec !== "hson-exact-value") return fail();
      const quadInput = own_document_quads(entry);
      if (Object.hasOwn(entry, "quads") && quadInput === undefined) return fail();
      const { encoded, decoded } = admit_root(entry.root, mode);
      validate_hson_schema_graph(schema, decoded);
      const validation = own_data_library_validation(entry);
      if (validation !== undefined) validate_data_library(decoded, mode, validation);
      const quads = quadInput === undefined ? undefined : decode_document_quads(quadInput, decoded, mode);
      const scopeInput = own_document_scopes(entry);
      const scopedState = scopeInput === undefined ? undefined
        : qualify_document_scoped_companions(decoded, scopeInput, entry.css);
      const css = mode === "document" ? decode_portable_document_stylesheet(entry.css) : undefined;
      if (scopedState === undefined && css !== undefined) assert_document_css_subjects(quads, css);
      freeze_owned_css(css);
      installed.push(Object.freeze({ __proto__: null, name, mode, schema, root: decoded,
        ...(validation === undefined ? {} : { validation }),
        ...(quads === undefined ? {} : { quads }),
        ...(scopedState === undefined ? {} : { scopes: scopedState.scopes }),
        ...(css === undefined ? {} : { css }) }));
      return Object.freeze({ name, mode, schema: schemaSource, schemaDigest, rootCodec: "hson-exact-value",
        root: encoded,
        ...(validation === undefined ? {} : { validation }),
        ...(quads === undefined ? {} : { quads }),
        ...(scopedState === undefined ? {} : { scopes: scopedState.scopes }),
        ...(css === undefined ? {} : { css }) });
    });
    if (libraries.some((entry, index) => index > 0 && libraries[index - 1]!.name.localeCompare(entry.name) >= 0)) return fail();
    const systemFeatures: LocusProjectionSystemFeature[] = [];
    for (const feature of array(value.systemFeatures)) {
      if (feature !== "interactions" || systemFeatures.length > 0) return fail();
      systemFeatures.push(feature);
    }
    const writableDocuments: string[] = [];
    for (const name of array(value.writableDocuments)) {
      if (typeof name !== "string" || !libraries.some((entry) => entry.name === name && entry.mode === "document")
        || (writableDocuments.length > 0 && writableDocuments[writableDocuments.length - 1]!.localeCompare(name) >= 0)) return fail();
      writableDocuments.push(name);
    }
    const includedDocuments = new Set(libraries.filter((entry) => entry.mode === "document").map((entry) => entry.name));
    let system: AuthorityProjectionSnapshot["system"] = null;
    if (systemFeatures.length === 1) {
      const state = record(value.system, ["interactions"]);
      const { encoded, decoded } = admit_root(state.interactions, "data-object");
      const projected = project_interaction_state_internal(decoded, includedDocuments);
      if (encode_hosted_root(projected, HOSTED_MAX_SNAPSHOT_BYTES).payload !== encoded.payload) return fail();
      system = Object.freeze({ interactions: encoded });
      installed.push(Object.freeze({ __proto__: null, name: INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME,
        mode: "data-object", scope: "hson-internal", root: decoded, schema: interaction_schema_facts_internal() }));
    } else if (value.system !== null) return fail();
    const contract = libraries.map(({ root: _root, css: _css, ...entry }) => { delete entry.quads; delete entry.scopes; return entry; });
    if (locus_projection_contract_digest(authority, contract, systemFeatures, writableDocuments) !== digest) return fail();
    const snapshot: ScopedAuthorityProjectionSnapshot = Object.freeze({ format: AUTHORITY_PROJECTION_SNAPSHOT_FORMAT,
      authority, revision, projectionDigest: digest, libraries: Object.freeze(libraries),
      systemFeatures: Object.freeze(systemFeatures),
      writableDocuments: Object.freeze(writableDocuments), system });
    if (json_utf8_bytes(snapshot) > HOSTED_MAX_SNAPSHOT_BYTES) return fail();
    if (prior !== undefined) {
      prior.libraries = Object.freeze(installed);
      return prior;
    }
    const admission: ProjectionAdmission = { snapshot, libraries: Object.freeze(installed) };
    cache.set(snapshot, admission);
    return admission;
  } catch { return fail(); }
}

/** @internal Fingerprint mutable projected contents separately from the scope contract. */
export function authority_projection_state_fingerprint_internal(input: AuthorityProjectionSnapshot, scoped = false): string {
  const snapshot = admit_authority_projection_snapshot(input, scoped);
  return sha256_sync(JSON.stringify({
    libraries: snapshot.libraries.map((entry) => ({
      name: entry.name,
      root: entry.root.payload,
      ...(entry.scopes === undefined ? {} : { scopes: entry.scopes }),
      ...(own_document_quads(entry) === undefined ? {} : { quads: own_document_quads(entry) }),
      ...(entry.mode === "document" ? { css: entry.css } : {}),
    })),
    system: snapshot.system,
  }));
}

/** Capture the already-authorized subset directly from one synchronous map revision. @internal */
export function capture_selected_authority_projection_snapshot(
  map: LiveMap,
  effective: LocusEffectiveProjection,
  scoped = false,
  eventProjection?: AuthorityEventProjection,
): ScopedAuthorityProjectionSnapshot {
  try {
    const aggregate = internal_livemap_aggregate_authority(map);
    assert_locus_interaction_binding(aggregate.hostedRegistry());
    const includedDocuments = new Set(effective.libraries.filter((entry) => entry.mode === "document").map((entry) => entry.name));
    const selected = aggregate.captureSelectedHosted(
      effective.libraries.map((entry) => entry.name), effective.hasSystemFeature("interactions"), scoped,
      root => project_authority_interaction_state_internal(root,
        iterator_event_documents(includedDocuments, aggregate.iteratorEventSources(), effective.includesLibrary), eventProjection));
    if (selected.authority.logicalMapId !== effective.authority.logicalMapId
      || selected.authority.incarnationId !== effective.authority.incarnationId) return fail();
    const libraries: AuthorityProjectionLibrary[] = effective.libraries.map((contract, index) => {
      const captured = selected.libraries[index];
      if (captured?.name !== contract.name) return fail();
      return Object.freeze({ ...contract, root: captured.root,
        ...(own_document_scopes(captured) === undefined ? {} : { scopes: decode_document_scoped_library({ root: decode_hosted_root(captured.root, HOSTED_MAX_SNAPSHOT_BYTES), scopes: own_document_scopes(captured), css: captured.css }).scopes }),
        ...(own_document_quads(captured) === undefined ? {} : { quads: own_document_quads(captured) }),
        ...(contract.mode === "document" ? { css: captured.css } : {}) });
    });
    const system = selected.system === null ? null : Object.freeze({ interactions: selected.system });
    return admit_authority_projection_snapshot(Object.freeze({ format: AUTHORITY_PROJECTION_SNAPSHOT_FORMAT,
      authority: selected.authority, revision: selected.revision, projectionDigest: effective.digest,
      libraries, systemFeatures: effective.systemFeatures,
      writableDocuments: effective.writableDocuments, system,
    }), scoped);
  } catch { return fail(); }
}

/** Use the original selected cut for automatic ignition, where no browser registry is supplied. @internal */
export function omit_automatic_event_outcomes_internal(snapshot: AuthorityProjectionSnapshot): AuthorityProjectionSnapshot {
  const events = snapshot.system?.interactions;
  if (events === undefined) return snapshot;
  const documents = new Set(snapshot.libraries.filter(entry => entry.mode === "document").map(entry => entry.name));
  const interactions = encode_hosted_root(project_authority_interaction_state_internal(
    decode_hosted_root(events, HOSTED_MAX_SNAPSHOT_BYTES), documents, "automatic"), HOSTED_MAX_SNAPSHOT_BYTES);
  return interactions.payload === events.payload ? snapshot : Object.freeze({ ...snapshot, system: Object.freeze({ interactions }) });
}

/** Capture once, then consume the session's immutable Step 6A scope. @internal */
export function capture_locus_session_authority_projection_snapshot(
  map: LiveMap,
  sessions: LocusSessionManager,
  sessionId: string,
  scoped = false,
): AuthorityProjectionSnapshot {
  try {
    const effective = sessions.projection(sessionId);
    if (effective === undefined) return fail();
    const scope = sessions.ordinary_scope(sessionId);
    return capture_selected_authority_projection_snapshot(map, effective, scoped,
      scope === undefined ? undefined : ordinary_event_projection(scope));
  } catch { return fail(); }
}

function projection_registry(admission: ProjectionAdmission): ClientProjectionInstallation["registry"] {
  if (admission.registry !== undefined) return admission.registry;
  if (admission.libraries === undefined) return fail();
  return admission.registry = make_hosted_registry(admission.libraries);
}

/** @internal */
export function client_projection_registry_internal(input: unknown, scoped = false): ClientProjectionInstallation["registry"] {
  return projection_registry(admit_projection(input, scoped));
}

/** Hand the decoded material to one installation. Keep only the wire and registry afterwards. @internal */
export function client_projection_installation_internal(input: unknown, scoped = false): ClientProjectionInstallation {
  const admission = admit_projection(input, scoped, true);
  const { snapshot, libraries } = admission;
  if (libraries === undefined) return fail();
  const registry = projection_registry(admission);
  admission.libraries = undefined;
  return register_client_projection_installation({ authority: snapshot.authority, revision: snapshot.revision, registry, libraries });
}

/** Project the same admitted state for callers of the existing portable replacement path. @internal */
export function authority_projection_as_client_composition_internal(input: AuthorityProjectionSnapshot, scoped = false): PortableAggregateSnapshot {
  const snapshot = admit_authority_projection_snapshot(input, scoped);
  const registry = client_projection_registry_internal(snapshot, scoped);
  const libraries = snapshot.libraries.map((entry) => Object.freeze({
    name: entry.name, mode: entry.mode, schema: entry.schema, schemaDigest: entry.schemaDigest, root: entry.root,
    ...(entry.scopes === undefined ? {} : { scopes: entry.scopes }),
    ...(own_document_quads(entry) === undefined ? {} : { quads: own_document_quads(entry) }),
    ...(entry.mode === "document" ? { css: entry.css } : {}),
  }));
  if (snapshot.system !== null) {
    const entry = registry.libraries.at(-1)!;
    libraries.push(Object.freeze({ name: entry.name, mode: entry.mode, schema: entry.schema,
      schemaDigest: entry.schemaDigest, root: snapshot.system.interactions }));
  }
  return Object.freeze({ format: "hson-portable-aggregate-snapshot", authority: snapshot.authority,
    revision: snapshot.revision, registry, registryDigest: registry.digest, libraries: Object.freeze(libraries) });
}

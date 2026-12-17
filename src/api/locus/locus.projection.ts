import { INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../../internal/interaction-storage.js";
import { interaction_schema_facts_internal } from "../interactions/interactions.projection.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { hson_schema_digest, hson_schema_source_digest } from "../schema/hson-schema.js";
import type {
  LocusConnectionContext,
  LocusLibraryCatalogEntry,
  LocusLocalInitializer,
  LocusProjectionAuthorization,
  LocusProjectionAuthorizer,
  LocusProjectionSystemFeature,
  LocusRequestedProjection,
} from "../../types/locus.types.js";
import type { HostedAuthorityFence, HostedRegistry, HostedRegistryEntry } from "../livemap/livemap.hosted.js";

import { locus_local_initializer_digest, make_locus_application_catalog, type LocusApplicationCatalog } from "./locus.local-initializer.js";
import type { LiveMap } from "../../types/livemap.types.js";
import type { OrdinaryAccess, OrdinaryAccessDecision, OrdinaryDocumentScope } from "../../internal/ordinary-hosted-locus.js";

/** Nominal hosted client egress is governed by the stored session projection. */
export const HOSTED_PROJECTION_EGRESS_COMPLETE = true;

export class LocusProjectionUnavailableError extends Error {
  readonly code = "LOCUS_PROJECTION_UNAVAILABLE";
  constructor() {
    super("Requested client projection is unavailable.");
    this.name = "LocusProjectionUnavailableError";
  }
}

export type LocusProjectedLibraryContract = Readonly<Pick<HostedRegistryEntry, "name" | "mode" | "schema" | "schemaDigest" | "rootCodec"> & {
  /** Portable internal data-Library contract. @internal */
  validation?: "hson-part-collection-v1";
}>;

/** This object contains only included client contract data; it never carries policy or hidden names. */
export type LocusEffectiveProjection = Readonly<{
  authority: HostedAuthorityFence;
  libraries: readonly LocusProjectedLibraryContract[];
  local: readonly LocusLocalInitializer[];
  initializerDigest: string;
  compositionDigest: string;
  /** Reviewed plan digest for one independently authorized closed execution lane. */
  standingExecution?: string;
  informationLibraries?: readonly string[];
  eventInformation?: false;
  eventContinuity?: true;
  systemFeatures: readonly LocusProjectionSystemFeature[];
  writableDocuments: readonly string[];
  digest: string;
  includesLibrary: (name: string) => boolean;
  includesLocal: (name: string) => boolean;
  canAuthorDocument: (name: string) => boolean;
  hasSystemFeature: (feature: LocusProjectionSystemFeature) => boolean;
}>;

// Only this module's fully materialized immutable contracts may back reuse.
// Object.freeze alone does not establish internal projection ownership.
const effective_projections = new WeakSet<LocusEffectiveProjection>();
const standingQuerySources = new WeakMap<LocusEffectiveProjection, readonly string[]>();

/** @internal Recognize a contract minted by the projection owner. */
export function is_locus_effective_projection_internal(value: LocusEffectiveProjection): boolean {
  return effective_projections.has(value);
}

export type LocusHostedProjectionPolicy = Readonly<{
  registry: HostedRegistry;
  authority: HostedAuthorityFence;
  ownership: ReadonlyMap<string, "private" | "shared">;
  local: ReadonlyMap<string, LocusLocalInitializer>;
  defaultProjection?: LocusRequestedProjection;
  authorizeProjection?: LocusProjectionAuthorizer;
  /** Install a prevalidated hosted batch before the authority publishes it. @internal */
  installRuntimeOwnership: (entries: readonly Readonly<{ name: string; ownership: "private" | "shared" }>[], registry: HostedRegistry) => void;
  retireRuntimeOwnership: (names: ReadonlySet<string>, registry: HostedRegistry) => void;
}>;

/** A full authority registry always includes exactly one canonical interaction binding. @internal */
export function assert_locus_interaction_binding(registry: HostedRegistry): void {
  const bindings = registry.libraries.filter(entry => entry.scope === "hson-internal");
  const binding = bindings[0];
  if (bindings.length !== 1 || binding?.name !== INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME
    || binding.mode !== "data-object" || binding.rootCodec !== "hson-exact-value"
    || binding.schemaDigest !== hson_schema_digest(interaction_schema_facts_internal())
    || hson_schema_source_digest(binding.schema) !== binding.schemaDigest) {
    throw new Error("Locus authority lacks the required canonical interaction binding.");
  }
}

/** Validate deployment policy against the restored/current application registry. */
export function make_locus_hosted_projection_policy(
  registry: HostedRegistry,
  authority: HostedAuthorityFence,
  libraryEntries: readonly LocusLibraryCatalogEntry[],
  defaultProjection?: LocusRequestedProjection,
  authorizeProjection?: LocusProjectionAuthorizer,
  map?: LiveMap,
): LocusHostedProjectionPolicy {
  assert_locus_interaction_binding(registry);
  const catalog = map === undefined ? (() => {
    if (!Array.isArray(libraryEntries) || libraryEntries.some((entry) => entry.ownership === "local")) {
      throw new Error("Local initializer catalog validation requires its Locus map.");
    }
    const application = new Set(registry.libraries.filter((entry) => entry.scope !== "hson-internal").map((entry) => entry.name));
    const ownership = new Map<string, "private" | "shared">();
    for (const entry of libraryEntries) {
      if (typeof entry !== "object" || entry === null || typeof entry.name !== "string"
        || !application.has(entry.name) || ownership.has(entry.name)
        || (entry.ownership !== "private" && entry.ownership !== "shared")) {
        throw new Error("Locus application library catalog is invalid.");
      }
      ownership.set(entry.name, entry.ownership);
    }
    for (const name of application) if (!ownership.has(name)) throw new Error(`Locus application library catalog is missing ${JSON.stringify(name)}.`);
    return Object.freeze({ ownership, local: new Map<string, LocusLocalInitializer>() });
  })() : make_locus_application_catalog(map, libraryEntries, registry);
  if (authorizeProjection !== undefined && typeof authorizeProjection !== "function") {
    throw new Error("Hosted Locus projection authorizer must be a function.");
  }
  const qualifiedDefault = defaultProjection === undefined ? undefined : normalize_request(defaultProjection);
  let currentRegistry = registry;
  return Object.freeze({ get registry() { return currentRegistry; }, authority: Object.freeze({ ...authority }),
    ownership: catalog.ownership, local: catalog.local,
    ...(qualifiedDefault === undefined ? {} : { defaultProjection: qualifiedDefault }),
    ...(authorizeProjection === undefined ? {} : { authorizeProjection }),
    installRuntimeOwnership(entries, nextRegistry: HostedRegistry) {
      // The caller validates the entire policy before admission. This install
      // runs in the prepared transition's publication boundary and cannot fail.
      for (const entry of entries) catalog.ownership.set(entry.name, entry.ownership);
      currentRegistry = nextRegistry;
    },
    retireRuntimeOwnership(names, nextRegistry) {
      for (const name of names) catalog.ownership.delete(name);
      currentRegistry = nextRegistry;
    },
  });
}

/** Validate a complete per-library hosted classification before admitting topology. */
export function runtime_locus_ownership_entries(
  names: readonly string[],
  values: Readonly<Record<string, "private" | "shared">> | undefined,
): readonly Readonly<{ name: string; ownership: "private" | "shared" }>[] {
  const requested = values ?? {};
  if (typeof requested !== "object" || requested === null || Array.isArray(requested)) {
    throw new Error("Hosted ownership must be a per-Library record.");
  }
  const candidates = new Set(names);
  const explicit = new Map<string, "private" | "shared">();
  for (const name of Reflect.ownKeys(requested)) {
    if (typeof name !== "string") throw new Error("Hosted ownership contains an invalid Library name.");
    if (!candidates.has(name)) throw new Error(`Hosted ownership names an unknown Library ${JSON.stringify(name)}.`);
    const descriptor = Object.getOwnPropertyDescriptor(requested, name);
    if (descriptor === undefined || !("value" in descriptor)
      || (descriptor.value !== "private" && descriptor.value !== "shared")) {
      throw new Error(`Hosted ownership is invalid for ${JSON.stringify(name)}.`);
    }
    explicit.set(name, descriptor.value);
  }
  return Object.freeze(names.map((name) => {
    const ownership = explicit.get(name) ?? "private";
    return Object.freeze({ name, ownership });
  }));
}

const EMPTY_REQUEST: LocusRequestedProjection = Object.freeze({ libraries: Object.freeze([]) });
const EMPTY_GRANT: LocusProjectionAuthorization = Object.freeze({});

function normalize_names(input: unknown): readonly string[] {
  if (!Array.isArray(input) || input.some((name) => typeof name !== "string" || name.length === 0)) {
    throw new LocusProjectionUnavailableError();
  }
  return Object.freeze([...new Set(input)].sort());
}

function normalize_features(input: unknown): readonly LocusProjectionSystemFeature[] {
  if (input === undefined) return Object.freeze([]);
  if (!Array.isArray(input) || input.some((feature) => feature !== "interactions")) {
    throw new LocusProjectionUnavailableError();
  }
  return Object.freeze([...new Set(input)].sort());
}

function normalize_request(input: LocusRequestedProjection): LocusRequestedProjection {
  if (typeof input !== "object" || input === null || Array.isArray(input)
    || Reflect.ownKeys(input).some(key => key !== "libraries" && key !== "systemFeatures")) {
    throw new LocusProjectionUnavailableError();
  }
  const libraries = normalize_names(input.libraries);
  return Object.freeze({
    libraries,
    systemFeatures: normalize_features(input.systemFeatures),
  });
}

/** Freeze a caller's requested scope before it enters queued authorization. @internal */
export function snapshot_locus_requested_projection(input: LocusRequestedProjection): LocusRequestedProjection {
  return normalize_request(input);
}

function authorized_names(input: unknown): ReadonlySet<string> { return new Set(normalize_names(input ?? [])); }

/** Normalize the application decision at the authority, before it can affect any grant. */
export async function decide_ordinary_access(access: OrdinaryAccess, document: string,
  connection?: LocusConnectionContext): Promise<OrdinaryAccessDecision> {
  try {
    const { read, discloseEvents, execute } = await access.decide(document, connection?.principalId);
    if (typeof read !== "boolean" || (discloseEvents !== undefined && typeof discloseEvents !== "boolean")) {
      throw new LocusProjectionUnavailableError();
    }
    return { read, discloseEvents, execute: normalize_names(execute ?? []) };
  } catch {
    throw new LocusProjectionUnavailableError();
  }
}

/** Called before session creation; no session exists if normalization or authorization fails. */
export function normalize_locus_effective_projection(
  policy: LocusHostedProjectionPolicy,
  request: LocusRequestedProjection | undefined,
  connection?: LocusConnectionContext,
  ordinary?: OrdinaryDocumentScope,
): LocusEffectiveProjection | Promise<LocusEffectiveProjection> {
  if (ordinary?.access !== undefined) return normalize_ordinary_projection(policy, request, connection, ordinary, ordinary.access);
  const requested = request == null ? policy.defaultProjection ?? EMPTY_REQUEST : normalize_request(request);
  const localExecution = ordinary?.localExecution;
  const decision = policy.authorizeProjection === undefined || (requested.libraries.length === 0 && (requested.systemFeatures?.length ?? 0) === 0)
    ? EMPTY_GRANT
    : policy.authorizeProjection(Object.freeze({ requested, ...policy.authority,
      ...(connection === undefined ? {} : { connection }),
      ...(localExecution?.offer.names.length ? { localActions: localExecution.offer } : {}),
      ...(localExecution?.eventContinuity ? { eventContinuity: Object.freeze({
        document: localExecution.offer.document, route: localExecution.offer.route,
      }) } : {}),
    }));
  const materialize = (grant: LocusProjectionAuthorization) =>
    materialize_effective_projection(policy, requested, grant, localExecution);
  return decision instanceof Promise ? decision.then(materialize) : materialize(decision);
}

export async function normalize_ordinary_projection(policy: LocusHostedProjectionPolicy, request: LocusRequestedProjection | undefined,
  connection: LocusConnectionContext | undefined, scope: OrdinaryDocumentScope, access: OrdinaryAccess,
  admittedDecision?: OrdinaryAccessDecision): Promise<LocusEffectiveProjection> {
  const requested = request === undefined ? EMPTY_REQUEST : normalize_request(request);
  const document = scope.document;
  if (!requested.libraries.includes(document) || policy.ownership.get(document) !== "shared"
    || !policy.registry.libraries.some(entry => entry.name === document && entry.mode === "document")) {
    return materialize_effective_projection(policy, EMPTY_REQUEST, EMPTY_GRANT);
  }
  const decision = admittedDecision ?? await decide_ordinary_access(access, document, connection);
  if (!decision.read) return materialize_effective_projection(policy, EMPTY_REQUEST, EMPTY_GRANT);

  const eligibleEvents = access.eventActions.length !== 0 && requested.systemFeatures?.includes("interactions") === true;
  const proposal: LocusRequestedProjection = Object.freeze({ libraries: Object.freeze([document]),
    systemFeatures: Object.freeze<LocusProjectionSystemFeature[]>(eligibleEvents && decision.discloseEvents === true ? ["interactions"] : []) });
  const ceiling = policy.authorizeProjection === undefined ? proposal : await policy.authorizeProjection(Object.freeze({
    requested: proposal, ...policy.authority, ...(connection === undefined ? {} : { connection }),
  }));
  const effective = materialize_effective_projection(policy, proposal, {
    libraries: ceiling.libraries, systemFeatures: ceiling.systemFeatures,
  });
  if (effective.includesLibrary(document) && eligibleEvents && decision.discloseEvents !== false
    && !effective.hasSystemFeature("interactions")) scope.onEventOmitted?.();
  return effective;
}

function materialize_effective_projection(
  policy: LocusHostedProjectionPolicy,
  requested: LocusRequestedProjection,
  grant: LocusProjectionAuthorization,
  localExecution?: OrdinaryDocumentScope["localExecution"],
): LocusEffectiveProjection {
  if (typeof grant !== "object" || grant === null) throw new LocusProjectionUnavailableError();
  const allowed = authorized_names(grant.libraries);
  const allowedFeatures = new Set(normalize_features(grant.systemFeatures));
  const allowedWritable = authorized_names(grant.writableDocuments);
  const requestedNames = new Set(requested.libraries);
  const granted = policy.registry.libraries
    .filter((entry) => entry.scope !== "hson-internal"
      && requestedNames.has(entry.name)
      && policy.ownership.get(entry.name) === "shared"
      && allowed.has(entry.name))
    .map((entry): LocusProjectedLibraryContract => {
      // Reconstruct the included Schema from its own source. No library resolver or
      // excluded registry entry participates in the client contract.
      try {
        if (hson_schema_source_digest(entry.schema) !== entry.schemaDigest) throw new Error("Schema contract differs.");
      } catch {
        throw new LocusProjectionUnavailableError();
      }
      return Object.freeze({
        name: entry.name, mode: entry.mode, schema: entry.schema, schemaDigest: entry.schemaDigest, rootCodec: entry.rootCodec,
        ...(entry.validation === undefined ? {} : { validation: entry.validation }),
      });
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const inputs = localExecution?.offer.inputs;
  const sources = new Set(inputs);
  const included = inputs === undefined ? granted : granted.filter(entry => !sources.has(entry.name));
  const local = Object.freeze([...policy.local.values()]
    .filter((entry) => requestedNames.has(entry.name) && allowed.has(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name)));
  const features = Object.freeze((requested.systemFeatures ?? []).filter((feature) => allowedFeatures.has(feature)));
  const writable = Object.freeze(included.filter((entry) => entry.mode === "document" && allowedWritable.has(entry.name)).map((entry) => entry.name));
  const hasOrdinaryDocument = included.length === 1 && included[0].mode === "document"
    && included[0].name === localExecution?.offer.document;
  const hasInput = (name: string) => granted.some(entry => entry.name === name && entry.mode !== "document" && entry.validation === undefined);
  const standingExecution = localExecution?.offer.names.length && hasOrdinaryDocument
    && Object.hasOwn(grant, "localActions") && grant.localActions === true && inputs?.every(hasInput)
    ? localExecution.plan : undefined;
  const eventInformation = hasOrdinaryDocument && grant.eventInformation === false ? false : undefined;
  const informationLibraries = eventInformation !== false && hasOrdinaryDocument && features.includes("interactions")
    ? localExecution?.informationLibraries?.filter(hasInput).sort() : undefined;
  return materialize_contract(policy.authority, Object.freeze(included), local, features, writable,
    standingExecution, inputs, informationLibraries, eventInformation,
    hasOrdinaryDocument && localExecution?.eventContinuity && features.includes("interactions")
      && Object.hasOwn(grant, "eventContinuity") && grant.eventContinuity === true ? true : undefined);
}

/** Remove only retired authority Libraries from an already authorized grant. @internal */
export function withdraw_locus_libraries(effective: LocusEffectiveProjection, names: ReadonlySet<string>): LocusEffectiveProjection {
  const libraries = effective.libraries.filter(entry => !names.has(entry.name));
  const queryWithdrawn = standingQuerySources.get(effective)?.some(name => names.has(name));
  const informationLibraries = libraries.length === effective.libraries.length
    ? effective.informationLibraries?.filter(name => !names.has(name)) : undefined;
  if (libraries.length === effective.libraries.length && !queryWithdrawn
    && informationLibraries?.length === effective.informationLibraries?.length) return effective;
  return materialize_contract(effective.authority, Object.freeze(libraries), effective.local, effective.systemFeatures,
    Object.freeze(effective.writableDocuments.filter(name => !names.has(name))), undefined, undefined, informationLibraries, effective.eventInformation,
    libraries.length === effective.libraries.length ? effective.eventContinuity : undefined);
}

/** Intersect authorized scope with the ordinary hosted receiver's registered capabilities. */
export function hosted_delivery_projection(effective: LocusEffectiveProjection): LocusEffectiveProjection {
  const eligibleLibrary = (entry: LocusProjectedLibraryContract) => entry.validation === undefined;
  const eligibleLocal = (entry: LocusLocalInitializer) => entry.validation === undefined && entry.mode !== "document";
  if (effective.libraries.every(eligibleLibrary) && effective.local.every(eligibleLocal)) return effective;
  return materialize_contract(effective.authority, Object.freeze(effective.libraries.filter(eligibleLibrary)),
    Object.freeze(effective.local.filter(eligibleLocal)),
    effective.systemFeatures, effective.writableDocuments,
    effective.libraries.every(eligibleLibrary) ? effective.standingExecution : undefined, standingQuerySources.get(effective),
    effective.libraries.every(eligibleLibrary) ? effective.informationLibraries : undefined, effective.eventInformation,
    effective.libraries.every(eligibleLibrary) ? effective.eventContinuity : undefined);
}

function materialize_contract(
  authority: HostedAuthorityFence,
  included: LocusEffectiveProjection["libraries"],
  local: LocusEffectiveProjection["local"],
  features: LocusEffectiveProjection["systemFeatures"],
  writable: LocusEffectiveProjection["writableDocuments"],
  standingExecution?: string,
  querySources?: readonly string[],
  informationLibraries?: readonly string[],
  eventInformation?: false,
  eventContinuity?: true,
): LocusEffectiveProjection {
  const includedNames = new Set(included.map((entry) => entry.name));
  const localNames = new Set(local.map((entry) => entry.name));
  const initializerDigest = locus_local_initializer_digest(local);
  // The canonical digest input has no root, revision, policy, or excluded registry topology.
  const digest = locus_projection_contract_digest(authority, included, features, writable);
  const information = { ...(informationLibraries === undefined ? {} : {informationLibraries: Object.freeze(informationLibraries)}),
    ...(eventInformation === undefined ? {} : {eventInformation}), ...(eventContinuity ? {eventContinuity} : {}) };
  const compositionDigest = sha256_sync(JSON.stringify({ format: "locus-session-composition", digest, initializerDigest,
    ...(standingExecution === undefined ? {} : { standingExecution }), ...information }));
  const effective: LocusEffectiveProjection = Object.freeze({ authority, libraries: included, local, initializerDigest, compositionDigest,
    ...(standingExecution === undefined ? {} : { standingExecution }), ...information,
    systemFeatures: features, writableDocuments: writable, digest,
    includesLibrary: (name: string) => includedNames.has(name),
    includesLocal: (name: string) => localNames.has(name),
    canAuthorDocument: (name: string) => writable.includes(name),
    hasSystemFeature: (feature: LocusProjectionSystemFeature) => features.includes(feature),
  });
  effective_projections.add(effective);
  if (standingExecution !== undefined && querySources?.length) standingQuerySources.set(effective, querySources);
  return effective;
}

/** The Step 6A digest definition, also used to admit a decoded Step 6B contract. @internal */
export function locus_projection_contract_digest(
  authority: HostedAuthorityFence,
  libraries: readonly LocusProjectedLibraryContract[],
  systemFeatures: readonly LocusProjectionSystemFeature[],
  writableDocuments: readonly string[],
): string {
  return sha256_sync(JSON.stringify({ format: "locus-effective-projection", authority,
    libraries: libraries.map((entry) => ({ name: entry.name, mode: entry.mode, schemaDigest: entry.schemaDigest, rootCodec: entry.rootCodec,
      ...(entry.validation === undefined ? {} : { validation: entry.validation }) })),
    systemFeatures, writableDocuments,
  }));
}

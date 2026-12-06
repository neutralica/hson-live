import type { DocumentAuthoring } from "../livemap/livemap.document.authoring.js";
import { validate_interaction_state_internal } from "../interactions/interactions.projection.js";
import { validate_interaction_subjects } from "../../internal/interaction-path-maintenance.js";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../../internal/interaction-storage.js";
import { ordered_projected_array, ordered_projected_object } from "../../core/ordered-projected-value.js";
import { projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import { resolve_document_path } from "../livemap/livemap.document.path.js";
import { is_ordinary_element_node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import { decode_document_scoped_library } from "../livemap/livemap.document.scoped-portable.js";
import { assert_hson_identifier_name } from "../../core/hson-name.js";
import { own_data_library_validation, validate_data_library } from "../livemap/livemap.parts.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { hson_schema_digest } from "../schema/hson-schema.js";
import type {
  LocusLibraryCatalogEntry,
  LocusLocalInitializer,
} from "../../types/locus.projection.types.js";
import type { LocusSessionNow } from "../../types/locus.core.types.js";
import type { LiveMap } from "../../types/livemap.types.js";
import type { DocumentCssRecord } from "../../types/document-css.types.js";
import { decode_document_quads, assert_portable_document_css_correspondence } from "../livemap/livemap.document.quad.js";
import { HsonSchema } from "../schema/hson-schema.js";
import {
  type CanonicalLibraryDefinition,
  add_client_local_libraries_internal,
} from "../livemap/livemap.libraries.js";
import { hsonLiveMap as localLiveMap } from "../livemap/livemap.facade.js";
import {
  decode_hosted_root,
  encode_hosted_root,
  HOSTED_MAX_SNAPSHOT_BYTES,
} from "../livemap/livemap.hosted.js";
import { classify_live_root_mode } from "../livemap/livemap.document.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import { admit_portable_hson_node } from "../transform/utils/hson-utils/quid-ingress.js";
import { validate_hson_schema_graph } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import { admit_authority_projection_snapshot } from "./locus.authority-projection-snapshot.js";
import { assert_css_declaration_syntax } from "../../internal/css/declaration-syntax.js";
import { canonical_css_selector } from "../../internal/css/relative-selector.js";
import {
  decode_portable_document_stylesheet,
  encode_portable_document_stylesheet,
  empty_portable_document_stylesheet,
} from "../../internal/css/portable-document-stylesheet.js";

function requires_local_source_authoring(seed: LocusLocalInitializer): boolean {
  return seed.mode === "document" || seed.validation !== undefined;
}

/** Ordinary hosted Documents only install independently owned Data seeds. @internal */
export function assert_hosted_data_initializers_internal(seeds: readonly LocusLocalInitializer[]): void {
  if (seeds.some(requires_local_source_authoring)) {
    throw new Error("Scout and hosted continuation require local Data seeds. Local Document and governed Part seeds require Echo.create.");
  }
}

export type LocusApplicationCatalog = Readonly<{
  ownership: Map<string, "private" | "shared">;
  local: Map<string, LocusLocalInitializer>;
}>;

type LocalSeedContract = Readonly<Pick<LocusLocalInitializer, "mode" | "schemaDigest" | "validation">>;
const clientLocalSeedContracts = new WeakMap<LiveMap, Map<string, LocalSeedContract>>();

function freeze_portable_value<T extends object>(value: T): Readonly<T> {
  for (const child of Object.values(value)) {
    if (typeof child === "object" && child !== null) freeze_portable_value(child);
  }
  return Object.freeze(value);
}

function canonical_local_css(input: unknown): import("../../types/document-css.types.js").DocumentCssRecord {
  const stylesheet = decode_portable_document_stylesheet(input);
  // Local initializer admission validates structured records without parsing
  // or rewriting opaque text contributions.
  const validateDeclarations = (declarations: Readonly<Record<string, string>>): void => {
    for (const [property, value] of Object.entries(declarations)) assert_css_declaration_syntax(property, value);
  };
  for (const rule of stylesheet.rules) {
    canonical_css_selector(rule.selector);
    validateDeclarations(rule.declarations);
  }
  for (const definition of stylesheet.keyframes) for (const step of definition.steps) validateDeclarations(step.decls);
  for (const property of stylesheet.properties) if (property.init !== undefined) {
    assert_css_declaration_syntax("initial-value", property.init);
  }
  return freeze_portable_value(encode_portable_document_stylesheet(stylesheet));
}

function canonical_local_interactions(input: unknown, name: string, root: HsonNode, document: boolean) {
  if (input === undefined) return undefined;
  const descriptors = validate_interaction_state_internal(decode_hosted_root(input, HOSTED_MAX_SNAPSHOT_BYTES));
  if (!document || descriptors.length === 0) throw new Error("Local initializer interactions require a Document Library and nonempty descriptors.");
  validate_interaction_subjects(ordered_projected_array(descriptors), library => library === name, (_library, path) => {
    if (!is_ordinary_element_node(resolve_document_path(root, "document", path))) {
      throw new Error("Local initializer interaction subject must resolve to a Document element.");
    }
  });
  const canonical = encode_hosted_root(projected_value_to_hson_root(ordered_projected_object([["descriptors", ordered_projected_array(descriptors)]])));
  if (JSON.stringify(canonical) !== JSON.stringify(input)) throw new Error("Local initializer interaction encoding is inconsistent.");
  return canonical;
}

function initializer_fingerprint(input: Omit<LocusLocalInitializer, "fingerprint">): string {
  const { schema: _source, ...contract } = input;
  return sha256_sync(JSON.stringify({ format: "hson-local-initializer", ...contract }));
}

export function locus_local_initializer_digest(initializers: readonly LocusLocalInitializer[]): string {
  return sha256_sync(JSON.stringify({
    format: "hson-local-initializer-set",
    initializers: initializers.map(({ name, fingerprint }) => ({ name, fingerprint })),
  }));
}

/** Admit the transport-neutral current composition produced by one retained session. */
export function admit_locus_session_now(input: unknown): LocusSessionNow {
  if (typeof input !== "object" || input === null || (input as { format?: unknown }).format !== "hson-locus-session-now") {
    throw new Error("Locus session now state is malformed.");
  }
  const value = input as { sessionBinding?: unknown; libs?: unknown; local?: unknown; initializerDigest?: unknown };
  if (typeof value.sessionBinding !== "string" || !/^[a-f0-9]{32}$/u.test(value.sessionBinding)) {
    throw new Error("Locus session now binding is malformed.");
  }
  const libs = admit_authority_projection_snapshot(value.libs, true);
  const local = admit_locus_local_initializers(value.local);
  const initializerDigest = locus_local_initializer_digest(local);
  if (value.initializerDigest !== initializerDigest) throw new Error("Locus session local initializer set is inconsistent.");
  return Object.freeze({ format: "hson-locus-session-now", sessionBinding: value.sessionBinding, libs, local, initializerDigest });
}

function canonical_local(entry: Extract<LocusLibraryCatalogEntry, { ownership: "local" }>): LocusLocalInitializer {
  const map = localLiveMap.create(Object.freeze({ [entry.name]: entry.initializer }));
  const snapshot = map.capture();
  const aggregate = internal_livemap_aggregate_authority(map);
  const interactionRoot = aggregate.systemRoot(aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!);
  const interactionAdds = validate_interaction_state_internal(interactionRoot).length === 0 ? undefined : encode_hosted_root(interactionRoot);
  const library = internal_livemap_aggregate_authority(map).captureSelectedHosted([entry.name], false).libraries[0];
  const registry = snapshot.registry.libraries[0];
  if (library === undefined || registry === undefined || library.name !== entry.name || registry.name !== entry.name) {
    throw new Error("Local initializer canonicalization lost its Library.");
  }
  const decoded = decode_hosted_root(library.root, HOSTED_MAX_SNAPSHOT_BYTES);
  admit_portable_hson_node(decoded, `Locus local initializer (${entry.name})`);
  const css = registry.mode === "document"
    ? entry.css === undefined
      ? canonical_local_css(library.css ?? encode_portable_document_stylesheet(empty_portable_document_stylesheet()))
      : canonical_local_css(entry.css)
    : undefined;
  if (registry.mode !== "document" && entry.css !== undefined) {
    throw new TypeError(`Locus local data initializer ${JSON.stringify(entry.name)} cannot define CSS.`);
  }
  const quads = library.quads ?? Object.freeze([]);
  const scopes = library.scopes === undefined ? undefined
    : decode_document_scoped_library({ root: decoded, scopes: library.scopes, css }).scopes;
  if (css !== undefined && scopes === undefined) assert_portable_document_css_correspondence(decoded, registry.mode, quads.length ? quads : undefined, css);
  const base = Object.freeze({
    ...(interactionAdds === undefined ? {} : { interactionAdds }),
    name: entry.name,
    mode: registry.mode,
    schema: registry.schema,
    schemaDigest: registry.schemaDigest,
    ...(registry.validation === undefined ? {} : { validation: registry.validation }),
    rootCodec: "hson-exact-value" as const,
    root: encode_hosted_root(decoded),
    quads,
    ...(scopes === undefined ? {} : { scopes }),
    ...(css === undefined ? {} : { css }),
  });
  return Object.freeze({ ...base, fingerprint: initializer_fingerprint(base) });
}

/** Canonicalize and validate the complete deployment catalog. */
export function make_locus_application_catalog(
  map: LiveMap,
  entries: readonly LocusLibraryCatalogEntry[],
): LocusApplicationCatalog {
  if (!Array.isArray(entries)) throw new Error("Locus application library catalog is required.");
  const registry = internal_livemap_aggregate_authority(map).hostedRegistry();
  const authorityNames = new Set(registry.libraries
    .filter((entry) => entry.scope !== "hson-internal")
    .map((entry) => entry.name));
  const ownership = new Map<string, "private" | "shared">();
  const local = new Map<string, LocusLocalInitializer>();
  const seen = new Set<string>();
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null || typeof entry.name !== "string" || entry.name.length === 0
      || seen.has(entry.name)) throw new Error("Locus application library catalog contains an invalid or duplicate name.");
    seen.add(entry.name);
    if (entry.ownership === "local") {
      if (authorityNames.has(entry.name)) throw new Error(`Local initializer ${JSON.stringify(entry.name)} collides with Locus authority state.`);
      local.set(entry.name, canonical_local(entry));
      continue;
    }
    if (entry.ownership !== "private" && entry.ownership !== "shared") {
      throw new Error(`Locus application library ${JSON.stringify(entry.name)} has invalid ownership.`);
    }
    if (!authorityNames.has(entry.name)) throw new Error("Locus application catalog names an unknown authority Library.");
    ownership.set(entry.name, entry.ownership);
  }
  for (const name of authorityNames) {
    if (!ownership.has(name)) throw new Error(`Locus application library catalog is missing ${JSON.stringify(name)}.`);
  }
  return Object.freeze({ ownership, local });
}

function exact_record(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Error("Local initializer is malformed.");
  const actual = Reflect.ownKeys(input);
  if (actual.length !== keys.length || actual.some((key) => typeof key !== "string" || !keys.includes(key))) {
    throw new Error("Local initializer is malformed.");
  }
  const output: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) throw new Error("Local initializer is malformed.");
    output[key] = descriptor.value;
  }
  return output;
}

/** Structurally admit and convergence-check portable local definitions. */
export function admit_locus_local_initializers(input: unknown): readonly LocusLocalInitializer[] {
  if (!Array.isArray(input)) throw new Error("Local initializer set is malformed.");
  const names = new Set<string>();
  const admitted = input.map((candidate) => {
    const hasCss = typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "css");
    const hasInteractions = typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "interactionAdds");
    const value = exact_record(candidate, [...(hasInteractions ? ["interactionAdds"] : []), "name", "mode", "schema", "schemaDigest", "rootCodec", "root", "quads", ...(typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "scopes") ? ["scopes"] : []), ...(hasCss ? ["css"] : []), ...(typeof candidate === "object" && candidate !== null && Object.hasOwn(candidate, "validation") ? ["validation"] : []), "fingerprint"]);
    if (typeof value.name !== "string" || value.name.length === 0 || names.has(value.name)
      || typeof value.schema !== "string" || typeof value.schemaDigest !== "string"
      || typeof value.fingerprint !== "string" || value.rootCodec !== "hson-exact-value") {
      throw new Error("Local initializer is malformed.");
    }
    assert_hson_identifier_name(value.name, "Library");
    names.add(value.name);
    const schema = HsonSchema.fromHson(value.schema);
    const schemaSource = schema.toHson();
    if (hson_schema_digest(schema) !== value.schemaDigest) {
      throw new Error("Local initializer Schema identity is inconsistent.");
    }
    const root = decode_hosted_root(value.root as { format: "hson-exact-value"; payload: string }, HOSTED_MAX_SNAPSHOT_BYTES);
    admit_portable_hson_node(root, `Locus local initializer (${value.name})`);
    const mode = classify_live_root_mode(root, value.mode === "document" ? "document" : "data");
    if (mode !== value.mode) throw new Error("Local initializer root mode is inconsistent.");
    validate_hson_schema_graph(schema, root);
    const validation = own_data_library_validation(value);
    validate_data_library(root, mode, validation);
    const css = mode === "document"
      ? canonical_local_css(value.css)
      : undefined;
    if (mode !== "document" && hasCss) throw new Error("Local data initializer cannot carry CSS.");
    // An explicit empty array is canonical absence; old envelopes without this
    // evidence fail exact_record. Nonempty associations use the shared validator.
    const quads = Array.isArray(value.quads) && value.quads.length === 0
      && Object.getPrototypeOf(value.quads) === Array.prototype && Reflect.ownKeys(value.quads).length === 1
      ? Object.freeze([]) : decode_document_quads(value.quads, root, mode);
    if (quads === undefined) throw new Error("Local initializer correspondence is required.");
    const scopes = Object.hasOwn(value, "scopes")
      ? decode_document_scoped_library({ root, scopes: value.scopes, css }).scopes : undefined;
    if (scopes !== undefined && quads.length) throw new Error("Conflicting flat/scoped correspondence.");
    if (scopes !== undefined && mode !== "document") throw new Error("Local Data initializer cannot carry scopes.");
    if (css !== undefined && scopes === undefined) assert_portable_document_css_correspondence(root, mode, quads.length ? quads : undefined, css);
    if (hasInteractions && value.interactionAdds === undefined) throw new Error("Undefined local initializer interactions.");
    const interactionAdds = canonical_local_interactions(value.interactionAdds, value.name, root, mode === "document");
    const base = Object.freeze({
      ...(interactionAdds === undefined ? {} : { interactionAdds }),
      name: value.name,
      mode,
      schema: schemaSource,
      schemaDigest: value.schemaDigest,
      ...(validation === undefined ? {} : { validation }),
      rootCodec: "hson-exact-value" as const,
      root: encode_hosted_root(root),
      quads,
      ...(scopes === undefined ? {} : { scopes }),
      ...(css === undefined ? {} : { css }),
    });
    if (initializer_fingerprint(base) !== value.fingerprint) throw new Error("Local initializer fingerprint is inconsistent.");
    return Object.freeze({ ...base, fingerprint: value.fingerprint });
  }).sort((left, right) => left.name.localeCompare(right.name));
  return Object.freeze(admitted);
}

/** Check the whole seed set without changing the accepted contract. */
function prepare_client_local_seed_contracts(map: LiveMap, initializers: readonly LocusLocalInitializer[]): () => void {
  const contracts = new Map<string, LocalSeedContract>();
  for (const initializer of initializers) {
    const prior = contracts.get(initializer.name) ?? clientLocalSeedContracts.get(map)?.get(initializer.name);
    if (prior !== undefined && (prior.mode !== initializer.mode || prior.schemaDigest !== initializer.schemaDigest || prior.validation !== initializer.validation)) {
      throw new Error(`Local Library ${JSON.stringify(initializer.name)} already has a different seed contract.`);
    }
    contracts.set(initializer.name, Object.freeze({ mode: initializer.mode, schemaDigest: initializer.schemaDigest, ...(initializer.validation === undefined ? {} : { validation: initializer.validation }) }));
  }
  return () => {
    // The accepted Library-add callback runs after the owner's topology/freshness
    // checks and before notification. Install only this candidate's contracts
    // into current state; root processing may have accepted independent seeds.
    const current = clientLocalSeedContracts.get(map) ?? new Map<string, LocalSeedContract>();
    for (const [name, contract] of contracts) current.set(name, contract);
    clientLocalSeedContracts.set(map, current);
  };
}

/** Retain the immutable definition identity independently of evolving client state. @internal */
export function retain_client_local_seed_contracts_internal(map: LiveMap, initializers: readonly LocusLocalInitializer[]): void {
  prepare_client_local_seed_contracts(map, initializers)();
}

/** Initialize absent local Libraries; compatible existing client-owned state always wins. */
export function install_client_local_initializers_internal(
  map: LiveMap,
  input: readonly LocusLocalInitializer[],
  assertAcceptance?: () => void,
  localAuthoring?: DocumentAuthoring,
): void {
  const initializers = admit_locus_local_initializers(input);
  if (localAuthoring === undefined) assert_hosted_data_initializers_internal(initializers);
  const aggregate = internal_livemap_aggregate_authority(map);
  const projected = new Set(aggregate.clientProjection()?.libraries ?? []);
  const registry = aggregate.hostedRegistry();
  const seedContracts = clientLocalSeedContracts.get(map);
  const missing: LocusLocalInitializer[] = [];
  for (const initializer of initializers) {
    const existing = registry.libraries.find((entry) => entry.name === initializer.name);
    if (existing === undefined) {
      missing.push(initializer);
      continue;
    }
    if (projected.has(initializer.name)) throw new Error(`Local initializer ${JSON.stringify(initializer.name)} collides with shared state.`);
    const seed = seedContracts?.get(initializer.name);
    if (seed === undefined || existing.mode !== initializer.mode
      || seed.mode !== initializer.mode || seed.schemaDigest !== initializer.schemaDigest
      || existing.validation !== initializer.validation || seed.validation !== initializer.validation) {
      throw new Error(`Existing local Library ${JSON.stringify(initializer.name)} is incompatible with its authorized initializer.`);
    }
  }
  if (missing.length === 0) return;
  const definitions: CanonicalLibraryDefinition[] = [];
  const css: Record<string, DocumentCssRecord> = Object.create(null);
  const installContracts = prepare_client_local_seed_contracts(map, missing);
  for (const initializer of missing) {
    const root = decode_hosted_root(initializer.root, HOSTED_MAX_SNAPSHOT_BYTES);
    const schema = HsonSchema.fromHson(initializer.schema);
    definitions.push({ name: initializer.name, family: initializer.mode === "document" ? "document" : "data", root, schema, ...(initializer.quads.length ? { quads: initializer.quads } : {}), ...(initializer.scopes === undefined ? {} : { scopes: initializer.scopes }), ...(initializer.validation === undefined ? {} : { validation: initializer.validation }) });
    if (initializer.css !== undefined) css[initializer.name] = initializer.css;
  }
  const descriptors = missing.flatMap(seed => seed.interactionAdds === undefined ? []
    : validate_interaction_state_internal(decode_hosted_root(seed.interactionAdds, HOSTED_MAX_SNAPSHOT_BYTES)));
  const interactionAdds = descriptors.length === 0 ? undefined
    : encode_hosted_root(projected_value_to_hson_root(ordered_projected_object([["descriptors", ordered_projected_array(descriptors)]])));
  const authoring = missing.some(requires_local_source_authoring) ? localAuthoring : undefined;
  add_client_local_libraries_internal(map, Object.freeze(definitions), css, installContracts, assertAcceptance, interactionAdds, authoring);
}

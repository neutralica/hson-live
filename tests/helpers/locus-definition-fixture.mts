import { hsonLiveMap } from "../../src/api/livemap/index.ts";
import { hsonLiveHost } from "../../src/api/livehost/livehost.facade.ts";
import type { HsonDataInput, HsonDataValue } from "../../src/api/data/hson-data.ts";
import type { ActionArgsInput, ActionArgsOptions } from "../../src/internal/action-args.ts";
import type { LiveHostActionAuthorizationContext } from "../../src/types/livehost.types.ts";
import type { Locus, LocusActionContext, LocusRegistryOptions, LocusDefinitionOptions, LocusDefinitions, LocusLibraryDefinition, LocusPersistenceAdapter, LocusLocalLibraryDefinition } from "../../src/types/locus.core.types.ts";
import type { LocusActionTerminalOutcome } from "../../src/types/locus.protocol.types.ts";
import type { LibraryGroupDefinitions } from "../../src/types/library-evidence.types.ts";
import type { LiveMap, LiveMapDefinitions, LiveMapLibraryDefinition } from "../../src/types/livemap.types.ts";
import type { LocusLibraryCatalogEntry } from "../../src/types/locus.projection.types.ts";
import type { InteractionDescriptor } from "../../src/types/interaction.types.ts";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { node_to_json_value } from "../../src/api/livemap/livemap.editor.ts";
import { HsonSchema } from "../../src/api/schema/hson-schema.ts";
import { admit_public_livemap_definitions, make_livemap_from_admitted_libraries_internal } from "../../src/api/livemap/livemap.libraries.ts";
import { create_registry_locus } from "../../src/api/locus/locus.registry.ts";
import { resume_registry_locus } from "../../src/api/locus/locus.registry.persistence.ts";
import { add_interaction, enable_interactions } from "../../src/api/interactions/interactions.ts";
import type { DocumentCssRecord } from "../../src/types/document-css.types.ts";
import { opaque_document_stylesheet } from "../../src/internal/css/opaque-stylesheet.ts";

// Transport fixtures reconstruct complete validated maps. This test-only proof
// does not confer guaranteed inventory on uncertain public construction input.
declare const fixtureInventory: unique symbol;
type FixtureInventory<TMap extends LiveMap> = { readonly [fixtureInventory]: TMap };
type FixtureAuthorization = (context: LiveHostActionAuthorizationContext, args: HsonDataValue | undefined) => boolean | Promise<boolean>;
type FixtureHandler<TMap extends LiveMap> = (context: LocusActionContext<TMap>, args: HsonDataValue | undefined) =>
  HsonDataInput | void | Promise<HsonDataInput | void>;
type FixtureAction<TMap extends LiveMap> = FixtureHandler<TMap> | ActionArgsOptions & Readonly<{
  handler: FixtureHandler<TMap>;
  authorize?: FixtureAuthorization;
}>;
type FixtureApplicationOptions<TMap extends LiveMap> = {
  actions?: Readonly<Record<string, FixtureAction<NoInfer<TMap>>>>;
  authorizeFixtureAction?: FixtureAuthorization;
};
type FixtureOptions<TMap extends LiveMap> =
  FixtureInventory<TMap> & { definitions: LocusDefinitions } & LocusDefinitionOptions &
  Omit<LocusRegistryOptions<TMap>, "map" | "libraries"> & FixtureCssCarrier & FixtureApplicationOptions<TMap>;
const invokers = new WeakMap<Locus, (name: string, args?: ActionArgsInput) => Promise<LocusActionTerminalOutcome>>();

function fixture_application<TMap extends LiveMap>({ actions, authorizeFixtureAction }: FixtureApplicationOptions<TMap>) {
  if (actions === undefined) return undefined;
  const catalog = Object.fromEntries(Object.entries(actions).map(([name, entry]) => {
    const { handler, args, authorize = authorizeFixtureAction } = typeof entry === "function" ? { handler: entry } : entry;
    return [name, {
      target: "locus" as const,
      ...(args === undefined ? {} : { args }),
      ...(authorize === undefined ? {} : { authorize }),
      // The fixture only binds this application to the Locus that satisfies its inventory.
      handler: (context: LocusActionContext, payload: HsonDataValue | undefined) =>
        handler(context as LocusActionContext<TMap>, payload),
    }];
  }));
  return hsonLiveHost.create({ name: "locus-fixture", actions: catalog });
}

function bind_fixture_application<TMap extends LiveMap>(locus: Locus<TMap>,
  application: ReturnType<typeof fixture_application<TMap>>): Locus<TMap> {
  if (application !== undefined) {
    application.bind(locus);
    invokers.set(locus, (name, args) => application.actions.invokeOn(locus, name, args));
  }
  return locus;
}

export function bind_fixture_actions<TMap extends LiveMap>(locus: Locus<TMap>,
  options: FixtureApplicationOptions<TMap>): Locus<TMap> {
  return bind_fixture_application(locus, fixture_application<TMap>(options));
}

export async function invoke_fixture_action(locus: Locus, name: string, args?: ActionArgsInput): Promise<LocusActionTerminalOutcome> {
  const invoke = invokers.get(locus);
  if (invoke === undefined) throw new Error("Fixture has no bound Application Actions.");
  return invoke(name, args);
}
const fixtureCss = Symbol("fixture CSS records");
type FixtureCssRecords = Readonly<Record<string, DocumentCssRecord>>;
type FixtureCssCarrier = { readonly [fixtureCss]?: FixtureCssRecords };
function registry_options<TMap extends LiveMap>(options: Omit<FixtureOptions<TMap>, keyof FixtureApplicationOptions<TMap>>): LocusRegistryOptions<TMap> {
  const { [fixtureCss]: _fixtureCss, definitions, local = [], interactions, ...configuration } = options;
  const admitted = admit_public_livemap_definitions(definitions, true);
  const css = Object.freeze({ ...admitted.css, ...options[fixtureCss] });
  const map = make_livemap_from_admitted_libraries_internal(admitted.definitions, [], undefined, css);
  if (configuration.logicalMapId !== undefined || configuration.incarnationId !== undefined) {
    const aggregate = internal_livemap_aggregate_authority(map);
    const original = aggregate.hostedPosition().authority;
    aggregate.setInitialHostedAuthority(Object.freeze({
      logicalMapId: configuration.logicalMapId ?? original.logicalMapId,
      incarnationId: configuration.incarnationId ?? original.incarnationId,
    }));
  }
  if (interactions !== undefined) enable_interactions(map);
  for (const descriptor of interactions ?? []) add_interaction(map, descriptor);
  const libraries: LocusLibraryCatalogEntry[] = admitted.definitions.map(({ name }) => ({
    name, ownership: admitted.ownership[name]!, ...(css[name] === undefined ? {} : { css: css[name] }),
  }));
  const names = new Set(admitted.definitions.map(definition => definition.name));
  for (const entry of local) {
    if (entry === undefined || !entry.name || names.has(entry.name)) throw new Error("Invalid or duplicated fixture local initializer.");
    names.add(entry.name);
    const localCss = options[fixtureCss]?.[entry.name];
    libraries.push({ name: entry.name, ownership: "local", initializer: entry.stylesheet === undefined ? entry.initializer : { ...entry.initializer, stylesheet: entry.stylesheet },
      ...(localCss === undefined ? {} : { css: localCss }) });
  }
  // The fixture inventory proves these reconstructed definitions are TMap's.
  // Keep that proof at the map boundary so actions and the registry share TMap.
  const typedMap = map as unknown as TMap;
  return { ...configuration, map: typedMap, libraries };
}
export function create_locus_fixture<TMap extends LiveMap>(options: FixtureOptions<TMap>): Locus<TMap> {
  const { actions, authorizeFixtureAction, ...locusOptions } = options;
  const application = fixture_application<TMap>({ actions, authorizeFixtureAction });
  if (locusOptions[fixtureCss] !== undefined) return bind_fixture_application(create_registry_locus(registry_options<TMap>(locusOptions)), application);
  const { definitions, ...configuration } = locusOptions;
  return bind_fixture_application(
    hsonLiveMap.locus.create(definitions, configuration as LocusDefinitionOptions) as unknown as Locus<TMap>, application);
}
export async function resume_locus_fixture<TMap extends LiveMap>(options: FixtureOptions<TMap> & { logicalMapId: string; persistence: LocusPersistenceAdapter }): Promise<Locus<TMap>> {
  const { actions, authorizeFixtureAction, ...locusOptions } = options;
  const application = fixture_application<TMap>({ actions, authorizeFixtureAction });
  if (locusOptions[fixtureCss] !== undefined) {
    const { persistence, ...ordinary } = locusOptions;
    return bind_fixture_application(await resume_registry_locus(
      { ...registry_options<TMap>(ordinary), persistence }, { scopedDocuments: "auto" }), application);
  }
  const { definitions, ...configuration } = locusOptions;
  const locus = await hsonLiveMap.locus.resume(definitions, configuration as LocusDefinitionOptions & {
    logicalMapId: string; persistence: LocusPersistenceAdapter;
  });
  return bind_fixture_application(locus as unknown as Locus<TMap>, application);
}

type CatalogMap<T extends readonly LocusLibraryCatalogEntry[]> = LiveMap<LibraryGroupDefinitions<{
  shared: { [K in keyof T]: T[K] extends { name: infer N extends string; definition: infer D extends LiveMapLibraryDefinition } ? { name: N; definition: D } : undefined };
}>>;
type DefinitionsOf<TMap> = TMap extends LiveMap<infer D> ? D : LiveMapDefinitions;
type FixtureDefinition<TMap extends LiveMap> = FixtureInventory<TMap> & FixtureCssCarrier & Readonly<{
  definitions: LocusDefinitions;
  local: readonly LocusLocalLibraryDefinition[];
  interactions?: readonly InteractionDescriptor[];
}>;
/** Recover flat authority definitions and separate client seeds from a transport fixture. */
export function authority_definitions_from_map_fixture<TMap extends LiveMap>(map: TMap, catalog: readonly LocusLibraryCatalogEntry[]): FixtureDefinition<TMap> {
  const checkpoint = internal_livemap_aggregate_authority(map).captureSemanticCheckpoint();
  const supplied = new Set(catalog.filter(entry => entry.ownership !== "local").map(entry => entry.name));
  if (checkpoint.registry.libraries.some(entry => entry.scope !== "hson-internal" && !supplied.has(entry.name))) {
    throw new Error("Complete-map fixture catalog omitted a Library.");
  }
  const definitions: Record<string, LocusLibraryDefinition> = Object.create(null);
  const local: LocusLocalLibraryDefinition[] = [];
  const css: Record<string, DocumentCssRecord> = Object.create(null);
  for (const entry of catalog) {
    if (entry.ownership === "local") {
      local.push({ name: entry.name, initializer: entry.initializer });
      if (entry.css !== undefined) css[entry.name] = entry.css;
      continue;
    }
    const index = checkpoint.registry.libraries.findIndex(candidate => candidate.name === entry.name);
    const registry = checkpoint.registry.libraries[index], state = checkpoint.libraries[index];
    if (registry === undefined || state === undefined) throw new Error(`Test fixture Library ${entry.name} is missing.`);
    const schema = HsonSchema.fromHson(registry.schema);
    const definition: LiveMapLibraryDefinition = registry.mode === "document"
      ? { document: state.root, schema }
      : (() => { const value = node_to_json_value(state.root); return { json: value, schema }; })();
    definitions[entry.name] = { ...definition, access: entry.ownership };
    if (state.css !== undefined) css[entry.name] = state.css;
  }
  const system = checkpoint.registry.libraries.findIndex(entry => entry.scope === "hson-internal");
  let interactions: readonly InteractionDescriptor[] | undefined;
  if (system >= 0) {
    const root = checkpoint.libraries[system]?.root;
    const value = root === undefined ? undefined : node_to_json_value(root);
    const descriptors = typeof value === "object" && value !== null && !Array.isArray(value) ? value.descriptors : undefined;
    if (!Array.isArray(descriptors)) throw new Error("Test interaction fixture is malformed.");
    interactions = descriptors as unknown as InteractionDescriptor[];
  }
  return { definitions, local, ...(interactions === undefined ? {} : { interactions }), [fixtureCss]: css } as unknown as FixtureDefinition<TMap>;
}

export function authority_definitions_from_catalog_fixture<const T extends readonly LocusLibraryCatalogEntry[]>(catalog: T): FixtureDefinition<CatalogMap<T>> {
  const definitions: Record<string, LocusLibraryDefinition> = Object.create(null);
  const local: LocusLocalLibraryDefinition[] = [];
  const css: Record<string, DocumentCssRecord> = Object.create(null);
  for (const entry of catalog) {
    if (entry.ownership === "local") {
      local.push({ name: entry.name, initializer: entry.initializer });
      if (entry.css !== undefined) css[entry.name] = entry.css;
    } else if (entry.definition !== undefined) {
      const { stylesheet: _stylesheet, ...definition } = entry.definition;
      definitions[entry.name] = { ...definition, access: entry.ownership } as LocusLibraryDefinition;
      if (entry.css !== undefined) css[entry.name] = entry.css;
      else if (entry.definition.stylesheet !== undefined) definitions[entry.name] = { ...entry.definition, access: entry.ownership };
    }
    else throw new Error(`Test catalog ${entry.name} needs a definition.`);
  }
  return { definitions, local, [fixtureCss]: css } as unknown as FixtureDefinition<CatalogMap<T>>;
}

export function authority_definition_from_fixture_options<const T extends Readonly<{ map: unknown; libraries: readonly LocusLibraryCatalogEntry[] }>>(
  options: T,
): FixtureDefinition<LiveMap<DefinitionsOf<T["map"]>>> & Omit<T, "map" | "libraries"> {
  const { map, libraries, ...rest } = options;
  return { ...rest, ...authority_definitions_from_map_fixture(map as LiveMap, libraries) } as unknown as
    FixtureDefinition<LiveMap<DefinitionsOf<T["map"]>>> & Omit<T, "map" | "libraries">;
}

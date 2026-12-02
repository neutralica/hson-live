import { normalize_css_map } from "../../core/css-map.js";
import type { LiveMap, LiveMapKnownDefinitions, LiveMapDefinitionsCheck } from "../../types/livemap.types.js";
import type {
  Locus, LocusDefinitions, LocusDefinitionCandidates, LocusLocalLibraryDefinition, LocusLocalNameCheck,
  LocusDefinitionOptions, LocusLocalEntriesCheck, LocusRegistryOptions,
} from "../../types/locus.core.types.js";
import type { LocusLibraryCatalogEntry } from "../../types/locus.projection.types.js";
import { admit_public_livemap_definitions, make_livemap_from_admitted_libraries_internal, make_livemap_from_locus_cut_internal } from "../livemap/livemap.libraries.js";
import { internal_livemap_aggregate_authority } from "../livemap/livemap.internal.js";
import { add_interaction } from "../interactions/interactions.js";
import { create_registry_locus } from "./locus.registry.js";

type LocalEntries = readonly (LocusLocalLibraryDefinition | undefined)[];
type ConfigurationCheck<D, L> = LocusLocalNameCheck<D, L> & Readonly<{ local?: LocusLocalEntriesCheck<NoInfer<L>> }>;

/** Preserve owner configuration separately from all possible Library names. */
function capture_configuration<T extends object>(input: T): T {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new TypeError("Locus configuration must be an object.");
  const fields = ["local", "interactions", "defaultProjection", "authorizeProjection", "logicalMapId",
    "incarnationId", "sessionId", "sessions", "actionDedupe", "schema", "restore"];
  const captured: T = Object.create(null);
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== "string" || !fields.includes(key)) throw new TypeError("Locus configuration contains an unsupported field.");
    const value = Reflect.get(input, key);
    if (key === "schema" && value !== undefined && (typeof value !== "object" || value === null
      || Array.isArray(value) || Reflect.ownKeys(value).some(field => field !== "state"))) {
      throw new TypeError("Locus schema options may contain only state. Configure Action arguments in LiveHost.");
    }
    Object.defineProperty(captured, key, { value, enumerable: true });
  }
  return Object.freeze(captured);
}

/** Normalize construction into the existing registry owner. Admission has its own managed lifecycle. */
function construct_locus_definition<D extends LocusDefinitionCandidates>(
  definitions: D, options: LocusDefinitionOptions,
) {
  const captured = admit_public_livemap_definitions(definitions, true);
  const catalog: LocusLibraryCatalogEntry[] = captured.definitions.map(({name}) => ({
    name, ownership: captured.ownership[name]!,
    ...(captured.css[name] === undefined ? {} : { css: captured.css[name] }),
  }));
  const names = new Set(captured.definitions.map(definition => definition.name));
  if (options.local !== undefined) {
    if (!Array.isArray(options.local)) throw new TypeError("Locus local initializers must be an array.");
    for (const entry of options.local) {
      if (typeof entry !== "object" || entry === null || typeof entry.name !== "string" || !entry.name || names.has(entry.name)
        || entry.initializer === undefined || Reflect.ownKeys(entry).some(key => key !== "name" && key !== "initializer" && key !== "stylesheet")) {
        throw new TypeError("Locus local initializer is invalid or duplicated.");
      }
      names.add(entry.name);
      let initializer = entry.initializer;
      const ownStylesheet = Object.getOwnPropertyDescriptor(initializer, "stylesheet");
      const override = entry.stylesheet;
      const stylesheet = override === undefined ? ownStylesheet === undefined ? undefined : Reflect.get(initializer, "stylesheet") : override;
      if (stylesheet !== undefined) {
        const descriptors: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(initializer);
        descriptors.stylesheet = { value: typeof stylesheet === "string" ? stylesheet : normalize_css_map(stylesheet), enumerable: true };
        initializer = Object.create(Object.getPrototypeOf(initializer), descriptors);
      }
      catalog.push({ name: entry.name, ownership: "local", initializer });
    }
  }
  const { restore, local: _local, interactions, ...rest } = options;
  const map = restore === undefined
    ? make_livemap_from_admitted_libraries_internal(captured.definitions, [], undefined, captured.css)
    : make_livemap_from_locus_cut_internal(captured.definitions, captured.css, restore, interactions);
  if (options.logicalMapId !== undefined || options.incarnationId !== undefined) {
    const aggregate = internal_livemap_aggregate_authority(map);
    const original = aggregate.hostedPosition().authority;
    aggregate.setInitialHostedAuthority(Object.freeze({
      logicalMapId: options.logicalMapId ?? original.logicalMapId,
      incarnationId: options.incarnationId ?? original.incarnationId,
    }));
  }
  if (restore === undefined) {
    for (const descriptor of interactions ?? []) add_interaction(map, descriptor);
  }
  const typedMap = map as unknown as LiveMap<LiveMapKnownDefinitions<D>>;
  const registry: LocusRegistryOptions<LiveMap<LiveMapKnownDefinitions<D>>> = { ...rest, map: typedMap, libraries: catalog };
  return registry;
}

/** Establish initial authority from flat keyed definitions; omitted access is private. */
export function create<const D extends LocusDefinitions,
  const L extends LocalEntries = readonly []>(
  definitions: D & LiveMapDefinitionsCheck<NoInfer<D>, "access">,
  configuration?: LocusDefinitionOptions<L> & ConfigurationCheck<NoInfer<D>, L>,
): Locus<LiveMap<LiveMapKnownDefinitions<D>>>;
export function create<const D extends LocusDefinitionCandidates,
  const L extends LocalEntries = readonly []>(
  definitions: D & LiveMapDefinitionsCheck<NoInfer<D>, "access">,
  configuration?: LocusDefinitionOptions<L> & ConfigurationCheck<NoInfer<D>, L>,
): Locus<LiveMap<LiveMapKnownDefinitions<D>>>;
export function create<const D extends LocusDefinitionCandidates,
  const L extends LocalEntries = readonly []>(
  definitions: D & LiveMapDefinitionsCheck<NoInfer<D>, "access">,
  configuration?: LocusDefinitionOptions<L> & ConfigurationCheck<NoInfer<D>, L>,
): Locus<LiveMap<LiveMapKnownDefinitions<D>>> {
  const options = capture_configuration<LocusDefinitionOptions<L>>(configuration === undefined ? {} : configuration);
  return create_registry_locus(construct_locus_definition<D>(definitions, options));
}

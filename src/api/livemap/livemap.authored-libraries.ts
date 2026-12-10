import type { LiveMapDefinitions, LiveMapSnapshot } from "../../types/livemap.types.js";
import { document_authoring } from "./livemap.document.authoring.js";
import {
  admit_public_livemap_definitions as admit,
  capture_hosted_library_sources_internal as captureSources,
  make_livemap_from_admitted_libraries_internal as installInitial,
  make_livemap_from_authored_libraries_internal as installAuthored,
  make_livemap_from_exact_libraries_internal as installExact,
  make_livemap_from_locus_cut_internal as installCut,
  make_livemap_libraries as installSources,
  make_livemap_mirror_from_snapshot_internal as restoreSnapshot,
  prepare_hosted_livemap_library_add_internal as prepareAdmission,
} from "./livemap.libraries.js";

/** Construction entrypoints supply source authoring explicitly. */
/** @internal */
export function admit_public_livemap_definitions(inputs: unknown, hosted = false) {
  return admit(inputs, hosted, document_authoring);
}

/** @internal */
export function capture_hosted_library_sources_internal(inputs: LiveMapDefinitions) {
  return captureSources(inputs, document_authoring);
}

/** @internal */
export function make_livemap_from_admitted_libraries_internal(definitions: Parameters<typeof installInitial>[0],
  systems?: Parameters<typeof installInitial>[1], client?: Parameters<typeof installInitial>[2], css?: Parameters<typeof installInitial>[3],
  queries?: Parameters<typeof installInitial>[5]) {
  return installInitial(definitions, systems, client, css, document_authoring, queries);
}

/** @internal */
export function make_livemap_from_authored_libraries_internal(inputs: LiveMapDefinitions) {
  return installAuthored(inputs, document_authoring);
}

/** @internal */
export function make_livemap_from_exact_libraries_internal<const T extends LiveMapDefinitions>(inputs: T) {
  return installExact(inputs, document_authoring);
}

/** @internal */
export function make_livemap_from_locus_cut_internal(definitions: Parameters<typeof installCut>[0],
  css: Parameters<typeof installCut>[1], cut: Parameters<typeof installCut>[2], interactions?: Parameters<typeof installCut>[3],
  queries?: Parameters<typeof installCut>[5]) {
  return installCut(definitions, css, cut, interactions, document_authoring, queries);
}

/** @internal */
export function make_livemap_libraries<const T extends LiveMapDefinitions>(inputs: T,
  systems?: Parameters<typeof installSources>[1], client?: Parameters<typeof installSources>[2], css?: Parameters<typeof installSources>[3]) {
  return installSources(inputs, systems, client, css, document_authoring);
}

/** @internal */
export function make_livemap_mirror_from_snapshot_internal(snapshot: LiveMapSnapshot) {
  return restoreSnapshot(snapshot, document_authoring);
}

/** @internal */
export function prepare_hosted_livemap_library_add_internal(map: Parameters<typeof prepareAdmission>[0],
  owner: object, inputs: LiveMapDefinitions, css?: Parameters<typeof prepareAdmission>[3]) {
  return prepareAdmission(map, owner, inputs, css, document_authoring);
}

import type { DocumentAuthoring } from "./livemap.document.authoring.js";

declare const authoringBrand: unique symbol;

/** Synchronous Document and Part source admission for a LiveMap. */
export type LiveMapAuthoring = Readonly<{ [authoringBrand]: true }>;

const implementations = new WeakMap<LiveMapAuthoring, DocumentAuthoring>();

/** @internal */
export function register_live_map_authoring(implementation: DocumentAuthoring): LiveMapAuthoring {
  const capability = Object.freeze({}) as LiveMapAuthoring;
  implementations.set(capability, implementation);
  return capability;
}

/** @internal */
export function read_live_map_authoring(capability: LiveMapAuthoring): DocumentAuthoring {
  const implementation = implementations.get(capability);
  if (implementation === undefined) throw new TypeError("Expected a genuine LiveMap authoring capability.");
  return implementation;
}

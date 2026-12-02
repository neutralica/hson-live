import type {
  InternalLiveMapAggregateAuthority,
  SelectedLibraryState,
} from "../../src/api/livemap/livemap.internal.ts";

export function capture_semantic_state(owner: InternalLiveMapAggregateAuthority) {
  const registry = owner.hostedRegistry();
  const names = registry.libraries.filter(entry => entry.scope !== "hson-internal").map(entry => entry.name);
  const { authority, revision, libraries, system } = owner.captureSelectedLibraries(names, true, true);
  const systemBinding = registry.libraries.find(entry => entry.scope === "hson-internal");
  if (systemBinding === undefined || system === null) throw new Error("Canonical interaction state is unavailable.");
  const byName = new Map<string, SelectedLibraryState>(libraries.map(entry => [entry.name, entry]));
  byName.set(systemBinding.name, Object.freeze({ name: systemBinding.name, root: system }));
  return Object.freeze({ authority, revision, registry,
    libraries: Object.freeze(registry.libraries.map(entry => byName.get(entry.name)!)),
  });
}

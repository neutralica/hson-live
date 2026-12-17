import { sha256_sync } from "../core/sha256-sync.js";

const pattern = /^(event-[a-f0-9]{32})\/part\/([a-f0-9]{32})\/([a-f0-9]{64})$/u;
let secret: string | undefined;

function sign(id: string, library: string, attachment: string): string {
  secret ??= Array.from(globalThis.crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, "0")).join("");
  return sha256_sync(JSON.stringify([secret, id, library, attachment]));
}

/** Registration evidence is scoped to this process and its authored composition. */
export function authored_event_occurrence_id(id: string, library: string, name: string): string {
  return sign_authored_event_occurrence(id, library, sha256_sync(name).slice(0, 32));
}

export function sign_authored_event_occurrence(id: string, library: string, attachment: string): string {
  return id + "/part/" + attachment + "/" + sign(id, library, attachment);
}

export function authored_event_attachment(id: string): string | undefined {
  return pattern.exec(id)?.[2];
}

export function owns_authored_event_occurrence(id: string, library: string): boolean {
  const match = pattern.exec(id);
  return match !== null && match[3] === sign(match[1], library, match[2]);
}

// The restoring authority supplies these coordinates from fresh trusted authoring.
const restoredOrigins = new WeakMap<object, ReadonlyMap<string, readonly number[]>>();

export function remember_restored_event_origins(owner: object, origins: ReadonlyMap<string, readonly number[]>): void {
  if (origins.size) restoredOrigins.set(owner, origins);
}

export function restored_event_origins(owner: object): ReadonlyMap<string, readonly number[]> | undefined {
  return restoredOrigins.get(owner);
}

// A raw descriptor with a conventional ID does not establish authoring custody.
const namedDocumentEvents = new WeakMap<object, ReadonlySet<string>>();

export function remember_authored_document_events(owner: object, fingerprints: readonly string[]): void {
  if (fingerprints.length > 0) namedDocumentEvents.set(owner, new Set(fingerprints));
}

export function authored_document_events(owner: object): ReadonlySet<string> | undefined {
  return namedDocumentEvents.get(owner);
}

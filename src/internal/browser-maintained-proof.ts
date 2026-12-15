import { sha256_sync } from "../core/sha256-sync.js";
import type { AuthoredReference } from "./maintained-reference.js";

/** Authority-side evidence for the direct reference and scalar contract of a Part consequence. */
export function maintainedTextProof(proof: Readonly<{ reference: AuthoredReference; qualifier?: string }>): string {
  const { reference, qualifier } = proof;
  return sha256_sync(JSON.stringify([reference.library, reference.member, reference.path, qualifier]));
}

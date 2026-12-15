import { sha256_sync } from "../core/sha256-sync.js";
import type { AuthoredReference } from "./maintained-reference.js";

import type { DeclarativeDataQualifier } from "./declarative-data-qualifier.js";

export type MaintainedTextOperand = Readonly<{
  reference: AuthoredReference;
  qualifier?: "str" | "num" | "bool";
  requires?: readonly Readonly<{ reference: AuthoredReference; qualifier: DeclarativeDataQualifier }>[];
}>;

/** Authority-side evidence for the direct reference and scalar contract of a Part consequence. */
export function maintainedTextProof(proof: MaintainedTextOperand, optional = false): string {
  const address = ({ library, member, path }: AuthoredReference) => [library, member, path];
  return sha256_sync(JSON.stringify([...address(proof.reference), proof.qualifier, ...(optional ? [true] : []),
    ...(proof.requires === undefined ? [] : [proof.requires.map(({ reference, qualifier }) => [...address(reference), qualifier])])]));
}

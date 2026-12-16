import { sha256_sync } from "../core/sha256-sync.js";
import { maintained_choice_address, type MaintainedChoice } from "./maintained-choice.js";

import type { DeclarativeDataQualifier } from "./declarative-data-qualifier.js";

export type MaintainedTextOperand = Readonly<{
  reference: MaintainedChoice;
  qualifier?: "str" | "num" | "bool";
  requires?: readonly Readonly<{ reference: MaintainedChoice; qualifier: DeclarativeDataQualifier }>[];
}>;

/** Authority-side evidence for the direct reference and scalar contract of a Part consequence. */
export function maintainedTextProof(proof: MaintainedTextOperand, optional = false): string {
  return sha256_sync(JSON.stringify([...maintained_choice_address(proof.reference), proof.qualifier, ...(optional ? [true] : []),
    ...(proof.requires === undefined ? [] : [proof.requires.map(({ reference, qualifier }) => [...maintained_choice_address(reference), qualifier])])]));
}

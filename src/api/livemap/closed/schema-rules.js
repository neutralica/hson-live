import {decodeProgram} from "./schema-terms.js";
import {builtinTerms} from "./schema-builtins.js";

import {DOCUMENT_DEFINITION,INTERACTION_DEFINITION,makeSchemaHandle,programDigest} from "./schema-program.js";
export {DOCUMENT_DEFINITION,INTERACTION_DEFINITION,programDigest};

const definitions=[DOCUMENT_DEFINITION,INTERACTION_DEFINITION];
const builtinHashes=["964ab3cfc1af07e4b978994b55f2b8fea5ac0525876fede1affbee53d6657c9f",
  "74b8f3afd0d7b2b8eede648df90109b9003d7bb02d7d2e70baa0d911f7d18e34"];
const cached=[];
// expectedDefinition belongs to the locally accepted grant. A custom pin must be
// derived independently of this message. A fresh receiver may have no such pin.
export function admitRules(wire,expectedDefinition,pin) {
  if (wire===0 || wire===1) {
    if (Object.is(wire,-0) || definitions[wire]!==expectedDefinition) throw Error("Mismatched built-in Schema definition");
    if (!cached[wire]) {
      const term=builtinTerms[wire],graph=decodeProgram(term),rules=programDigest(term);
      if (rules!==builtinHashes[wire]) throw Error("Mismatched local built-in Schema table");
      cached[wire]=makeSchemaHandle(expectedDefinition,rules,graph);
    }
    return cached[wire];
  }
  if (!pin || pin.definition!==expectedDefinition || !/^[0-9a-f]{64}$/.test(expectedDefinition)) throw Error("Unqualified Schema association");
  const graph=decodeProgram(wire),rules=programDigest(wire);
  if (rules!==pin.rules) throw Error("Unqualified Schema program");
  return makeSchemaHandle(expectedDefinition,rules,graph);
}

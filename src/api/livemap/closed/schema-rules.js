import {sha256_sync} from "../../../core/sha256-sync.js";
import {evaluate_canonical_document_schema,evaluate_canonical_projected_schema} from "../../../internal/canonical-schema/evaluate.js";
import {assert_canonical_hson_data_value} from "../../../core/projected-value-graph.js";
import {decodeProgram} from "./schema-terms.js";
import {builtinTerms} from "./schema-builtins.js";

export const DOCUMENT_DEFINITION="34bca931cddaad9f438444e4589345295ca52ce3a34d5a17adcdf4399cc7e6b0";
export const INTERACTION_DEFINITION="6d15e9fb38135f5a93c15e628ab2da75380a22771f45da6d24d02dbceb172438";
const definitions=[DOCUMENT_DEFINITION,INTERACTION_DEFINITION];
const builtinHashes=["964ab3cfc1af07e4b978994b55f2b8fea5ac0525876fede1affbee53d6657c9f",
  "93046494ffeb56b461f25b6edfc30d1e524f28fb7eb063ce39837b5f3ebeb4ab"];
const cached=[];
export function programDigest(term) { return sha256_sync(JSON.stringify(["P14-C-rules/1",term])); }
function demand(result) {
  if (!result.ok) {
    const error=new Error("Governing Schema: "+result.issues[0]?.evidence.kind);
    error.issues=result.issues;
    throw error;
  }
}
function makeHandle(definition,rules,graph) {
  return Object.freeze({definition,rules,graph,
    validate(root,limits) {demand(evaluate_canonical_document_schema(graph,root,limits));},
    validateData(value,limits) {
      assert_canonical_hson_data_value(value);
      demand(evaluate_canonical_projected_schema(graph,value,limits));
    },
  });
}
// expectedDefinition belongs to the locally accepted grant. A custom pin must be
// derived independently of this message. A fresh receiver may have no such pin.
export function admitRules(wire,expectedDefinition,pin) {
  if (wire===0 || wire===1) {
    if (Object.is(wire,-0) || definitions[wire]!==expectedDefinition) throw Error("Mismatched built-in Schema definition");
    if (!cached[wire]) {
      const term=builtinTerms[wire],graph=decodeProgram(term),rules=programDigest(term);
      if (rules!==builtinHashes[wire]) throw Error("Mismatched local built-in Schema table");
      cached[wire]=makeHandle(expectedDefinition,rules,graph);
    }
    return cached[wire];
  }
  if (!pin || pin.definition!==expectedDefinition || !/^[0-9a-f]{64}$/.test(expectedDefinition)) throw Error("Unqualified Schema association");
  const graph=decodeProgram(wire),rules=programDigest(wire);
  if (rules!==pin.rules) throw Error("Unqualified Schema program");
  return makeHandle(expectedDefinition,rules,graph);
}

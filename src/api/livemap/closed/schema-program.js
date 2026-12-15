import {sha256_sync} from "../../../core/sha256-sync.js";
import {evaluate_canonical_document_schema,evaluate_canonical_projected_schema} from "../../../internal/canonical-schema/evaluate.js";
import {assert_canonical_hson_data_value} from "../../../core/projected-value-graph.js";

export const DOCUMENT_DEFINITION="34bca931cddaad9f438444e4589345295ca52ce3a34d5a17adcdf4399cc7e6b0";
export const INTERACTION_DEFINITION="3047902d3be9a1e26f8b2e337da167dd3a60b118fb958bd962ad03a6abdcb079";
export function programDigest(term) { return sha256_sync(JSON.stringify(["P14-C-rules/1",term])); }
function demand(result) {
  if (!result.ok) {
    const error=new Error("Governing Schema: "+result.issues[0]?.evidence.kind);
    error.issues=result.issues;
    throw error;
  }
}
export function makeSchemaHandle(definition,rules,graph) {
  return Object.freeze({definition,rules,graph,
    validate(root,limits) {demand(evaluate_canonical_document_schema(graph,root,limits));},
    validateData(value,limits) {
      assert_canonical_hson_data_value(value);
      demand(evaluate_canonical_projected_schema(graph,value,limits));
    },
  });
}

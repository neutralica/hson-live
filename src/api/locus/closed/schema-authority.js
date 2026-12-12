import {compiled_hson_schema_of,hson_schema_digest} from "../../../internal/hson-schema/compiled-handle.js";
import {encodeProgram} from "../../livemap/closed/schema-terms.js";
import {admitRules,DOCUMENT_DEFINITION,INTERACTION_DEFINITION,programDigest} from "../../livemap/closed/schema-rules.js";

// A returning receiver or build step can derive this pair from a separately
// qualified authored contract. Sending the pair beside the program cannot qualify it.
const offers = new WeakMap();
export function schemaOffer(schema) {
  const cached = offers.get(schema);
  if (cached !== undefined) return cached;
  const graph=compiled_hson_schema_of(schema).graph;
  const term=encodeProgram(graph),definition=hson_schema_digest(schema),rules=programDigest(term);
  const pin=Object.freeze({definition,rules});
  const selector=[DOCUMENT_DEFINITION,INTERACTION_DEFINITION].indexOf(definition);
  const wire = selector>=0 && admitRules(selector,definition).rules===rules ? selector : term;
  const offer = Object.freeze({ wire, pin });
  offers.set(schema, offer);
  return offer;
}

import {
  canonical_hson_data_from_node, parse_canonical_hson_data_source, serialize_canonical_hson_data,
} from "../../core/hson-data-canonical-codec.js";
import { is_ordered_projected_object, ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { HsonSchemaData } from "../../api/transform/transform.types.js";
import { detach_hson_root_value } from "../../api/transform/utils/node-utils/detach-hson-root-value.js";
import { HsonSourceProvenanceBuilder } from "../hson-source-provenance/hson-source-provenance.js";
import { compile_hson_schema_definition } from "./compiler.js";
import { schema_data_definition_source } from "./definition-source.js";

const discriminator = "hson:schema";

/** Encode the normalized Schema as ordinary canonical Hson Data. */
export function encode_schema_definition(definition: OrderedProjectedValue): HsonSchemaData {
  if (!is_ordered_projected_object(definition)) throw new TypeError("Expected an ordered Schema definition.");
  return serialize_canonical_hson_data(
    ordered_projected_object([["schema", discriminator], ...definition.entries]),
  ) as HsonSchemaData;
}

/** Admit the Schema envelope and fully validate its ordered definition. */
export function compile_portable_schema_definition(source: string) {
  if (typeof source !== "string") throw new TypeError("Expected portable Schema Data text.");
  const builder = new HsonSourceProvenanceBuilder();
  const root = detach_hson_root_value(parse_canonical_hson_data_source(source, builder));
  const envelope = canonical_hson_data_from_node(root);
  if (!is_ordered_projected_object(envelope) ||
    envelope.entries[0]?.[0] !== "schema" || envelope.entries[0][1] !== discriminator) {
    throw new TypeError("Expected the leading Schema Data discriminator.");
  }
  const definition = ordered_projected_object(envelope.entries.slice(1));
  return compile_hson_schema_definition(definition, schema_data_definition_source(root, builder.finalize(root, source.length), "portable"));
}

import { admit_projected_value } from "../../core/projected-value-admission.js";
import type { DataValueInput } from "../../core/data-value.types.js";
import { HsonSchemaFacts, hson_schema_digest } from "./compiled-handle.js";
import { compile_hson_schema_definition, type HsonSchemaCompilation } from "./compiler.js";
import { compile_portable_schema_definition, encode_schema_definition } from "./portable-definition.js";
import type { HsonSchemaDefinitionSource } from "./definition-source.js";

export function qualify_schema_compilation(compilation: HsonSchemaCompilation): HsonSchemaFacts {
  if (!compilation.ok) throw new TypeError(`Invalid Hson Schema: ${compilation.issues.map(issue => issue.message).join(" ")}`);
  const compiled = compilation.value;
  return new HsonSchemaFacts(encode_schema_definition(compiled.orderedDefinition), compiled);
}

export function qualify_portable_schema(source: string): HsonSchemaFacts {
  return qualify_schema_compilation(compile_portable_schema_definition(source));
}

const builtinSource: HsonSchemaDefinitionSource = Object.freeze({
  kind: "data",
  sourceRange: Object.freeze({ start: 0, end: 0 }),
  range: () => undefined,
});

export function qualify_builtin_schema(definition: DataValueInput): HsonSchemaFacts {
  return qualify_schema_compilation(compile_hson_schema_definition(admit_projected_value(definition), builtinSource));
}

export function hson_schema_source_digest(source: string): string {
  return hson_schema_digest(qualify_portable_schema(source));
}

let broadData: HsonSchemaFacts | undefined;

export function broad_data_schema_facts(): HsonSchemaFacts {
  return broadData ??= qualify_builtin_schema({ type: "data", root: "any" });
}

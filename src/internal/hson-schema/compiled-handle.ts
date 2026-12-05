import type { HsonSchema, HsonSchemaData } from "../../api/transform/transform.types.js";
import type { CompiledHsonSchema } from "./compiler.js";
import { schema_definition_identity } from "./definition-identity.js";

type CompiledHandle = Readonly<{ source: HsonSchemaData; digest: string; compiled: CompiledHsonSchema }>;

const handles = new WeakMap<HsonSchema, CompiledHandle>();

/** Called only by the nominal Schema constructor after successful compilation. @internal */
export function register_compiled_hson_schema(handle: HsonSchema, source: HsonSchemaData, compiled: CompiledHsonSchema): void {
  if (handles.has(handle)) throw new TypeError("Hson Schema is already qualified.");
  handles.set(handle, Object.freeze({ source, compiled, digest: schema_definition_identity(compiled).digest }));
}

export function hson_schema_state(schema: HsonSchema): CompiledHandle {
  const state = handles.get(schema);
  if (state === undefined) throw new TypeError("Expected a genuine HsonSchema object.");
  return state;
}

export function compiled_hson_schema_of(schema: HsonSchema): CompiledHsonSchema {
  return hson_schema_state(schema).compiled;
}

export function hson_schema_digest(schema: HsonSchema): string {
  return hson_schema_state(schema).digest;
}

import type { HsonSchema, HsonSchemaData } from "../../api/transform/transform.types.js";
import type { CompiledHsonSchema } from "./compiler.js";
import { schema_definition_identity } from "./definition-identity.js";

type CompiledHandle = Readonly<{ source: HsonSchemaData; digest: string; compiled: CompiledHsonSchema }>;

const handles = new WeakMap<HsonSchema, CompiledHandle>();

/** Qualified immutable definition and evaluator without the public authoring handle. */
export class HsonSchemaFacts {
  readonly #state: CompiledHandle;

  constructor(source: HsonSchemaData, compiled: CompiledHsonSchema) {
    this.#state = Object.freeze({ source, compiled, digest: schema_definition_identity(compiled).digest });
    Object.freeze(this);
  }

  static state(schema: HsonSchemaFacts): CompiledHandle { return schema.#state; }
  toHson(): HsonSchemaData { return this.#state.source; }
}

export type QualifiedHsonSchema = HsonSchema | HsonSchemaFacts;

/** Called only by the nominal Schema constructor after successful compilation. @internal */
export function register_compiled_hson_schema(handle: HsonSchema, facts: HsonSchemaFacts): void {
  if (handles.has(handle)) throw new TypeError("Hson Schema is already qualified.");
  handles.set(handle, HsonSchemaFacts.state(facts));
}

/** The interpolation boundary accepts only a registered nominal Schema handle. */
export function nominal_schema_compilation(candidate: HsonSchema): CompiledHsonSchema | undefined {
  return handles.get(candidate)?.compiled;
}

export function hson_schema_state(schema: QualifiedHsonSchema): CompiledHandle {
  if (schema instanceof HsonSchemaFacts) return HsonSchemaFacts.state(schema);
  const state = handles.get(schema);
  if (state === undefined) throw new TypeError("Expected a genuine HsonSchema object.");
  return state;
}

export function compiled_hson_schema_of(schema: QualifiedHsonSchema): CompiledHsonSchema {
  return hson_schema_state(schema).compiled;
}

export function hson_schema_digest(schema: QualifiedHsonSchema): string {
  return hson_schema_state(schema).digest;
}

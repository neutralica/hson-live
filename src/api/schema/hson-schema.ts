import type { HsonAuthored, HsonCanonical, HsonData, HsonDocument, HsonSchemaData, HsonSchemaMode } from "../transform/transform.types.js";
import { HsonDataValue, admit_data_input, type HsonDataInputCheck } from "../data/hson-data.js";
import { qualify_hson_document_source } from "../document/hson-document.js";
import { serialize_hson_owned_document_content } from "../transform/serializers/serialize-hson.js";
import { compile_hson_schema_declaration, type SchemaImports } from "../../internal/hson-schema/authored/compile-source.js";
import { qualify_schema_compilation, qualify_portable_schema, qualify_builtin_schema } from "../../internal/hson-schema/qualified-definition.js";
import { validate_hson_schema_graph, validate_hson_schema_data } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import { hson_data_value } from "../data/hson-data-state.js";
import { register_compiled_hson_schema, hson_schema_state, type HsonSchemaFacts } from "../../internal/hson-schema/compiled-handle.js";
/** @internal */
export { compiled_hson_schema_of, hson_schema_digest } from "../../internal/hson-schema/compiled-handle.js";
import type { HsonNode } from "../../core/types.js";
import type { DataValueInput, DataValueRead } from "../../core/data-value.types.js";

const ordinaryHostedBuild: boolean = false;

type Certified<TSchema extends HsonSchema, TCandidate> = TSchema extends HsonSchema<unknown, "data">
  ? HsonDataValue<Extract<TSchema, HsonSchema<unknown, "data">>>
  : TSchema extends HsonSchema<unknown, "document">
    ? HsonDocument<Extract<TSchema, HsonSchema<unknown, "document">>>
    : TCandidate extends string ? HsonDataValue | HsonDocument : HsonDataValue;

const authority = /* @__PURE__ */ Object.freeze({});
let issue_schema: (facts: HsonSchemaFacts) => HsonSchema;
declare const HSON_SCHEMA_EVIDENCE: unique symbol;

/** Immutable active handle for one valid portable Hson Schema definition. */
export class HsonSchema<
  TValue = unknown,
  TMode extends HsonSchemaMode = HsonSchemaMode,
  TIdentity = unknown,
  TProposal = unknown,
> {
  declare readonly [HSON_SCHEMA_EVIDENCE]: Readonly<{ value: TValue; mode: TMode; identity: TIdentity; proposal: TProposal }>;

  private constructor(facts: HsonSchemaFacts, key: object) {
    if (key !== authority) throw new TypeError("Hson Schema construction requires validated Schema data.");
    register_compiled_hson_schema(this, facts);
    Object.freeze(this);
  }

  static {
    if (!ordinaryHostedBuild) {
      issue_schema = facts => new HsonSchema(facts, authority);
    }
  }

  /** @internal Defensively admit a portable Schema definition. */
  static fromHson(source: string): HsonSchema {
    return issue_schema(qualify_portable_schema(source));
  }

  toHson(): HsonSchemaData {
    return hson_schema_state(this).source;
  }

  /** Certify a Data value, or explicit Document source for a Document Schema. */
  certify<TSchema extends HsonSchema, const TCandidate>(
    this: TSchema,
    candidate: TCandidate & ([TSchema] extends [HsonSchema<unknown, "document">]
      ? HsonCanonical | HsonAuthored : NoInfer<HsonDataInputCheck<TCandidate>>),
  ): Certified<TSchema, TCandidate> {
    const compiled = hson_schema_state(this).compiled;
    if (compiled.semantic.kind === "document" || compiled.semantic.kind === "document-element") {
      if (typeof candidate !== "string") throw new TypeError("Schema certification requires Hson text.");
      // Canonical qualification rejects unconsumed QUADs before Schema evidence is issued.
      const document = qualify_hson_document_source(candidate);
      validate_hson_schema_graph(this, document);
      return serialize_hson_owned_document_content(document) as unknown as Certified<TSchema, TCandidate>;
    }
    const data = admit_data_input(candidate);
    validate_hson_schema_data(this, hson_data_value(data));
    return data as unknown as Certified<TSchema, TCandidate>;
  }
}

/** @internal Admit the raw source of a Schema declaration. */
export function admit_authored_hson_schema(source: string, imports?: SchemaImports): HsonSchema {
  return issue_schema(qualify_schema_compilation(compile_hson_schema_declaration(source, imports)));
}

/** Compile a fixed internal definition, which has no declaration source. @internal */
export function issue_builtin_hson_schema(definition: DataValueInput): HsonSchema {
  return issue_schema(qualify_builtin_schema(definition));
}

/** The ordinary broad Schema for every valid Hson data value. */
export const ANY_DATA: HsonSchema<DataValueRead, "data", unknown, DataValueInput> =
  /* @__PURE__ */ issue_builtin_hson_schema({ type: "data", root: "any" }) as HsonSchema<DataValueRead, "data", unknown, DataValueInput>;

/** The ordinary broad Schema for every valid Hson document. */
export const ANY_DOCUMENT: HsonSchema<HsonNode, "document"> =
  /* @__PURE__ */ issue_builtin_hson_schema({ type: "document" }) as HsonSchema<HsonNode, "document">;

/** @internal Parse and fully validate transported source before comparing identity. */
export { hson_schema_source_digest } from "../../internal/hson-schema/qualified-definition.js";

const nominalSchemas = new WeakMap<HsonSchemaFacts, HsonSchema>();
/** Obtain the public handle at the editable application boundary. @internal */
export function nominal_hson_schema(schema: HsonSchema | HsonSchemaFacts): HsonSchema {
  if (schema instanceof HsonSchema) return schema;
  const prior = nominalSchemas.get(schema);
  if (prior !== undefined) return prior;
  const handle = issue_schema(schema);
  nominalSchemas.set(schema, handle);
  return handle;
}

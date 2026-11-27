import type { HsonAuthored, HsonCanonical, HsonData, HsonDocument, HsonSchemaData, HsonSchemaMode } from "../transform/transform.types.js";
import { HsonDataValue, admit_data_input, type HsonDataInputCheck } from "../data/hson-data.js";
import { qualify_hson_document_source } from "../document/hson-document.js";
import { serialize_hson_owned_document_content } from "../transform/serializers/serialize-hson.js";
import type { CompiledHsonSchema, HsonSchemaCompilation } from "../../internal/hson-schema/compiler.js";
import { compile_hson_schema_declaration } from "../../internal/hson-schema/authored/compile-source.js";
import { compile_portable_schema_definition, encode_schema_definition } from "../../internal/hson-schema/portable-definition.js";
import { validate_hson_schema_graph, validate_hson_schema_data } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import { hson_data_value } from "../data/hson-data.js";
import { schema_definition_identity } from "../../internal/hson-schema/definition-identity.js";
import type { HsonNode } from "../../core/types.js";
import type { DataValueInput, DataValueRead } from "../../core/data-value.types.js";

type Certified<TSchema extends HsonSchema, TCandidate> = TSchema extends HsonSchema<unknown, "data">
  ? HsonDataValue<Extract<TSchema, HsonSchema<unknown, "data">>>
  : TSchema extends HsonSchema<unknown, "document">
    ? HsonDocument<Extract<TSchema, HsonSchema<unknown, "document">>>
    : TCandidate extends string ? HsonDataValue | HsonDocument : HsonDataValue;

const schema_state = new WeakMap<object, Readonly<{ source: HsonSchemaData; digest: string; compiled: CompiledHsonSchema }>>();
const authority = Object.freeze({});
let issue_schema: (compilation: HsonSchemaCompilation) => HsonSchema;
declare const HSON_SCHEMA_EVIDENCE: unique symbol;

/** Immutable active handle for one valid portable Hson Schema definition. */
export class HsonSchema<
  TValue = unknown,
  TMode extends HsonSchemaMode = HsonSchemaMode,
  TIdentity = unknown,
  TProposal = unknown,
> {
  declare readonly [HSON_SCHEMA_EVIDENCE]: Readonly<{ value: TValue; mode: TMode; identity: TIdentity; proposal: TProposal }>;

  private constructor(source: HsonSchemaData, compiled: CompiledHsonSchema, key: object) {
    if (key !== authority) throw new TypeError("Hson Schema construction requires validated Schema data.");
    schema_state.set(this, Object.freeze({ source, compiled, digest: schema_definition_identity(compiled).digest }));
    Object.freeze(this);
  }

  static {
    issue_schema = (compilation) => {
      if (!compilation.ok) throw new TypeError(`Invalid Hson Schema: ${compilation.issues.map(issue => issue.message).join(" ")}`);
      const compiled = compilation.value;
      return new HsonSchema(encode_schema_definition(compiled.orderedDefinition), compiled, authority);
    };
  }

  /** @internal Defensively admit a portable Schema definition. */
  static fromHson(source: string): HsonSchema {
    return issue_schema(compile_portable_schema_definition(source));
  }

  toHson(): HsonSchemaData {
    return schema_state_of(this).source;
  }

  /** Certify a Data value, or explicit Document source for a Document Schema. */
  certify<TSchema extends HsonSchema, const TCandidate>(
    this: TSchema,
    candidate: TCandidate & ([TSchema] extends [HsonSchema<unknown, "document">]
      ? HsonCanonical | HsonAuthored : NoInfer<HsonDataInputCheck<TCandidate>>),
  ): Certified<TSchema, TCandidate> {
    const compiled = schema_state_of(this).compiled;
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
export function admit_authored_hson_schema(source: string): HsonSchema {
  return issue_schema(compile_hson_schema_declaration(source));
}

/** The ordinary broad Schema for every valid Hson data value. */
export const ANY_DATA: HsonSchema<DataValueRead, "data", unknown, DataValueInput> =
  admit_authored_hson_schema("<hson:schema:data>") as HsonSchema<DataValueRead, "data", unknown, DataValueInput>;

/** The ordinary broad Schema for every valid Hson document. */
export const ANY_DOCUMENT: HsonSchema<HsonNode, "document"> =
  admit_authored_hson_schema("<hson:schema:document any>") as HsonSchema<HsonNode, "document">;

function schema_state_of(schema: HsonSchema): Readonly<{ source: HsonSchemaData; digest: string; compiled: CompiledHsonSchema }> {
  const state = schema_state.get(schema);
  if (state === undefined) throw new TypeError("Expected a genuine HsonSchema object.");
  return state;
}

/** @internal Reuse the Schema object's eagerly compiled graph. */
export function compiled_hson_schema_of(schema: HsonSchema): CompiledHsonSchema {
  return schema_state_of(schema).compiled;
}

/** @internal Runtime contract identity; exact source remains separate provenance. */
export function hson_schema_digest(schema: HsonSchema): string { return schema_state_of(schema).digest; }

/** @internal Parse and fully validate transported source before comparing identity. */
export function hson_schema_source_digest(source: string): string { return hson_schema_digest(HsonSchema.fromHson(source)); }

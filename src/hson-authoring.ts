import { HSON_TAGGED_TEMPLATE_REQUIRED, reconstruct_hson_interpolated_template } from "./api/transform/hson-admission.js";
import { HsonDataValue, hson_data_from_value } from "./api/data/hson-data.js";
import { admit_canonical_hson_data_value, hson_data_text_from_value } from "./api/data/hson-data-hson.js";
import { ExactDocumentCarrier } from "./api/document/hson-document.js";
import { qualify_authored_document_source, assemble_authored_document, serialize_authored_document } from "./api/document/hson-authored.js";
import { ELEM_TAG, STR_TAG } from "./core/constants.js";
import type { HsonNode } from "./core/types.js";
import { parse_hson, parse_hson_interpolated_template } from "./api/transform/parsers/parse-hson.js";
import { tokenize_hson, tokenize_authored_document_library } from "./api/transform/parsers/tokenize-hson.js";
import { make_leaf } from "./api/transform/parsers/parse-tokens.js";
import { admit_hson_number } from "./core/hson-number.js";
import { projected_value_to_hson_node } from "./core/projected-value-graph.js";
import { canonical_hson_data_from_node } from "./core/hson-data-canonical-codec.js";
import type { OrderedProjectedValue } from "./core/ordered-projected-value.js";
import { detach_hson_root_value } from "./api/transform/utils/node-utils/detach-hson-root-value.js";
import { admit_portable_hson_node } from "./api/transform/utils/hson-utils/quid-ingress.js";
import { serialize_hson } from "./api/transform/serializers/serialize-hson.js";
import { _throw_transform_err } from "./core/errors.js";
import { is_transform_error } from "./core/errors.js";
import { is_Node } from "./core/node-guards.js";
import { admit_authored_hson_schema, HsonSchema } from "./api/schema/hson-schema.js";
import { parse_authored_query } from "./internal/authored-queries.js";
import { assert_hson_identifier_name } from "./core/hson-name.js";
import { analyze_part_definition, validate_part_definition_flags } from "./internal/part-definition.js";
import { type PartEvent } from "./internal/part-events.js";
import { parse_authored_event } from "./internal/authored-events.js";
import { dispatch_hson_declaration, recognize_hson_declaration } from "./internal/hson-declarative.js";
export { ANY_DATA, ANY_DOCUMENT } from "./api/schema/hson-schema.js";
import type { HsonAuthored, HsonCanonical, HsonData, HsonDocument, HsonEventSource, HsonQuerySource, HsonSchemaData } from "./api/transform/transform.types.js";
import type { Tokens } from "./api/transform/token.types.js";

type Substitution = string | number | boolean | null;
type DocumentSubstitution = Substitution | undefined;

function interpolation_position(source: string, offset: number) {
  const prefix = source.slice(0, offset);
  const lines = prefix.split(/\r\n|\r|\n/);
  return { index: offset, line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 };
}

function interpolation_values(
  source: string,
  tokens: readonly Tokens[],
  substitutions: readonly DocumentSubstitution[],
  mode: "canonical" | "document" | "data",
  quads = new Map<HsonNode, string>(),
) {
  const values: Array<readonly HsonNode[]> = [];
  for (const token of tokens) {
    if (token.kind !== "INTERPOLATION_SLOT") continue;
    const candidate = substitutions[token.slot];
    if (mode === "document" && candidate === undefined) {
      values[token.slot] = [];
      continue;
    }
    if (typeof candidate !== "string" && mode !== "document" && token.context !== "document-content"
      && (candidate === null || typeof candidate === "number" || typeof candidate === "boolean")) {
      values[token.slot] = [make_leaf(typeof candidate === "number" ? admit_hson_number(candidate) : candidate)];
      continue;
    }
    if (typeof candidate !== "string") {
      const unsupportedCanonical = mode === "canonical" && candidate !== null
        && typeof candidate !== "number" && typeof candidate !== "boolean";
      _throw_transform_err(
        mode === "document"
          ? "unquoted document interpolation requires authored document source or undefined; wrap strings in Hson quotes to insert text"
          : "unquoted interpolation requires Hson source or a primitive valid in this grammatical position",
        unsupportedCanonical ? "Hson" : `Hson.${mode}`, undefined, undefined,
        { code: unsupportedCanonical
            ? "HSON_TEMPLATE_SUBSTITUTION_TYPE_REQUIRED" : "HSON_INTERPOLATION_CANDIDATE_TYPE_INVALID", stage: "template-admission",
          source: interpolation_position(source, token.pos.index), path: `$slot[${token.slot}]` },
      );
    }
    try {
      if (mode === "document") {
        values[token.slot] = qualify_authored_document_source(candidate, quads).$_content.map((item) => {
          if (!is_Node(item)) throw new TypeError("Document root content must be nodes.");
          return item;
        });
      } else if (mode === "data" || token.context === "data-value") {
        values[token.slot] = [projected_value_to_hson_node(
          admit_canonical_hson_data_value(candidate),
        )];
      } else {
        const semantic = detach_hson_root_value(parse_hson(candidate));
        if (token.context === "document-content" && semantic.$_tag !== ELEM_TAG && semantic.$_tag !== STR_TAG) {
          throw new TypeError("Element content requires strings or elements.");
        }
        // A generic content cluster denotes ordered items, not an extra nested
        // wrapper. Scalars, objects and arrays remain one semantic value.
        values[token.slot] = semantic.$_tag === ELEM_TAG
          ? semantic.$_content.map((item) => {
            if (!is_Node(item)) throw new TypeError("Element content must be nodes.");
            return item;
          }) : [semantic];
      }
    } catch (cause) {
      _throw_transform_err(
        mode === "document"
          ? "unquoted document interpolation must contain valid authored document source; wrap it in Hson quotes to insert text"
          : "unquoted interpolation must contain valid Hson source for its grammatical position; wrap it in Hson quotes to insert a string",
        `Hson.${mode}`, undefined, cause,
        { code: "HSON_INTERPOLATION_CANDIDATE_INVALID", stage: "template-admission",
          source: interpolation_position(source, token.pos.index), path: `$slot[${token.slot}]` },
      );
    }
  }
  return values;
}

function canonical(strings: TemplateStringsArray, ...substitutions: readonly Substitution[]): HsonCanonical {
  const template = reconstruct_hson_interpolated_template(strings, substitutions);
  const tokens = tokenize_hson(template.source, 0, undefined, template.slots, "canonical", substitutions);
  const values = interpolation_values(template.source, tokens, substitutions, "canonical");
  const root = parse_hson_interpolated_template(template.source, "canonical", values, tokens);
  return serialize_hson(detach_hson_root_value(root));
}

function data_template_value(strings: TemplateStringsArray, substitutions: readonly Substitution[]): OrderedProjectedValue {
  const template = reconstruct_hson_interpolated_template(strings, substitutions);
  if (template.slots.length === 0) {
    try { return admit_canonical_hson_data_value(template.source); }
    catch (cause) {
      // Keep the source tag's structured syntax/portability errors while
      // sharing exact Data admission without normalization and reparsing.
      if (cause instanceof TypeError && is_transform_error(cause.cause)) throw cause.cause;
      throw cause;
    }
  }
  const tokens = tokenize_hson(template.source, 0, undefined, template.slots, "data", substitutions);
  const values = interpolation_values(template.source, tokens, substitutions, "data");
  try {
    const root = parse_hson_interpolated_template(template.source, "data", values, tokens);
    return canonical_hson_data_from_node(root);
  } catch (cause) {
    if (is_transform_error(cause)) throw cause;
    _throw_transform_err("composed Hson.data value failed admission", "Hson.data", undefined, cause,
      { code: "HSON_INTERPOLATION_COMPOSED_INVALID", stage: "canonical-data-admission" });
  }
}

/** Normalized Data source; the erased brand confers no runtime authority. */
function data_tag(strings: TemplateStringsArray, ...substitutions: readonly Substitution[]): HsonData {
  return hson_data_text_from_value(data_template_value(strings, substitutions));
}

/** HSON-only exact parsing, using the same admission and template composition as the source tag. */
function data_parse(source: string): HsonDataValue;
function data_parse(strings: TemplateStringsArray, ...substitutions: readonly Substitution[]): HsonDataValue;
function data_parse(input: string | TemplateStringsArray, ...substitutions: readonly Substitution[]): HsonDataValue {
  if (typeof input === "string") {
    if (substitutions.length !== 0) throw new TypeError("Hson.data.parse source invocation does not accept substitutions.");
    return hson_data_from_value(admit_canonical_hson_data_value(input));
  }
  return hson_data_from_value(data_template_value(input, substitutions));
}

function document_tag(strings: TemplateStringsArray, ...substitutions: readonly DocumentSubstitution[]): HsonAuthored {
  const template = reconstruct_hson_interpolated_template(strings, substitutions);
  const quads = new Map<HsonNode, string>();
  if (template.slots.length === 0) return serialize_authored_document(qualify_authored_document_source(template.source, quads), quads);
  const tokens = tokenize_authored_document_library(template.source, undefined, { slots: template.slots, substitutions });
  const values = interpolation_values(template.source, tokens, substitutions, "document", quads);
  try {
    const root = assemble_authored_document(tokens, values, quads);
    return serialize_authored_document(root, quads);
  } catch (cause) {
    if (is_transform_error(cause)) throw cause;
    _throw_transform_err("composed Hson.document value failed admission", "Hson.document", undefined, cause,
      { code: "HSON_INTERPOLATION_COMPOSED_INVALID", stage: "canonical-document-admission" });
  }
}

/** Capture a complete Part and lower its named inline Events in authored order. */
function part_tag(strings: TemplateStringsArray, ...substitutions: readonly DocumentSubstitution[]) {
  const template = reconstruct_hson_interpolated_template(strings, substitutions);
  const quads = new Map<HsonNode, string>();
  const events = new Map<string, HsonEventSource>();
  const parsed = new Map<string, PartEvent>();
  const tokens = tokenize_authored_document_library(template.source, undefined,
    template.slots.length ? { slots: template.slots, substitutions } : undefined, (name, source, at) => {
      if (events.has(name)) {
        _throw_transform_err(`Invalid or duplicate inline Part Event ${JSON.stringify(name)}.`, "Hson.part", undefined, undefined,
          { code: "HSON_EVENT_DECLARATION_INVALID", stage: "source-admission",
            source: {index: at.index, line: at.line, column: at.col} });
      }
      assert_hson_identifier_name(name, "Part");
      parsed.set(name, parse_authored_event(source, "Hson.part inline Event"));
      events.set(name, source as HsonEventSource);
    });
  const values = interpolation_values(template.source, tokens, substitutions, "document", quads);
  const root = assemble_authored_document(tokens, values, quads);
  if (root.$_content.length !== 1) throw new TypeError("Hson.part requires one governed element.");
  validate_part_definition_flags(root, parsed);
  analyze_part_definition(root, undefined, parsed);
  const document = serialize_authored_document(root, quads);
  return Object.freeze({document, ...(events.size ? {events: Object.freeze(Object.fromEntries(events))} : {})});
}

/** Validate one authored Event declaration, preserving the raw source. */
function event_tag(strings: TemplateStringsArray): HsonEventSource {
  if (arguments.length > 1) {
    _throw_transform_err("Hson.event requires a substitution-free tagged template.", "Hson.event", undefined, undefined,
      { code: HSON_TAGGED_TEMPLATE_REQUIRED, stage: "template-admission" });
  }
  const { source } = reconstruct_hson_interpolated_template(strings, []);
  dispatch_hson_declaration(recognize_hson_declaration(source), {
    "hson:event": text => parse_authored_event(text, "Hson.event"),
  }, "hson:event");
  return source as HsonEventSource;
}

/** Validate a reusable Query declaration, preserving authored source coordinates. */
function query_tag(strings: TemplateStringsArray): HsonQuerySource {
  if (arguments.length > 1) {
    _throw_transform_err("Hson.query requires a substitution-free tagged template.", "Hson.query", undefined, undefined,
      { code: HSON_TAGGED_TEMPLATE_REQUIRED, stage: "template-admission" });
  }
  const { source } = reconstruct_hson_interpolated_template(strings, []);
  parse_authored_query(source);
  return source as HsonQuerySource;
}

function schema_tag(strings: TemplateStringsArray): HsonSchema {
  if (arguments.length > 1) {
    _throw_transform_err("Hson.schema requires a substitution-free tagged template.", "Hson.schema", undefined, undefined,
      { code: HSON_TAGGED_TEMPLATE_REQUIRED, stage: "template-admission" });
  }
  const { source } = reconstruct_hson_interpolated_template(strings, []);
  return admit_authored_hson_schema(source);
}

export const Hson = Object.freeze({
  canonical,
  event: event_tag,
  query: query_tag,
  data: Object.freeze(Object.assign(data_tag, {
    parse: data_parse,
    from: HsonDataValue.from,
    fromSource: HsonDataValue.fromSource,
  })),
  part: part_tag,
  document: Object.freeze(Object.assign(document_tag, {
    fromHson(source: HsonCanonical): HsonDocument {
      const document = ExactDocumentCarrier.fromHson(source);
      return document.toHson() as HsonDocument;
    },
    fromNode(node: import("./core/types.js").HsonNode): HsonDocument {
      admit_portable_hson_node(node, "Hson.document.fromNode");
      return ExactDocumentCarrier.fromNode(node).toHson() as HsonDocument;
    },
    toNode(value: HsonDocument): import("./core/types.js").HsonNode {
      const document = ExactDocumentCarrier.fromHson(value);
      return document.toNode();
    },
  })),
  schema: Object.freeze(Object.assign(schema_tag, {
    fromHson(source: HsonSchemaData): HsonSchema {
      return HsonSchema.fromHson(source);
    },
  })),
});

export type { HsonAuthored, HsonCanonical, HsonData, HsonDocument, HsonEventSource, HsonQuerySource, HsonSchemaData, HsonSchema, HsonFromSchema, JsonFromSchema } from "./api/transform/transform.types.js";
export type {
  BasicValue, HsonAttrs, HsonMeta, HsonNode, ReadonlyHsonNode, HsonSemanticPrimitive, JsonValue, NodeContent, Primitive,
} from "./core/types.js";
export { TransformError, is_transform_error, read_transform_error_details } from "./core/errors.js";
export type { TransformErrorDetails, TransformErrorRelated, TransformErrorSource } from "./core/errors.js";

export { HsonDataValue } from "./api/data/hson-data.js";
export type { HsonDataInput } from "./api/data/hson-data.js";

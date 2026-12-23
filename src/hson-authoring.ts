import { HSON_TAGGED_TEMPLATE_REQUIRED, reconstruct_hson_interpolated_template } from "./api/transform/hson-admission.js";
import { HsonDataValue, hson_data_from_value } from "./api/data/hson-data.js";
import { admit_canonical_hson_data_value, hson_data_text_from_value } from "./api/data/hson-data-hson.js";
import { ExactDocumentCarrier } from "./api/document/hson-document.js";
import { qualify_authored_document_source, assemble_authored_document, serialize_authored_document } from "./api/document/hson-authored.js";
import { ELEM_TAG, STR_TAG } from "./core/constants.js";
import type { HsonNode } from "./core/types.js";
import { parse_hson, parse_hson_interpolated_template } from "./api/transform/parsers/parse-hson.js";
import { hson_lexical_cursor, tokenize_hson, tokenize_authored_document_library } from "./api/transform/parsers/tokenize-hson.js";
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
import { nominal_schema_compilation } from "./internal/hson-schema/compiled-handle.js";
import { schema_template_with_imports } from "./internal/hson-schema/authored/compile-source.js";
import { parse_authored_query } from "./internal/authored-queries.js";
import { qualify_part_definition } from "./internal/part-definition-validation.js";
import { read_authored_part_css, tokenize_authored_part } from "./internal/authored-part-source.js";
import { parse_named_document_event } from "./internal/authored-events.js";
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
  const { tokens, style } = tokenize_authored_part(template.source, undefined, { slots: template.slots, substitutions }, "Hson.document");
  const values = interpolation_values(template.source, tokens, substitutions, "document", quads);
  try {
    const root = assemble_authored_document(tokens, values, quads);
    if (style !== undefined) read_authored_part_css(style);
    return serialize_authored_document(root, quads, true, style);
  } catch (cause) {
    if (is_transform_error(cause)) throw cause;
    _throw_transform_err("composed Hson.document value failed admission", "Hson.document", undefined, cause,
      { code: "HSON_INTERPOLATION_COMPOSED_INVALID", stage: "canonical-document-admission" });
  }
}

/** Capture a complete Part and lower its named inline Events in authored order. */
function part_tag(strings: TemplateStringsArray, ...substitutions: readonly DocumentSubstitution[]):
  Readonly<{document: HsonAuthored; css?: import("./core/style.types.js").CssMap; events?: Readonly<Record<string, HsonEventSource>>}> {
  const template = whole_declaration_template(strings, substitutions);
  const quads = new Map<HsonNode, string>();
  const { tokens, events, parsed, style } = tokenize_authored_part(template.source, undefined,
    template.slots.length ? { slots: template.slots, substitutions } : undefined);
  const values = interpolation_values(template.source, tokens, substitutions, "document", quads);
  const root = assemble_authored_document(tokens, values, quads);
  qualify_part_definition(root, parsed);
  const document = serialize_authored_document(root, quads);
  return Object.freeze({document, ...(style === undefined ? {} : {css: read_authored_part_css(style)}),
    ...(events.size ? {events: Object.freeze(Object.fromEntries(events))} : {})});
}

/** A whole declaration slot delegates directly to the receiving family reader. */
function whole_declaration_template(strings: TemplateStringsArray, substitutions: readonly DocumentSubstitution[]) {
  const template = reconstruct_hson_interpolated_template(strings, substitutions);
  const candidate = substitutions[0], slot = template.slots[0];
  if (template.slots.length !== 1 || slot === undefined || typeof candidate !== "string") return template;
  // Appending a token detects a hole still inside a line comment.
  const before = hson_lexical_cursor(template.source.slice(0, slot.offset) + "<");
  const after = hson_lexical_cursor(template.source.slice(slot.offset));
  before.skipTrivia();
  after.skipTrivia();
  return before.offset() === slot.offset && after.peek() === "" ? { source: candidate, slots: [] } : template;
}

/** Validate one authored Event declaration, preserving the raw source. */
function event_tag(strings: TemplateStringsArray, ...substitutions: readonly DocumentSubstitution[]): HsonEventSource {
  const { source, slots } = whole_declaration_template(strings, substitutions);
  if (slots.length) {
    _throw_transform_err("Hson.event requires literal source or one whole Event declaration.", "Hson.event", undefined, undefined,
      { code: HSON_TAGGED_TEMPLATE_REQUIRED, stage: "template-admission" });
  }
  dispatch_hson_declaration(recognize_hson_declaration(source), {
    "hson:event": text => parse_named_document_event(text, "Hson.event"),
  }, "hson:event");
  return source as HsonEventSource;
}

/** Validate a reusable Query declaration, preserving authored source coordinates. */
function query_tag(strings: TemplateStringsArray, ...substitutions: readonly DocumentSubstitution[]): HsonQuerySource {
  const { source, slots } = whole_declaration_template(strings, substitutions);
  if (slots.length) {
    _throw_transform_err("Hson.query requires literal source or one whole Query declaration.", "Hson.query", undefined, undefined,
      { code: HSON_TAGGED_TEMPLATE_REQUIRED, stage: "template-admission" });
  }
  parse_authored_query(source);
  return source as HsonQuerySource;
}

function schema_tag(strings: TemplateStringsArray, ...substitutions: readonly HsonSchema[]): HsonSchema {
  const template = reconstruct_hson_interpolated_template(strings, substitutions);
  const { source, imports } = schema_template_with_imports(template, substitutions.map(nominal_schema_compilation));
  return admit_authored_hson_schema(source, imports);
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

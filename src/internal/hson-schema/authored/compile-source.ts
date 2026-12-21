import { read_transform_error_details } from "../../../core/errors.js";
import { ordered_projected_object } from "../../../core/ordered-projected-value.js";
import { source_point_range_at } from "../../embedded-hson/embedded-hson-source.js";
import {
  DATA_SCHEMA_DECLARATION, DOCUMENT_SCHEMA_DECLARATION,
  dispatch_hson_declaration, recognize_hson_declaration,
} from "../../hson-declarative.js";
import { compile_hson_schema_definition, type HsonSchemaCompilation, type HsonSchemaIssue } from "../compiler.js";
import { schema_source_span } from "../definition-source.js";
import { schema_authored_definition_source } from "./definition-source.js";
import { lower_schema_definition, SchemaLoweringError } from "./lower-definition.js";
import { read_schema_source, SchemaSourceError, type ReadSchemaSource } from "./source-reader.js";

const documentDefinition = ordered_projected_object([["type", "document"]]);

function compile_data(read: ReadSchemaSource, source: string): HsonSchemaCompilation {
  const lowered = lower_schema_definition(read.root);
  const result = compile_hson_schema_definition(lowered.orderedDefinition,
    schema_authored_definition_source(read, lowered, source.length));
  if (!result.ok) return {
    ...result, issues: result.issues.map(issue => issue.code !== "INVALID_UNION" ? issue :
      { ...issue, message: issue.message.replace(/\bunion\b/gi, "oneof") }),
  };
  const byName = new Map(result.value.symbols.definitions.map(definition => [definition.name, definition]));
  const usesByName = new Map<string, ReturnType<typeof schema_source_span>[]>();
  const references = read.references.map(use => {
    const range = schema_source_span(use.range, "exact");
    const ranges = usesByName.get(use.name);
    if (ranges) ranges.push(range);
    else usesByName.set(use.name, [range]);
    return Object.freeze({
      name: use.name, requiredCapability: "data" as const, targetId: byName.get(use.name)?.id, range,
    });
  });
  const definitions = [...byName.values()].map(definition => Object.freeze({
    ...definition, referenceRanges: Object.freeze(usesByName.get(definition.name) ?? []),
  }));
  const symbols = Object.freeze({ definitions: Object.freeze(definitions), references: Object.freeze(references) });
  return Object.freeze({ ...result, value: Object.freeze({ ...result.value, symbols }) });
}

function compile_document(read: ReadSchemaSource, source: string): HsonSchemaCompilation {
  const { root } = read;
  const marker = root.headers.at(0);
  const invalid = marker?.name !== "any" || marker.operand !== undefined
    ? marker ?? root.body ?? root : root.headers.at(1) ?? root.body;
  if (invalid !== undefined) {
    throw new SchemaLoweringError(invalid, "Document Schema requires the single bare any marker.",
      invalid === root ? "anchor" : "exact");
  }
  return compile_hson_schema_definition(documentDefinition, schema_authored_definition_source(read, {
    exactOriginAt: path => path.length === 0 || path.length === 1 && path[0] === "type" ? root : undefined,
    declarationAt: () => undefined,
  }, source.length));
}

/** Compile an already observed, complete source read. */
export function compile_read_schema_source(read: ReadSchemaSource, source: string, mode: "data" | "document"): HsonSchemaCompilation {
  try {
    return mode === "data" ? compile_data(read, source) : compile_document(read, source);
  } catch (error) {
    if (!(error instanceof SchemaLoweringError)) throw error;
    if (error.related !== undefined) {
      return { ok: false, issues: [{
        code: "INVALID_SCHEMA_EXPRESSION", path: [], message: error.message,
        range: schema_source_span(read.rangeOf(error.origin)!, "exact"),
        related: [schema_source_span(read.rangeOf(error.related)!, "exact")],
      }] };
    }
    throw new SchemaSourceError(source, read.rangeOf(error.origin)!, "SCHEMA_LOWERING",
      error.message, error.origin, error, error.accuracy);
  }
}

/** Compile a Schema 2.0 declaration with its authored source ranges. */
export function compile_hson_schema_declaration(source: string): HsonSchemaCompilation {
  if (typeof source !== "string") throw new TypeError("Expected authored Schema source text.");
  const head = recognize_hson_declaration(source);
  const domain = head.kind === "recognized" && head.domain === DOCUMENT_SCHEMA_DECLARATION
    ? DOCUMENT_SCHEMA_DECLARATION : DATA_SCHEMA_DECLARATION;
  try {
    return dispatch_hson_declaration(head, {
      [DATA_SCHEMA_DECLARATION]: text => compile_read_schema_source(read_schema_source(text, "data"), text, "data"),
      [DOCUMENT_SCHEMA_DECLARATION]: text => compile_read_schema_source(read_schema_source(text, "document"), text, "document"),
    }, domain);
  } catch (error) {
    const details = read_transform_error_details(error);
    if (!(error instanceof SchemaSourceError) && details === undefined) throw error;
    const code = error instanceof SchemaSourceError ? error.code : details?.code;
    const range = error instanceof SchemaSourceError ? error.range
      : head.kind === "recognized" || head.kind === "unsupported" || head.kind === "incomplete" ? head.nameRange
        : source_point_range_at(source, details?.source?.index ?? head.position.index)!;
    const issue: HsonSchemaIssue = {
      code: code === "SCHEMA_LOWERING" ? "INVALID_SCHEMA_EXPRESSION" : "INVALID_ROOT",
      sourceCode: code,
      path: Object.freeze([]),
      message: error instanceof Error ? error.message : String(error),
      range: schema_source_span(range, range.start === range.end ? "anchor"
        : error instanceof SchemaSourceError ? error.accuracy : "exact"),
    };
    return Object.freeze({ ok: false, issues: Object.freeze([Object.freeze(issue)]) });
  }
}

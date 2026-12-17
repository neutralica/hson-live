import { tokenize_authored_document_library } from "../api/transform/parsers/tokenize-hson.js";
import type { HsonEventSource } from "../api/transform/transform.types.js";
import { _throw_transform_err, TransformError, is_transform_error, type TransformErrorSource } from "../core/errors.js";
import { assert_hson_identifier_name } from "../core/hson-name.js";
import { parse_named_document_event } from "./authored-events.js";
import type { PartEvent } from "./part-events.js";

/** Scan the same complete-Part grammar for runtime admission and source diagnostics. */
export function tokenize_authored_part(source: string,
  collector?: Parameters<typeof tokenize_authored_document_library>[1],
  template?: Parameters<typeof tokenize_authored_document_library>[2],
  context = "Hson.part",
) {
  const events = new Map<string, HsonEventSource>();
  const parsed = new Map<string, PartEvent>();
  const eventPositions = new Map<string, TransformErrorSource>();
  const eventRanges = new Map<string, Readonly<{start: number; end: number}>>();
  const tokens = tokenize_authored_document_library(source, collector, template, (name, declaration, at, open) => {
    const previous = eventPositions.get(name);
    if (previous !== undefined) {
      _throw_transform_err(`Invalid or duplicate inline Part Event ${JSON.stringify(name)}.`, "Hson.part", undefined, undefined,
        { code: "HSON_EVENT_DECLARATION_INVALID", stage: "source-admission",
          source: { index: at.index, line: at.line, column: at.col },
          related: [{ role: "first-declaration", source: previous }] });
    }
    assert_hson_identifier_name(name, "Part");
    try {
      parsed.set(name, parse_named_document_event(declaration, context + " inline Event"));
    } catch (error) {
      if (!is_transform_error(error)) throw error;
      const position = ({index, line, column}: TransformErrorSource): TransformErrorSource => ({
        index: open.index + 1 + index,
        line: open.line + line - 1,
        column: line === 1 ? open.col + column : column,
      });
      throw new TransformError(error.message, {
        operation: error.operation, code: error.code, stage: error.stage, path: error.path,
        source: error.source === undefined ? undefined : position(error.source),
        related: error.related?.map(({role, source}) => ({role, source: position(source)})),
      }, error);
    }
    events.set(name, declaration as HsonEventSource);
    eventPositions.set(name, { index: at.index, line: at.line, column: at.col });
    eventRanges.set(name, {start: open.index + 1, end: open.index + 1 + declaration.length});
  });
  return { tokens, events, parsed, eventRanges };
}

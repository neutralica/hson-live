import {
  schema_source_span,
  type HsonSchemaDefinitionPath, type HsonSchemaDefinitionSource, type HsonSchemaSourceRole,
} from "../definition-source.js";
import type { HsonSourceRange } from "../../hson-source-provenance/hson-source-provenance.js";
import type { ReadSchemaSource } from "./source-reader.js";
import { is_schema_occurrence, type SchemaOrigin } from "./structure.js";

type DefinitionOrigins = Readonly<{
  exactOriginAt(path: HsonSchemaDefinitionPath): SchemaOrigin | undefined;
  declarationAt(path: HsonSchemaDefinitionPath): SchemaOrigin | undefined;
}>;

export function schema_authored_definition_source(
  read: ReadSchemaSource, origins: DefinitionOrigins, sourceLength: number,
): HsonSchemaDefinitionSource {
  function rangeOf(origin: SchemaOrigin, role: HsonSchemaSourceRole): HsonSourceRange | undefined {
    if (role === "coverage" || role === "declaration") return read.rangeOf(origin);
    if (role === "name") {
      if (!is_schema_occurrence(origin) && origin.kind !== undefined) return undefined;
      const token = read.nameRangeOf(origin);
      // Quoted application names select the authored spelling inside the delimiters.
      return token && origin.kind === "name" ? { start: token.start + 1, end: token.end - 1 } : token;
    }
    if (role === "reference") {
      const token = origin.kind === "value" ? read.rangeOf(origin) : undefined;
      return token && { start: token.start + 1, end: token.end - 1 };
    }
    const value = origin.kind === "value" ? read.rangeOf(origin)
      : origin.kind === undefined ? read.operandRangeOf(origin) : undefined;
    return role === "diagnostic" ? value ?? read.rangeOf(origin) : value;
  }

  return Object.freeze({
    kind: "authored",
    sourceRange: schema_source_span({ start: 0, end: sourceLength }, "exact"),
    range(path: HsonSchemaDefinitionPath, role: HsonSchemaSourceRole) {
      const declaration = origins.declarationAt(path);
      const origin = (role === "name" || role === "declaration") && declaration !== undefined
        ? declaration : origins.exactOriginAt(path);
      if (origin !== undefined) {
        const range = rangeOf(origin, role);
        return range && schema_source_span(range, "exact");
      }
      // The lowerer leaves literal Data intact. Resolve nested operands relative
      // to their own admitted value, then shift the proven interval into the declaration.
      for (let length = path.length - 1; length >= 0; length -= 1) {
        const parent = origins.exactOriginAt(path.slice(0, length));
        if (parent === undefined) continue;
        const operand = parent.kind === "value" ? parent : parent.kind === undefined
          && typeof parent.operand === "object" ? parent.operand : undefined;
        if (operand === undefined) break;
        const range = read.dataSourceOf(operand)?.range(path.slice(length), role);
        const start = read.rangeOf(operand)?.start;
        return range && start !== undefined
          ? schema_source_span({ start: start + range.start, end: start + range.end }, "exact")
          : undefined;
      }
      return undefined;
    },
  });
}

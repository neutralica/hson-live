import type { HsonNode } from "../../core/types.js";
import { resolve_projected_hson_location } from "../../api/livemap/livemap.editor.js";
import type { HsonSourceProvenance, HsonSourceRange } from "../hson-source-provenance/hson-source-provenance.js";

export type HsonSchemaDefinitionPath = readonly (string | number)[];
export type HsonSchemaSourceRole = "coverage" | "declaration" | "name" | "reference" | "value" | "diagnostic";
export type HsonSchemaSourceRange = HsonSourceRange & Readonly<{ accuracy?: "exact" | "anchor" }>;

export interface HsonSchemaDefinitionSource {
  readonly kind: "authored" | "data" | "portable";
  readonly sourceRange: HsonSchemaSourceRange;
  range(path: HsonSchemaDefinitionPath, role: HsonSchemaSourceRole): HsonSchemaSourceRange | undefined;
}

export function schema_source_span(range: HsonSourceRange, accuracy: "exact" | "anchor"): HsonSchemaSourceRange {
  return Object.freeze({ ...range, accuracy });
}

/** Resolve definition paths in the existing Data source and in literal Data operands. */
export function schema_data_definition_source(
  root: HsonNode, provenance: HsonSourceProvenance, kind: "data" | "portable" = "data",
): HsonSchemaDefinitionSource {
  return Object.freeze({
    kind,
    sourceRange: provenance.sourceRange,
    range(path: HsonSchemaDefinitionPath, role: HsonSchemaSourceRole) {
      const location = resolve_projected_hson_location(root, path);
      if (location === undefined) return undefined;
      const name = () => provenance.range({ kind: "node", path: location.wrapperPath, role: "name" });
      const coverage = () => provenance.range({ kind: "node", path: location.valuePath, role: "coverage" });
      const value = () => location.scalarValuePath === undefined ? undefined
        : provenance.range({ kind: "node", path: location.scalarValuePath, role: "value" });
      switch (role) {
        case "name": return name();
        case "reference": case "value": return value();
        case "declaration": return provenance.range({ kind: "node", path: location.wrapperPath, role: "coverage" });
        case "coverage": return coverage();
        case "diagnostic": return value() ?? name() ?? coverage();
      }
    },
  });
}

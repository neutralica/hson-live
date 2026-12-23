import { read_schema_source, SchemaSourceError } from "../../../src/internal/hson-schema/authored/source-reader.js";
import { recognize_hson_declaration, DATA_SCHEMA_DECLARATION } from "../../../src/internal/hson-declarative.js";
import type { DiscoveredHsonSchemaDeclaration } from "../../../src/internal/hson-schema/schema-discovery.js";
import type { SourceEvent } from "./source-structure.js";
import { independent_event_operand_issues, parse_named_document_event } from "../../../src/internal/authored-events.js";
import * as messages from "./diagnostic-messages.js";
import { qualify_mixed_part_literal, admit_hson_tagged_source, compile_hson_schema_tagged_source, hson_tagged_escape_ranges, hson_tagged_literal, parse_hson_event_tagged_source, schema_interpolation_source } from "../../../src/internal/embedded-hson/hson-tagged-source-admission.js";
import { tokenize_authored_part } from "../../../src/internal/authored-part-source.js";
import { HSON_TAGGED_TEMPLATE_REQUIRED, is_whole_declaration_slot } from "../../../src/api/transform/hson-admission.js";
import { tokenize_hson, tokenize_authored_document_library, scan_hson_template_segments } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { reject_portable_quid_tokens } from "../../../src/api/transform/parsers/parse-hson-source.js";
import { parse_authored_document_library, register_document_quad_declaration } from "../../../src/api/livemap/livemap.document.quad-authoring.js";
import { read_transform_error_details } from "../../../src/core/errors.js";
import { interpolation_site } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import { source_point_range_at, type HostSourceRange } from "../../../src/internal/embedded-hson/embedded-hson-source.js";
import { type HsonAuthoringKind, type HsonTaggedTemplateSource, type InterpolatedEmbeddedHsonTemplate } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import type { DocumentDiagnosticSpec } from "./document-diagnostics.js";

import type { AuthoredQuadDeclaration } from "../../../src/api/transform/token.types.js";
import type { HsonSourceLexicalCollector } from "../../../src/internal/hson-source-provenance/hson-source-provenance.js";

type Literal = ReturnType<typeof interpolation_site>["literals"][number];

function diagnostic(error: unknown, literal: Literal, fallback: HostSourceRange, kind?: HsonAuthoringKind,
  mapSource?: (index: number) => HostSourceRange | undefined,
): DocumentDiagnosticSpec {
  const details = read_transform_error_details(error);
  if (details === undefined && !(error instanceof TypeError) && !(error instanceof SyntaxError)) throw error;
  const map = mapSource ?? ((index: number): HostSourceRange | undefined => {
    const point = source_point_range_at(literal.raw, index);
    if (!point) return undefined;
    const start = literal.boundaries[point.start], end = literal.boundaries[point.end];
    return start === undefined || end === undefined ? undefined : { start, end };
  });
  const primary = details?.source && map(details.source.index);
  const migration = details?.code === "HSON_PART_REFERENCE_INVALID" && details.source !== undefined
    && literal.raw[details.source.index] === "#";
  const valueEnd = (kind === "event" || kind === "part" || migration || details?.code === "HSON_PART_SELECTOR_INVALID") ? details?.related?.find(item => item.role === "value-end")?.source.index : undefined;
  const end = valueEnd === undefined ? undefined : literal.boundaries[valueEnd];
  const span = primary && end !== undefined && end >= primary.end ? { start: primary.start, end } : undefined;
  return {
    message: error instanceof Error ? error.message : kind === undefined ? messages.hsonAdmissionFailed : `Hson.${kind} requires ${`${kind}-mode Hson`}.`,
    range: span ?? primary ?? fallback, source: "Hson", code: details?.code,
    precision: span !== undefined ? "exact" : !primary ? "fallback" : mapSource === undefined && details?.source?.index === literal.raw.length ? "eof" : "point",
    related: (details?.related ?? []).flatMap(item => {
      const range = map(item.source.index);
      return range ? [{ message: messages.hsonSourceRelated(item.role), range }] : [];
    }),
  };
}

export function diagnose_mixed_part_literal(literal: Literal): readonly DocumentDiagnosticSpec[] {
  try { qualify_mixed_part_literal(literal.raw); }
  catch (error) { return [diagnostic(error, literal, literal.range, "part")]; }
  return [];
}

export function diagnose_hson_tag(source: HsonTaggedTemplateSource, literal = hson_tagged_literal(source)): readonly DocumentDiagnosticSpec[] {
  // Discovery proved a closed, substitution-free host literal. Only a
  // backslash can introduce a cooked escape defect in that literal.
  const escapeRanges = literal.raw.includes("\\") ? hson_tagged_escape_ranges(source) : [];
  try {
    if (source.authoringKind === "event") {
      parse_hson_event_tagged_source(source, literal.raw, escapeRanges);
      return [];
    }
    if (source.authoringKind === "schema") {
      const { compilation: result } = compile_hson_schema_tagged_source(source, literal, escapeRanges);
      if (result.ok) return [];
      return result.issues.map(issue => {
        const start = literal.boundaries[issue.range?.start ?? -1];
        const end = literal.boundaries[issue.range?.end ?? -1];
        const exact = start !== undefined && end !== undefined && issue.range?.accuracy === "exact";
        return {
          range: start === undefined || end === undefined ? source.bodyRange : { start, end },
          source: "Hson Schema", code: issue.sourceCode ?? issue.code,
          message: exact ? issue.message : issue.message + " (source anchor)",
          precision: exact ? "exact" : "anchor", related: issue.related?.flatMap(related => {
            const from = literal.boundaries[related.start], to = literal.boundaries[related.end];
            return from === undefined || to === undefined ? [] :
              [{ message: "Related Schema declaration or constraint", range: { start: from, end: to } }];
          }) ?? [],
        };
      });
    }
    const raw = admit_hson_tagged_source(source, escapeRanges, literal);
    // Known duplicate names will fail governed admission; diagnose them while
    // retaining the distinction from canonical producer proof.
    if (source.authoringKind === "document") parse_authored_document_library(raw);
    return [];
  } catch (error) {
    const failure = diagnostic(error, literal, source.bodyRange, source.authoringKind);
    if (failure.code === HSON_TAGGED_TEMPLATE_REQUIRED && escapeRanges.length > 0
      && source.authoringKind !== "document" && source.authoringKind !== "data" && source.authoringKind !== "canonical") {
      return escapeRanges.map(range => ({ ...failure, range, precision: "exact" }));
    }
    return source.authoringKind === "event" ? merge_event_operand_issues(failure, literal, "Hson.event") : [failure];
  }
}

function merge_event_operand_issues(first: DocumentDiagnosticSpec, literal: Literal, operation: string): readonly DocumentDiagnosticSpec[] {
  const issues = [first];
  const seen = new Set([JSON.stringify([first.code, first.range.start, first.range.end])]);
  for (const cause of independent_event_operand_issues(literal.raw, operation)) {
    const issue = diagnostic(cause, literal, literal.range, "event");
    const key = JSON.stringify([issue.code, issue.range.start, issue.range.end]);
    if (!seen.has(key)) {
      seen.add(key);
      issues.push(issue);
    }
  }
  return issues;
}

export function diagnose_inline_event_bodies(events: readonly SourceEvent[], operation: string): readonly DocumentDiagnosticSpec[] {
  const results: DocumentDiagnosticSpec[] = [];
  for (const {literal, complete} of events) {
    const {raw} = literal;
    try { parse_named_document_event(raw, operation); }
    catch (cause) {
      const details = read_transform_error_details(cause);
      const valueEnd = details?.related?.find(item => item.role === "value-end")?.source.index;
      // Only a framed declaration or an independently completed operand can certify an error.
      if (details?.source === undefined || !complete && (valueEnd === undefined || valueEnd >= raw.length)) continue;
      const first = diagnostic(cause, literal, literal.range, "event");
      results.push(...(complete ? merge_event_operand_issues(first, literal, operation) : [first]));
    }
  }
  return results;
}

// Only irrevocable lexer failures in the prefix, before any unknown value.
// Incomplete containers/tokens and downstream structure cannot be decided here.
// Codes are emitted by the real tokenizer, not matched by editor syntax rules.
const prefixFailures = new Set(["HSON_NUMBER_LEADING_PLUS", "HSON_NUMBER_LEADING_ZERO",
  "HSON_STRING_CONTROL_UNESCAPED", "HSON_NAME_CONTROL_UNESCAPED", "HSON_NAME_LEGACY_BACKTICK", "HSON_UNSUPPORTED_WHITESPACE"]);
// These declarations are wholly owned by literal source, even around unknown
// content slots. They must not disappear through the conservative prefix filter.
const declarationFailures = new Set(["HSON_EVENT_DECLARATION_INVALID", "HSON_EVENT_REFERENCE_INVALID", "HSON_ELEMENT_DUPLICATE_ATTRIBUTE", "HSON_LIBRARY_QUAD_INVALID", "HSON_LIBRARY_QUAD_DUPLICATE",
  "HSON_LIBRARY_QUAD_INELIGIBLE", "HSON_ELEMENT_QUID_INVALID", "HSON_ELEMENT_HEADER_AFTER_CONTENT",
  "PORTABLE_RUNTIME_QUID_FORBIDDEN", "HSON_PART_DECLARATION_INVALID", "HSON_EXECUTABLE_APPLICATION_INVALID",
  "HSON_ELEMENT_SHORTHAND_INVALID", "HSON_ELEMENT_SHORTHAND_CONFLICT", "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID"]);

export function diagnose_schema_interpolation(source: InterpolatedEmbeddedHsonTemplate,
  site = interpolation_site(source, source.fileName), known?: DiscoveredHsonSchemaDeclaration,
): readonly DocumentDiagnosticSpec[] {
  if (site.literals.some(literal => literal.raw.includes("\\"))) {
    const errors = hson_tagged_escape_ranges(source).filter(error => site.literals.some(literal =>
      literal.range.start <= error.start && error.end <= literal.range.end));
    if (errors.length > 0) return errors.map(range => ({
      message: "Invalid Hson tagged template escape.", code: HSON_TAGGED_TEMPLATE_REQUIRED,
      range, source: "Hson", precision: "exact", related: [],
    }));
  }
  if (known?.interpolation !== undefined && known.compilation !== undefined) {
    if (known.compilation.ok) return [];
    const map = known.interpolation.toHost;
    return known.compilation.issues.map(issue => ({
      message: issue.message, code: issue.sourceCode ?? issue.code, source: "Hson Schema",
      range: issue.range === undefined ? source.bodyRange : map(issue.range).range,
      precision: issue.range?.accuracy === "exact" ? "exact" : "anchor",
      related: issue.related?.map(range => ({ message: "Related Schema declaration or constraint", range: map(range).range })) ?? [],
    }));
  }

  const { source: projected, imports, toHost } = schema_interpolation_source(site);
  const misplaced = (range = source.substitutionRanges[0]!): readonly DocumentDiagnosticSpec[] => [{
    message: "A Schema substitution must occupy the complete expression of def:Name in a Data Schema.",
    range, code: "HSON_SCHEMA_INTERPOLATION_FORBIDDEN", source: "Hson Schema", precision: "exact", related: [],
  }];
  const head = recognize_hson_declaration(projected);
  if (head.kind !== "recognized" || head.domain !== DATA_SCHEMA_DECLARATION) return misplaced();
  try {
    read_schema_source(projected, "data", undefined, new Set(imports.keys()));
  } catch (error) {
    if (!(error instanceof SchemaSourceError)) throw error;
    const origin = toHost(error.range);
    if (origin.kind === "substitution-expression" || error.message.includes("Schema substitution")) return misplaced(origin.range);
    return [{
      message: error.message, code: error.code, source: "Hson Schema",
      range: origin.range, precision: error.accuracy, related: [],
    }];
  }
  return [];
}

export function diagnose_hson_prefix(source: InterpolatedEmbeddedHsonTemplate, literalQuadsOnly = false,
  site = interpolation_site(source, source.fileName),
): readonly DocumentDiagnosticSpec[] {
  if (source.authoringKind === "schema") return literalQuadsOnly ? [] : diagnose_schema_interpolation(source, site);
  const literal = site.literals[0]!;
  const preview = scan_hson_template_segments(
    site.literals.map(part => part.raw),
    site.expressions.map(() => "x"),
  );
  if (source.authoringKind === "event" || source.authoringKind === "query") {
    const range = source.substitutionRanges[0]!;
    const slot = preview.slots[0];
    const failure: DocumentDiagnosticSpec = {
      message: `Hson.${source.authoringKind} requires literal source or one whole declaration.`,
      range, source: "Hson", code: HSON_TAGGED_TEMPLATE_REQUIRED, precision: "exact", related: [],
    };
    if (slot === undefined || preview.slots.length !== 1) return [failure];
    if (site.literals.some(part => part.raw.includes("\\"))) {
      const escapeRanges = hson_tagged_escape_ranges(source)
        .filter(error => site.literals.some(part => part.range.start <= error.start && error.end <= part.range.end));
      if (escapeRanges.length > 0) {
        return escapeRanges.map(range => ({ ...failure, range, message: "Invalid Hson tagged template escape." }));
      }
    }
    let triviaIssue: DocumentDiagnosticSpec | undefined;
    const whole = is_whole_declaration_slot(preview.source, slot.offset, (error, following) => {
      triviaIssue = diagnostic(error, following ? site.literals[1]! : literal, range, source.authoringKind);
      return false;
    });
    return whole ? [] : [triviaIssue ?? failure];
  }
  const mapPreview = (index: number): HostSourceRange | undefined => {
    let offset = 0;
    for (const part of site.literals) {
      if (index < offset + part.raw.length) {
        const point = source_point_range_at(part.raw, index - offset);
        if (point === undefined) return undefined;
        const start = part.boundaries[point.start], end = part.boundaries[point.end];
        return start === undefined || end === undefined ? undefined : { start, end };
      }
      offset += part.raw.length;
    }
    return undefined;
  };
  const quadDiagnostics: DocumentDiagnosticSpec[] = [];
  const names = new Map<string, AuthoredQuadDeclaration>();
  const collector: HsonSourceLexicalCollector = {
    recordToken(token) {
      if (token.kind !== "OPEN" || token.quad === undefined) return;
      try { register_document_quad_declaration(names, token.quad); }
      catch (error) { quadDiagnostics.push(diagnostic(error, literal, source.bodyRange, source.authoringKind, mapPreview)); }
    },
    recordAttribute() {},
  };
  // Retain observed declarations even if a later incomplete suffix stops scanning.
  // Slots remain opaque; only literal OPEN tokens can contribute names.
  if (preview.slots.length !== 0 || literalQuadsOnly) {
    try {
      const substitutions = site.expressions.map(() => "x");
      const tokens = source.authoringKind === "part"
        ? tokenize_authored_part(preview.source, collector, { slots: preview.slots, substitutions }).tokens
        : source.authoringKind === "document"
        ? tokenize_authored_document_library(preview.source, collector, { slots: preview.slots, substitutions })
        : tokenize_hson(preview.source, 0, undefined, preview.slots, source.authoringKind, substitutions, source.authoringKind);
      reject_portable_quid_tokens(tokens);
    } catch (error) {
      if (literalQuadsOnly) return quadDiagnostics;
      const details = read_transform_error_details(error);
      // A malformed literal escape remains certain across opaque scalar slots.
      if (details !== undefined && (declarationFailures.has(details.code) || details.code === "invalid-json-escape") && details.source !== undefined
        && mapPreview(details.source.index) !== undefined
        && (details.code !== "HSON_ELEMENT_DUPLICATE_ATTRIBUTE"
          || details.related?.some(item => item.role === "first-declaration" && mapPreview(item.source.index) !== undefined))) {
        return [...quadDiagnostics, diagnostic(error, literal, source.bodyRange, source.authoringKind, mapPreview)];
      }
      // Authored object/element mode crossings are knowable without evaluating
      // a substitution. Use the same scanner's contextual grammar observation.
      if (details?.code === "HSON_STRUCTURAL_MODE_CROSSING") {
        if (details.source && details.source.index < literal.raw.length) {
          return [...quadDiagnostics, diagnostic(error, literal, source.bodyRange, source.authoringKind)];
        }
        return [...quadDiagnostics, { message: error instanceof Error ? error.message : "Invalid Hson context.",
          range: source.bodyRange, source: "Hson", code: details.code, precision: "fallback", related: [] }];
      }
      const rejectedSlot = preview.slots.find(item => item.offset === details?.source?.index);
      if (details?.code === "HSON_INTERPOLATION_POSITION_INVALID" || details?.code === "HSON_PART_ARGUMENT_INVALID" && rejectedSlot !== undefined) {
        const slot = rejectedSlot ?? preview.slots[0]!;
        return [...quadDiagnostics, { message: error instanceof Error ? error.message : "Interpolation is not allowed here.",
          range: source.substitutionRanges[slot.substitution]!, source: "Hson", code: details.code, precision: "exact", related: [] }];
      }
    }
  }
  if (literalQuadsOnly) return quadDiagnostics;
  try {
    if (source.authoringKind === "part") tokenize_authored_part(literal.raw);
    else if (source.authoringKind === "document") tokenize_authored_document_library(literal.raw);
    else tokenize_hson(literal.raw);
  } catch (error) {
    const details = read_transform_error_details(error);
    if (!details) throw error;
    if (prefixFailures.has(details.code) && details.source && details.source.index < literal.raw.length - 1) {
      return [...quadDiagnostics, diagnostic(error, literal, literal.range)];
    }
  }
  return quadDiagnostics;
}

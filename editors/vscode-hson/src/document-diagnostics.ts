import type { RegionalKind } from "./raw-regions.js";
import { source_region, source_revision, type SourceRevision } from "./source-revision.js";
import ts from "typescript";
import { project_schema_declarations } from "../../../src/internal/hson-schema/schema-discovery.js";
import type { InterpolatedEmbeddedHsonTemplate } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { parse_authored_query } from "../../../src/internal/authored-queries.js";
import { independent_event_operand_issues, parse_named_document_event } from "../../../src/internal/authored-events.js";
import { recognize_hson_declaration } from "../../../src/internal/hson-declarative.js";
import { compile_hson_schema_declaration } from "../../../src/internal/hson-schema/authored/compile-source.js";
import * as messages from "./diagnostic-messages.js";
import { is_workspace_typescript_source } from "./typescript-project-discovery.js";
import { hson } from "../../../src/hson.js";
import { parse_hson } from "../../../src/api/transform/parsers/parse-hson.js";
import { qualify_authored_document_source } from "../../../src/api/document/hson-authored.js";
import { parse_authored_document_library } from "../../../src/api/livemap/livemap.document.quad-authoring.js";
import { admit_canonical_hson_data_value } from "../../../src/api/data/hson-data-hson.js";
import type { StandaloneAuthoringMode } from './authoring-mode.js';
import {
  read_transform_error_details,
  type TransformErrorDetails,
  type TransformErrorSource,
} from "../../../src/core/errors.js";
import {
  source_point_range_at,
  type HostSourceRange,
} from "../../../src/internal/embedded-hson/embedded-hson-source.js";
import type { EventBodyCache, ReuseEventBody } from "./event-body-cache.js";
import { diagnose_mixed_part_literal, diagnose_inline_event_bodies, diagnose_hson_tag, diagnose_hson_prefix, diagnose_schema_interpolation } from "./tag-admission.js";
import { static_interpolation_diagnostics } from "./static-interpolation-diagnostics.js";
import { apply_hson_diagnostic_expectations, HSON_EXPECT_ERROR_MARKER, type ExpectationRegion } from "./diagnostic-expectations.js";
import {
  map_static_hson_point,
  type StaticHsonSource,
} from "../../../src/internal/embedded-hson/static-hson-source.js";

export const DIAGNOSTIC_SOURCE = "Hson";
const DIAGNOSTICS_IGNORE_FILE_DIRECTIVE = "@hson-diagnostics-ignore-file";
export type SupportedLanguageId = "hson" | "typescript" | "typescriptreact";

export type DocumentDiagnosticInput = Readonly<{
  languageId: string;
  fileName: string;
  text: string;
  authoringMode?: StandaloneAuthoringMode;
  mixedScratchpad?: true;
  sourceProgram?: ts.Program;
  uri?: string;
  version?: number;
}>;

export type RelatedDiagnosticSpec = Readonly<{
  message: string;
  range: HostSourceRange;
}>;

export type DocumentDiagnosticSpec = Readonly<{
  runtimeAdmission?: boolean;
  hostOrigin?: import("../../../src/internal/trusted-schema-diagnostics/interpolation-source.js").HostOrigin["kind"];
  message: string;
  range: HostSourceRange;
  source: typeof DIAGNOSTIC_SOURCE | "Hson Schema";
  code?: string;
  precision: "point" | "eof" | "fallback" | "exact" | "anchor" | "unresolved" | "substitution-expression";
  related: readonly RelatedDiagnosticSpec[];
}>;

function isTypeScriptInput(input: DocumentDiagnosticInput): boolean {
  return input.languageId === "typescript" && is_workspace_typescript_source(input.fileName) && !/\.tsx$/i.test(input.fileName);
}

function isTypeScriptReactInput(input: DocumentDiagnosticInput): boolean {
  return input.languageId === "typescriptreact" && is_workspace_typescript_source(input.fileName) && /\.tsx$/i.test(input.fileName);
}

export function is_supported_document(input: DocumentDiagnosticInput): boolean {
  return input.languageId === "hson"
    || isTypeScriptInput(input)
    || isTypeScriptReactInput(input);
}

function hasDiagnosticsIgnoreFileDirective(input: DocumentDiagnosticInput): boolean {
  let cursor = 0;
  while (cursor < input.text.length) {
    const character = input.text[cursor];
    if (character === " " || character === "\t" || character === "\r" || character === "\n") {
      cursor += 1;
      continue;
    }
    if (input.text.startsWith("//", cursor)) {
      const end = input.text.indexOf("\n", cursor + 2);
      const commentEnd = end === -1 ? input.text.length : end;
      if (input.text.slice(cursor + 2, commentEnd).trim() === DIAGNOSTICS_IGNORE_FILE_DIRECTIVE) return true;
      cursor = commentEnd;
      continue;
    }
    if (input.languageId !== "hson" && input.text.startsWith("/*", cursor)) {
      const end = input.text.indexOf("*/", cursor + 2);
      if (end === -1) return false;
      cursor = end + 2;
      continue;
    }
    return false;
  }
  return false;
}

function fallbackRange(text: string): HostSourceRange {
  return Object.freeze({ start: 0, end: text.length });
}

function mapStandaloneSource(
  text: string,
  source: TransformErrorSource,
): HostSourceRange | undefined {
  return source_point_range_at(text, source.index);
}

function relatedFromDetails(
  text: string,
  details: TransformErrorDetails,
): readonly RelatedDiagnosticSpec[] {
  return Object.freeze((details.related ?? []).flatMap((item) => {
    const range = mapStandaloneSource(text, item.source);
    return range === undefined
      ? []
      : [Object.freeze({
          message: messages.hsonSourceRelated(item.role),
          range,
        })];
  }));
}

export function transform_error_to_standalone_diagnostic(
  error: unknown,
  text: string,
): DocumentDiagnosticSpec | undefined {
  const details = read_transform_error_details(error);
  if (details === undefined) return undefined;
  const exactRange = details.source === undefined
    ? undefined
    : mapStandaloneSource(text, details.source);
  const migration = details.code === "HSON_PART_REFERENCE_INVALID" && details.source !== undefined
    && text[details.source.index] === "#";
  const valueEnd = details.code === "HSON_PART_SELECTOR_INVALID" || migration
    ? details.related?.find(item => item.role === "value-end")?.source.index : undefined;
  const span = exactRange !== undefined && valueEnd !== undefined && valueEnd >= exactRange.end
    ? { start: exactRange.start, end: valueEnd } : undefined;
  const range = span ?? exactRange ?? fallbackRange(text);
  const precision = span !== undefined ? "exact" : exactRange === undefined
    ? "fallback"
    : details.source?.index === text.length ? "eof" : "point";
  return Object.freeze({
    message: error instanceof Error ? error.message : messages.hsonValidationFailed,
    range,
    source: DIAGNOSTIC_SOURCE,
    code: details.code,
    precision,
    related: relatedFromDetails(text, details),
  });
}

export function validateStandalone(text: string, mode: StandaloneAuthoringMode = 'canonical'): readonly DocumentDiagnosticSpec[] {
  try {
    if (mode === 'document') {
      // Same admission and declaration checks as Hson.document. This never
      // qualifies the source as canonical Transform input or issues identities.
      parse_authored_document_library(text);
      qualify_authored_document_source(text, new Map());
    } else if (mode === 'data') {
      parse_hson(text); // Retain canonical lexical/identity diagnostics before family qualification.
      admit_canonical_hson_data_value(text);
    }
    else hson.fromHson(text).toNode();
    return Object.freeze([]);
  } catch (error) {
    const diagnostic = transform_error_to_standalone_diagnostic(error, text);
    if (diagnostic === undefined) {
      if (mode === 'canonical' || !(error instanceof TypeError || error instanceof SyntaxError)) throw error;
      return [{message:error.message,range:fallbackRange(text),source:DIAGNOSTIC_SOURCE,precision:'fallback',related:[]}];
    }
    return Object.freeze([diagnostic]);
  }
}

// Cache only literal-relative diagnostics, including secondary source ranges.
function move_diagnostic(spec: DocumentDiagnosticSpec, offset: number): DocumentDiagnosticSpec {
  const move = ({ start, end }: HostSourceRange) => ({ start: start + offset, end: end + offset });
  return { ...spec, range: move(spec.range), related: spec.related.map(item => ({ ...item, range: move(item.range) })) };
}

function independentEventIssues(
  ordinary: readonly DocumentDiagnosticSpec[], recovered: readonly DocumentDiagnosticSpec[],
): readonly DocumentDiagnosticSpec[] {
  // Admission can report a point where recovery maps the complete operand.
  const key = (issue: DocumentDiagnosticSpec) => JSON.stringify([issue.code, issue.range.start]);
  const seen = new Set(ordinary.map(key));
  return recovered.filter(issue => {
    const id = key(issue);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function validateEmbedded(input: DocumentDiagnosticInput, ignoreDiagnostics: boolean,
  reuseEvent?: ReuseEventBody<readonly DocumentDiagnosticSpec[]>,
): readonly DocumentDiagnosticSpec[] {
  const revision = source_revision(input, input.sourceProgram);
  const host = revision.host;
  if (host === undefined) return [];
  const {program} = revision;
  const discovery = host.tags;
  const diagnostics: DocumentDiagnosticSpec[] = [];
  const prefixes = new Map<InterpolatedEmbeddedHsonTemplate, readonly DocumentDiagnosticSpec[]>();
  if (!ignoreDiagnostics) for (const source of host.quadRecovery) diagnostics.push(...diagnose_hson_prefix(source, true, revision.template(source).site));
  const recoverEvents = (source: {bodyRange: HostSourceRange; authoringKind: string; substitutionRanges?: readonly HostSourceRange[]}) =>
    diagnose_inline_event_bodies(revision.structure(source_region(source.bodyRange, source.authoringKind, source.substitutionRanges)).events,
      `Hson.${source.authoringKind} inline Event`);
  const withIntent = (source: { authoringKind?: string; eventValueImport?: true }) =>
    source.authoringKind !== "event" || source.eventValueImport === true;
  if (!ignoreDiagnostics) {
    for (const source of discovery.sources.filter(withIntent)) {
      if (source.authoringKind !== "event" || reuseEvent === undefined) {
        const ordinary = diagnose_hson_tag(source, revision.literal(source.bodyRange));
        diagnostics.push(...ordinary);
        if ((source.authoringKind === "part" || source.authoringKind === "document") && ordinary.length > 0) {
          diagnostics.push(...independentEventIssues(ordinary, recoverEvents(source)));
        }
        continue;
      }
      const { start, end } = source.bodyRange;
      const body = input.text.slice(start, end);
      const relative = reuseEvent(body, () => diagnose_hson_tag(source, revision.literal(source.bodyRange)).map(spec => move_diagnostic(spec, -start)));
      diagnostics.push(...relative.map(spec => move_diagnostic(spec, start)));
    }
    const schemaFile = program?.getSourceFile(input.fileName);
    const knownSchemas = program !== undefined && schemaFile !== undefined && discovery.interpolated.some(source => source.authoringKind === "schema")
      ? new Map(project_schema_declarations(ts, program, schemaFile).map(schema => [schema.tagged.template.getStart(schemaFile), schema]))
      : undefined;
    for (const source of discovery.interpolated.filter(withIntent)) {
      const site = revision.template(source).site;
      const ordinary = source.authoringKind === "schema"
        ? diagnose_schema_interpolation(source, site, knownSchemas?.get(source.templateRange.start))
        : diagnose_hson_prefix(source, false, site);
      prefixes.set(source, ordinary);
      diagnostics.push(...ordinary);
      if (source.authoringKind === "part" || source.authoringKind === "document") {
        diagnostics.push(...independentEventIssues(ordinary, recoverEvents(source)));
      }
    }
    for (const source of discovery.incompleteContainers) diagnostics.push(...recoverEvents(source));
    for (const source of discovery.incompleteEvents.filter(withIntent)) {
      // An unfinished body can change meaning. A JavaScript hole already violates the tag contract.
      if ("substitutionRanges" in source && source.substitutionRanges.length > 0) diagnostics.push(...diagnose_hson_prefix(source));
    }
    for (const {start, end, issue} of host.receiving) {
      if (issue === undefined) continue;
      const offset = Math.min(end, start + (issue.details.source?.index ?? 0));
      const range = issue.details.source === undefined ? {start, end}
        : {start: offset, end: Math.min(end, offset + (input.text.codePointAt(offset)! > 0xffff ? 2 : 1))};
      diagnostics.push({message: issue.message, code: issue.details.code, source: "Hson", range,
        precision: issue.details.source === undefined ? "fallback" : offset === end ? "eof" : "point", related: []});
    }
    diagnostics.push(...static_interpolation_diagnostics(input.fileName, input.text, discovery, prefixes, revision, input.sourceProgram === undefined ? program : undefined));
  }
  const staticSources = host.calls.sources;
  for (const source of ignoreDiagnostics ? [] : staticSources) {
    try {
      parse_hson(source.runtimeText);
    } catch (error) {
      const details = read_transform_error_details(error);
      if (details === undefined) throw error;
      diagnostics.push(staticTransformDiagnostic(error, details, source));
    }
  }
  // Runtime substitution values are intentionally opaque to the editor. The
  // discovery result records interpolated templates, but only substitution-free
  // templates can receive authoritative whole-source parsing here.
  const ordinary = Object.freeze(diagnostics);
  const file = program?.getSourceFile(input.fileName);
  if (file === undefined) return ordinary;
  const regions: ExpectationRegion[] = [
    ...[...discovery.sources, ...discovery.interpolated].filter(withIntent).map((source): ExpectationRegion => ({
      kind: "template", range: { start: source.tagRange.start, end: source.templateRange.end },
    })),
    ...staticSources.map((source): ExpectationRegion => ({ kind: "static-source", range: source.callRange })),
  ];
  return apply_hson_diagnostic_expectations(file, regions, ordinary);
}

function staticTransformDiagnostic(
  error: unknown,
  details: TransformErrorDetails,
  source: StaticHsonSource,
): DocumentDiagnosticSpec {
  const primary = details.source === undefined ? undefined : map_static_hson_point(source, details.source.index);
  const related = Object.freeze((details.related ?? []).flatMap(item => {
    const mapped = map_static_hson_point(source, item.source.index);
    return mapped === undefined ? [] : [Object.freeze({ message: messages.hsonSourceRelated(item.role), range: mapped })];
  }));
  return Object.freeze({
    message: error instanceof Error ? error.message : messages.hsonValidationFailed,
    range: primary ?? source.bodyRange,
    source: DIAGNOSTIC_SOURCE,
    code: details.code,
    precision: primary === undefined ? "fallback" : details.source?.index === source.runtimeText.length ? "eof" : "point",
    related,
  });
}

function validateRegion(text: string, kind: RegionalKind): readonly DocumentDiagnosticSpec[] {
  if (kind === "document" || kind === "part") {
    return validateStandalone(text, "document").map(issue => scratchpadIssue(text, issue));
  }
  if (kind === "data") return validateStandalone(text, "data").map(issue => scratchpadIssue(text, issue));
  if (kind === "schema") {
    const checked = compile_hson_schema_declaration(text);
    return checked.ok ? [] : checked.issues.map(issue => ({
      source: "Hson Schema", code: issue.sourceCode ?? issue.code, message: issue.message,
      range: issue.range ? {start: issue.range.start, end: issue.range.end} : fallbackRange(text),
      precision: issue.range?.accuracy === "exact" ? "exact" : "anchor", related: issue.related?.map(({ start, end }) => ({
        message: "Related Schema declaration or constraint", range: { start, end },
      })) ?? [],
    }));
  }
  if (kind === "event" || kind === "query") {
    try {
      if (kind === "query") parse_authored_query(text);
      else parse_named_document_event(text, "Hson.event");
      return [];
    } catch (error) {
      const diagnostic = transform_error_to_standalone_diagnostic(error, text);
      if (diagnostic !== undefined) {
        const ordinary = [scratchpadIssue(text, diagnostic)];
        if (kind === "query") return ordinary;
        const operands = independent_event_operand_issues(text, "Hson.event").flatMap(cause => {
          const issue = transform_error_to_standalone_diagnostic(cause, text);
          return issue === undefined ? [] : [scratchpadIssue(text, issue)];
        });
        return [...ordinary, ...independentEventIssues(ordinary, operands)];
      }
      throw error;
    }
  }
  const head = recognize_hson_declaration(text);
  if ((head.kind === "incomplete" || head.kind === "unsupported") && head.name.startsWith("hson:")) {
    return [{ source: DIAGNOSTIC_SOURCE, message: "Complete the Hson declaration name.", range: head.nameRange, precision: "exact", related: [] }];
  }
  {
    const document = validateStandalone(text, "document");
    const data = validateStandalone(text, "data");
    if (!document.length || !data.length) return [];
    const candidates = [...document, ...data];
    const best = candidates.find(item => item.code?.includes("ESCAPE"))
      ?? candidates.find(item => item.precision === "eof")
      ?? candidates.sort((left, right) => right.range.start - left.range.start)[0];
    return best ? [scratchpadIssue(text, best)] : [];
  }
}

function scratchpadIssue(text: string, issue: DocumentDiagnosticSpec): DocumentDiagnosticSpec {
  if (issue.code !== "invalid-json-escape" || text[issue.range.start] !== "\\" || text[issue.range.end] === "u") return issue;
  const next = source_point_range_at(text, issue.range.end);
  return !next || /[\"\r\n]/.test(text.slice(next.start, next.end)) ? issue : {
    ...issue, range: { start: issue.range.start, end: next.end }, precision: "exact",
  };
}

function validateScratchpad(revision: SourceRevision): readonly DocumentDiagnosticSpec[] {
  const {text} = revision.input;
  return revision.regions.flatMap(region => {
    const body = text.slice(region.start, region.end);
    const ordinary = region.kind === "part" && region.closed
      ? diagnose_mixed_part_literal(revision.literal(region))
      : validateRegion(body, region.kind).map(issue => move_diagnostic(issue, region.start));
    if (ordinary.length === 0 || region.kind !== "part" && region.kind !== "document" && region.kind !== "common") return ordinary;
    const structure = revision.structure(source_region(region, region.kind));
    // A later Part flag still establishes local ownership after an earlier
    // operand is damaged. A connector alone establishes no library ownership.
    const ownedPart = region.kind === "part" || structure.frames[0]?.partDefinition === true;
    if (region.kind === "common" && !ownedPart) return ordinary;
    const documentIssues = region.kind === "common"
      ? region.closed ? diagnose_mixed_part_literal(revision.literal(region))
        : validateRegion(body, "part").map(issue => move_diagnostic(issue, region.start))
      : ordinary;
    const recovered = diagnose_inline_event_bodies(structure.events, "Scratchpad inline Event");
    return [...documentIssues, ...independentEventIssues(documentIssues, recovered)];
  });
}

export function produce_document_diagnostics(
  input: DocumentDiagnosticInput, eventBodies?: EventBodyCache<readonly DocumentDiagnosticSpec[]>,
): readonly DocumentDiagnosticSpec[] {
  if (!is_supported_document(input)) return Object.freeze([]);
  const ignoreDiagnostics = hasDiagnosticsIgnoreFileDirective(input);
  if (input.languageId === "hson") return ignoreDiagnostics ? [] : input.mixedScratchpad ? validateScratchpad(source_revision(input)) : validateStandalone(input.text, input.authoringMode);
  const validate = (reuse?: ReuseEventBody<readonly DocumentDiagnosticSpec[]>) =>
    ignoreDiagnostics && !input.text.includes(HSON_EXPECT_ERROR_MARKER) ? [] : validateEmbedded(input, ignoreDiagnostics, reuse);
  return eventBodies === undefined ? validate() : eventBodies.scan(validate);
}

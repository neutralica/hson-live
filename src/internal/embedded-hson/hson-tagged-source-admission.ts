import type ts from "typescript";
import { Hson } from "../../hson-authoring.js";
import { admit_hson, reconstruct_hson_interpolated_template } from "../../api/transform/hson-admission.js";
import { admit_canonical_hson_data_value } from "../../api/data/hson-data-hson.js";
import { assemble_authored_document, qualify_authored_document_source } from "../../api/document/hson-authored.js";
import { tokenize_authored_part } from "../authored-part-source.js";
import { qualify_part_definition } from "../part-definition-validation.js";
import { AUTHORED_EVENT_TAG } from "../../core/authored-event-names.js";
import { parse_authored_query } from "../authored-queries.js";
import { parse_authored_event, parse_named_document_event } from "../authored-events.js";
import { dispatch_hson_declaration, recognize_hson_declaration } from "../hson-declarative.js";
import { compile_hson_schema_declaration, schema_template_with_imports } from "../hson-schema/authored/compile-source.js";
import { interpolation_site, map_interpolation_range, type GeneratedSegment, type InterpolationSite } from "../trusted-schema-diagnostics/interpolation-source.js";
import { scan_hson_template_segments } from "../../api/transform/parsers/hson-scanner.js";
import type { CompiledHsonSchema } from "../hson-schema/compiler.js";
import { source_point_range_at, type HostSourceRange } from "./embedded-hson-source.js";
import { create_hson_source_program, read_template_substitution_ranges, type HsonAuthoringKind, type HsonTaggedTemplateSource, type InterpolatedEmbeddedHsonTemplate } from "./discover-hson-tagged-templates.js";

/** Bind admission/provenance to this AST, without admitting optional-chain tags. */
export function hson_tagged_source(typescript: typeof ts, tagged: ts.TaggedTemplateExpression, authoringKind: HsonAuthoringKind): HsonTaggedTemplateSource | InterpolatedEmbeddedHsonTemplate | undefined {
  if ((tagged.flags & typescript.NodeFlags.OptionalChain) !== 0) return undefined;
  const file = tagged.getSourceFile();
  const template = tagged.template;
  const templateRange = { start: template.getStart(file), end: template.getEnd() };
  if (file.text[templateRange.end - 1] !== "`" || (typescript.isNoSubstitutionTemplateLiteral(template) ? template.isUnterminated : template.templateSpans.at(-1)?.literal.isUnterminated)) return undefined;
  const source: HsonTaggedTemplateSource = {
    fileName: file.fileName, hostText: file.text, authoringKind,
    tagRange: { start: tagged.tag.getStart(file), end: tagged.tag.getEnd() }, templateRange,
    bodyRange: { start: templateRange.start + 1, end: templateRange.end - 1 },
  };
  if (typescript.isNoSubstitutionTemplateLiteral(template)) return source;
  const substitutionRanges = read_template_substitution_ranges(template, file.text, file);
  return substitutionRanges === undefined ? undefined : { ...source, substitutionRanges,
    expressionRanges: template.templateSpans.map(span => ({ start: span.expression.getStart(file), end: span.expression.getEnd() })),
  };
}

function is_interpolated(source: HsonTaggedTemplateSource | InterpolatedEmbeddedHsonTemplate): source is InterpolatedEmbeddedHsonTemplate {
  return "substitutionRanges" in source;
}

export function hson_tagged_interpolation_site(source: HsonTaggedTemplateSource | InterpolatedEmbeddedHsonTemplate) {
  return interpolation_site(is_interpolated(source) ? source : { ...source, substitutionRanges: [], expressionRanges: [] }, source.fileName);
}

export function hson_tagged_literal(source: HsonTaggedTemplateSource) {
  return interpolation_site({ ...source, substitutionRanges: [], expressionRanges: [] }, source.fileName).literals[0]!;
}

/** Parse the complete literal without its tag so TypeScript reports invalid cooked escapes. */
export function hson_tagged_escape_ranges(source: HsonTaggedTemplateSource): readonly HostSourceRange[] {
  const template = source.hostText.slice(source.templateRange.start, source.templateRange.end);
  const program = create_hson_source_program(source.fileName, template);
  const ranges = program.getSyntacticDiagnostics().map(issue => {
    if (issue.start === undefined) return source.bodyRange;
    const start = source.templateRange.start + issue.start;
    if (issue.length) return { start, end: start + issue.length };
    // TypeScript points just after a short hexadecimal escape. Preserve its
    // location for invalid digits, and recover the prefix before a delimiter.
    if (issue.code === 1125 && !/[0-9a-z]/i.test(source.hostText[start] ?? "")) {
      const prefixStart = Math.max(source.bodyRange.start, start - 5);
      const prefix = source.hostText.slice(prefixStart, start);
      const escape = /\\(?:x[0-9a-f]?|u(?:[0-9a-f]{0,3}|\{))$/i.exec(prefix);
      if (escape !== null) return { start: prefixStart + escape.index, end: start };
    }
    // An unterminated braced Unicode escape ends at the parser's missing brace.
    if (issue.code === 1199) {
      let digits = start;
      while (digits > source.bodyRange.start && /[0-9a-f]/i.test(source.hostText[digits - 1]!)) digits--;
      const opening = digits - 3;
      if (opening >= source.bodyRange.start && source.hostText.startsWith("\\u{", opening)) return { start: opening, end: start };
    }
    return start < source.bodyRange.end ? source_point_range_at(source.hostText, start) ?? { start, end: start }
      : { start, end: start };
  });
  return ranges.filter((range, index) => {
    const previous = ranges[index - 1];
    return previous?.start !== range.start || previous.end !== range.end;
  });
}

function tagged_template_strings(raw: string, invalidEscape: boolean) {
  return Object.freeze(Object.assign([invalidEscape ? undefined : raw], { raw: Object.freeze([raw]) }));
}

/** A complete mixed-source Part owns its inline declarations. The adjacent table remains unknown. */
export function qualify_mixed_part_literal(raw: string): void {
  const {tokens, parsed} = tokenize_authored_part(raw);
  const root = assemble_authored_document(tokens, [], new Map());
  qualify_part_definition(root, {get: name => parsed.get(name) ?? ["opaque"]});
}

/** Parsed positions and errors are body-relative; consumers map their own site. */
export function parse_hson_event_tagged_source(source: HsonTaggedTemplateSource, raw: string,
  escapeRanges = hson_tagged_escape_ranges(source), allowInformational = true,
) {
  const template = Reflect.apply(reconstruct_hson_interpolated_template, undefined, [tagged_template_strings(raw, escapeRanges.length !== 0), []]);
  return dispatch_hson_declaration(recognize_hson_declaration(template.source), {
    [AUTHORED_EVENT_TAG]: text => (allowInformational ? parse_named_document_event : parse_authored_event)(text, "Hson.event"),
  }, AUTHORED_EVENT_TAG);
}

/** Compile a complete host literal, retaining the raw-to-host range mapping. */
export function compile_hson_schema_tagged_source(source: HsonTaggedTemplateSource,
  literal = hson_tagged_literal(source), escapeRanges = hson_tagged_escape_ranges(source),
) {
  const template = Reflect.apply(reconstruct_hson_interpolated_template, undefined,
    [tagged_template_strings(literal.raw, escapeRanges.length !== 0), []]);
  return { literal, compilation: compile_hson_schema_declaration(template.source) };
}

/** Shared source projection for protected Schema substitutions. */
export function schema_interpolation_source(site: InterpolationSite,
  substitutions: readonly (CompiledHsonSchema | undefined)[] = site.expressions.map(() => undefined),
) {
  const template = scan_hson_template_segments(site.literals.map(literal => literal.raw), substitutions);
  const { source, imports } = schema_template_with_imports(template, substitutions);
  const segments: GeneratedSegment[] = [];
  let offset = 0;
  for (const [index, literal] of site.literals.entries()) {
    segments.push({ kind: "literal", index, start: offset, end: offset + literal.raw.length });
    offset += literal.raw.length;
    if (index < substitutions.length) {
      segments.push({ kind: "substitution", index, start: offset, end: offset + 1 });
      offset++;
    }
  }
  return {
    source, imports,
    offsetAt(host: number) {
      for (const segment of segments) {
        if (segment.kind !== "literal") continue;
        const index = site.literals[segment.index]!.boundaries.indexOf(host);
        if (index !== -1) return segment.start + index;
      }
      return undefined;
    },
    toHost(range: HostSourceRange) {
      return map_interpolation_range(site, segments, { ...range, precision: "exact" });
    },
  };
}

/** Match runtime tag admission; document and Event authoring confer no canonical brand. */
export function admit_hson_tagged_source(source: HsonTaggedTemplateSource,
  escapeRanges?: readonly HostSourceRange[], literal = hson_tagged_literal(source)): string {
  const { raw } = literal;
  if (source.authoringKind === "event") {
    parse_hson_event_tagged_source(source, raw, escapeRanges);
    return raw;
  }
  if (source.authoringKind === "schema") {
    const { compilation } = compile_hson_schema_tagged_source(source, literal, escapeRanges);
    if (!compilation.ok) throw new TypeError(compilation.issues.map(issue => issue.message).join(" "));
    return raw;
  }
  const strings = tagged_template_strings(raw, (escapeRanges ?? hson_tagged_escape_ranges(source)).length !== 0);
  if (source.authoringKind === "query") {
    const template = Reflect.apply(reconstruct_hson_interpolated_template, undefined, [strings, []]);
    parse_authored_query(template.source);
  } else if (source.authoringKind === "part") {
    Reflect.apply(Hson.part, undefined, [strings]);
  } else if (source.authoringKind === "document") {
    const template = Reflect.apply(reconstruct_hson_interpolated_template, undefined, [strings, []]);
    qualify_authored_document_source(template.source, new Map());
  } else {
    const canonical = Reflect.apply(admit_hson, undefined, [strings]);
    if (source.authoringKind === "data") admit_canonical_hson_data_value(canonical);
  }
  return raw;
}

/** Producer/assignment proof admission, separate from recognizing source for diagnostics. */
export function admit_hson_tagged_template(typescript: typeof ts, tagged: ts.TaggedTemplateExpression, kind: Exclude<HsonAuthoringKind, "event">): string {
  if (kind === "part") throw new TypeError("Hson.part returns a governed Part definition.");
  if (kind === "query") throw new TypeError("Hson.query returns authored Query source.");
  if (kind === "document") throw new TypeError("Hson.document returns HsonAuthored; canonical document Schema evidence requires explicit canonical qualification and certification.");
  const source = hson_tagged_source(typescript, tagged, kind);
  if (source === undefined || "substitutionRanges" in source) throw new TypeError(`Hson.${kind} proof requires a complete, non-optional, substitution-free tagged template.`);
  return admit_hson_tagged_source(source);
}

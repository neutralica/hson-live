import ts from "typescript";
import { query_binding_definition } from "../../../src/internal/editor-introspection/predicate.js";
import {
  create_hson_source_program, discover_hson_tagged_templates, type InterpolatedEmbeddedHsonTemplate,
} from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import {
  discover_static_from_hson_sources,
} from "../../../src/internal/embedded-hson/discover-static-from-hson-sources.js";
import { interpolation_site, map_interpolation_range, raw_hson_template_literal, type GeneratedSegment } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import type { HsonTemplateSlot } from "../../../src/api/transform/parsers/tokenize-hson.js";
import type { StaticHsonSource } from "../../../src/internal/embedded-hson/static-hson-source.js";
import { executableDataApplications, executableDataSources } from "./executable-data-source.js";
import { markdown_hson_fence_regions } from "./markdown-fence-marker.js";
import { rawRegions } from "./raw-regions.js";
import { scan_source_structure, type SourceRegionInput, type StructuralRange } from "./source-structure.js";
import type { StandaloneAuthoringMode } from "./authoring-mode.js";

export type SourceMode = StandaloneAuthoringMode | "mixed";
export type SourceInput = Readonly<{
  fileName: string;
  text: string;
  languageId?: string;
  uri?: string;
  version?: number;
  authoringMode?: StandaloneAuthoringMode;
  mixedScratchpad?: boolean;
}>;

type TemplateVisitor = NonNullable<Parameters<typeof discover_hson_tagged_templates>[5]>;
type TemplateSite = Parameters<TemplateVisitor>[0];

function discoverHost(fileName: string, text: string, program?: ts.Program, typescript = ts) {
  const editing: Readonly<{ source: TemplateSite; closed: boolean; openSubstitution: boolean }>[] = [];
  const quadRecovery: Parameters<NonNullable<Parameters<typeof discover_hson_tagged_templates>[3]>>[0][] = [];
  const tags = discover_hson_tagged_templates(fileName, text, program, source => quadRecovery.push(source), typescript,
    (source, closed, openSubstitution) => editing.push(Object.freeze({source, closed, openSubstitution})));
  let calls: ReturnType<typeof discover_static_from_hson_sources> | undefined;
  let receiving: Readonly<ReturnType<typeof executableDataSources>> | undefined;
  return Object.freeze({
    tags, editing: Object.freeze(editing), quadRecovery: Object.freeze(quadRecovery),
    get calls() { return calls ??= discover_static_from_hson_sources(fileName, text, program); },
    get receiving() {
      return receiving ??= Object.freeze(program !== undefined && text.includes("?{") && text.includes("local:")
        ? executableDataSources(program, fileName) : []);
    },
  });
}

function templateCorrespondence(source: TemplateSite) {
  const template = "substitutionRanges" in source
    ? source as InterpolatedEmbeddedHsonTemplate : {...source, substitutionRanges: [], expressionRanges: []};
  const site = interpolation_site(template, source.fileName);
  let text = "";
  const segments: GeneratedSegment[] = [];
  const slots: HsonTemplateSlot[] = [];
  for (const [index, literal] of site.literals.entries()) {
    const start = text.length;
    text += literal.raw;
    segments.push({kind: "literal", index, start, end: text.length});
    if (index < site.expressions.length) slots.push({offset: text.length, substitution: index});
  }
  const literalPoint = (hostOffset: number) => {
    for (const [index, literal] of site.literals.entries()) {
      if (hostOffset < literal.range.start || literal.range.end < hostOffset) continue;
      const offset = literal.boundaries.indexOf(hostOffset);
      if (offset >= 0) return {index, offset: segments[index]!.start + offset};
    }
    return undefined;
  };
  const editAt = (hostOffset: number) => {
    const point = literalPoint(hostOffset);
    if (point === undefined) return undefined;
    return {
      offset: point.offset,
      toHost(range: StructuralRange): StructuralRange | undefined {
        // Shared boundaries can represent either side of a substitution.
        // Preserve the completion reader's earlier-segment precedence.
        const owner = segments.find(segment => segment.start <= range.start && range.end <= segment.end);
        if (owner?.index !== point.index) return undefined;
        const {boundaries} = site.literals[owner.index]!;
        const start = boundaries[range.start - owner.start], end = boundaries[range.end - owner.start];
        return start === undefined || end === undefined ? undefined : {start, end};
      },
    };
  };
  return Object.freeze({site, text, slots: Object.freeze(slots), editAt,
    generatedOffset: (hostOffset: number) => literalPoint(hostOffset)?.offset,
    toHost: (range: StructuralRange) => map_interpolation_range(site, segments, {...range, precision: "exact"})});
}

export type SourceHost = ReturnType<typeof discoverHost>;
const revisions = new Map<string, SourceRevision>();

function lexicalEvidence() {
  return {
    literals: new Map<string, ReturnType<typeof raw_hson_template_literal>>(),
    structures: new Map<string, ReturnType<typeof scan_source_structure>>(),
  };
}

// TypeScript reuses unchanged SourceFiles in replacement Programs. Only
// text-bound observations can follow that identity; host admission cannot.
const fileEvidence = new WeakMap<ts.SourceFile, WeakRef<ReturnType<typeof lexicalEvidence>>>();

/** One local snapshot. Positions are half-open UTF-16 host offsets unless a
 * reader receives a Literal, whose boundary table maps its normalized input. */
export class SourceRevision {
  readonly program: ts.Program | undefined;
  readonly host: SourceHost | undefined;
  private raw?: ReturnType<typeof rawRegions>;
  private fences?: ReturnType<typeof markdown_hson_fence_regions>;
  private readonly staticStructures = new WeakMap<StaticHsonSource, ReturnType<typeof scan_source_structure>>();
  private readonly lexical: ReturnType<typeof lexicalEvidence>;
  private readonly receivingStructures = new WeakMap<NonNullable<SourceRegionInput["executableData"]>, ReturnType<typeof lexicalEvidence>["structures"]>();
  private readonly templates = new WeakMap<TemplateSite, ReturnType<typeof templateCorrespondence>>();
  private receiving?: ReturnType<typeof executableDataApplications>;

  constructor(readonly input: SourceInput, readonly languageId: string, readonly mode: SourceMode,
    program?: ts.Program, typescript = ts) {
    const file = program?.getSourceFile(input.fileName);
    const matchingFile = file?.text === input.text ? file : undefined;
    const shared = matchingFile === undefined ? undefined : fileEvidence.get(matchingFile)?.deref();
    this.lexical = shared ?? lexicalEvidence();
    if (matchingFile !== undefined && shared === undefined) fileEvidence.set(matchingFile, new WeakRef(this.lexical));
    if (/^(?:typescript|javascript)(?:react)?$/.test(languageId)) {
      const current = program ?? create_hson_source_program(input.fileName, input.text, {strictNullChecks: true, noImplicitAny: true}, typescript);
      if (current.getSourceFile(input.fileName)?.text !== input.text) return;
      this.program = current;
      this.host = discoverHost(input.fileName, input.text, current, typescript);
    }
  }

  get regions() {
    return this.raw ??= Object.freeze(rawRegions(this.input.text).map(region => Object.freeze(region)));
  }

  get markdownFences() {
    return this.fences ??= markdown_hson_fence_regions(this.input.text);
  }

  literal(range: StructuralRange) {
    const key = `${range.start}:${range.end}`;
    let literal = this.lexical.literals.get(key);
    if (literal === undefined) {
      const mapped = raw_hson_template_literal(this.input.text, range);
      literal = Object.freeze({range: Object.freeze({...mapped.range}), raw: mapped.raw, boundaries: Object.freeze(mapped.boundaries)});
      this.lexical.literals.set(key, literal);
    }
    return literal;
  }

  template(source: TemplateSite) {
    let correspondence = this.templates.get(source);
    if (correspondence === undefined) {
      correspondence = templateCorrespondence(source);
      this.templates.set(source, correspondence);
    }
    return correspondence;
  }

  get standaloneApplications() {
    return this.receiving ??= Object.freeze(this.input.text.includes("local:")
      ? executableDataApplications(this.input.text) : []);
  }

  /** A lexical view of a host island, with stable character offsets. */
  lexicalBody(range: StructuralRange, holes: readonly StructuralRange[]): string {
    const {text} = this.input;
    const pieces: string[] = [];
    let start = range.start;
    for (const hole of holes) {
      const width = hole.end - hole.start;
      const marker = "$" + "{";
      const sentinel = text[hole.end - 1] === "}" && width >= 3
        ? marker + " ".repeat(width - 3) + "}" : marker.padEnd(width, " ").slice(0, width);
      pieces.push(text.slice(start, hole.start), sentinel);
      start = hole.end;
    }
    return pieces.join("") + text.slice(start, range.end);
  }

  staticStructure(source: StaticHsonSource) {
    let structure = this.staticStructures.get(source);
    if (structure === undefined) {
      structure = scan_source_structure(source.runtimeText, source_region({start: 0, end: source.runtimeText.length}, "common"));
      this.staticStructures.set(source, structure);
    }
    return structure;
  }

  structure(region: SourceRegionInput) {
    const key = JSON.stringify([region.bodyRange.start, region.bodyRange.end, region.authoringKind,
      !!region.authoredDocument, !!region.mixedOrdinary, !!region.event, region.protectedRanges.map(({start, end}) => [start, end])]);
    let structures = this.lexical.structures;
    if (region.executableData !== undefined) {
      // This reader input can depend on owning project evidence, even with the
      // same text and body range. Keep it confined to its owning revision.
      const applications = region.executableData;
      structures = this.receivingStructures.get(applications) ?? new Map();
      this.receivingStructures.set(applications, structures);
    }
    let structure = structures.get(key);
    if (structure === undefined) {
      structure = scan_source_structure(this.input.text, region, range => this.literal(range));
      structures.set(key, structure);
    }
    return structure;
  }
}

const projectRevisions = new WeakMap<ts.Program, Map<string, SourceRevision>>();

export function query_definition_in_region(revision: SourceRevision, region: StructuralRange, offset: number) {
  const spans = revision.structure(source_region(region, "query")).querySpans ?? [];
  const source = revision.input.text.slice(region.start, region.end);
  const definition = query_binding_definition(source, spans, offset - region.start);
  if (definition === undefined) return undefined;
  const map = (range: StructuralRange) => ({start: range.start + region.start, end: range.end + region.start});
  return {name: source.slice(definition.target.start, definition.target.end), origin: map(definition.origin), target: map(definition.target)};
}

export function authoring_tag_at(revision: SourceRevision, offset: number) {
  return revision.host?.editing.reduce<typeof revision.host.editing[number]["source"] | undefined>((owner, {source}) => {
    if (offset < source.bodyRange.start || offset >= source.bodyRange.end) return owner;
    return owner === undefined || source.bodyRange.end - source.bodyRange.start < owner.bodyRange.end - owner.bodyRange.start ? source : owner;
  }, undefined);
}

export function source_revision(input: SourceInput, program?: ts.Program, typescript = ts): SourceRevision {
  const languageId = input.languageId ?? (/\.tsx$/i.test(input.fileName) ? "typescriptreact" : "typescript");
  const mode = input.mixedScratchpad ? "mixed" : input.authoringMode ?? "canonical";
  // A project-supplied program has different dependencies and ownership proof.
  if (program === undefined && typescript !== ts) return new SourceRevision(Object.freeze({...input}), languageId, mode, undefined, typescript);
  let cache = revisions;
  if (program !== undefined) {
    let documents = projectRevisions.get(program);
    if (documents === undefined) projectRevisions.set(program, documents = new Map());
    cache = documents;
  }
  const key = JSON.stringify([input.uri ?? input.fileName, input.fileName, languageId, mode]);
  const previous = cache.get(key);
  if (previous !== undefined && previous.input.version === input.version && previous.input.text === input.text) {
    cache.delete(key);
    cache.set(key, previous);
    return previous;
  }
  const revision = new SourceRevision(Object.freeze({...input}), languageId, mode, program, typescript);
  if (previous?.input.version !== undefined && input.version !== undefined && input.version < previous.input.version) return revision;
  cache.delete(key);
  cache.set(key, revision);
  if (cache.size > 8) cache.delete(cache.keys().next().value!);
  return revision;
}

export function forget_source_revision(uri: string): void {
  for (const [key, {input}] of revisions) if ((input.uri ?? input.fileName) === uri) revisions.delete(key);
}

export function clear_source_revisions(): void { revisions.clear(); }

export function mixed_source_revision(text: string): SourceRevision {
  return source_revision({fileName: "scratchpad.hson", languageId: "hson", text, mixedScratchpad: true});
}

export function source_region(bodyRange: StructuralRange, kind?: string,
  protectedRanges: readonly StructuralRange[] = []): SourceRegionInput {
  const authoringKind = kind === "part" ? "document" : kind === "document" || kind === "data"
    || kind === "canonical" || kind === "schema" || kind === "query" ? kind : undefined;
  return { bodyRange, protectedRanges,
    authoringKind: authoringKind === "canonical" ? undefined : authoringKind, authoredDocument: authoringKind === "document",
    mixedOrdinary: kind === "common" ? true : undefined,
    ...(kind === "event" ? {event: {rootStart: bodyRange.start, hostIndentation: ""}} : {}) };
}

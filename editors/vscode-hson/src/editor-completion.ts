import { source_region, source_revision, type SourceRevision } from "./source-revision.js";
import { observe_hson_schema_source } from "../../../src/internal/hson-schema/authored/editor-source.js";
import ts from "typescript";
import { hson_source_syntactic_eligibility, type HsonTaggedTemplateDiscoveryResult } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { compile_hson_schema_declaration } from "../../../src/internal/hson-schema/authored/compile-source.js";
import type { CompiledHsonSchema } from "../../../src/internal/hson-schema/compiler.js";
import { query_hson_editor_context, query_hson_part_source, type HsonEditorCandidate } from "../../../src/internal/editor-introspection/query.js";
import { complete_authored_event, map_event_completions, query_hson_event_completion, tagged_event_completion_context, part_event_completion_context } from "../../../src/internal/editor-introspection/event-completion.js";
import { interpolation_site, raw_hson_template_literal } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import { annotated_data_schema_source, resolve_hson_schema_annotation } from "../../../src/internal/hson-schema/schema-annotation.js";
import type { DiscoveredHsonSchemaDeclaration } from "../../../src/internal/hson-schema/schema-discovery.js";
import { schema_reference_completion } from "./hson-schema-symbols.js";
import { query_header_checkpoint } from "./structural-editing.js";
import type { HsonTemplateSlot } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { collect_part_source_facts, part_source_bindings_at, part_write_context, type PartSourceFacts } from "../../../src/internal/hson-schema/part-source.js";

export type HostCompletion = Readonly<{ candidate: HsonEditorCandidate; range: Readonly<{ start: number; end: number }>; isSnippet?: true; cursorInInsert?: number }>;
type CachedDocument = Readonly<{
  version: number; text: string; program: ts.Program; file: ts.SourceFile; checker: ts.TypeChecker; revision: SourceRevision; discovery: HsonTaggedTemplateDiscoveryResult;
  schemaDeclarations: Map<ts.SourceFile, readonly DiscoveredHsonSchemaDeclaration[]>;
  eligible: (node: ts.Node) => boolean;
}>;

/** Version-scoped discovery and bounded Schema compilation, with no workspace execution. */
export class HsonEditorCompletionCache {
  constructor(private readonly typescript: typeof ts = ts,
    private readonly collectPartFacts = (program: ts.Program) => collect_part_source_facts(typescript, program)) {}
  private readonly documents = new Map<string, CachedDocument>();
  private readonly schemas = new Map<string, CompiledHsonSchema | null>();
  private sourceProgram: ts.Program | undefined;
  private partFacts: Readonly<{ program: ts.Program; facts: PartSourceFacts }> | undefined;
  clear(): void { this.documents.clear(); this.schemas.clear(); this.sourceProgram = undefined; this.partFacts = undefined; }
  forget(fileName: string): void { this.documents.delete(fileName); this.partFacts = undefined; }
  complete(fileName: string, text: string, version: number, offset: number, sourceProgram?: ts.Program): readonly HostCompletion[] {
    if (!/\.(?:[cm]?ts|tsx)$/.test(fileName) || offset < 0 || offset > text.length) return [];
    // A producer edit can change every consumer without changing its text.
    // Retain discovery/checkers only for the current authored program.
    if (this.sourceProgram !== sourceProgram) {
      this.documents.clear();
      this.partFacts = undefined;
      this.sourceProgram = sourceProgram;
    }
    let cached = this.documents.get(fileName);
    if (cached === undefined || cached.version !== version || cached.text !== text || sourceProgram !== undefined && cached.program !== sourceProgram) {
      const revision = source_revision({fileName, text, version}, sourceProgram, this.typescript);
      const {program, host} = revision;
      if (program === undefined || host === undefined) return [];
      const file = program.getSourceFile(fileName);
      if (file === undefined || file.text !== text) return [];
      cached = { version, text, program, file, checker: program.getTypeChecker(), revision, discovery: host.tags,
        schemaDeclarations: new Map(), eligible: hson_source_syntactic_eligibility(this.typescript, program) };
      this.documents.set(fileName, cached);
      if (this.documents.size > 8) {
        const oldest = this.documents.keys().next().value;
        if (oldest !== undefined) this.documents.delete(oldest);
      }
    }
    const site = [...cached.discovery.interpolated, ...cached.discovery.sources, ...cached.discovery.incompleteEvents, ...cached.discovery.incompleteSchemas, ...cached.discovery.incompleteQueries, ...cached.discovery.incompleteContainers]
      .filter(source => offset >= source.bodyRange.start && offset <= source.bodyRange.end)
      .sort((a, b) => a.bodyRange.end - a.bodyRange.start - (b.bodyRange.end - b.bodyRange.start))[0];
    if (site === undefined || site.authoringKind === "event" || site.authoringKind === "document" || site.authoringKind === "part") {
      if (this.partFacts?.program !== cached.program) this.partFacts = { program: cached.program, facts: this.collectPartFacts(cached.program) };
    }
    if (site === undefined) {
      const facts = this.partFacts?.facts;
      if (facts === undefined) return [];
      const event = query_hson_event_completion(facts, fileName, offset);
      if (event.length > 0) return event;
      const context = part_write_context(this.typescript, cached.program, facts, fileName, offset);
      return context === undefined ? [] : context.names.map((name, index): HostCompletion => {
        const scanner = this.typescript.createScanner(this.typescript.ScriptTarget.Latest, false, cached.file.languageVariant, name);
        const identifier = scanner.scan() === this.typescript.SyntaxKind.Identifier && scanner.getTokenEnd() === name.length && scanner.getTokenValue() === name;
        const quoted = this.typescript.createPrinter().printNode(this.typescript.EmitHint.Unspecified,
          this.typescript.factory.createStringLiteral(name, context.quote === "'"), cached.file);
        // A quoted key cannot be shorthand. Offer a native value slot rather than an invalid bare string property.
        const isSnippet = context.quote === undefined && !context.assignment && !identifier;
        const insertText = context.quote !== undefined ? quoted.slice(1, -1) : identifier ? name : quoted;
        return { range: { start: context.start, end: context.end }, ...(isSnippet ? { isSnippet: true } : {}),
          candidate: { label: name, kind: "member", insertText: insertText + (isSnippet ? ': "$0"' : ''),
            detail: "Part argument from the authored definition (current governed definition may differ)",
            certainty: "possible", sortText: String(index).padStart(4, "0") } };
      });
    }
    if (site.authoringKind === "part" || site.authoringKind === "document") {
      const holes = cached.discovery.interpolated.find(source => source === site)?.substitutionRanges ?? [];
      const event = cached.revision.structure(source_region(site.bodyRange, site.authoringKind, holes)).events
        .find(({range}) => range.start <= offset && offset <= range.end);
      if (event !== undefined) {
        const {literal} = event;
        const cursor = literal.boundaries.indexOf(offset);
        if (cursor < 0 || holes.some(hole => hole.start <= offset && offset < hole.end)) return [];
        const source = this.partFacts === undefined ? undefined : query_hson_part_source(this.partFacts.facts, fileName, offset);
        const bindings = source === undefined ? undefined : part_source_bindings_at(source.document.lexicalScopes, offset);
        return map_event_completions(complete_authored_event(literal.raw, cursor, part_event_completion_context(bindings)), range => {
          const start = literal.boundaries[range.start], end = literal.boundaries[range.end];
          return start === undefined || end === undefined ? undefined : {start, end};
        }, source => source.replace(/`/g, "\u0060").replace(/\$\{/g, "\u0024{"));
      }
    }
    if (site.authoringKind === "event") {
      if ("substitutionRanges" in site) return [];
      const literal = cached.revision.literal(site.bodyRange);
      const cursor = literal.boundaries.indexOf(offset);
      if (cursor < 0) return [];
      const context = this.partFacts === undefined ? undefined : tagged_event_completion_context(this.partFacts.facts, fileName, site.templateRange.start);
      return map_event_completions(complete_authored_event(literal.raw, cursor, context), range => {
        const start = literal.boundaries[range.start], end = literal.boundaries[range.end];
        return start === undefined || end === undefined ? undefined : { start, end };
      }, source => source.replace(/`/g, "\\u0060").replace(/\$\{/g, "\\u0024{"));
    }
    if (site.authoringKind === "query") {
      if ("substitutionRanges" in site) return [];
      const literal = cached.revision.literal(site.bodyRange);
      const checkpoint = query_header_checkpoint(literal.raw, literal.boundaries.indexOf(offset));
      if (checkpoint === undefined) return [];
      const start = literal.boundaries[checkpoint.range.start], end = literal.boundaries[checkpoint.range.end];
      return start === undefined || end === undefined ? [] : [{
        range: { start, end },
        candidate: { label: checkpoint.name, kind: "syntax", insertText: checkpoint.name, detail: "Hson Query", sortText: "0000" },
      }];
    }
    const interpolated = cached.discovery.interpolated.find(source => source === site);
    if (site.authoringKind === "schema") {
      if (interpolated !== undefined) return [];
      const literal = cached.revision.literal(site.bodyRange);
      const cursor = literal.boundaries.indexOf(offset);
      if (cursor < 0) return [];
      const checkpoint = observe_hson_schema_source(literal.raw, cursor).completion;
      if (checkpoint === undefined) return [];
      const start = literal.boundaries[checkpoint.range.start], end = literal.boundaries[checkpoint.range.end];
      if (start === undefined || end === undefined) return [];
      const range = { start, end };
      if (checkpoint.kind === "syntax") return checkpoint.names.map((name, index) => ({
        range, candidate: { label: name, kind: "syntax", insertText: name, detail: "Hson Schema",
          sortText: String(index).padStart(4, "0") },
      }));
      const reference = schema_reference_completion(literal.raw, cursor);
      return reference?.definitions.map((definition, index) => ({
        range, candidate: { label: definition.name, kind: "reference", insertText: template_reference_text(definition.name),
          detail: "Hson Schema definition", sortText: String(index).padStart(4, "0") },
      })) ?? [];
    }
    let source: string, cursor: number, slots: readonly HsonTemplateSlot[] = [];
    let map: (range: Readonly<{ start: number; end: number }>) => Readonly<{ start: number; end: number }> | undefined;
    {
      const interpolation = interpolation_site(interpolated ?? { ...site, substitutionRanges: [], expressionRanges: [] }, fileName);
      const literalIndex = interpolation.literals.findIndex(literal => offset >= literal.range.start && offset <= literal.range.end);
      if (literalIndex < 0) return [];
      const segments: { start: number; end: number; index: number }[] = [];
      let built = "";
      const mutableSlots: HsonTemplateSlot[] = [];
      interpolation.literals.forEach((literal, index) => {
        const start = built.length;
        built += literal.raw;
        segments.push({ start, end: built.length, index });
        if (index < interpolation.expressions.length) mutableSlots.push({ offset: built.length, substitution: index });
      });
      const segment = segments[literalIndex];
      const local = interpolation.literals[literalIndex]?.boundaries.indexOf(offset) ?? -1;
      if (segment === undefined || local < 0) return [];
      // Role observation needs every boundary; the checkpoint filters at its cursor.
      source = built; cursor = segment.start + local; slots = mutableSlots;
      map = range => {
        const owner = segments.find(segment => range.start >= segment.start && range.end <= segment.end);
        if (owner === undefined || owner.index !== literalIndex) return undefined;
        const literal = interpolation.literals[owner.index];
        const start = literal?.boundaries[range.start - owner.start], end = literal?.boundaries[range.end - owner.start];
        return start === undefined || end === undefined ? undefined : { start, end };
      };
    }
    const schema = site.authoringKind === "data" ? this.resolveSchema(cached, site.tagRange.start) : undefined;
    if (schema === null) return [];
    const mode = site.authoringKind === "part" ? "document" : site.authoringKind;
    const result = query_hson_editor_context({ mode, source, cursor, slots, schema,
      ...(mode !== "document" || this.partFacts === undefined ? {} : { parts: { facts: this.partFacts.facts, file: fileName, offset } }) });
    const range = result.checkpoint?.range === undefined ? undefined : map(result.checkpoint.range);
    return range === undefined ? [] : result.candidates.map(candidate => ({ candidate, range }));
  }

  private resolveSchema(document: CachedDocument, tagStart: number): CompiledHsonSchema | null | undefined {
    const ts = this.typescript;
    let tagged: ts.TaggedTemplateExpression | undefined;
    const visit = (node: ts.Node): void => {
      if (ts.isTaggedTemplateExpression(node) && node.tag.getStart(document.file) === tagStart) tagged = node;
      if (tagged === undefined) ts.forEachChild(node, visit);
    };
    visit(document.file);
    const declaration = tagged?.parent;
    if (declaration === undefined || !ts.isVariableDeclaration(declaration) || declaration.initializer !== tagged || declaration.type === undefined
      || !ts.isVariableDeclarationList(declaration.parent) || (declaration.parent.flags & ts.NodeFlags.Const) === 0
      || declaration.parent.declarations.length !== 1) return undefined;
    const annotation = resolve_hson_schema_annotation(ts, document.checker, declaration.type, document.eligible);
    if (annotation === undefined) return undefined;
    if (annotation.schema === undefined || annotation.kind !== "data" && annotation.kind !== "hson" && annotation.kind !== "value") return null;
    const exact = tagged !== undefined && ts.isPropertyAccessExpression(tagged.tag) && tagged.tag.name.text === "parse";
    if (exact !== (annotation.kind === "value")) return null;
    const source = annotated_data_schema_source(ts, document.program, document.checker, declaration.type, document.eligible, document.schemaDeclarations);
    if (source === undefined) return null;
    const raw = source;
    if (!this.schemas.has(raw)) {
      const compiled = compile_hson_schema_declaration(raw);
      this.schemas.set(raw, compiled.ok ? compiled.value : null);
      if (this.schemas.size > 16) {
        const oldest = this.schemas.keys().next().value;
        if (oldest !== undefined) this.schemas.delete(oldest);
      }
    }
    const compiled = this.schemas.get(raw);
    return compiled ?? null;
  }
}

/** Hson reads raw template text: use Hson escapes that are also safe TS lexemes.
 * Escaping a backtick as \` or a dollar as \$ would introduce invalid Hson escapes.
 */
function template_reference_text(name: string): string {
  return JSON.stringify(name).slice(1, -1).replace(/`/g, "\\u0060").replace(/\$\{/g, "\\u0024{");
}

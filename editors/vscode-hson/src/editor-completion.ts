import { schema_interpolation_source } from "../../../src/internal/embedded-hson/hson-tagged-source-admission.js";
import { encode_static_hson_insert, map_static_hson_range, static_hson_cursor, static_hson_literal_correspondence } from "../../../src/internal/embedded-hson/static-hson-source.js";
import { complete_event_fields } from "../../../src/internal/editor-introspection/event-information.js";
import { complete_query_predicate } from "../../../src/internal/editor-introspection/predicate.js";
import { source_region, source_revision, type SourceRevision } from "./source-revision.js";
import { observe_hson_schema_source } from "../../../src/internal/hson-schema/authored/editor-source.js";
import ts from "typescript";
import { hson_source_syntactic_eligibility, type HsonTaggedTemplateDiscoveryResult } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { compile_hson_schema_declaration } from "../../../src/internal/hson-schema/authored/compile-source.js";
import type { CompiledHsonSchema } from "../../../src/internal/hson-schema/compiler.js";
import { query_hson_editor_context, query_hson_part_source, type HsonEditorCandidate } from "../../../src/internal/editor-introspection/query.js";
import { complete_project_application, complete_authored_event, map_event_completions, query_hson_event_completion, tagged_event_completion_context, part_event_completion_context } from "../../../src/internal/editor-introspection/event-completion.js";
import { annotated_data_schema_source, resolve_hson_schema_annotation } from "../../../src/internal/hson-schema/schema-annotation.js";
import { schema_reference_completion } from "./hson-schema-symbols.js";
import { query_header_checkpoint } from "./structural-editing.js";
import { collect_part_source_facts, part_source_bindings_at, part_write_context, type PartSourceFacts } from "../../../src/internal/hson-schema/part-source.js";

export type HostCompletion = Readonly<{ candidate: HsonEditorCandidate; range: Readonly<{ start: number; end: number }>; isSnippet?: true; cursorInInsert?: number }>;
type CachedDocument = Readonly<{
  version: number; text: string; program: ts.Program; file: ts.SourceFile; checker: ts.TypeChecker; revision: SourceRevision; discovery: HsonTaggedTemplateDiscoveryResult;
  eligible: (node: ts.Node) => boolean;
  completions: Map<number, readonly HostCompletion[]>;
}>;

/** Version-scoped discovery and bounded Schema compilation, with no workspace execution. */
export class HsonEditorCompletionCache {
  constructor(private readonly typescript: typeof ts = ts,
    private readonly collectPartFacts = (program: ts.Program) => collect_part_source_facts(typescript, program)) {}
  private readonly documents = new Map<string, CachedDocument>();
  private readonly schemas = new Map<string, CompiledHsonSchema | null>();
  private sourceProgram: ts.Program | undefined;
  private readonly cooked = new WeakMap<ts.StringLiteralLike, ReturnType<typeof static_hson_literal_correspondence>>();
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
        completions: new Map(), eligible: hson_source_syntactic_eligibility(this.typescript, program) };
      this.documents.set(fileName, cached);
      if (this.documents.size > 8) {
        const oldest = this.documents.keys().next().value;
        if (oldest !== undefined) this.documents.delete(oldest);
      }
    }
    const previous = cached.completions.get(offset);
    if (previous !== undefined) return previous;
    const result = this.completeAt(cached, offset);
    cached.completions.set(offset, result);
    if (cached.completions.size > 32) cached.completions.delete(cached.completions.keys().next().value!);
    return result;
  }

  private completeAt(cached: CachedDocument, offset: number): readonly HostCompletion[] {
    const {fileName, text} = cached.file;
    const site = [...cached.discovery.interpolated, ...cached.discovery.sources, ...cached.discovery.incompleteEvents, ...cached.discovery.incompleteSchemas, ...cached.discovery.incompleteQueries, ...cached.discovery.incompleteContainers]
      .filter(source => offset >= source.bodyRange.start && offset <= source.bodyRange.end)
      .sort((a, b) => a.bodyRange.end - a.bodyRange.start - (b.bodyRange.end - b.bodyRange.start))[0];
    if (site === undefined || site.authoringKind === "event" || site.authoringKind === "query" || site.authoringKind === "document" || site.authoringKind === "part") {
      if (this.partFacts?.program !== cached.program) this.partFacts = { program: cached.program, facts: this.collectPartFacts(cached.program) };
    }
    if (site === undefined) {
      const facts = this.partFacts?.facts;
      if (facts === undefined) return [];
      const event = query_hson_event_completion(facts, fileName, offset);
      if (event.length > 0) return event;
      const source = query_hson_part_source(facts, fileName, offset, true)?.document;
      if (source?.receivers.some(receiver => receiver.library !== undefined) && this.typescript.isStringLiteralLike(source.producer)) {
        const literal = source.producer;
        if (!this.cooked.has(literal)) this.cooked.set(literal, static_hson_literal_correspondence(text, cached.file, literal));
        const correspondence = this.cooked.get(literal);
        if (correspondence === undefined) return [];
        const cursor = static_hson_cursor(correspondence, offset);
        if (cursor === undefined) return [];
        const quote = text[correspondence.bodyRange.start - 1];
        const fields = complete_event_fields(facts, fileName, offset, text, value => encode_static_hson_insert(value, quote));
        if (fields.length) return fields;
        const result = query_hson_editor_context({mode: "document", source: literal.text, cursor, parts: {facts, file: fileName, offset}});
        const range = result.checkpoint === undefined ? undefined : map_static_hson_range(correspondence, result.checkpoint.range);
        return range === undefined ? [] : result.candidates.map(candidate => ({
          candidate: {...candidate, insertText: encode_static_hson_insert(candidate.insertText, quote)}, range,
        }));
      }
      const fields = complete_event_fields(facts, fileName, offset, text);
      if (fields.length) return fields;
      const application = complete_project_application(facts, fileName, offset, text);
      if (application.length) return application;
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
      if (this.partFacts !== undefined) {
        const fields = complete_event_fields(this.partFacts.facts, fileName, offset, text);
        if (fields.length) return fields;
      }
      const holes = cached.discovery.interpolated.find(source => source === site)?.substitutionRanges ?? [];
      const event = cached.revision.structure(source_region(site.bodyRange, site.authoringKind, holes)).events
        .find(({range}) => range.start <= offset && offset <= range.end);
      if (event !== undefined) {
        const {literal} = event;
        const cursor = literal.boundaries.indexOf(offset);
        if (cursor < 0 || holes.some(hole => hole.start <= offset && offset < hole.end)) return [];
        const source = this.partFacts === undefined ? undefined : query_hson_part_source(this.partFacts.facts, fileName, offset);
        const bindings = source === undefined ? undefined : part_source_bindings_at(source.document.lexicalScopes, offset);
        return map_event_completions(complete_authored_event(literal.raw, cursor, part_event_completion_context(bindings, this.partFacts === undefined ? undefined : {facts: this.partFacts.facts, file: fileName, offset})), range => {
          const start = literal.boundaries[range.start], end = literal.boundaries[range.end];
          return start === undefined || end === undefined || holes.some(hole => start < hole.end && hole.start < end)
            ? undefined : {start, end};
        }, source => source.replace(/`/g, "\\u0060").replace(/\$\{/g, "\\u0024{"));
      }
    }
    if (this.partFacts !== undefined && site.authoringKind !== "event") {
      const application = complete_project_application(this.partFacts.facts, fileName, offset, text);
      if (application.length) return application;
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
      const cursor = literal.boundaries.indexOf(offset);
      const predicate = complete_query_predicate(literal.raw, cursor);
      if (predicate.length) return predicate.flatMap(item => {
        const start = literal.boundaries[item.range.start], end = literal.boundaries[item.range.end];
        return start === undefined || end === undefined ? [] : [{ ...item, range: { start, end } }];
      });
      const checkpoint = query_header_checkpoint(literal.raw, cursor);
      if (checkpoint === undefined) return [];
      const start = literal.boundaries[checkpoint.range.start], end = literal.boundaries[checkpoint.range.end];
      return start === undefined || end === undefined ? [] : [{
        range: { start, end },
        candidate: { label: checkpoint.name, kind: "syntax", insertText: checkpoint.name, detail: "Hson Query", sortText: "0000" },
      }];
    }
    if (site.authoringKind === "schema") {
      const literal = cached.revision.literal(site.bodyRange);
      const projection = "substitutionRanges" in site ? schema_interpolation_source(cached.revision.template(site).site) : undefined;
      const source = projection?.source ?? literal.raw;
      const cursor = projection === undefined ? literal.boundaries.indexOf(offset) : projection.offsetAt(offset);
      if (cursor === undefined || cursor < 0) return [];
      const observed = observe_hson_schema_source(source, cursor, projection?.imports);
      const checkpoint = observed.completion;
      if (checkpoint === undefined) return [];
      const mapped = projection?.toHost(checkpoint.range);
      if (mapped !== undefined && mapped.kind !== "literal-exact") return [];
      const start = mapped?.range.start ?? literal.boundaries[checkpoint.range.start];
      const end = mapped?.range.end ?? literal.boundaries[checkpoint.range.end];
      if (start === undefined || end === undefined) return [];
      const range = { start, end };
      if (checkpoint.kind === "syntax") return checkpoint.names.map((name, index) => ({
        range, candidate: { label: name, kind: "syntax", insertText: name, detail: "Hson Schema",
          sortText: String(index).padStart(4, "0") },
      }));
      const reference = schema_reference_completion(source, cursor, observed, projection?.imports);
      const needsBrace = source[checkpoint.range.start - 1] === "{" && source[checkpoint.range.end] !== "}";
      return reference?.definitions.map((definition, index) => ({
        range, candidate: { label: definition.name, kind: "reference", insertText: template_reference_text(definition.name) + (needsBrace ? "}" : ""),
          detail: "Hson Schema definition", sortText: String(index).padStart(4, "0") },
      })) ?? [];
    }
    const template = cached.revision.template(site);
    const edit = template.editAt(offset);
    if (edit === undefined) return [];
    const schema = site.authoringKind === "data" ? this.resolveSchema(cached, site.tagRange.start) : undefined;
    if (schema === null) return [];
    const mode = site.authoringKind === "part" ? "document" : site.authoringKind;
    const result = query_hson_editor_context({ mode, source: template.text, cursor: edit.offset, slots: template.slots, schema,
      ...(mode !== "document" || this.partFacts === undefined ? {} : { parts: { facts: this.partFacts.facts, file: fileName, offset } }) });
    const range = result.checkpoint?.range === undefined ? undefined : edit.toHost(result.checkpoint.range);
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
    const source = annotated_data_schema_source(ts, document.program, document.checker, declaration.type, document.eligible);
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

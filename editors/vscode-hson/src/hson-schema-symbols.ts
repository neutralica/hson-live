import { schema_interpolation_source } from "../../../src/internal/embedded-hson/hson-tagged-source-admission.js";
import type { SchemaImports } from "../../../src/internal/hson-schema/authored/compile-source.js";
import { observe_hson_schema_source } from "../../../src/internal/hson-schema/authored/editor-source.js";
import { compile_hson_schema_declaration } from "../../../src/internal/hson-schema/authored/compile-source.js";
import type { HsonSchemaSymbolTable, HsonSchemaDefinitionSymbol } from "../../../src/internal/hson-schema/compiler.js";
import { is_hson_identifier, quote_hson_name } from "../../../src/core/hson-name.js";
import { authoring_tag_at, source_region, type SourceRevision } from "./source-revision.js";
import { local_hson_schema_declarations, type LocalHsonSchemaDeclaration } from "./hson-schema-local.js";

export type SchemaDefinitionSymbol = Readonly<{
  id: string;
  schemaId: string;
  name: string;
  range: Readonly<{ start: number; end: number }>;
  capability: "data" | "document-item";
  references: readonly Readonly<{ start: number; end: number }>[];
}>;

export type SchemaReferenceSymbol = Readonly<{
  schemaId: string;
  name: string;
  range: Readonly<{ start: number; end: number }>;
  requiredCapability: "data" | "document-item";
  targetId?: string;
}>;

export type LocalHsonSchemaSymbols = Readonly<{
  declarations: readonly LocalHsonSchemaDeclaration[];
  definitions: readonly SchemaDefinitionSymbol[];
  references: readonly SchemaReferenceSymbol[];
}>;

/**
 * Editor-neutral adaptation of the compiler's local semantic facts. Nothing
 * here resolves names: it only gives compiler-owned ranges their host offsets.
 */
export function local_hson_schema_symbols(fileName: string, text: string): LocalHsonSchemaSymbols {
  const declarations = local_hson_schema_declarations(text, fileName);
  const definitions: SchemaDefinitionSymbol[] = [];
  const references: SchemaReferenceSymbol[] = [];
  for (const declaration of declarations) {
    const schemaId = `${fileName}:${declaration.start}:${declaration.end}`;
    const result = compile_hson_schema_declaration(declaration.template);
    const facts = declaration.interpolation === undefined ? result.ok ? result.value.symbols : undefined
      : observe_hson_schema_source(declaration.template, undefined, declaration.interpolation.imports).lexicalSymbols;
    if (facts === undefined) continue;
    append_symbols(facts, declaration, schemaId, definitions, references);
  }
  return Object.freeze({ declarations, definitions: Object.freeze(definitions), references: Object.freeze(references) });
}

/** Source-only query: the provider already owns host discovery and its program. */
export function schema_reference_completion(source: string, cursor: number,
  observed = observe_hson_schema_source(source, cursor), imports?: SchemaImports): Readonly<{
  range: Readonly<{ start: number; end: number }>;
  definitions: readonly HsonSchemaDefinitionSymbol[];
}> | undefined {
  const checkpoint = observed.completion;
  if (checkpoint?.kind !== "reference") return undefined;
  const definitions = observed.lexicalSymbols?.definitions ??
    observed.definitions?.map(({ name, range }) => ({
      id: `prefix:${range.start}:${range.end}`, name, declarationRange: range,
      capability: "data" as const, referenceRanges: [],
    })) ?? [];
  // A complete declaration supports semantic replacement trials. While
  // authoring a broken frame, the reader can still prove prefix declarations.
  if (checkpoint.composition !== undefined && observed.lexicalSymbols !== undefined && imports === undefined) {
    // Qualify only the replacement trials at the reached composition slot.
    // Bound work on long declarations and keep an already admitted current name
    // ahead of other candidates so that it can survive the trial limit.
    const {start, end} = checkpoint.range;
    const current = source.slice(start, end);
    const suffix = (source[start - 1] === "{" && source[end] !== "}" ? "}" : "") + source.slice(end);
    const trials = [...definitions.filter(definition => definition.name === current),
      ...definitions.filter(definition => definition.name !== current)];
    const limit = Math.min(16, Math.max(1, Math.floor(256_000 / source.length)));
    return {range: checkpoint.range, definitions: trials.slice(0, limit).filter(definition =>
      compile_hson_schema_declaration(source.slice(0, start) + definition.name + suffix).ok)};
  }
  return { range: checkpoint.range, definitions };
}

/** Revision-scoped lexical navigation for tagged and raw Schema declarations.
 * The compiler remains the authority for project Schema identity and rename. */
export function schema_definition_in_revision(revision: SourceRevision, offset: number) {
  const contains = (range: {start: number; end: number}) => range.start <= offset && offset < range.end;
  const tagged = authoring_tag_at(revision, offset);
  const raw = revision.host === undefined ? revision.regions.find(region => region.kind === "schema" && contains(region)) : undefined;
  const range = tagged?.authoringKind === "schema" ? tagged.bodyRange : raw;
  if (range === undefined) return undefined;
  const interpolation = tagged !== undefined && "substitutionRanges" in tagged
    ? schema_interpolation_source(revision.template(tagged).site) : undefined;
  const symbols = interpolation === undefined ? revision.structure(source_region(range, "schema")).schema?.lexicalSymbols
    : observe_hson_schema_source(interpolation.source, undefined, interpolation.imports).lexicalSymbols;
  if (symbols === undefined) return undefined;
  const {boundaries} = revision.literal(range);
  const map = ({start, end}: {start: number; end: number}) => interpolation?.toHost({start, end}).range
    ?? {start: boundaries[start]!, end: boundaries[end]!};
  const use = symbols.references.find(reference => reference.targetId !== undefined && contains(map(reference.range)));
  const definition = use === undefined ? symbols.definitions.find(candidate => contains(map(candidate.declarationRange)))
    : symbols.definitions.find(candidate => candidate.id === use.targetId);
  return definition === undefined ? undefined : {name: definition.name, target: map(definition.declarationRange),
    origin: map(use?.range ?? definition.declarationRange)};
}

export function local_hson_schema_reference_completion(fileName: string, text: string, offset: number): Readonly<{
  range: Readonly<{ start: number; end: number }>;
  definitions: readonly SchemaDefinitionSymbol[];
}> | undefined {
  const declaration = local_hson_schema_declarations(text, fileName)
    .find(candidate => offset >= candidate.templateStart && offset <= candidate.templateEnd);
  if (declaration === undefined) return undefined;
  const interpolation = declaration.interpolation;
  const cursor = interpolation === undefined ? offset - declaration.templateStart : interpolation.offsetAt(offset);
  if (cursor === undefined) return undefined;
  const result = schema_reference_completion(declaration.template, cursor,
    observe_hson_schema_source(declaration.template, cursor, interpolation?.imports), interpolation?.imports);
  if (result === undefined) return undefined;
  const definitions: SchemaDefinitionSymbol[] = [];
  append_symbols({ definitions: result.definitions, references: [] }, declaration,
    `${fileName}:${declaration.start}:${declaration.end}`, definitions, []);
  return Object.freeze({ range: offset_range(declaration, result.range), definitions: Object.freeze(definitions) });
}

export function local_hson_schema_completion(fileName: string, text: string, offset: number): readonly SchemaDefinitionSymbol[] {
  return local_hson_schema_reference_completion(fileName, text, offset)?.definitions ?? Object.freeze([]);
}

export function schema_ref_completion_range(text: string, offset: number, fileName = "schema.ts"): Readonly<{ start: number; end: number }> | undefined {
  return local_hson_schema_reference_completion(fileName, text, offset)?.range;
}

export function schema_definition_at(symbols: LocalHsonSchemaSymbols, offset: number): SchemaDefinitionSymbol | undefined {
  return symbols.definitions.find(symbol => contains(symbol.range, offset));
}

export function schema_reference_at(symbols: LocalHsonSchemaSymbols, offset: number): SchemaReferenceSymbol | undefined {
  return symbols.references.find(symbol => contains(symbol.range, offset));
}

export function schema_target_at(symbols: LocalHsonSchemaSymbols, offset: number): SchemaDefinitionSymbol | undefined {
  const definition = schema_definition_at(symbols, offset);
  if (definition !== undefined) return definition;
  const reference = schema_reference_at(symbols, offset);
  return reference?.targetId === undefined ? undefined : symbols.definitions.find(candidate => candidate.id === reference.targetId);
}

export function rename_hson_schema_definition(symbols: LocalHsonSchemaSymbols, offset: number, nextName: string): Readonly<{ edits: readonly Readonly<{ start: number; end: number; text: string }>[] }> | undefined {
  const target = schema_target_at(symbols, offset);
  if (target === undefined || !nextName || !is_hson_identifier(nextName)) return undefined;
  const sameScope = symbols.definitions.filter(candidate => candidate.schemaId === target.schemaId);
  if (sameScope.some(candidate => candidate.id !== target.id && candidate.name === nextName)) return undefined;
  const edits = [
    { ...target.range, text: template_safe(quote_hson_name(nextName).slice(1, -1)) },
    ...target.references.map(range => ({ ...range, text: template_safe(JSON.stringify(nextName).slice(1, -1)) })),
  ].sort((left, right) => left.start - right.start);
  return Object.freeze({ edits: Object.freeze(edits.map(change => Object.freeze(change))) });
}

function append_symbols(facts: HsonSchemaSymbolTable, declaration: LocalHsonSchemaDeclaration, schemaId: string, definitions: SchemaDefinitionSymbol[], references: SchemaReferenceSymbol[]): void {
  const ids = new Map<string, string>();
  for (const definition of facts.definitions) {
    const id = `${schemaId}:${definition.id}`;
    ids.set(definition.id, id);
    definitions.push(Object.freeze({ id, schemaId, name: definition.name, capability: definition.capability,
      range: offset_range(declaration, definition.declarationRange),
      references: Object.freeze(definition.referenceRanges.map(range => offset_range(declaration, range))),
    }));
  }
  for (const reference of facts.references) references.push(Object.freeze({ schemaId, name: reference.name, requiredCapability: reference.requiredCapability,
    range: offset_range(declaration, reference.range), ...(reference.targetId === undefined ? {} : { targetId: ids.get(reference.targetId) }),
  }));
}

function offset_range(declaration: LocalHsonSchemaDeclaration, range: Readonly<{ start: number; end: number }>): Readonly<{ start: number; end: number }> {
  return declaration.interpolation?.toHost(range).range
    ?? Object.freeze({ start: declaration.templateStart + range.start, end: declaration.templateStart + range.end });
}

function contains(range: Readonly<{ start: number; end: number }>, offset: number): boolean {
  return offset >= range.start && offset <= range.end;
}

function template_safe(text: string): string {
  return text.replace(/`/g, "\\u0060").replace(/\$\{/g, "\\u0024{");
}

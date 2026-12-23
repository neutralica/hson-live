import type ts from "typescript";
import { hson_source_syntactic_eligibility, is_official_hson_package_binding } from "../embedded-hson/discover-hson-tagged-templates.js";
import { compile_hson_schema_tagged_source, hson_tagged_source, hson_tagged_escape_ranges, hson_tagged_interpolation_site, hson_tagged_literal, schema_interpolation_source } from "../embedded-hson/hson-tagged-source-admission.js";
import { compile_hson_schema_declaration } from "./authored/compile-source.js";
import type { HsonSchemaCompilation } from "./compiler.js";
import { immutable_source_declaration, resolve_immutable_schema } from "./schema-identity.js";

export type DiscoveredHsonSchemaDeclaration = Readonly<{
  sourceFile: ts.SourceFile;
  statement: ts.VariableStatement;
  declaration: ts.VariableDeclaration;
  tagged: ts.TaggedTemplateExpression;
  name: string;
  ambiguous: boolean;
  complete: boolean;
  eligible: boolean;
  source?: string;
  compilation?: HsonSchemaCompilation;
  admissionError?: string;
  interpolation?: ReturnType<typeof schema_interpolation_source>;
}>;

/**
 * Recognition remains available for diagnostics when admission fails. Only an
 * unambiguous producer admitted by the shared tag contract is proof-eligible;
 * a valid production compilation is also required for generated evidence.
 */
export function discover_hson_schema_declarations(
  typescript: typeof ts,
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  eligible = hson_source_syntactic_eligibility(typescript),
): readonly DiscoveredHsonSchemaDeclaration[] {
  const output: DiscoveredHsonSchemaDeclaration[] = [];
  const visited = new Map<ts.VariableDeclaration, DiscoveredHsonSchemaDeclaration | undefined>();
  function inspect(declaration: ts.VariableDeclaration, depth: number): DiscoveredHsonSchemaDeclaration | undefined {
    if (visited.has(declaration)) return visited.get(declaration);
    if (depth >= 16 || !typescript.isIdentifier(declaration.name) || declaration.initializer === undefined) return undefined;
    const list = declaration.parent;
    const statement = list.parent;
    if (!typescript.isVariableDeclarationList(list) || (list.flags & typescript.NodeFlags.Const) === 0
      || list.declarations.length !== 1 || !typescript.isVariableStatement(statement)
      || !typescript.isSourceFile(statement.parent)) return undefined;
    const file = declaration.getSourceFile();
    const tagged = typescript.isTaggedTemplateExpression(declaration.initializer) ? declaration.initializer : undefined;
    if (tagged === undefined || !typescript.isPropertyAccessExpression(tagged.tag) || tagged.tag.name.text !== "schema"
      || !typescript.isIdentifier(tagged.tag.expression)
      || !is_official_hson_package_binding(tagged.tag.expression, "Hson", checker, true, typescript)) return undefined;
    visited.set(declaration, undefined);
    const binding = immutable_source_declaration(typescript, checker, declaration.name, eligible);
    const ambiguous = binding?.declaration !== declaration;
    const site = hson_tagged_source(typescript, tagged, "schema");
    const complete = site !== undefined;
    let source: string | undefined;
    let admissionError: string | undefined;
    let compilation: HsonSchemaCompilation | undefined;
    let interpolation: DiscoveredHsonSchemaDeclaration["interpolation"];
    if (site !== undefined) {
      try {
        if ("substitutionRanges" in site && typescript.isTemplateExpression(tagged.template)) {
          const literal = hson_tagged_literal(site);
          if (literal.raw.includes("\\") && hson_tagged_escape_ranges(site).length !== 0) {
            throw new TypeError("Invalid Hson Schema tagged template escape.");
          }
          const substitutions = tagged.template.templateSpans.map(({ expression }) =>
            resolve_immutable_schema(typescript, checker, expression, dependency => {
              const found = inspect(dependency, depth + 1);
              return found?.eligible && found.compilation?.ok ? found.compilation.value : undefined;
            }, new Set(), eligible));
          if (substitutions.every(value => value !== undefined)) {
            interpolation = schema_interpolation_source(hson_tagged_interpolation_site(site), substitutions);
            source = literal.raw;
            compilation = compile_hson_schema_declaration(interpolation.source, interpolation.imports);
          }
        } else {
          const authored = compile_hson_schema_tagged_source(site);
          source = authored.literal.raw;
          compilation = authored.compilation;
        }
      }
      catch (error) { admissionError = error instanceof Error ? error.message : "Hson Schema tagged-template admission failed."; }
    }
    const result = Object.freeze({
      sourceFile: file, statement, declaration, tagged, name: declaration.name.text,
      ambiguous, complete, eligible: !ambiguous && source !== undefined && binding.eligible
        && is_official_hson_package_binding(tagged.tag.expression, "Hson", checker, true, typescript, eligible),
      ...(source === undefined ? {} : { source }),
      ...(compilation === undefined ? {} : { compilation }),
      ...(interpolation === undefined ? {} : { interpolation }),
      ...(admissionError === undefined ? {} : { admissionError }),
    });
    visited.set(declaration, result);
    return result;
  }
  for (const statement of sourceFile.statements) {
    if (!typescript.isVariableStatement(statement)) continue;
    const declaration = statement.declarationList.declarations[0];
    if (declaration === undefined) continue;
    const found = inspect(declaration, 0);
    if (found !== undefined) output.push(found);
  }
  return Object.freeze(output);
}

const projectDeclarations = new WeakMap<ts.Program, {
  readonly eligible: ReturnType<typeof hson_source_syntactic_eligibility>;
  readonly files: Map<ts.SourceFile, readonly DiscoveredHsonSchemaDeclaration[]>;
}>();

/** All project consumers use the same admitted Schema compilation for a Program. */
export function project_schema_declarations(typescript: typeof ts, program: ts.Program, file: ts.SourceFile): readonly DiscoveredHsonSchemaDeclaration[] {
  let project = projectDeclarations.get(program);
  if (project === undefined) {
    project = {eligible: hson_source_syntactic_eligibility(typescript, program), files: new Map()};
    projectDeclarations.set(program, project);
  }
  let entries = project.files.get(file);
  if (entries === undefined) {
    entries = discover_hson_schema_declarations(typescript, file, program.getTypeChecker(), project.eligible);
    project.files.set(file, entries);
  }
  return entries;
}

import type ts from "typescript";
import { hson_source_syntactic_eligibility, is_official_hson_package_binding } from "../embedded-hson/discover-hson-tagged-templates.js";
import { compile_hson_schema_tagged_source, hson_tagged_source } from "../embedded-hson/hson-tagged-source-admission.js";
import type { HsonSchemaCompilation } from "./compiler.js";
import { immutable_source_declaration } from "./schema-identity.js";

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
  for (const statement of sourceFile.statements) {
    if (!typescript.isVariableStatement(statement)
      || (statement.declarationList.flags & typescript.NodeFlags.Const) === 0
      || statement.declarationList.declarations.length !== 1) continue;
    const declaration = statement.declarationList.declarations[0];
    if (declaration === undefined || !typescript.isIdentifier(declaration.name) || declaration.initializer === undefined) continue;
    const tagged = typescript.isTaggedTemplateExpression(declaration.initializer) ? declaration.initializer : undefined;
    if (tagged === undefined || !typescript.isPropertyAccessExpression(tagged.tag) || tagged.tag.name.text !== "schema"
      || !typescript.isIdentifier(tagged.tag.expression)
      || !is_official_hson_package_binding(tagged.tag.expression, "Hson", checker, true, typescript)) continue;
    const binding = immutable_source_declaration(typescript, checker, declaration.name, eligible);
    const ambiguous = binding?.declaration !== declaration;
    const complete = typescript.isNoSubstitutionTemplateLiteral(tagged.template) && !tagged.template.isUnterminated;
    let source: string | undefined;
    let admissionError: string | undefined;
    let compilation: HsonSchemaCompilation | undefined;
    if (complete) {
      try {
        const site = hson_tagged_source(typescript, tagged, "schema");
        if (site === undefined || "substitutionRanges" in site) throw new TypeError("Expected a direct Hson.schema tagged template.");
        const authored = compile_hson_schema_tagged_source(site);
        source = authored.literal.raw;
        compilation = authored.compilation;
      }
      catch (error) { admissionError = error instanceof Error ? error.message : "Hson Schema tagged-template admission failed."; }
    }
    output.push(Object.freeze({
      sourceFile, statement, declaration, tagged, name: declaration.name.text,
      ambiguous, complete, eligible: !ambiguous && source !== undefined && binding.eligible
        && is_official_hson_package_binding(tagged.tag.expression, "Hson", checker, true, typescript, eligible),
      ...(source === undefined ? {} : { source }),
      ...(compilation === undefined ? {} : { compilation }),
      ...(admissionError === undefined ? {} : { admissionError }),
    }));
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

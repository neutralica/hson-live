import ts from "typescript";
import { hson_tagged_source, hson_tagged_interpolation_site, schema_interpolation_source } from "../../../src/internal/embedded-hson/hson-tagged-source-admission.js";

import { create_hson_source_program } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";

export type LocalHsonSchemaDeclaration = Readonly<{ name: string; start: number; end: number; template: string; templateStart: number; templateEnd: number; interpolation?: ReturnType<typeof schema_interpolation_source> }>;

type SchemaSyntax = Readonly<{
  declaration: ts.VariableDeclaration;
  tagged: ts.TaggedTemplateExpression;
  sourceFile: ts.SourceFile;
}>;

/** Binding-aware discovery only; generation and freshness remain shared tooling authority. */
export function local_hson_schema_declarations(text: string, fileName = "schema.ts"): readonly LocalHsonSchemaDeclaration[] {
  return Object.freeze(discover_schema_syntax(fileName, text).map(({ declaration, tagged, sourceFile }) => {
    const { template } = tagged;
    const site = hson_tagged_source(ts, tagged, "schema");
    const interpolation = site !== undefined && "substitutionRanges" in site
      ? schema_interpolation_source(hson_tagged_interpolation_site(site)) : undefined;
    const source = interpolation?.source ?? template.getText(sourceFile).slice(1, -1);
    const templateStart = template.getStart(sourceFile) + 1;
    return Object.freeze({
      name: (declaration.name as ts.Identifier).text,
      start: declaration.parent.parent.getStart(sourceFile),
      end: declaration.parent.parent.getEnd(),
      template: source,
      templateStart,
      templateEnd: template.getEnd() - 1,
      ...(interpolation === undefined ? {} : { interpolation }),
    });
  }));
}

function discover_schema_syntax(fileName: string, text: string): readonly SchemaSyntax[] {
  if (!/\.[cm]?tsx?$/.test(fileName)) return Object.freeze([]);
  const program = create_hson_source_program(fileName, text);
  const sourceFile = program.getSourceFile(fileName);
  if (sourceFile === undefined) return Object.freeze([]);
  const checker = program.getTypeChecker();
  const hsonBindings = supported_import_symbols(sourceFile, checker, "Hson", false);
  const output: SchemaSyntax[] = [];
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement) || (statement.declarationList.flags & ts.NodeFlags.Const) === 0 || statement.declarationList.declarations.length !== 1) continue;
    const declaration = statement.declarationList.declarations[0];
    if (declaration === undefined || !ts.isIdentifier(declaration.name) || declaration.initializer === undefined) continue;
    const initializer = ts.isTaggedTemplateExpression(declaration.initializer) ? declaration.initializer : undefined;
    if (initializer === undefined || !ts.isPropertyAccessExpression(initializer.tag) || initializer.tag.name.text !== "schema" || !ts.isIdentifier(initializer.tag.expression)) continue;
    const tagSymbol = checker.getSymbolAtLocation(initializer.tag.expression);
    if (tagSymbol === undefined || !hsonBindings.has(tagSymbol)) continue;
    output.push(Object.freeze({ declaration, tagged: initializer, sourceFile }));
  }
  return Object.freeze(output);
}

function supported_import_symbols(sourceFile: ts.SourceFile, checker: ts.TypeChecker, importedName: "Hson", allowTypeOnly: boolean): ReadonlySet<ts.Symbol> {
  const output = new Set<ts.Symbol>();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || statement.importClause === undefined || !ts.isStringLiteral(statement.moduleSpecifier)
      || !["hson-live", "hson-live/hson"].includes(statement.moduleSpecifier.text)) continue;
    if (statement.importClause.isTypeOnly && !allowTypeOnly) continue;
    const bindings = statement.importClause.namedBindings;
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      if (!allowTypeOnly && element.isTypeOnly) continue;
      if ((element.propertyName?.text ?? element.name.text) !== importedName) continue;
      const symbol = checker.getSymbolAtLocation(element.name);
      if (symbol !== undefined) output.add(symbol);
    }
  }
  return output;
}

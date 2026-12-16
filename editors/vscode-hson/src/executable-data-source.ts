import ts from "typescript";
import {read_transform_error_details, type TransformErrorDetails} from "../../../src/core/errors.js";
import { tokenize_authored_data_library, type ExecutableApplicationTokens } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { read_supported_hson_import_symbols } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";

function readExecutableData(source: string) {
  const applications: ExecutableApplicationTokens[] = [];
  try {
    tokenize_authored_data_library(source, () => {}, undefined, (_key, call) => applications.push(call));
    return {applications};
  } catch (error) {
    const details = read_transform_error_details(error);
    const issue = details !== undefined && error instanceof Error ? {details, message: error.message} : undefined;
    return {applications: [], issue};
  }
}

export function executableDataApplications(source: string): readonly ExecutableApplicationTokens[] {
  return source.includes("?{") ? readExecutableData(source).applications : [];
}

/** Keep host offsets exact. Strings with cooked escapes and interpolated
 * templates have no direct offsets into the complete receiving grammar. */
export function executableDataSources(program: ts.Program, fileName: string) {
  const sourceFile = program.getSourceFile(fileName);
  if (sourceFile === undefined) return [];
  const file = sourceFile;
  const checker = program.getTypeChecker();
  const diagnostics = program.getSyntacticDiagnostics(file);
  const roots = read_supported_hson_import_symbols(file, checker, diagnostics, "hsonLiveMap");
  if (roots.size === 0) return [];
  const sources: Array<Readonly<{
    start: number;
    end: number;
    applications: readonly ExecutableApplicationTokens[];
    issue?: Readonly<{details: TransformErrorDetails; message: string}>;
  }>> = [];

  function inspect(node: ts.Node): void {
    ts.forEachChild(node, inspect);
    if (!ts.isCallExpression(node) || node.questionDotToken !== undefined) return;
    const { expression, arguments: args } = node;
    if (!ts.isPropertyAccessExpression(expression) || expression.name.text !== "create"
      || expression.questionDotToken !== undefined || !ts.isIdentifier(expression.expression)) return;
    const symbol = checker.getSymbolAtLocation(expression.expression);
    const definitions = args[0];
    if (symbol === undefined || !roots.has(symbol) || !symbol.declarations?.some(ts.isImportSpecifier)
      || definitions === undefined || !ts.isObjectLiteralExpression(definitions)) return;
    for (const property of definitions.properties) {
      if (!ts.isPropertyAssignment(property) || !ts.isObjectLiteralExpression(property.initializer)) continue;
      for (const entry of property.initializer.properties) {
        if (!ts.isPropertyAssignment(entry) || !ts.isIdentifier(entry.name) && !ts.isStringLiteral(entry.name)
          || entry.name.text !== "hson") continue;
        const literal = entry.initializer;
        if (!ts.isNoSubstitutionTemplateLiteral(literal) || literal.isUnterminated) continue;
        const start = literal.getStart(file) + 1, end = literal.end - 1;
        if (diagnostics.some(({ start: at, length }) => at === undefined || at < end && at + (length ?? 0) >= start)) continue;
        const body = file.text.slice(start, end);
        if (body.replace(/\r\n?/g, "\n") !== literal.text) continue;
        if (!body.includes("?{") || !body.includes("local:")) continue;
        const {applications, issue} = readExecutableData(body);
        if (applications.length !== 0 || issue !== undefined) sources.push({start, end, applications, issue});
      }
    }
  }
  inspect(file);
  return sources;
}

import { project_schema_declarations } from "../../../src/internal/hson-schema/schema-discovery.js";
import type ts from "typescript";
import type { CompiledHsonSchema } from "../../../src/internal/hson-schema/compiler.js";
import { evaluate_static_schema_candidate, type StaticSchemaEvaluation } from "../../../src/internal/hson-schema/candidate-evaluation.js";
import { resolve_immutable_schema } from "../../../src/internal/hson-schema/schema-identity.js";
import { hson_source_syntactic_eligibility, is_official_hson_package_binding, type HsonTaggedTemplateSource } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { hson_tagged_source as tagged_source, compile_hson_schema_tagged_source, admit_hson_tagged_template } from "../../../src/internal/embedded-hson/hson-tagged-source-admission.js";
import { generate_hson_schema_evidence } from "../../../src/internal/hson-schema/generated-evidence.js";
import { resolve_hson_schema_annotation } from "../../../src/internal/hson-schema/schema-annotation.js";
import { diagnose_hson_tag, diagnose_hson_prefix } from "./tag-admission.js";
import { interpolation_site } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";

export type VerifiedSchemaAssignmentRange = Readonly<{ start: number; end: number; failed?: true }>;
type SchemaAssociation = Readonly<{ declaration: ts.VariableDeclaration; compiled: CompiledHsonSchema; mode: "data" | "document" }>;

/** Facts safe for editor diagnostic filtering; this never changes TypeScript types. */
export function verified_schema_assignment_ranges(
  typescript: typeof ts,
  program: ts.Program,
  fileName: string,
  evidenceFile?: (producer: string, name: string) => string | undefined,
  includeFailures = false,
): readonly VerifiedSchemaAssignmentRange[] {
  const sourceFile = program.getSourceFile(fileName);
  if (sourceFile === undefined || sourceFile.isDeclarationFile) return Object.freeze([]);
  const checker = program.getTypeChecker();
  const eligible = hson_source_syntactic_eligibility(typescript, program);
  const output: VerifiedSchemaAssignmentRange[] = [];
  for (const statement of sourceFile.statements) {
    if (!typescript.isVariableStatement(statement) || (statement.declarationList.flags & typescript.NodeFlags.Const) === 0 || statement.declarationList.declarations.length !== 1) continue;
    const declaration = statement.declarationList.declarations[0];
    if (declaration === undefined || declaration.type === undefined || declaration.initializer === undefined) continue;
    const annotation = resolve_hson_schema_annotation(typescript, checker, declaration.type, eligible);
    if (annotation === undefined || annotation.kind === "projected" || annotation.schema === undefined) continue;
    const association = resolve_schema_association(typescript, program, checker, annotation.schema, eligible, evidenceFile);
    if (association === undefined || annotation.kind !== "hson" && association.mode !== (annotation.kind === "value" ? "data" : annotation.kind)) continue;
    // Hson.document always produces authored source, including QUAD-free text.
    // A structural match cannot remove the missing canonical qualification.
    if (association.mode === "document") continue;
    const initializer = declaration.initializer;
    if (!typescript.isTaggedTemplateExpression(initializer) || !is_official_member_tag(typescript, checker, initializer, annotation.kind === "value" ? "parse" : association.mode, eligible)) continue;
    const source = tagged_source(typescript, initializer, association.mode);
    if (source === undefined) continue;
    // These producers classify admission failures of this exact template only.
    // Document-level expectation diagnostics and nested templates cannot supply
    // evidence for the assigned template's proof error.
    const interpolated = "substitutionRanges" in source;
    const admissionFailed = (interpolated ? diagnose_hson_prefix(source) : diagnose_hson_tag(source)).length > 0;
    const evaluated: StaticSchemaEvaluation = admissionFailed || interpolated ? { kind: "unknown" }
      : evaluate_static_schema_candidate(association.compiled, { source: template_raw(source), family: association.mode }, "data");
    if (evaluated.kind === "unknown") {
      if (!includeFailures || !admissionFailed) continue;
    } else if (evaluated.kind === "invalid" && !includeFailures) continue;
    output.push(Object.freeze({ start: declaration.name.getStart(sourceFile), end: declaration.name.getEnd(), ...(evaluated.kind !== "valid" ? { failed: true as const } : {}) }));
  }
  return Object.freeze(output);
}

export function filter_verified_schema_assignment_diagnostics(
  diagnostics: readonly ts.Diagnostic[],
  ranges: readonly VerifiedSchemaAssignmentRange[],
): readonly ts.Diagnostic[] {
  return diagnostics.filter((diagnostic) => {
    const start = diagnostic.start;
    return diagnostic.code !== 2322 || start === undefined || !ranges.some((range) => start >= range.start && start < range.end && (range.failed !== true || redundant_brand_error(diagnostic.messageText)));
  });
}

function resolve_schema_association(
  typescript: typeof ts,
  program: ts.Program,
  checker: ts.TypeChecker,
  identifier: ts.Identifier,
  eligible: (node: ts.Node) => boolean,
  evidenceFile?: (producer: string, name: string) => string | undefined,
): SchemaAssociation | undefined {
  return resolve_immutable_schema(typescript, checker, identifier, declaration => {
    if (!typescript.isIdentifier(declaration.name) || declaration.initializer === undefined) return undefined;
    const producer = declaration.getSourceFile();
    const tagged = unwrap_tagged_schema(typescript, declaration.initializer);
    if (tagged === undefined || !is_official_member_tag(typescript, checker, tagged, "schema", eligible)) return undefined;
    let authored: { source: string; compilation: ReturnType<typeof compile_hson_schema_tagged_source>["compilation"] };
    if (typescript.isNoSubstitutionTemplateLiteral(tagged.template)) {
      const site = tagged_source(typescript, tagged, "schema");
      if (site === undefined || "substitutionRanges" in site) return undefined;
      try {
        const { literal, compilation } = compile_hson_schema_tagged_source(site);
        authored = { source: literal.raw, compilation };
      } catch { return undefined; }
    } else {
      const found = project_schema_declarations(typescript, program, producer).find(item => item.eligible && item.declaration === declaration);
      if (found?.source === undefined || found.compilation === undefined) return undefined;
      authored = { source: found.source, compilation: found.compilation };
    }
    const { compilation: compiled, source } = authored;
    if (!compiled.ok) return undefined;
    const expected = generate_hson_schema_evidence(declaration.name.text, source, "editor-assignment", compiled.value).declaration;
    const artifactPath = evidenceFile?.(producer.fileName, declaration.name.text);
    if (artifactPath === undefined) return undefined;
    const artifact = program.getSourceFile(artifactPath);
    if (artifact?.text !== expected) return undefined;
    const mode = compiled.value.semantic.kind === "document" || compiled.value.semantic.kind === "document-element" ? "document" : "data";
    return Object.freeze({ declaration, compiled: compiled.value, mode });
  }, new Set(), eligible, "type-query");
}

function template_raw(source: HsonTaggedTemplateSource): string {
  // Runtime Template.raw normalizes physical CR/CRLF; preserve its existing
  // UTF-16 correspondence rather than cooking or approximating JS escapes.
  return interpolation_site({ ...source, substitutionRanges: [], expressionRanges: [] }, source.fileName).literals[0]!.raw;
}

/** Suppress only incompatibility through the Schema proof, never other properties. */
function redundant_brand_error(message: string | ts.DiagnosticMessageChain): boolean {
  if (typeof message === "string") return false;
  // The caller has already established official binding identity and an exact
  // failed proof range. Class variance may report the missing Schema argument
  // directly, rather than naming the private nominal field.
  if (/^Type 'HsonDataValue<HsonSchema<unknown, "data"(?:, unknown)?>>' is not assignable to type '.+'\.$/s.test(message.messageText)
    && message.next?.length === 1) {
    const schema = message.next[0]!;
    if (/^Type 'HsonSchema<unknown, "data"(?:, unknown)?>' is not assignable to type 'HsonSchema<.+>'\.$/s.test(schema.messageText)
      && schema.next?.length === 1 && schema.next[0]?.next === undefined
      && /^Type 'unknown' is not assignable to type '.+'\.$/s.test(schema.next[0]!.messageText)) return true;
  }
  // TypeScript may report a property or a nested property path. In either
  // shape the incompatibility must be rooted in our verified proof identity.
  if (/^(?:Types of property|The types of) '\[HSON_SCHEMA_PROOF\](?:\[HSON_SCHEMA_EVIDENCE\])?(?:\.[A-Za-z_$][\w$]*)*' are incompatible(?:\.| between these types\.)$/.test(message.messageText)) return true;
  return message.next !== undefined && message.next.length > 0 && message.next.every(redundant_brand_error);
}

function unwrap_tagged_schema(typescript: typeof ts, node: ts.Expression): ts.TaggedTemplateExpression | undefined {
  if (typescript.isTaggedTemplateExpression(node)) return node;
  if (typescript.isAsExpression(node) || typescript.isParenthesizedExpression(node)) return unwrap_tagged_schema(typescript, node.expression);
  return undefined;
}

function is_official_member_tag(typescript: typeof ts, checker: ts.TypeChecker, tagged: ts.TaggedTemplateExpression, member: string,
  eligible: (node: ts.Node) => boolean): boolean {
  if (member === "parse" && (!typescript.isPropertyAccessExpression(tagged.tag) || tagged.tag.name.text !== "parse")) return false;
  const tag = member === "parse" && typescript.isPropertyAccessExpression(tagged.tag) && tagged.tag.name.text === "parse" ? tagged.tag.expression : tagged.tag;
  return eligible(tagged) && typescript.isPropertyAccessExpression(tag)
    && tag.name.text === (member === "parse" ? "data" : member)
    && typescript.isIdentifier(tag.expression)
    && is_official_hson_package_binding(tag.expression, "Hson", checker, true, typescript, eligible);
}

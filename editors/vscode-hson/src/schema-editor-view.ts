import type ts from "typescript";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { EventBodyCache } from "./event-body-cache.js";
import { static_event_parser, type StaticEventParse } from "../../../src/internal/hson-schema/static-event-parser.js";
import { generate_hson_schema_evidence } from "../../../src/internal/hson-schema/generated-evidence.js";
import { schema_source_plan } from "../../../src/internal/hson-schema/source-transformation.js";
import { SchemaSourceMapping } from "../../../src/internal/hson-schema/source-mapping.js";
import { project_schema_declarations } from "../../../src/internal/hson-schema/schema-discovery.js";
import { static_part_reference_diagnostics, static_schema_candidate_diagnostics, type StaticSchemaDiagnostic } from "../../../src/internal/hson-schema/candidate-diagnostics.js";
import { collect_part_source_facts } from "../../../src/internal/hson-schema/part-source.js";

type Snapshot = Readonly<{ text: string; snapshot: ts.IScriptSnapshot; version: string }>;
type SourceView = Snapshot & Readonly<{ mapping: SchemaSourceMapping; source: ts.SourceFile; generatedNames: readonly string[] }>;
type ResolutionAwareHost = ts.LanguageServiceHost & Pick<ts.CompilerHost, "hasInvalidatedResolutions">;

export function produce_project_diagnostics(typescript: typeof ts, program: ts.Program): readonly StaticSchemaDiagnostic[] {
  return [...static_schema_candidate_diagnostics(typescript, program, undefined, true),
    ...static_part_reference_diagnostics(collect_part_source_facts(typescript, program), typescript, program.getTypeChecker())];
}

/** The authored service resolves bindings and source edits; the existing service consumes the overlay. */
export function install_live_schema_view(typescript: typeof ts, host: ResolutionAwareHost, projectPath: string,
  registerEvidence?: (file: string, text: string | undefined) => void,
  canResolveSource: (file: string) => boolean = () => true,
) {
  const fileExists = host.fileExists.bind(host);
  const original: ResolutionAwareHost = {
    ...host,
    getCompilationSettings: host.getCompilationSettings.bind(host),
    getScriptFileNames: host.getScriptFileNames.bind(host),
    getScriptVersion: host.getScriptVersion.bind(host),
    getScriptSnapshot: host.getScriptSnapshot.bind(host),
    getCurrentDirectory: host.getCurrentDirectory.bind(host),
    getDefaultLibFileName: host.getDefaultLibFileName.bind(host),
    fileExists: file => canResolveSource(file) && fileExists(file),
    readFile: host.readFile.bind(host),
    // tsserver replaces this callback on each graph update. Follow the current
    // resolution invalidation even when the authored consumer text is unchanged.
    hasInvalidatedResolutions: file => host.hasInvalidatedResolutions?.(file) ?? false,
    ...(host.getProjectVersion === undefined ? {} : { getProjectVersion: host.getProjectVersion.bind(host) }),
    ...(host.resolveModuleNameLiterals === undefined ? {} : { resolveModuleNameLiterals: host.resolveModuleNameLiterals.bind(host) }),
    ...(host.resolveModuleNames === undefined ? {} : { resolveModuleNames: host.resolveModuleNames.bind(host) }),
  };
  // Bind optional prototype methods too: tsserver's Project is not a plain object.
  for (const key of ["directoryExists", "getDirectories", "realpath", "readDirectory", "useCaseSensitiveFileNames", "getProjectReferences", "getScriptKind", "getTypeRootsVersion",
    "getCancellationToken", "getLocalizedDiagnosticMessages", "getNewLine", "resolveTypeReferenceDirectives", "resolveTypeReferenceDirectiveReferences", "getParsedCommandLine",
  ] as const) {
    const method = host[key];
    if (method !== undefined) Object.defineProperty(original, key, { value: method.bind(host), enumerable: true });
  }
  const authoredService = typescript.createLanguageService(original);
  const partEventBodies = new EventBodyCache<StaticEventParse>();
  const schemaEventBodies = new EventBodyCache<StaticEventParse>();
  const partFacts = new WeakMap<ts.Program, ReturnType<typeof collect_part_source_facts>>();
  const part_facts = (program: ts.Program) => {
    let facts = partFacts.get(program);
    if (facts === undefined) {
      facts = partEventBodies.scan(reuse => collect_part_source_facts(typescript, program, static_event_parser(reuse)));
      partFacts.set(program, facts);
    }
    return facts;
  };
  let previous: ts.Program | undefined;
  let diagnosticProgram: ts.Program | undefined;
  let revision = 0;
  let sources = new Map<string, SourceView>();
  let evidence = new Map<string, Snapshot>();
  let evidenceByDeclaration = new Map<string, string>();
  let evidenceLabels = new Map<string, string>();
  let grouped = new Map<string, StaticSchemaDiagnostic[]>();
  const projectedDiagnostics = new Map<string, ts.Diagnostic[]>();
  let signatures = new Map<string, string>();
  const intermediateReads = new Set<string>();
  let observed = new Map<string, string>();
  const canonical = (file: string): string => {
    const path = resolve(file);
    return host.useCaseSensitiveFileNames?.() === false ? path.toLowerCase() : path;
  };
  const snapshot = (text: string, old?: Snapshot): Snapshot => old?.text === text ? old
    : { text, snapshot: typescript.ScriptSnapshot.fromString(text), version: createHash("sha256").update(text).digest("hex") };
  const virtual = (source: string, name: string): string => {
    const extension = source.endsWith(".mts") ? ".mts" : source.endsWith(".cts") ? ".cts" : ".ts";
    return join(dirname(source), ".hson", "editor-evidence", basename(source), `${name}.hson-schema.generated${extension}`);
  };
  const declarationKey = (file: string, name: string): string => `${canonical(file)}#${name}`;

  const refresh = (): void => {
    const program = authoredService.getProgram();
    if (program === previous) return;
    diagnosticProgram = undefined;
    grouped.clear(); signatures = new Map(); projectedDiagnostics.clear();
    if (program === undefined) {
      for (const file of evidence.keys()) registerEvidence?.(file, undefined);
      sources.clear(); evidence.clear(); evidenceByDeclaration.clear(); evidenceLabels.clear();
      previous = undefined;
      revision += 1;
      return;
    }
    const nextSources = new Map<string, SourceView>();
    const nextEvidence = new Map<string, Snapshot>();
    const nextDeclarations = new Map<string, string>();
    const nextLabels = new Map<string, string>();
    for (const source of program.getSourceFiles()) {
      if (source.isDeclarationFile || program.isSourceFileFromExternalLibrary(source)
        || !/\.[cm]?tsx?$/.test(source.fileName) || source.fileName.split(sep).includes(".hson")) continue;
      const schemas: { declaration: ts.VariableDeclaration; name: string; specifier: string }[] = [];
      const eligible = new Map(project_schema_declarations(typescript, program, source)
        .filter(item => item.eligible).map(item => [item.declaration, item]));
      for (const statement of source.statements) {
        if (!typescript.isVariableStatement(statement)) continue;
        const supported = (statement.declarationList.flags & typescript.NodeFlags.Const) !== 0 && statement.declarationList.declarations.length === 1;
        for (const declaration of statement.declarationList.declarations) {
          if (!typescript.isIdentifier(declaration.name)) continue;
          const tag = declaration.initializer !== undefined && typescript.isTaggedTemplateExpression(declaration.initializer) ? declaration.initializer : undefined;
          const admitted = eligible.get(declaration);
          if (supported && tag !== undefined && admitted?.source !== undefined && admitted.compilation?.ok === true
            && typescript.isNoSubstitutionTemplateLiteral(tag.template) && !tag.template.isUnterminated) {
            try {
              const name = declaration.name.text;
              const identity = `${relative(dirname(projectPath), source.fileName).split(sep).join("/")}#${name}`;
              const generated = generate_hson_schema_evidence(name, admitted.source, identity, admitted.compilation.value);
              const file = virtual(source.fileName, name);
              const key = canonical(file);
              nextEvidence.set(key, snapshot(generated.declaration, evidence.get(key)));
              nextDeclarations.set(declarationKey(source.fileName, name), file);
              nextLabels.set(file.replace(/\.[cm]?ts$/, ""), `${relative(dirname(projectPath), source.fileName).split(sep).join("/")}#${name}`);
              const runtime = file.replace(/\.mts$/, ".mjs").replace(/\.cts$/, ".cjs").replace(/\.ts$/, ".js");
              schemas.push({ declaration, name, specifier: `./${relative(dirname(source.fileName), runtime).split(sep).join("/")}` });
            } catch { /* Partial/invalid editor text owns no precise evidence. */ }
          }
        }
      }
      if (schemas.length === 0) continue;
      const plan = schema_source_plan(source, schemas, typescript);
      const edits = plan.edits;
      const mapping = new SchemaSourceMapping(source.text, edits);
      const key = canonical(source.fileName);
      nextSources.set(key, { ...snapshot(mapping.text, sources.get(key)), mapping, source,
        generatedNames: plan.generatedNames });
    }
    // tsserver's shared document registry requires a ScriptInfo for virtual modules.
    for (const [file, value] of nextEvidence) if (evidence.get(file) !== value) registerEvidence?.(file, value.text);
    for (const file of evidence.keys()) if (!nextEvidence.has(file)) registerEvidence?.(file, undefined);
    sources = nextSources; evidence = nextEvidence; evidenceByDeclaration = nextDeclarations; evidenceLabels = nextLabels;
    previous = program;
    revision += 1;
  };

  // Overlay construction serves native queries too. Only diagnostic readers
  // need the independent failures, presence traversal and publication signatures.
  const refreshDiagnostics = (): void => {
    const program = previous;
    if (diagnosticProgram === program) return;
    const next = new Map<string, StaticSchemaDiagnostic[]>();
    if (program !== undefined) {
      const candidateDiagnostics = [
        ...schemaEventBodies.scan(reuse => static_schema_candidate_diagnostics(typescript, program, static_event_parser(reuse), true)),
        ...static_part_reference_diagnostics(part_facts(program), typescript, program.getTypeChecker()),
      ];
      for (const diagnostic of candidateDiagnostics) {
        const group = next.get(diagnostic.file) ?? [];
        group.push(diagnostic);
        next.set(diagnostic.file, group);
      }
    }
    signatures = new Map([...next].map(([file, group]) => [file, JSON.stringify(group)]));
    grouped = next;
    projectedDiagnostics.clear();
    diagnosticProgram = program;
  };

  host.getScriptFileNames = () => [...original.getScriptFileNames(), ...evidence.keys()];
  host.getScriptSnapshot = file => {
    const key = canonical(file);
    const generated = evidence.get(key);
    if (generated !== undefined) {
      // A project reload can drop its ScriptInfo while retaining this view.
      registerEvidence?.(key, generated.text);
      return generated.snapshot;
    }
    return sources.get(key)?.snapshot ?? original.getScriptSnapshot(file);
  };
  host.getScriptVersion = file => sources.get(canonical(file))?.version ?? evidence.get(canonical(file))?.version ?? original.getScriptVersion(file);
  host.getProjectVersion = () => `${original.getProjectVersion?.() ?? ""}:hson-view:${revision}`;
  host.readFile = (file, encoding) => sources.get(canonical(file))?.text ?? evidence.get(canonical(file))?.text ?? original.readFile(file, encoding);
  host.fileExists = file => evidence.has(canonical(file)) || original.fileExists(file);
  host.resolveModuleNameLiterals = (literals, containingFile, redirected, options, containingSource, reused) => {
    const fallback = (): readonly ts.ResolvedModuleWithFailedLookupLocations[] => original.resolveModuleNameLiterals?.(literals, containingFile, redirected, options, containingSource, reused)
      ?? literals.map(literal => typescript.resolveModuleName(literal.text, containingFile, options, original, undefined, redirected, typescript.getModeForUsageLocation(containingSource, literal, options)));
    let resolved: readonly ts.ResolvedModuleWithFailedLookupLocations[] | undefined;
    return literals.map((literal, index) => {
      const candidate = resolve(dirname(containingFile), literal.text).replace(/\.mjs$/, ".mts").replace(/\.cjs$/, ".cts").replace(/\.js$/, ".ts");
      if (literal.text.startsWith(".") && evidence.has(canonical(candidate))) return { resolvedModule: { resolvedFileName: candidate, extension: candidate.endsWith(".mts") ? typescript.Extension.Mts : candidate.endsWith(".cts") ? typescript.Extension.Cts : typescript.Extension.Ts } };
      resolved ??= fallback();
      return resolved[index] ?? { resolvedModule: undefined };
    });
  };

  return {
    refresh,
    // Scope background diagnostic publication to changed authored recipients.
    changed_diagnostic_files: (): ReadonlySet<string> => {
      refresh();
      refreshDiagnostics();
      const changed = new Set([...signatures.keys(), ...observed.keys()].filter(file => signatures.get(file) !== observed.get(file)));
      // A geterr may have served a transient revision before a rapid undo.
      for (const file of intermediateReads) changed.add(file);
      intermediateReads.clear();
      observed = signatures;
      return changed;
    },
    candidate_diagnostics: (file: string): ts.Diagnostic[] => {
      refreshDiagnostics();
      // Use the authored Program to select the recipient spelling on this host.
      const program = previous;
      const source = program?.getSourceFile(file);
      if (source === undefined) return [];
      const key = source.fileName;
      if (signatures.get(key) !== observed.get(key)) intermediateReads.add(key);
      const cached = projectedDiagnostics.get(key);
      if (cached !== undefined) return cached;
      const diagnostics = (grouped.get(key) ?? []).map(diagnostic => ({
        file: source, start: diagnostic.start, length: Math.max(1, diagnostic.end - diagnostic.start),
        category: typescript.DiagnosticCategory.Error, code: 95002, source: "hson-schema", messageText: diagnostic.message,
        ...(diagnostic.related === undefined ? {} : { relatedInformation: diagnostic.related.map(related => ({
          file: program?.getSourceFile(related.file), start: related.start, length: related.end - related.start,
          category: typescript.DiagnosticCategory.Message, code: 95002, messageText: related.message,
        })) }),
      }));
      projectedDiagnostics.set(key, diagnostics);
      return diagnostics;
    },
    dispose: () => {
      for (const file of evidence.keys()) registerEvidence?.(file, undefined);
      sources.clear(); evidence.clear(); evidenceByDeclaration.clear(); evidenceLabels.clear();
      grouped.clear(); signatures.clear(); observed.clear(); projectedDiagnostics.clear(); intermediateReads.clear();
      partEventBodies.clear(); schemaEventBodies.clear();
      previous = diagnosticProgram = undefined;
      authoredService.dispose();
    },
    authoredService,
    part_facts,
    mapping: (file: string) => sources.get(canonical(file))?.mapping,
    authored_file: (file: string) => sources.get(canonical(file))?.source,
    is_evidence: (file: string) => evidence.has(canonical(file)),
    generated_name: (file: string, name: string) => sources.get(canonical(file))?.generatedNames.includes(name) === true,
    display_text: (file: string | undefined, text: string): string => {
      let output = text;
      for (const [path, label] of evidenceLabels) output = output.split(path.split(sep).join("/")).join(label);
      for (const name of file === undefined ? [] : sources.get(canonical(file))?.generatedNames ?? []) {
        const label = name.startsWith("__HsonSchema") ? "HsonSchema" : name.replace(/^__/, "").replace(/Evidence(?:_\d+)?$/, " evidence");
        output = output.replace(new RegExp(`\\b${name.replace(/[$]/g, "\\$")}\\b`, "g"), label);
      }
      return output;
    },
    evidence_file: (file: string, name: string) => evidenceByDeclaration.get(declarationKey(file, name)),
  };
}

export type LiveSchemaView = ReturnType<typeof install_live_schema_view>;

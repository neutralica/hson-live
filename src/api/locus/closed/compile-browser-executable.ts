import type ts from "typescript";
import { emit_ordered_json } from "../../../core/exact-data-codec.js";
import { executable_application_reads } from "../../../internal/executable-application.js";
import { qualify_executable_application } from "../../../internal/executable-signature.js";
import { infer_executable_signature } from "../../../internal/hson-schema/executable-signature.js";
import { qualifyBrowserExecutableGraph, type BrowserExecutableGraph } from "../../../internal/browser-executable-graph.js";
import { parse_authored_data_library } from "../../livemap/livemap.data.authoring.js";
import { compileBrowserMaintained } from "./compile-browser-maintained.js";

export function compileBrowserExecutable(
  composition: Parameters<typeof compileBrowserMaintained>[0],
  options: Parameters<typeof compileBrowserMaintained>[1],
  authoring: Readonly<{
    source: string; typescript: typeof ts; project: ts.Program; entry: ts.SourceFile;
    edit?: BrowserExecutableGraph["edit"];
  }>,
) {
  const { typescript, project, entry } = authoring;
  if (project.getSourceFile(entry.fileName) !== entry || project.getSyntacticDiagnostics(entry).length
    || project.getSemanticDiagnostics(entry).length) {
    throw new Error("Hosted executable linking requires a checked entry in its TypeScript project.");
  }
  const data = parse_authored_data_library(authoring.source, "executable");
  if (data.fields.length) throw new Error("Executable graph copies require an independently compiled Data binding.");
  const maintained = compileBrowserMaintained(composition, { ...options, currentLocalData: true });
  const projected = new Set([...Object.keys(options.projectedText ?? {}), ...Object.keys(options.projectedData ?? {})]);
  const sites = data.applications.map(({ key, application }) => {
    const signature = infer_executable_signature(typescript, project, entry, application.key);
    qualify_executable_application(application, signature);
    if (application.fallback === undefined || executable_application_reads(application).some(operand => operand.kind !== "maintained")) {
      throw new Error("Hosted executable fields require a qualified literal fallback and maintained source operands.");
    }
    const operands = application.operands.map(operand => {
      if (operand.kind === "value" && operand.value.slots.length === 0) return emit_ordered_json(operand.value.shape);
      if (operand.kind !== "maintained" || operand.reference.member !== undefined
        || operand.reference.library !== options.local && !projected.has(operand.reference.library)) {
        throw new Error("Executable operand requires a disclosed Data source or a named local member.");
      }
      return maintained.operand(operand.reference);
    });
    return { key, name: application.key, signature, operands };
  });
  if (authoring.edit !== undefined && maintained.program[0][authoring.edit.source]?.[1] === false) {
    const draft = Object.values(options.projectedText ?? {})[authoring.edit.source];
    if (draft === undefined || typeof draft === "string" || draft.member !== authoring.edit.field) {
      throw new Error("A draft edit requires its authored projected text member.");
    }
  }
  const graph: BrowserExecutableGraph = {
    library: options.local, initial: emit_ordered_json(data.value), sites,
    ...(authoring.edit === undefined ? {} : { edit: authoring.edit }),
  };
  qualifyBrowserExecutableGraph(graph, maintained.program);
  return { maintained: maintained.program, graph, definitions: [...new Set(sites.map(site => site.name))]
    .map(name => ({ name, version: "authored", capabilities: [], bindings: [], reads: [] })) };
}

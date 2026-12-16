import type ts from "typescript";
import { emit_ordered_json } from "../../../core/exact-data-codec.js";
import { is_ordered_projected_object, ordered_projected_object } from "../../../core/ordered-projected-value.js";
import { qualify_executable_application } from "../../../internal/executable-signature.js";
import { infer_executable_signature } from "../../../internal/hson-schema/executable-signature.js";
import { qualifyBrowserExecutableGraph, type BrowserExecutableGraph } from "../../../internal/browser-executable-graph.js";
import { is_maintained_definition_name, type AuthoredReference } from "../../../internal/maintained-reference.js";
import { parse_authored_data_library } from "../../livemap/livemap.data.authoring.js";
import { compileBrowserMaintained } from "./compile-browser-maintained.js";

type Sources = Readonly<{ source: string; libraries?: never }> |
  Readonly<{ source?: never; libraries: Readonly<Record<string, string>> }>;

export function compileBrowserExecutable(
  composition: Parameters<typeof compileBrowserMaintained>[0],
  options: Omit<Parameters<typeof compileBrowserMaintained>[1], "localLibraries">,
  authoring: Sources & Readonly<{
    typescript: typeof ts; project: ts.Program; entry: ts.SourceFile;
    edit?: BrowserExecutableGraph["edit"];
  }>,
) {
  const { typescript, project, entry } = authoring;
  if (project.getSourceFile(entry.fileName) !== entry || project.getSyntacticDiagnostics(entry).length
    || project.getSemanticDiagnostics(entry).length) {
    throw new Error("Hosted executable linking requires a checked entry in its TypeScript project.");
  }
  const sources = authoring.libraries ?? { [options.local]: authoring.source };
  const localLibraries = Object.keys(sources);
  if (localLibraries.length > 32 || !localLibraries.includes(options.local)
    || localLibraries.some(name => !is_maintained_definition_name(name))) {
    throw new Error("Invalid authored receiving Libraries.");
  }
  const maintained = compileBrowserMaintained(composition, { ...options, localLibraries, currentLocalData: true });
  const disclosed = new Set([...Object.keys(options.projectedText ?? {}), ...Object.keys(options.projectedData ?? {})]);
  const received = new Set(localLibraries);
  function read(reference: AuthoredReference) {
    if (reference.member !== undefined || !received.has(reference.library) && !disclosed.has(reference.library)) {
      throw new Error("Hosted maintained operand requires a disclosed or visitor-local Data Library.");
    }
    return maintained.operand(reference);
  }
  const sites: BrowserExecutableGraph["sites"][number][] = [];
  const copies: BrowserExecutableGraph["copies"][number][] = [];
  const signatures = new Map<string, ReturnType<typeof infer_executable_signature>>();
  const libraries = Object.entries(sources).map(([name, source]) => {
    if (typeof source !== "string" || source.length > 262144) throw new Error("Invalid authored receiving Library source.");
    const data = parse_authored_data_library(source, "executable");
    if (!is_ordered_projected_object(data.value)) throw new Error("Hosted receiving Library requires authored object Data.");
    for (const {key, application} of data.applications) {
      let signature = signatures.get(application.key);
      if (signature === undefined) {
        signature = infer_executable_signature(typescript, project, entry, application.key);
        signatures.set(application.key, signature);
      }
      qualify_executable_application(application, signature);
      const operands = application.operands.map(operand => {
        if (operand.kind === "value" && operand.value.slots.length === 0) return emit_ordered_json(operand.value.shape);
        if (operand.kind !== "maintained") throw new Error("Invalid hosted executable operand placement.");
        return read(operand.reference);
      });
      const fallback = application.fallbackReference !== undefined ? read(application.fallbackReference)
        : application.fallback === undefined ? undefined : emit_ordered_json(application.fallback);
      sites.push({ library: name, key, name: application.key, signature, operands, ...(fallback === undefined ? {} : {fallback}) });
    }
    for (const {key, reference, fallback} of data.fields) copies.push({
      library: name, key, from: read(reference),
      ...(fallback === undefined ? {} : {fallback: "reference" in fallback ? read(fallback.reference) : emit_ordered_json(fallback.value)}),
    });
    const produced = new Set(data.applications.map(field => field.key));
    return { name, members: data.members, initial: emit_ordered_json(
      ordered_projected_object(data.value.entries.filter(([key]) => !produced.has(key))),
    ) };
  });
  if (authoring.edit !== undefined && maintained.program[0][authoring.edit.source]?.[1] === false) {
    const draft = Object.values(options.projectedText ?? {})[authoring.edit.source];
    if (draft === undefined || typeof draft === "string" || draft.member !== authoring.edit.field) {
      throw new Error("A draft edit requires its authored projected text member.");
    }
  }
  const graph: BrowserExecutableGraph = {
    library: options.local, libraries, sites, copies, ...(authoring.edit === undefined ? {} : { edit: authoring.edit }),
  };
  qualifyBrowserExecutableGraph(graph, maintained.program);
  return { maintained: maintained.program, graph, definitions: [...signatures.keys()]
    .map(name => ({ name, version: "authored", capabilities: [], bindings: [], reads: [] })) };
}

import { compile_read_schema_source, type SchemaImports } from "./compile-source.js";
import type { HsonSchemaSymbolTable } from "../compiler.js";
import type { DataValueSite } from "../../../api/transform/parsers/tokenize-hson.js";
import { DATA_SCHEMA_DECLARATION, DOCUMENT_SCHEMA_DECLARATION, recognize_hson_declaration } from "../../hson-declarative.js";
import type { HsonSourceRange } from "../../hson-source-provenance/hson-source-provenance.js";
import { schema_constraint_names, schema_expression_names } from "./lower-definition.js";
import { read_schema_source, SchemaSourceError, type SchemaAuthoringRole } from "./source-reader.js";

const heads = [DATA_SCHEMA_DECLARATION, DOCUMENT_SCHEMA_DECLARATION];
type SchemaSpan = HsonSourceRange & Readonly<{ role: SchemaAuthoringRole }>;
type Completion = Readonly<{ range: HsonSourceRange } & ({ kind: "syntax"; names: readonly string[] } | { kind: "reference"; composition?: "join" | "refinement" })>;

/** Observe the same reader used for admission without repairing or replacing authored source. */
export function observe_hson_schema_source(source: string, cursor?: number, imports?: SchemaImports): Readonly<{
  spans: readonly SchemaSpan[];
  definitions?: readonly Readonly<{ name: string; range: HsonSourceRange }>[];
  frames?: readonly { role: string; open: number; close?: number }[];
  completion?: Completion;
  arraySites?: readonly DataValueSite[];
  symbols?: () => HsonSchemaSymbolTable | undefined;
  lexicalSymbols?: HsonSchemaSymbolTable;
}> {
  const frames = new Map<number, { role: string; open: number; close?: number }>();
  const definitions = new Map<string, HsonSourceRange | undefined>();
  const spans: SchemaSpan[] = [];
  const arraySites: DataValueSite[] = [];
  if (source.length > 128_000) return { spans };
  let completion: Completion | undefined;
  let symbols: (() => HsonSchemaSymbolTable | undefined) | undefined;
  let lexicalSymbols: HsonSchemaSymbolTable | undefined;
  function offer(range: HsonSourceRange, names?: readonly string[], composition?: "join" | "refinement"): void {
    if (cursor === undefined || cursor < range.start || cursor > range.end) return;
    if (names === undefined) { completion = { kind: "reference", range, composition }; return; }
    const prefix = source.slice(range.start, cursor);
    const matches = names.filter(name => name.startsWith(prefix));
    if (matches.length > 0) {
      const earlier = completion?.kind === "syntax" && completion.range.start === range.start && completion.range.end === range.end
        ? completion.names : [];
      completion = { kind: "syntax", range, names: [...new Set([...earlier, ...matches])] };
    }
  }

  const head = recognize_hson_declaration(source);
  if (head.openingOffset === undefined && head.kind === "ordinary" && head.position.index === source.length) {
    offer({ start: source.length, end: source.length }, heads.map(name => "<" + name));
  } else if (head.nameRange !== undefined && head.name !== undefined
    && source.slice(head.nameRange.start, head.nameRange.end) === head.name
    && heads.some(name => name.startsWith(head.name!))) {
    spans.push({ role: "head", ...head.nameRange });
    offer(head.nameRange, heads);
    if (head.kind === "recognized") {
      const mode = head.domain === DATA_SCHEMA_DECLARATION ? "data" : "document";
      try {
        const read = read_schema_source(source, mode, {
          arraySite(site) { arraySites.push(site); },
          definition(name, range) { definitions.set(name, definitions.has(name) ? undefined : range); },
          frame(role, open, close) { frames.set(open, { role, open, close }); },
          span(role, range) { if (role !== "head") spans.push({ role, ...range }); },
          complete(site, range, owner, used = []) {
            if (site === "terminator") {
              if (owner !== undefined && ["any", "string", "number", "boolean", "null", "document"].includes(owner)) offer(range, [".."]);
              return;
            }
            if (mode === "document" && (site !== "header" || owner !== "document")) return;
            if (site === "clause") { offer(range, ["def:", "root"]); return; }
            if (site === "reference") { offer(range, undefined, owner === "join" || owner === "refinement" ? owner : undefined); return; }
            if (site === "operation") {
              offer(range, schema_expression_names);
              return;
            }
            const names = owner === "number" || owner === "string" || owner === "array" || owner === "tuple"
              ? schema_constraint_names[owner] : owner === "member" ? ["optional"] : owner === "document" ? ["any"] : [];
            offer(range, names.filter(name => !used.includes(name)));
          },
        }, imports === undefined ? undefined : new Set(imports.keys()));
        // The full authored read establishes visibility even when composition
        // lowering fails. A duplicate declaration has no unique lexical identity.
        const identities = new Map([...definitions].flatMap(([name, range]) =>
          range === undefined ? [] : [[name, {id: String(range.start), range}] as const]));
        const uses = new Map<string, HsonSourceRange[]>();
        const references = read.references.map(({name, range}) => {
          const targetId = identities.get(name)?.id;
          if (targetId !== undefined) {
            let ranges = uses.get(name);
            if (ranges === undefined) uses.set(name, ranges = []);
            ranges.push(range);
          }
          return {name, range, targetId, requiredCapability: "data" as const};
        });
        lexicalSymbols = {references, definitions: [...identities].map(([name, {id, range}]) =>
          ({name, id, declarationRange: range, capability: "data", referenceRanges: uses.get(name) ?? []}))};
        let compiled = false;
        let table: HsonSchemaSymbolTable | undefined;
        symbols = () => {
          if (!compiled) {
            compiled = true;
            try {
              const result = compile_read_schema_source(read, source, mode, imports);
              if (result.ok) table = result.value.symbols;
            } catch (error) {
              if (!(error instanceof SchemaSourceError)) throw error;
            }
          }
          return table;
        };
      } catch (error) {
        if (!(error instanceof SchemaSourceError)) throw error;
      }
    }
  }
  return { spans, completion, arraySites, symbols, lexicalSymbols, frames: [...frames.values()], definitions: [...definitions].flatMap(([name, range]) => range === undefined ? [] : [{ name, range }]) };
}

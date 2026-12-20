import { observe_authored_query } from "../authored-queries.js";
import type { EventAuthoringObservation } from "../event-authoring-source.js";
import type { PredicateRange, PredicateSource } from "../authored-predicate.js";
import type { HsonEditorCandidate } from "./query.js";

export const PREDICATE_SCALARS = ["true", "false", "null", "0", '""'] as const;

export function complete_query_predicate(source: string, cursor: number): readonly Readonly<{
  range: PredicateRange; candidate: HsonEditorCandidate; cursorInInsert?: number;
}>[] {
  const spans = observe_authored_query(source, "construct");
  const at = ({start, end}: PredicateRange) => start <= cursor && cursor <= end;
  const fact = spans.find(({predicate}) => predicate?.role === "operator" && !predicate.confirmed && at(predicate))?.predicate
    ?? spans.find(({predicate}) => predicate !== undefined && "occupancy" in predicate && at(predicate)
      && (predicate.occupancy === "empty" || predicate.start < predicate.end))?.predicate;
  if (fact === undefined) return [];
  const results: { range: PredicateRange; candidate: HsonEditorCandidate; cursorInInsert?: number }[] = [];
  const offer = (range: PredicateRange, label: string, insertText: string, kind: HsonEditorCandidate["kind"],
    detail: string, cursorInInsert?: number) => {
    results.push({ range, candidate: { label, insertText, kind, detail, sortText: String(results.length).padStart(4, "0") }, cursorInInsert });
  };
  if (fact.role === "operator") {
    const prefix = source.slice(fact.start, cursor).trim();
    if ("IS".startsWith(prefix)) {
      const range = prefix === "" ? {start: cursor, end: cursor} : fact;
      offer(range, "IS", (prefix === "" && /[}"\w]/.test(source[cursor - 1] ?? "") ? " " : "") + "IS ", "syntax", "Exact scalar comparison");
    }
    return results;
  }
  if (!("occupancy" in fact)) return [];
  const empty = fact.occupancy === "empty";
  const prefix = empty ? "" : source.slice(fact.start, cursor);
  const range = empty ? {start: cursor, end: cursor} : fact;
  if (!fact.confirmed || fact.operand?.kind === "scalar") {
    for (const literal of PREDICATE_SCALARS) if (literal.startsWith(prefix)) {
      offer(range, literal, literal, "literal", "Query predicate scalar", literal === '""' ? 1 : undefined);
    }
  }
  const root = fact.segments?.find(segment => segment.kind === "root");
  const selectors = fact.segments?.some(segment => segment.kind === "member" || segment.kind === "key" || segment.kind === "index"
    || segment.kind === "punctuation" && source[segment.start] === ".");
  if (prefix.startsWith("^") && root !== undefined && selectors && cursor > root.end) return results;
  const namePrefix = prefix.startsWith("^") ? prefix.slice(2).replace(/}$/, "") : prefix;
  const offered = new Set<string>();
  for (const declaration of [...spans].reverse()) {
    const { role, start, end } = declaration;
    if (start >= fact.owner.start || role !== "binding" && role !== "iterationName") continue;
    const name = source.slice(start, end);
    if (offered.has(name) || !name.startsWith(namePrefix)) continue;
    offered.add(name);
    const member = role === "binding" && spans.some(span => span.role === "kind" && span.end === start - 1
      && /^(arr|obj)$/.test(source.slice(span.start, span.end)));
    if (selectors && root !== undefined) offer(root, name, name, "reference", "Query lexical root");
    else offer(range, name, `^{${name}${member ? "." : ""}}`, "reference", "Query lexical root", member ? name.length + 3 : undefined);
  }
  return results;
}

function predicate_root(fact: PredicateSource, cursor: number) {
  if (!("operand" in fact) || fact.operand?.kind !== "reference") return undefined;
  return fact.segments?.find(segment => segment.kind === "root" && segment.start <= cursor && cursor < segment.end);
}

export function query_predicate_definition(source: string, cursor: number) {
  const spans = observe_authored_query(source, "construct");
  for (const {predicate, binding} of spans) {
    if (predicate === undefined || binding === undefined) continue;
    const origin = predicate_root(predicate, cursor);
    if (origin === undefined) continue;
    const name = source.slice(origin.start, origin.end);
    const target = spans.find(span => span.role === binding && span.end <= predicate.owner.start
      && source.slice(span.start, span.end) === name);
    if (target !== undefined) return {origin, target};
  }
  return undefined;
}

export function event_predicate_definition(source: string, cursor: number, observation: EventAuthoringObservation) {
  for (const fact of observation.predicates) {
    const origin = predicate_root(fact, cursor);
    if (origin === undefined) continue;
    const name = source.slice(origin.start, origin.end);
    const header = observation.locals.find(local => local.argument === name && local.assignment !== undefined
      && local.end < fact.owner.start);
    if (header !== undefined) return {origin, target: {start: header.end - name.length, end: header.end}};
  }
  return undefined;
}

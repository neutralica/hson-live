import { decode_part_string_sigils } from "../part-scalar-source.js";
import { part_data_shape_matches, part_scalar_source_possible } from "../part-scalar.js";
import { part_coordinates, part_coordinate_references } from "../part-coordinates.js";
import { admit_data_source } from "../../core/data-source-admission.js";
import { is_ordered_projected_object, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { is_bare_part_selector, type HsonGrammarCheckpoint } from "../../api/transform/parsers/hson-scanner.js";
import { decode_hson_content_string } from "../../core/hson-content-string.js";
import { split_attrs_meta } from "../../api/transform/utils/hson-utils/split-attrs-meta.js";
import { PART_DECLARATION, PART_OPTIONAL, PART_QUALIFIERS, is_part_data_qualifier, is_part_scalar_qualifier, has_part_reference, is_part_iterator_attribute, is_part_parameter_name, is_part_receiving_attribute, part_argument_name, inferred_part_argument_name, part_placeholder_matches, part_placeholder_placement_issue, scan_part_reference } from "../part-placeholder.js";
import { part_serialized_argument, part_source_bindings_at, type PartSourceFacts, type PartDocumentSource, type PartLocalSource } from "../hson-schema/part-source.js";
import { OBJECT_VALUE, project_ordered_data, schema_object_member, type SchemaDataPath } from "../hson-schema/data-projection.js";
import type { PartDataSchemaEvidence } from "../hson-schema/part-source.js";
import { part_data_contexts, part_data_projection, part_data_context_description } from "./part-data-evidence.js";
import { has_additional_document_owner } from "./project-evidence.js";
import type { HsonEditorCandidate } from "./query.js";

/** Advisory projections of compiler evidence; never infer an owner from a name. */
export function part_candidates(source: string, cursor: number, checkpoint: HsonGrammarCheckpoint,
  facts: PartSourceFacts, document: PartDocumentSource, offset: number): readonly HsonEditorCandidate[] {
  const { element, attribute } = checkpoint;
  if (element === undefined || checkpoint.pendingValue) return [];
  let prefix = checkpoint.parameter?.prefix ?? source.slice(checkpoint.range.start, cursor);
  try { if (checkpoint.quoted !== undefined && checkpoint.parameter === undefined) prefix = decode_hson_content_string(prefix); }
  catch { return []; }
  const memberSource = facts.batches.some(batch => batch.eligible && batch.libraries.some(library => library.family === "parts"
    && library.members.some(member => member.documents.includes(document))));
  const declaredPart = document.partDeclarations.some(declaration => declaration.root && declaration.issue === undefined);
  const partHeader = memberSource || element.part && declaredPart;
  const lexicalPart = memberSource || declaredPart && document.lexicalScopes.length > 0;
  const bindingsAt = (position: number): readonly PartLocalSource[] => part_source_bindings_at(document.lexicalScopes, position) ?? document.receivingDeclarations;
  const visible = bindingsAt(offset);
  const optionalCandidate: HsonEditorCandidate[] = [];
  if (checkpoint.kind === "header" && partHeader && PART_OPTIONAL.startsWith(prefix)
    && !element.attributes.some(attr => attr.name === PART_OPTIONAL && (attr.start.index < checkpoint.range.start || attr.start.index >= checkpoint.range.end))) {
    optionalCandidate.push({ label: PART_OPTIONAL, kind: "member", insertText: PART_OPTIONAL,
      detail: "Include this structure when any authored value placeholder is present", certainty: "certain", sortText: "0000" });
  }
  if (checkpoint.kind === "header" && partHeader && element.contentTags.length === 1
    && element.tag.toLowerCase() !== "hson-part" && prefix.length > 0) {
    for (const kind of PART_QUALIFIERS) if (`${kind}:`.startsWith(prefix)) {
      optionalCandidate.push({ label: `${kind}:`, kind: "member", insertText: `${kind}:`,
        detail: "Part receiving declaration (type:local=%{incoming})", certainty: "certain", sortText: "0001" });
    }
  }
  const suggestions = new Map<string, { contexts: Set<number>; certain: boolean }>();
  const schemaDetails = new Map<string, string>();
  const add = (name: string, context: number, certain: boolean): void => {
    const previous = suggestions.get(name);
    if (previous === undefined) suggestions.set(name, { contexts: new Set([context]), certain });
    else { previous.contexts.add(context); previous.certain &&= certain; }
  };
  let contextCount = document.receivers.length + Number(has_additional_document_owner(facts, document));
  let detail: string;
  let selectorPrefix = "", selectorSuffix = "";
  const implicitMembers = new Set<string>();
  if (checkpoint.kind === "parameter") {
    if (attribute === PART_OPTIONAL || attribute === PART_DECLARATION) return [];
    if (checkpoint.parameter?.structural && element.attributes.some(attr => attr.name !== PART_OPTIONAL && !attr.name.startsWith("^"))) return [];
    const rawAttribute = checkpoint.parameter?.rawAttribute;
    if (checkpoint.parameter === undefined || !checkpoint.parameter.structural && attribute !== rawAttribute?.name) return [];
    const receiving = attribute !== undefined && is_part_receiving_attribute(element.tag, attribute);
    const iterationSource = attribute !== undefined && is_part_iterator_attribute(attribute);
    const argument = attribute !== undefined && element.tag.toLowerCase() === "hson-part" ? part_argument_name(attribute) : undefined;
    const supply = argument?.kind === "scalar" ? undefined : argument?.kind;
    const scalar = is_part_scalar_qualifier(supply);
    const wholeScalar = scalar && rawAttribute?.value?.quoted !== true;
    const compatible = (declaration: PartLocalSource) => supply === undefined
      || (scalar ? wholeScalar ? part_scalar_source_possible(supply, declaration.iteratorScalar ?? declaration.kind) : declaration.kind !== "doc" : declaration.kind === supply);
    try {
      const decoded = rawAttribute === undefined ? undefined
        : { name: rawAttribute.name, value: split_attrs_meta([rawAttribute]).attrs[rawAttribute.name] };
      const tags = decoded === undefined ? element.contentTags : element.contentTags.slice(0, -1);
      if (part_placeholder_placement_issue(tags, decoded, element.tag) !== undefined) return [];
      if (supply !== undefined && supply !== "str") {
        if (typeof decoded?.value !== "string" || rawAttribute?.value?.quoted === true) return [];
        const reference = scan_part_reference(decoded.value, 0, true);
        if (reference?.end !== decoded.value.length) return [];
      }
      if (supply === "str" && rawAttribute?.value?.quoted && typeof decoded?.value === "string") {
        const at = decode_hson_content_string(source.slice(rawAttribute.start.index, checkpoint.range.start)).length - 2;
        if (decode_part_string_sigils(rawAttribute.value.text).has(at)) return [];
      }
    } catch { return []; }
    if (!lexicalPart) return [];
    if (receiving && element.contentTags.length !== 1) return [];
    if (checkpoint.parameter.namespace === "incoming") {
      if (iterationSource) return [];
      if (supply !== undefined && !scalar) return [];
      const structured = new Set(document.receivingDeclarations.filter(declaration => declaration.kind === "doc" || is_part_data_qualifier(declaration.kind)
        || scalar && wholeScalar && !part_scalar_source_possible(supply, declaration.kind)).map(declaration => declaration.incoming));
      for (const declaration of document.receivingDeclarations) if (receiving || !structured.has(declaration.incoming)) add(declaration.incoming, 0, false);
      for (const parameter of document.parameters) if (receiving || !structured.has(parameter.name)) add(parameter.name, 0, document.parameterCompleteness === "complete");
      if (!scalar) for (const parameter of document.parameterSpellings) for (const use of parameter.uses) {
        if (use.namespace === "incoming" && !use.structured && use.supply === undefined && (receiving || !structured.has(parameter.name))) add(use.optional ? use.reference.slice(0, -1) : use.reference, 0, false);
      }
    } else if (!receiving) {
      for (const declaration of visible) {
        if ((!checkpoint.parameter.structural || declaration.kind === "doc") && (!iterationSource || is_part_data_qualifier(declaration.kind))
          && compatible(declaration)) add(declaration.name, 0, document.parameterCompleteness === "complete");
      }
      if (!checkpoint.parameter.structural && supply !== "doc") for (const declaration of visible.filter(declaration => is_part_data_qualifier(declaration.kind))) {
        const origin = declaration.dataOrigin ?? (declaration.incoming === undefined ? undefined : { incoming: declaration.incoming, path: [] });
        if (origin === undefined) continue;
        const contexts = part_data_contexts(facts, document, origin.incoming);
        for (const context of contexts) {
          const argument = context.argument;
          if (context.evidence !== undefined) for (const { path, selectors } of schema_paths(context.evidence, origin.path, declaration.name, prefix, context.path)) {
            add(path, 0, false);
            if (!schemaDetails.has(path)) {
              const shared = contexts.every(caller => {
                const alternatives = caller.evidence === undefined ? [] : part_data_projection(caller.evidence, [...caller.path, ...selectors]).alternatives;
                return alternatives.length > 0 && alternatives.every(alternative => alternative.kind === "supported");
              });
              schemaDetails.set(path, (shared ? "Member described in every recognized caller Schema" : "Partial or unknown support across recognized callers")
                + ":\n" + contexts.map(caller => part_data_context_description(caller, selectors)).join("\n"));
            }
          }
          if (argument === undefined || !("dynamicValue" in argument || "value" in argument)) continue;
          const kind = part_argument_name(argument.name)?.kind;
          if (!is_part_data_qualifier(kind)) continue;
          const construction = argument.construction;
          try {
            const source = part_serialized_argument(argument);
            const value = construction?.slots.length === 0 ? construction.shape
              : source === undefined ? undefined : argument.quotedData ? source : admit_data_source(source);
            if (value === undefined || !part_data_shape_matches(kind, value)) continue;
            for (const path of data_paths(project_ordered_data(value, origin.path), declaration.name)) add(path, 0, false);
          } catch { /* Invalid or dynamic inputs provide no shape evidence. */ }
        }
      }
      if (!checkpoint.parameter.structural) for (const parameter of document.parameterSpellings) for (const use of parameter.uses) {
        const declaration = visible.find(declaration => declaration.name === parameter.name);
        const usedDeclaration = bindingsAt(use.location.start).find(declaration => declaration.name === parameter.name);
        if (use.namespace === "local" && declaration !== undefined
          && declaration.location.start === usedDeclaration?.location.start
          && (!iterationSource || is_part_data_qualifier(declaration.kind))
          && compatible(declaration)) add(use.optional ? use.reference.slice(0, -1) : use.reference, 0, document.parameterCompleteness === "complete");
      }
    }
    contextCount = 1;
    detail = "Part parameter spelling (new names are allowed)";
  } else {
    if (element.attributes.some(attr => attr.name.startsWith("^"))) return optionalCandidate;
    if (lexicalPart && checkpoint.kind === "header" && element.tag.toLowerCase() === "hson-part"
      && element.attributes.every(attr => attr.name === PART_OPTIONAL)) {
      const structural = visible.filter(declaration => declaration.kind === "doc")
        .map(declaration => `^{${declaration.name}}`).filter(name => name.startsWith(prefix));
      return [...optionalCandidate, ...structural.map((label): HsonEditorCandidate => ({ label, insertText: label, kind: "reference",
        detail: "Insert a declared local Document", certainty: "certain", sortText: "0001" }))];
    }
    if (element.tag.toLowerCase() !== "hson-part" || checkpoint.kind !== "header" && checkpoint.kind !== "attribute-value") return optionalCandidate;
    const coordinate = (name: string, preserveReferences = false): string | undefined => {
      const attrs = element.attributes.filter(attr => attr.name === name);
      if (attrs.length !== 1 || attrs[0]?.value === undefined || attrs[0].value.direct) return undefined;
      const value = split_attrs_meta([attrs[0]]).attrs[name];
      return typeof value === "string" && (preserveReferences || (part_coordinate_references(value)?.length ?? 0) === 0) ? value : undefined;
    };
    const selectingAt = checkpoint.kind === "attribute-value" && attribute === "lib:at";
    if (checkpoint.kind === "attribute-value" && (attribute === "lib:at" || attribute === "lib") && checkpoint.quoted !== undefined) return optionalCandidate;
    const lib = coordinate("lib"), authoredAt = coordinate("lib:at", true)
      ?? (selectingAt ? source.slice(checkpoint.range.start, checkpoint.range.end) : undefined);
    const at = authoredAt !== undefined && (part_coordinate_references(authoredAt)?.length ?? 0) === 0 ? authoredAt : undefined;
    const coordinates = part_coordinates(lib, at);
    let libraryName = coordinates.library ?? lib;
    const memberName = coordinates.member;
    const compact = selectingAt && !element.attributes.some(attr => attr.name === "lib");
    const separator = compact ? prefix.indexOf("/") : -1;
    const selectingLibrary = checkpoint.kind === "attribute-value" && (attribute === "lib" || compact && separator < 0);
    const selectingMember = selectingAt && !selectingLibrary;
    if (compact && selectingLibrary) {
      // The scanner owns a whole-value edit. Preserve authored members without
      // treating their references as a statically selected Part.
      if (authoredAt === undefined && element.attributes.some(attr => attr.name === "lib:at")) return optionalCandidate;
      if (authoredAt !== undefined) {
        const references = part_coordinate_references(authoredAt), slash = authoredAt.indexOf("/");
        if (references === undefined || references.some(reference => slash < 0 || reference.start < slash)) return optionalCandidate;
        if (slash >= 0) selectorSuffix = authoredAt.slice(slash + 1);
      }
    }
    if (compact && separator >= 0) {
      const partial = part_coordinates(undefined, prefix + (prefix.endsWith("/") ? "_" : ""));
      if (partial.issue !== undefined) return optionalCandidate;
      libraryName = partial.library;
      selectorPrefix = libraryName + "/";
      prefix = prefix.slice(separator + 1);
    }
    if (!selectingLibrary && !selectingMember && checkpoint.kind !== "header") return [];
    const contextual = checkpoint.kind === "header" && libraryName === undefined && at !== undefined
      && element.attributes.every(attr => attr.name !== "lib")
      && element.attributes.some(attr => attr.name === "lib:at" && attr.value?.quoted === false);
    if (!contextual && (!selectingLibrary && libraryName === undefined || checkpoint.kind === "header" && memberName === undefined)) {
      return optionalCandidate;
    }
    const existing = new Set(element.attributes.filter(attr => attr.start.index < checkpoint.range.start || attr.start.index >= checkpoint.range.end).map(attr => part_argument_name(attr.name)?.name ?? inferred_part_argument_name(attr.name) ?? attr.name));
    document.receivers.forEach((receiver, index) => {
      const batch = facts.batches.find(batch => batch.call === receiver.batch);
      if (batch === undefined || !batch.eligible) return;
      const enclosing = contextual && receiver.library?.family === "parts"
        && (receiver.certainty === "certain" || receiver.placementCertain === true) ? receiver.library : undefined;
      const selection = enclosing === undefined ? coordinates : part_coordinates(undefined, at, enclosing.name);
      if (contextual && selection.issue !== undefined) return;
      for (const library of batch.libraries) {
        if (library.family !== "parts" || library.name === undefined
          || (contextual ? library !== enclosing : !selectingLibrary && library.name !== libraryName)) continue;
        const certain = (receiver.certainty === "certain" || receiver.placementCertain === true) && batch.inventoryCompleteness === "complete"
          && batch.receivingInventory === "candidate-only" && library.certainty === "certain";
        if (selectingLibrary) {
          add(compact ? library.name + "/" : library.name, index, certain);
          if (compact && selectorSuffix === "" && receiver.library === library) {
            for (const member of library.members) if (member.admission === "qualified") {
              implicitMembers.add(member.name);
              add(member.name, index, certain && member.certainty === "certain");
            }
          }
          continue;
        }
        for (const member of library.members) {
          if (member.admission !== "qualified") continue;
          // A lexical member key alone cannot authorize an unsupported producer.
          const documents = member.documents.filter(document => document.admission === "qualified");
          if (documents.length === 0) continue;
          const memberCertain = certain && library.memberCompleteness === "complete" && member.certainty === "certain";
          if (selectingMember) { add(member.name, index, memberCertain); continue; }
          if (member.name !== selection.member) continue;
          for (const definition of documents) for (const parameter of definition.parameters) {
            if (parameter.name !== "lib" && parameter.name !== "at" && !existing.has(parameter.name)) {
              const structured = definition.receivingDeclarations.find(declaration => declaration.incoming === parameter.name);
              add(structured ? `:${parameter.name}:${structured.kind}` : `:${parameter.name}:str`,
                index, memberCertain && definition.parameterCompleteness === "complete");
            }
          }
        }
      }
    });
    detail = selectingLibrary ? "Parts Library" : selectingMember ? "Part member" : "Part argument";
  }
  return [...optionalCandidate, ...[...suggestions].filter(([name]) => name.startsWith(prefix) || checkpoint.kind === "header" && name.startsWith(":" + prefix)).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([label, evidence], index): HsonEditorCandidate => {
      const certainty = evidence.certain && evidence.contexts.size === contextCount ? "certain" : "possible";
      let insertText = label;
      if (checkpoint.kind === "attribute-value") {
        const quoted = JSON.stringify(selectorPrefix + label + selectorSuffix).replace(/`/g, "\\u0060").replace(/\$\{/g, "\\u0024{");
        const coordinate = selectorPrefix + label + selectorSuffix;
        const bare = (attribute === "lib:at" || attribute === "lib") && !coordinate.includes("$" + "{")
          && (is_bare_part_selector(attribute, coordinate)
            || attribute === "lib:at" && coordinate.endsWith("/") && is_bare_part_selector(attribute, coordinate + "_"));
        if (checkpoint.quoted !== undefined) insertText = quoted.slice(1, -1) + (checkpoint.quoted.complete ? "" : '"');
        else insertText = bare ? coordinate : quoted;
      } else if (checkpoint.kind === "parameter") {
        if (checkpoint.parameter?.optional) insertText += "?";
        // Selectors may contain quoted keys; insert decoded references through the enclosing Hson string.
        if (checkpoint.quoted !== undefined) insertText = JSON.stringify(insertText).slice(1, -1)
          .replace(/`/g, "\\u0060").replace(/\$\{/g, "\\u0024{");
        if (!checkpoint.parameter?.complete && source[checkpoint.range.start - 1] === "{") insertText += "}";
      }
      return { label, kind: checkpoint.kind === "header" ? "member" : "reference", insertText,
        detail: schemaDetails.has(label) ? `Contextual Schema (possible source context; recognized callers only):\n${schemaDetails.get(label)}`
          : `${implicitMembers.has(label) ? "Part member in the enclosing Library" : detail}${certainty === "possible" ? " (possible source context)" : ""}`, certainty, sortText: String(index).padStart(4, "0") };
    })];
}

/** Enumerate only observed immutable ordered Data; no receiving Schema is inferred. */
function data_paths(values: readonly OrderedProjectedValue[], root: string): readonly string[] {
  const result: string[] = [], pending = values.map(value => ({ value, path: root, depth: 0 }));
  while (pending.length && result.length < 512) {
    const current = pending.pop()!;
    if (current.depth >= 16) continue;
    const entries: readonly (readonly [string | number, OrderedProjectedValue])[] = Array.isArray(current.value)
      ? current.value.map((value, index): readonly [number, OrderedProjectedValue] => [index, value])
      : is_ordered_projected_object(current.value) ? current.value.entries : [];
    for (const [key, value] of entries) {
      const path = member_path(current.path, key);
      result.push(path); pending.push({ value, path, depth: current.depth + 1 });
      if (result.length === 512) break;
    }
  }
  return result;
}

const member_path = (root: string, key: string | number) => root + (typeof key === "number" || is_part_parameter_name(key) ? `.${key}` : `.${JSON.stringify(key)}`);

/** Suggestions retain union and presence information for each caller. */
function schema_paths(evidence: PartDataSchemaEvidence, origin: SchemaDataPath, root: string, prefix: string, contextPath: SchemaDataPath): readonly { path: string; selectors: SchemaDataPath }[] {
  const reference = scan_part_reference(`^{${prefix}`, 0, true);
  const selected = reference?.name === root ? reference.path.slice(0, prefix.endsWith(".") ? undefined : -1) : [];
  const spelling = selected.reduce<string>(member_path, root);
  const result: { path: string; selectors: SchemaDataPath }[] = [], pending: { path: SchemaDataPath; spelling: string; depth: number }[] = [{ path: [...origin, ...selected], spelling, depth: 0 }];
  while (pending.length && result.length < 512) {
    const current = pending.pop()!;
    if (current.depth >= 16) continue;
    const projection = part_data_projection(evidence, [...contextPath, ...current.path]);
    if (projection.alternatives.some(alternative => alternative.kind === "budget-exhausted")) continue;
    const names = new Set(projection.alternatives.flatMap(alternative => alternative.kind === "supported" && alternative.node.kind === "object" ? alternative.node.members.map(member => member.name) : []));
    for (const name of names) {
      // Preserve existing iterator suggestions: heterogeneous element/value
      // origins offer common members, while retaining their richer type detail.
      if ([...contextPath, ...origin].some(selector => selector === null || selector === OBJECT_VALUE)
        && projection.alternatives.some(alternative => alternative.kind !== "supported" || alternative.node.kind !== "object" || schema_object_member(alternative.node, name) === undefined)) continue;
      const spelling = member_path(current.spelling, name), path = [...current.path, name];
      result.push({ path: spelling, selectors: path });
      pending.push({ path, spelling, depth: current.depth + 1 });
      if (result.length === 512) break;
    }
  }
  return result;
}

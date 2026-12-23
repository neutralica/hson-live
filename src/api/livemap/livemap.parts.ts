import { STR_TAG } from "../../core/constants.js";
import { part_bare_operand, part_css_associations, part_literal_sigils } from "../../internal/part-scalar-source.js";
import { PART_DECLARATION, PART_DECLARATION_PREFIX, is_part_data_qualifier, is_part_receiving_attribute, part_argument_name, part_scoped_text_references } from "../../internal/part-placeholder.js";
import type { QualifiedHsonSchema } from "../../internal/hson-schema/compiled-handle.js";
import { assert_hson_identifier_name } from "../../core/hson-name.js";
import { normalize_part_css_authoring } from "../../core/part-css-authoring.js";
import { analyze_part_definition } from "../../internal/part-definition.js";
import { validate_part_definition_flags } from "../../internal/part-definition-validation.js";
import { read_part_events, type parse_part_event, type PartEvents } from "../../internal/part-events.js";
import { structured_part_stylesheet } from "../../internal/css/structured-css.js";
import { document_css_subject_identities } from "../../internal/css/css-identity-translation.js";
import { hson_schema_digest } from "../../internal/hson-schema/compiled-handle.js";
import { broad_data_schema_facts, hson_schema_source_digest } from "../../internal/hson-schema/qualified-definition.js";
import type { HsonNode } from "../../core/types.js";
import { is_Node, is_ordinary_element_node } from "../../core/node-guards.js";
import { admit_projected_value } from "../../core/projected-value-admission.js";
import { materialize_projected_value } from "../../core/projected-value-materialization.js";
import { projected_value_from_hson_node, projected_value_to_hson_root } from "../../core/projected-value-graph.js";
import { is_ordered_projected_object, ordered_projected_object, ordered_projected_value_equal, type OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import { opaque_document_stylesheet } from "../../internal/css/opaque-stylesheet.js";
import { merge_part_stylesheets } from "../../internal/css/part-stylesheet.js";
import { encode_portable_document_stylesheet } from "../../internal/css/portable-document-stylesheet.js";
import type { DocumentCssRecord } from "../../types/document-css.types.js";
import type { PortableDocumentQuads } from "../../types/livemap.types.js";
import { admit_authored_livemap_document, admit_public_livemap_root } from "./livemap.node-admission.js";
import { prepare_livemap_root } from "./livemap.document.js";
import { decode_document_quads } from "./livemap.document.quad.js";
import { parse_authored_document_library } from "./livemap.document.quad-authoring.js";
import { tokenize_authored_part } from "../../internal/authored-part-source.js";
import { assemble_authored_document, serialize_authored_document } from "../document/hson-authored.js";

/** Portable owner contract, independent of application names and Schema. @internal */
export type DataLibraryValidation = "hson-part-collection-v1";
/** @internal */
export const PART_COLLECTION_VALIDATION: DataLibraryValidation = "hson-part-collection-v1";

/** Policy errors contain coordinates and intent only, never definition contents. @internal */
export function immutable_part_error(library: string, member: string, operation: string): Error {
  return new Error(`Immutable Part ${JSON.stringify([library, member])} rejects ${operation}; admitted definitions are append-only.`);
}

/** Installation may extend an existing baseline, but cannot withdraw or rebind it. @internal */
export function assert_part_members_preserved(library: string, baseline: OrderedProjectedValue,
  candidate: OrderedProjectedValue, operation: string, equal = ordered_projected_value_equal): void {
  if (!is_ordered_projected_object(baseline)) throw new Error("Invalid installed Part collection.");
  const next = new Map(is_ordered_projected_object(candidate) ? candidate.entries : []);
  for (const [name, definition] of baseline.entries) {
    const value = next.get(name);
    if (value === undefined || !equal(definition, value)) {
      throw immutable_part_error(library, name, operation);
    }
  }
}

/** Only Locus save restoration compares authored declaration spellings. */
export function assert_restored_part_members_preserved(library: string, configured: OrderedProjectedValue, saved: OrderedProjectedValue): void {
  assert_part_members_preserved(library, configured, saved, "restore",
    (before, after) => ordered_projected_value_equal(before, after) || matches_migrated_part(before, after));
}

/** Restoration can retain a saved flag spelling after the configured source moves to a Part head. */
function matches_migrated_part(configured: OrderedProjectedValue, saved: OrderedProjectedValue): boolean {
  if (!is_ordered_projected_object(configured) || !is_ordered_projected_object(saved)) return false;
  const source = (member: typeof configured) => member.entries.find(([key]) => key === "document")?.[1];
  const before = source(saved), after = source(configured);
  if (typeof before !== "string" || typeof after !== "string" || !after.includes("<" + PART_DECLARATION_PREFIX)) return false;
  if (!ordered_projected_value_equal(
    ordered_projected_object(configured.entries.filter(([key]) => key !== "document")),
    ordered_projected_object(saved.entries.filter(([key]) => key !== "document")))) return false;
  const previous = tokenize_authored_part(before, undefined, undefined, "Part restoration", true);
  const open = previous.tokens[0];
  if (open?.kind !== "OPEN" || !open.rawAttrs.some(attr => attr.name === PART_DECLARATION
    && !before.startsWith(PART_DECLARATION_PREFIX, attr.start.index))) return false;
  const current = tokenize_authored_part(after);
  if (previous.style !== undefined || current.style !== undefined) return false;
  const serialize = (tokens: typeof previous.tokens) => {
    const quads = new Map<HsonNode, string>();
    return serialize_authored_document(assemble_authored_document(tokens, [], quads), quads, true);
  };
  return serialize(previous.tokens) === serialize(current.tokens);
}

/** The only Part value supported by this cut. Absence of CSS differs from empty CSS. @internal */
export type DocumentPart = import("../../types/livemap.types.js").LiveMapDocumentPart;
/** Detached operation-local consumer result. No facade, cache, or identity authority. @internal */
export type ValidatedPart = Readonly<{
  key: string;
  root: HsonNode;
  quads?: PortableDocumentQuads;
  css?: DocumentCssRecord;
  events?: PartEvents;
}>;

/** Exact optional owner evidence; explicit undefined and accessors fail closed. @internal */
export function own_data_library_validation(input: object): DataLibraryValidation | undefined {
  const field = Object.getOwnPropertyDescriptor(input, "validation");
  if (field === undefined) return undefined;
  if (!field.enumerable || !Object.hasOwn(field, "value") || field.value !== PART_COLLECTION_VALIDATION) {
    throw new TypeError("Unsupported data Library validation contract.");
  }
  return PART_COLLECTION_VALIDATION;
}

/** Contracts belong only to ordinary object data Libraries. @internal */
export function assert_data_library_validation(validation: DataLibraryValidation | undefined, mode: string, scope?: string, schema?: string | QualifiedHsonSchema): void {
  if (validation !== undefined && (validation !== PART_COLLECTION_VALIDATION || mode !== "data-object" || scope !== undefined)) {
    throw new TypeError("Part collection validation requires an ordinary object data Library.");
  }
  if (validation !== undefined && schema !== undefined) {
    const digest = typeof schema === "string" ? hson_schema_source_digest(schema) : hson_schema_digest(schema);
    if (digest !== hson_schema_digest(broad_data_schema_facts())) throw new TypeError("Part collections do not support supplemental Schema attachment.");
  }
}

/**
 * Complete collection admission for new owners and independent receivers.
 * Installed observations use their immutable value instead. Parsing remains detached;
 * authored QUAD coordinates never enter a runtime identity overlay.
 * @internal
 */
export function validate_part_collection(value: OrderedProjectedValue, parseEvent?: typeof parse_part_event, legacyPart = false): readonly ValidatedPart[] {
  if (!is_ordered_projected_object(value)) throw new TypeError("Part collection requires a string-keyed data object.");
  return Object.freeze(value.entries.map(([key, member]) => validate_part_member(key, member, parseEvent, legacyPart)));
}

/** A completed append-only transition admits every new member, including unused ones. @internal */
export function validate_part_additions(baseline: OrderedProjectedValue, candidate: OrderedProjectedValue): void {
  if (!is_ordered_projected_object(baseline)) throw new Error("Invalid installed Part collection.");
  if (!is_ordered_projected_object(candidate)) throw new TypeError("Part collection requires a string-keyed data object.");
  const established = new Set(baseline.entries.map(([name]) => name));
  for (const [name, member] of candidate.entries) if (!established.has(name)) validate_part_member(name, member);
}

/** Admission-time contract only; lexical/receiving analysis remains at use time. @internal */
export function validate_part_member(key: string, member: OrderedProjectedValue, parseEvent?: typeof parse_part_event, legacyPart = false): ValidatedPart {
  const part = read_part_member_source(key, member, parseEvent, legacyPart);
  validate_part_definition_flags(part.root, part.events);
  if (part.events !== undefined) analyze_part_definition(part.root, undefined, part.events);
  return part;
}

/** Read the declared fields and Document shape before checking attachment and lexical contracts. @internal */
export function read_part_member_source(key: string, member: OrderedProjectedValue, parseEvent?: typeof parse_part_event, legacyPart = false): ValidatedPart {
  assert_hson_identifier_name(key, "Part");
  if (!is_ordered_projected_object(member)) throw new TypeError("Part requires a data record.");
  const fields = new Map(member.entries);
  const source = fields.get("document");
  if (typeof source !== "string" || [...fields.keys()].some(name =>
    name !== "document" && name !== "css" && name !== "stylesheet" && name !== "events")) {
    throw new TypeError("Part requires an authored document and accepts optional css, stylesheet and events; member Schema is unsupported.");
  }
  const authored = parse_authored_document_library(source, undefined, legacyPart);
  const root = admit_authored_livemap_document(authored.root, "Part document");
  const element = root.$_content[0];
  if (root.$_content.length !== 1 || !is_ordinary_element_node(element) || element.$_tag.toLowerCase() === "hson-part") {
    throw new TypeError("Part requires exactly one ordinary element root.");
  }
  return interpret_part_source(key, fields, authored, root, parseEvent);
}


/**
 * Interpret one admitted immutable source. The caller owns membership, admission
 * and the lifetime fence; this function establishes neither authority nor trust.
 * Never retains a graph or returns the installed value's mutable aliases.
 * @internal
 */
export function read_admitted_part(value: OrderedProjectedValue, key: string): ValidatedPart | undefined {
  if (!is_ordered_projected_object(value)) throw new Error("Invalid admitted Part collection.");
  const member = value.entries.find(([name]) => name === key)?.[1];
  return read_admitted_part_member(member, key);
}

/** Interpret only a selected, already-admitted member. @internal */
export function read_admitted_part_member(member: OrderedProjectedValue | undefined, key: string): ValidatedPart | undefined {
  if (member === undefined) return undefined;
  if (!is_ordered_projected_object(member)) throw new Error("Invalid admitted Part definition.");
  const fields = new Map(member.entries), source = fields.get("document");
  if (typeof source !== "string") throw new Error("Invalid admitted Part source.");
  const authored = parse_authored_document_library(source, undefined, true);
  return interpret_part_source(key, fields, authored, authored.root);
}

function interpret_part_source(key: string, fields: ReadonlyMap<string, OrderedProjectedValue>,
  authored: ReturnType<typeof parse_authored_document_library>, root: HsonNode, parseEvent?: typeof parse_part_event): ValidatedPart {
  const quads = authored.declarations.length === 0 ? undefined : decode_document_quads(
    [...authored.declarations].sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0), root, "document");
  const rawSheet = fields.get("stylesheet");
  if (fields.has("stylesheet") && typeof rawSheet !== "string") throw new TypeError("Part stylesheet requires text.");
  const names = new Set(authored.declarations.map(item => item.name));
  const records: DocumentCssRecord[] = [];
  if (typeof rawSheet === "string") records.push(opaque_document_stylesheet(rawSheet));
  if (fields.has("css") && authored.css !== undefined) throw new TypeError("A Part accepts one structured CSS contribution.");
  const structured = fields.has("css") ? materialize_projected_value(fields.get("css")!) : authored.css;
  if (structured !== undefined) records.push(structured_part_stylesheet(structured, names));
  const css = records.length ? encode_portable_document_stylesheet(merge_part_stylesheets(records)) : undefined;
  const rawEvents = fields.get("events");
  const separate = rawEvents === undefined ? undefined : read_part_events(rawEvents, parseEvent);
  const events = separate === undefined ? authored.events : new Map([...separate, ...authored.events ?? []]);
  if (separate !== undefined && authored.events !== undefined && events?.size !== separate.size + authored.events.size) {
    throw new TypeError("A Part Event cannot be defined both inline and in the events collection.");
  }
  if (css !== undefined) for (const name of document_css_subject_identities(css, "inbound", true)) {
    if (!names.has(name)) throw new TypeError(`Part stylesheet references missing local QUAD ${name}.`);
  }
  return Object.freeze({ key, root, ...(quads === undefined ? {} : { quads }), ...(css === undefined ? {} : { css }),
    ...(events === undefined ? {} : { events }) });
}


/** Validate exact graph storage as well as the complete data value, without identity issuance. @internal */
export function validate_data_library(root: HsonNode, mode: string, validation: DataLibraryValidation | undefined): readonly ValidatedPart[] | undefined {
  assert_data_library_validation(validation, mode);
  if (validation === undefined) return undefined;
  const admitted = admit_public_livemap_root(root, "data", "Part collection");
  return validate_part_collection(projected_value_from_hson_node(admitted), undefined, true);
}

/** Owned graph and immutable value used for composition and installation. @internal */
export type PartLibraryCandidate = Readonly<{
  value: OrderedProjectedValue;
  graph: ReturnType<typeof prepare_livemap_root>;
}>;

/** Read the witness placed by source admission. @internal */
export function own_part_candidate(input: Readonly<{ part?: PartLibraryCandidate }>): PartLibraryCandidate | undefined {
  return Object.hasOwn(input, "part") ? input.part : undefined;
}

/** Capture once for composition and installation. @internal */
export function admit_part_library(input: unknown): PartLibraryCandidate {
  const value = admit_projected_value(normalize_part_css_authoring(input));
  validate_part_collection(value);
  return Object.freeze({ value, graph: prepare_livemap_root(projected_value_to_hson_root(value), "data") });
}

/** Governed definitions that read authority state must remain in a private Part collection. */
export function assert_shareable_part_definition(definition: unknown): void {
  if (typeof definition !== "object" || definition === null) return;
  const source = Object.getOwnPropertyDescriptor(definition, "document")?.value;
  assert_shareable_authored_part_source(source);
}

export function assert_shareable_authored_part_source(source: unknown): void {
  if (typeof source !== "string" || !source.includes("?")) return;
  const pending = [parse_authored_document_library(source, undefined, true).root];
  const check = (value: unknown, escaped?: ReadonlySet<number>) => {
    if (typeof value === "string" && value.includes("?{")
      && part_scoped_text_references(value, escaped).some(reference => "library" in reference)) {
      throw new TypeError("A Part definition with a maintained reference requires a private collection.");
    }
  };
  while (pending.length > 0) {
    const node = pending.pop()!;
    const connector = node.$_tag.toLowerCase() === "hson-part";
    for (const [name, value] of Object.entries(node.$_attrs ?? {})) {
      const kind = connector ? part_argument_name(name)?.kind : undefined;
      if ((is_part_data_qualifier(kind) || kind === "doc" || is_part_receiving_attribute(node.$_tag, name))
        && !part_bare_operand(node.$_attrs, name)) {
        if (kind === "doc" && typeof value === "string" && value.trimStart().startsWith("<")) {
          assert_shareable_authored_part_source(value);
        }
        continue;
      }
      check(value, part_literal_sigils(node.$_attrs, name));
    }
    for (const {value, literalSigils} of part_css_associations(node)?.values() ?? []) check(value, literalSigils);
    if (node.$_tag === STR_TAG) check(node.$_content[0], part_literal_sigils(node, ""));
    else for (const child of node.$_content) if (is_Node(child)) pending.push(child);
  }
}

export function assert_shareable_part_collection(collection: unknown): void {
  if (typeof collection !== "object" || collection === null) return;
  for (const definition of Object.values(collection)) assert_shareable_part_definition(definition);
}

import { css_property_identity } from "../../core/css-property-name.js";
import type { DocumentCssDeclarationPairs, DocumentCssKeyframesRecord, DocumentCssOrderEntry, DocumentCssRecord, DocumentCssRuleRecord, DocumentCssSelector, DocumentCssSubject } from "../../types/document-css.types.js";
import type { PropertyRegistration, PropertySyntax } from "../../types/at-property.types.js";
import type { KeyframesDef, KeyframeSelector } from "../../types/keyframes.types.js";
import { managed_css_group_header, managed_css_rule_key, native_managed_property, trim_managed_css } from "./managed-css-lexical.js";
import { decode_css_selector, decode_css_subject, render_css_selector } from "./relative-selector.js";
import { css_array_items, read_css_record } from "./structured-css-data.js";
import { assert_css_declaration_syntax } from "./declaration-syntax.js";
import { canonical_keyframes_definition, render_keyframes_definition } from "./keyframes-definition.js";
import { canonical_property_registration, render_property_registration } from "./property-registration.js";

export { css_array_items } from "./structured-css-data.js";
export type PortableDocumentStylesheet = DocumentCssRecord;
export type PortableDocumentStylesheetRecord = DocumentCssRecord;
export type PortableDocumentCssEntry = DocumentCssOrderEntry;
export type PortableDocumentRule = DocumentCssRuleRecord;

const FORMAT = "hson-document-css-2";
const OWNED = new WeakSet<object>();

const PROPERTY_SYNTAX: ReadonlySet<string> = new Set<PropertySyntax>([
  "<number>", "<length>", "<angle>", "<time>", "<percentage>", "<color>",
  "<length-percentage>", "<angle-percentage>", "<number-percentage>", "<ident>", "*",
]);

function is_property_syntax(value: string): value is PropertySyntax { return PROPERTY_SYNTAX.has(value); }
function is_custom_property_name(name: string): name is `--${string}` { return name.startsWith("--") && name.length > 2; }
function is_keyframe_selector(at: string): at is KeyframeSelector {
  return at === "from" || at === "to" || /^(?:100|\d{1,2})(?:\.\d+)?%$/.test(at);
}

function nonempty(input: unknown): string {
  if (typeof input !== "string" || !trim_managed_css(input)) throw new TypeError("Expected nonempty stylesheet text.");
  return trim_managed_css(input);
}

function declaration_pairs(input: unknown): DocumentCssDeclarationPairs {
  const identities = new Set<string>();
  return Object.freeze(css_array_items(input).map(item => {
    const pair = css_array_items(item);
    if (pair.length !== 2 || typeof pair[0] !== "string" || typeof pair[1] !== "string") {
      throw new TypeError("Invalid CSS declaration pair.");
    }
    const property = native_managed_property(pair[0]), value = pair[1];
    const identity = css_property_identity(property);
    if (identities.has(identity)) throw new TypeError("Duplicate stylesheet declaration.");
    identities.add(identity);
    assert_css_declaration_syntax(property, value);
    return Object.freeze([property, value] as const);
  }));
}

function property_registration(input: unknown): PropertyRegistration {
  if (input === null || typeof input !== "object") throw new TypeError("Invalid @property registration.");
  const value = read_css_record(input, Object.hasOwn(input, "init") ? ["name", "syn", "inh", "init"] : ["name", "syn", "inh"]);
  const name = nonempty(value.name);
  if (!is_custom_property_name(name)) throw new TypeError("Invalid @property name.");
  if (typeof value.syn !== "string" || !is_property_syntax(value.syn)) throw new TypeError("Invalid @property syntax.");
  if (typeof value.inh !== "boolean") throw new TypeError("Invalid @property inheritance.");
  if (value.init !== undefined && typeof value.init !== "string") throw new TypeError("Invalid @property initial value.");
  const normalized = canonical_property_registration({ name, syn: value.syn, inh: value.inh, ...(value.init === undefined ? {} : { init: value.init }) });
  return Object.freeze({ name: normalized.name, syn: normalized.syn, inh: normalized.inh,
    ...(normalized.init === undefined ? {} : { init: normalized.init }) });
}

function keyframes_definition(input: unknown): KeyframesDef {
  const value = read_css_record(input, ["name", "steps"]);
  const name = nonempty(value.name);
  const stepItems = css_array_items(value.steps);
  if (stepItems.length === 0) throw new TypeError("Invalid keyframe steps.");
  const steps: [KeyframeSelector, Readonly<Record<string, string>>][] = [];
  const seen = new Set<string>();
  for (const item of stepItems) {
    const step = read_css_record(item, ["at", "declarations"]);
    const at = nonempty(step.at);
    if (!is_keyframe_selector(at)) throw new TypeError("Invalid keyframe selector.");
    if (seen.has(at)) throw new TypeError("Duplicate keyframe selector.");
    seen.add(at);
    steps.push([at, Object.fromEntries(declaration_pairs(step.declarations))]);
  }
  const normalized = canonical_keyframes_definition({ name, steps });
  return Object.freeze({ name: normalized.name, steps: Object.freeze(normalized.steps.map((step) => Object.freeze({ at: step.at, decls: Object.freeze({ ...step.decls }) }))) });
}

export function encode_document_keyframes(input: KeyframesDef): DocumentCssKeyframesRecord {
  return Object.freeze({ name: input.name, steps: Object.freeze(input.steps.map(step => Object.freeze({
    at: step.at, declarations: declaration_pairs(Object.entries(step.decls)),
  }))) });
}

export function document_css_rule_address(ruleKey: unknown, scopes: unknown): Pick<DocumentCssRuleRecord, "ruleKey" | "scopes"> {
  const key = managed_css_rule_key(nonempty(ruleKey));
  const headers = css_array_items(scopes);
  if (headers.length > 64) throw new TypeError("CSS group nesting limit exceeded.");
  return { ruleKey: key, scopes: Object.freeze(headers.map(header => managed_css_group_header(nonempty(header)))) };
}

function entry_identity(entry: Exclude<DocumentCssOrderEntry, { kind: "text" }>): string {
  return JSON.stringify(entry.kind === "rule" ? [entry.kind, entry.owner, entry.scopes, entry.ruleKey]
    : [entry.kind, entry.owner, entry.definition.name]);
}

export function decode_document_css_entry(input: unknown): DocumentCssOrderEntry {
  if (input === null || typeof input !== "object") throw new TypeError("Invalid stylesheet contribution.");
  const kind = Object.getOwnPropertyDescriptor(input, "kind")?.value;
  const optional = ["owner"];
  if (kind === "rule") {
    const entry = read_css_record(input, ["kind", "ruleKey", "scopes", "selector", "declarations"], optional);
    const declarations = declaration_pairs(entry.declarations);
    if (!declarations.length) throw new TypeError("Empty stylesheet rule.");
    return Object.freeze({ kind, ...document_css_rule_address(entry.ruleKey, entry.scopes), selector: decode_css_selector(entry.selector),
      declarations, ...read_owner(entry) });
  }
  if (kind === "text") {
    const entry = read_css_record(input, ["kind", "text"], optional);
    if (typeof entry.text !== "string") throw new TypeError("Invalid opaque stylesheet text.");
    return Object.freeze({ kind, text: entry.text, ...read_owner(entry) });
  }
  if (kind === "keyframes" || kind === "property") {
    const entry = read_css_record(input, ["kind", "definition"], optional);
    const owner = read_owner(entry);
    return kind === "keyframes"
      ? Object.freeze({ kind, definition: encode_document_keyframes(keyframes_definition(entry.definition)), ...owner })
      : Object.freeze({ kind, definition: property_registration(entry.definition), ...owner });
  }
  throw new TypeError("Invalid stylesheet contribution kind.");
}

function read_owner(entry: Record<string, unknown>): Pick<DocumentCssOrderEntry, "owner"> {
  return Object.hasOwn(entry, "owner") ? { owner: decode_css_subject(entry.owner) } : {};
}

export function decode_portable_document_stylesheet(input: unknown): PortableDocumentStylesheet {
  if (typeof input === "object" && input !== null && OWNED.has(input)) return input as PortableDocumentStylesheet;
  const record = read_css_record(input, ["format", "entries"]);
  if (record.format !== FORMAT) throw new TypeError("Incompatible Document stylesheet format.");
  const seen = new Set<string>();
  const entries = css_array_items(record.entries).map(inputEntry => {
    const entry = decode_document_css_entry(inputEntry);
    if (entry.kind !== "text") {
      const identity = entry_identity(entry);
      if (seen.has(identity)) throw new TypeError("Duplicate addressed stylesheet contribution.");
      seen.add(identity);
    }
    return entry;
  });
  const result: PortableDocumentStylesheet = Object.freeze({ format: FORMAT, entries: Object.freeze(entries) });
  OWNED.add(result);
  return result;
}

export function document_stylesheet(entries: readonly DocumentCssOrderEntry[]): PortableDocumentStylesheet {
  return decode_portable_document_stylesheet({ format: FORMAT, entries });
}

let empty: PortableDocumentStylesheet | undefined;

export function empty_portable_document_stylesheet(): PortableDocumentStylesheet {
  return empty ??= document_stylesheet([]);
}

export const encode_portable_document_stylesheet = decode_portable_document_stylesheet;
export const clone_portable_document_stylesheet = decode_portable_document_stylesheet;

export function portable_document_stylesheet_equal(a: PortableDocumentStylesheet, b: PortableDocumentStylesheet): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export function document_stylesheet_rules(value: PortableDocumentStylesheet) {
  return value.entries.filter(entry => entry.kind === "rule");
}

export function render_portable_document_stylesheet(value: PortableDocumentStylesheet): string {
  return render_portable_document_stylesheet_carriers(value).join("\n\n");
}

export function render_document_css_rule(entry: DocumentCssRuleRecord, anchor?: (subject: DocumentCssSubject) => string): string {
  const body = entry.declarations.map(([name, value]) => name + ":" + value + ";").join("");
  const rule = render_css_selector(entry.selector, anchor) + "{" + body + "}";
  return entry.scopes.reduceRight((text, header) => header + " {\n" + text + "\n}", rule);
}

export function decode_document_keyframes(definition: DocumentCssKeyframesRecord): KeyframesDef {
  return Object.freeze({ name: definition.name, steps: Object.freeze(definition.steps.map(step => Object.freeze({
    at: step.at, decls: Object.freeze(Object.fromEntries(step.declarations)),
  }))) });
}

export function render_portable_document_stylesheet_carriers(value: PortableDocumentStylesheet,
  anchor?: (subject: DocumentCssSubject) => string): readonly string[] {
  const carriers: string[] = [];
  let structured = false;
  for (const entry of value.entries) {
    if (entry.kind === "text") {
      carriers.push(entry.text);
      structured = false;
      continue;
    }
    const text = entry.kind === "rule" ? render_document_css_rule(entry, anchor)
      : entry.kind === "property" ? render_property_registration(entry.definition)
      : render_keyframes_definition(decode_document_keyframes(entry.definition), entry.definition.name, true);
    if (structured) carriers[carriers.length - 1] += "\n\n" + text;
    else carriers.push(text);
    structured = true;
  }
  return carriers;
}

export function set_portable_document_declaration(
  value: PortableDocumentStylesheet, ruleKey: string, selector: DocumentCssSelector,
  property: string, next: string | undefined, scopes: readonly string[] = [],
): PortableDocumentStylesheet {
  const prior = document_stylesheet_rules(value).find(entry => entry.owner === undefined
    && entry.ruleKey === ruleKey && JSON.stringify(entry.scopes) === JSON.stringify(scopes));
  if (next === undefined && prior === undefined) return value;
  const sameSelector = prior !== undefined && JSON.stringify(prior.selector) === JSON.stringify(selector);
  const declarations = new Map(sameSelector ? prior.declarations : undefined);
  // Escaped custom-property spellings share the same native declaration identity.
  const native = css_property_identity(property);
  const key = [...declarations.keys()].find(name => css_property_identity(name) === native) ?? property;
  if (next === undefined) declarations.delete(key);
  else declarations.set(key, next);
  const replacement = declarations.size ? {
    kind: "rule" as const, ruleKey, selector, scopes, declarations: [...declarations],
  } : undefined;
  return replace_document_css_entry(value, prior, replacement);
}

export function replace_document_css_entry(value: PortableDocumentStylesheet, prior: DocumentCssOrderEntry | undefined,
  replacement: DocumentCssOrderEntry | undefined): PortableDocumentStylesheet {
  if (prior === undefined && replacement === undefined) return value;
  const entries = [...value.entries];
  if (prior === undefined) {
    if (replacement !== undefined) entries.push(replacement);
  } else {
    const index = entries.indexOf(prior);
    if (replacement === undefined) entries.splice(index, 1);
    else entries[index] = replacement;
  }
  const result = document_stylesheet(entries);
  return portable_document_stylesheet_equal(value, result) ? value : result;
}

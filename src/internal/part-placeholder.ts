import { read_part_data_construction } from "./data-construction-source.js";
import type { OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { is_css_custom_property } from "../core/css-custom-property.js";
import { hson_lexical_cursor, starts_executable_application, tokenize_maintained_choices } from "../api/transform/parsers/hson-scanner.js";
import { read_executable_application, type ExecutableApplication } from "./executable-application.js";
import { DECLARATIVE_DATA_QUALIFIERS, is_declarative_data_value } from "./declarative-data-qualifier.js";
import { read_maintained_choice, type MaintainedChoice } from "./maintained-choice.js";
import { is_public_attr_name } from "../core/public-attrs.js";
import type { HsonNode } from "../core/types.js";
import { hson_identifier_end, is_hson_identifier } from "../core/hson-name.js";
import { part_bare_operand, part_literal_sigils } from "./part-scalar-source.js";
import { is_event_attachment_attribute } from "../core/authored-event-names.js";
import { read_bare_hson_scalar } from "../core/hson-number.js";

export const PART_OPTIONAL = "part:optional";
export const PART_DECLARATION = "hson:part";
export const PART_DECLARATION_PREFIX = "hson:part:";
export const PART_LOCAL_REFERENCE_MIGRATION = "Local Part references use ^{...}; replace the old #{...} spelling.";

/** Closed metadata namespaces are distinct from user-named attributes and
 * from governed prefixes whose suffixes are authored names. */
export function reserved_part_attribute_issue(name: string): string | undefined {
  if (name.startsWith("part:") && name !== PART_OPTIONAL) {
    return `Unknown or incomplete reserved Part metadata ${JSON.stringify(name)}; use part:optional.`;
  }
  if (name.startsWith("hson:") && name !== PART_DECLARATION) {
    return `Unknown or incomplete reserved Hson metadata ${JSON.stringify(name)}.`;
  }
}

/** Reserved construction syntax, classified before receiving/sending attributes. */
export function is_part_iterator_attribute(name: string): boolean { return name.startsWith("for:") || name.startsWith("per:"); }

export type PartIteratorDeclaration = Readonly<{ attribute: string; value?: string; source: PartReference } & (
  { kind: "array"; index?: string; key?: never } | { kind: "object"; key?: string; index?: never }
)>;

export function part_iterator_declaration(name: string, value: unknown, literalOpener = false, bare = true): PartIteratorDeclaration {
  const fields = name.split(":");
  const first = fields[1], second = fields[2];
  if ((fields[0] !== "for" && fields[0] !== "per") || fields.length < 2 || fields.length > 3
    || first === undefined || (first !== "" && !is_part_parameter_name(first))
    || (fields.length === 2 ? first === "" : second === undefined || !is_part_parameter_name(second))
    || first === second) throw new TypeError("Part iteration requires for:item[:index], for::index, per:key[:value], or per::value with distinct valid aliases.");
  const source = !literalOpener && typeof value === "string" && (bare || value.startsWith("^{")) ? whole_part_reference(value) : undefined;
  if (!literalOpener && typeof value === "string" && value.startsWith("#{")) throw new TypeError(PART_LOCAL_REFERENCE_MIGRATION);
  if (source?.namespace !== "local") throw new TypeError("Part iteration requires one whole local ^{} Data reference.");
  return fields[0] === "for"
    ? { attribute: name, kind: "array", ...(first === "" ? {} : { value: first }), ...(second === undefined ? {} : { index: second }), source }
    : { attribute: name, kind: "object", ...(first === "" ? {} : { key: first }), ...(second === undefined ? {} : { value: second }), source };
}

export function part_node_iterator(node: HsonNode): PartIteratorDeclaration | undefined {
  const attributes = Object.entries(node.$_attrs ?? {}).filter(([name]) => is_part_iterator_attribute(name));
  if (attributes.length > 1) throw new TypeError("An element may declare only one Part iterator.");
  const attribute = attributes[0];
  return attribute === undefined ? undefined : part_iterator_declaration(attribute[0], attribute[1], part_literal_sigils(node.$_attrs, attribute[0])?.has(0),
    part_bare_operand(node.$_attrs, attribute[0]));
}

/** Valued spellings must be rejected before ordinary string-flag normalization. */
export function part_declaration_issue(value: unknown, valued = false): string | undefined {
  return !valued && value === PART_DECLARATION ? undefined : "hson:part requires a flag, without a value.";
}

/** Hson flags canonically decode to their own spelling. */
export function part_optional_issue(value: unknown): string | undefined {
  return value === PART_OPTIONAL ? undefined : "part:optional requires a flag, without a value.";
}

/** Connector coordinates are reserved; every other public attribute is an input. */
export function is_part_argument_attribute(name: string): boolean {
  return !is_part_iterator_attribute(name) && !name.startsWith("^") && name !== "lib" && name !== "lib:at" && name !== "at" && name !== PART_OPTIONAL && name !== PART_DECLARATION;
}

export const is_part_parameter_name = is_hson_identifier;

export const PART_QUALIFIERS = [...DECLARATIVE_DATA_QUALIFIERS, "doc"] as const;
export type PartQualifier = typeof PART_QUALIFIERS[number];
export type PartArgumentKind = "scalar" | PartQualifier;
export type PartScalarQualifier = "str" | "num" | "bool";
export type PartDataQualifier = "data" | "arr" | "obj";
export const is_part_data_qualifier = (kind: PartArgumentKind | undefined): kind is PartDataQualifier =>
  kind === "data" || kind === "arr" || kind === "obj";
export const is_part_scalar_qualifier = (kind: PartArgumentKind | undefined): kind is PartScalarQualifier =>
  kind === "str" || kind === "num" || kind === "bool";
export function part_argument_matches_receiver(outgoing: PartArgumentKind, receiver: PartArgumentKind): boolean {
  return outgoing === receiver || receiver === "data" && outgoing !== "doc" && outgoing !== "scalar"
    || receiver === "scalar" && (outgoing === "data" || is_part_scalar_qualifier(outgoing));
}
export function is_part_scalar_argument(argument: ReturnType<typeof part_argument_name>):
  argument is Readonly<{ name: string; kind: PartScalarQualifier }> {
  return is_part_scalar_qualifier(argument?.kind);
}
const part_qualifier = (spelling: string | undefined): PartQualifier | undefined =>
  PART_QUALIFIERS.find(kind => kind === spelling);

/** Normalize sending suffixes; coordinates are never bindings. */
export function part_argument_name(raw: string): Readonly<{ name: string; kind: PartArgumentKind }> | undefined {
  if (!raw.startsWith(":")) return undefined;
  const [name, suffix, extra] = raw.slice(1).split(":");
  if (name === undefined || extra !== undefined || !is_part_parameter_name(name)) return undefined;
  const kind = part_qualifier(suffix);
  return kind === undefined ? undefined : { name, kind };
}

/** A receiver can supply the qualifier for a whole maintained operand. */
export function inferred_part_argument_name(raw: string): string | undefined {
  const name = raw.startsWith(":") ? raw.slice(1) : "";
  return is_part_parameter_name(name) ? name : undefined;
}

export function part_argument_issue(raw: string): string {
  const direction = part_direction_issue("hson-part", raw);
  if (direction !== undefined) return direction;
  const [name, suffix, extra] = raw.slice(raw.startsWith(":") ? 1 : 0).split(":");
  if (raw.startsWith(":") && name !== undefined && is_part_parameter_name(name) && suffix !== undefined && extra === undefined && part_qualifier(suffix) === undefined) {
    return `Unknown Part argument qualifier ${JSON.stringify(suffix)} in ${JSON.stringify(raw)}.`;
  }
  return `Invalid hson-part parameter ${JSON.stringify(raw)}. Supply an outgoing argument as :name:type=value.`;
}

export type PartReference = Readonly<{ namespace: "incoming" | "local"; name: string; path: readonly (string | number)[]; optional: boolean; reference: string; start: number; end: number }>;
export type ReferenceSegment = "sigil" | "punctuation" | "close" | "root" | "member" | "key" | "index";

/** One bounded selector scanner, shared by runtime, source facts and editor checkpoints.
 * Quoted property keys use JSON escapes; braces inside a key never close a reference. */
export function scan_part_reference(value: string, start: number, incomplete = false,
  observe?: (segment: ReferenceSegment, start: number, end: number, closed?: boolean) => void): PartReference | undefined {
  if (value[start] !== "%" && value[start] !== "^") return undefined;
  const braced = value[start + 1] === "{";
  observe?.("sigil", start, start + 1);
  if (braced) observe?.("punctuation", start + 1, start + 2);
  const namespace = value[start] === "%" ? "incoming" : "local";
  let at = start + (braced ? 2 : 1);
  const nameAt = at;
  const name = (): string | undefined => {
    const begin = at;
    at = hson_identifier_end(value, at);
    return at === begin ? undefined : value.slice(begin, at);
  };
  const root = name();
  if (root !== undefined) {
    if (!incomplete && !is_part_parameter_name(root)) return undefined;
    observe?.("root", nameAt, at);
  }
  if (root === undefined && (!incomplete || at < value.length && (!braced || value[at] !== "}"))) return undefined;
  if (!braced) {
    const path: (string | number)[] = [];
    while (value[at] === ".") {
      const dot = at++;
      observe?.("punctuation", dot, at);
      const begin = at;
      if (/[0-9]/.test(value[at] ?? "")) {
        while (/[0-9]/.test(value[at] ?? "")) at++;
        const token = value.slice(begin, at), index = Number(token);
        if (!/^(0|[1-9][0-9]*)$/.test(token) || !Number.isSafeInteger(index)) return undefined;
        observe?.("index", begin, at);
        path.push(index);
      } else {
        const member = name();
        if (member === undefined) {
          if (!incomplete || at !== value.length) return undefined;
          break;
        }
        observe?.("member", begin, at);
        path.push(member);
      }
    }
    const optional = value[at] === "?";
    if (optional) { observe?.("punctuation", at, at + 1); at++; }
    return { path, optional, namespace, name: root ?? "", reference: value.slice(nameAt, at), start, end: at };
  }
  const tail = scan_part_reference_tail(value, at, incomplete, observe);
  if (tail !== undefined) {
    const { path, optional, end, referenceEnd } = tail;
    return { path, optional, namespace, name: root ?? "", reference: value.slice(nameAt, referenceEnd), start, end };
  }
}

/** Scan numeric-dot and exact-key selectors after an already qualified root. */
export function scan_part_reference_tail(value: string, start: number, incomplete = false,
  observe?: (segment: ReferenceSegment, start: number, end: number, closed?: boolean) => void):
  (Pick<PartReference, "path" | "optional" | "end"> & { referenceEnd: number }) | undefined {
  let at = start;
  const atEnd = (): boolean => incomplete && (at === value.length || value[at] === "}");
  const path: (string | number)[] = [];
  let optional = false;
  const result = () => {
    if (value[at] === "}") observe?.("close", at, at + 1);
    return { path, optional, end: at + Number(value[at] === "}"), referenceEnd: at };
  };
  const name = (): string | undefined => {
    const begin = at;
    at = hson_identifier_end(value, at);
    return at === begin ? undefined : value.slice(begin, at);
  };
  const quotedKey = (): string | undefined => {
    const begin = at++;
    while (at < value.length && value[at] !== '"') {
      if (value[at] === "\\") at++;
      at++;
    }
    observe?.("key", begin, Math.min(at + 1, value.length), at < value.length);
    if (at >= value.length) return undefined;
    try { return JSON.parse(value.slice(begin, ++at)); } catch { return undefined; }
  };
  const numericKey = (): number | undefined => {
    const begin = at;
    while (at < value.length && /[0-9]/.test(value[at]!)) at++;
    const token = value.slice(begin, at), index = Number(token);
    if (!/^(0|[1-9][0-9]*)$/.test(token) || !Number.isSafeInteger(index)) return undefined;
    observe?.("index", begin, at);
    return index;
  };
  while (at < value.length && value[at] !== "}") {
    if (value[at] === "?") {
      optional = true; observe?.("punctuation", at, at + 1); at++;
      return value[at] === "}" || atEnd() ? result() : undefined;
    }
    if (value[at] !== ".") return undefined;
    observe?.("punctuation", at, at + 1);
    const begin = ++at;
    const lead = value[at] ?? "";
    const key = lead === '"' ? quotedKey()
      : /[0-9]/.test(lead) ? numericKey()
      : name();
    if (key === undefined) {
      if (lead === '"' && incomplete && at >= value.length) return { ...result(), end: value.length };
      return begin === at && atEnd() ? result() : undefined;
    }
    if (lead !== '"' && typeof key === "string") observe?.("member", begin, at);
    path.push(key);
  }
  return value[at] === "}" || atEnd() ? result() : undefined;
}

export function part_placeholder_matches(value: string, invalid?: (message: string, offset: number) => void,
  literalSigils?: ReadonlySet<number>, selector = false): readonly PartReference[] | undefined {
  const matches: PartReference[] = [];
  let at = 0;
  while ((at = next_part_reference(value, at, selector)) !== -1) {
    if (literalSigils?.has(at)) { at++; continue; }
    const match = scan_part_reference(value, at);
    if (match === undefined) {
      invalid?.(value.startsWith("#{", at) ? PART_LOCAL_REFERENCE_MIGRATION : "Invalid Part placeholder.", at);
      return undefined;
    }
    matches.push(match); at = match.end;
  }
  return matches;
}

/** Read one governed string left to right so a quoted path key is never a second operand. */
export function has_authored_part_opener(value: string, literal?: ReadonlySet<number>): boolean {
  for (const match of value.matchAll(/[%^?]\{/g)) if (!literal?.has(match.index)) return true;
  return false;
}

export function part_scoped_text_references(value: string, literal?: ReadonlySet<number>): readonly (PartReference | MaintainedChoice)[] {
  const matches: (PartReference | MaintainedChoice)[] = [];
  let readTokens: ReturnType<typeof tokenize_maintained_choices> | undefined;
  const readChoice = (start: number) => (readTokens ??= tokenize_maintained_choices(value))(start);
  const opener = /[%^?]\{/g;
  while (true) {
    const found = opener.exec(value);
    if (found === null) return matches;
    if (literal?.has(found.index)) continue;
    const start = found.index;
    const match = found[0] === "?{" ? read_maintained_choice(value, start, readChoice) : scan_part_reference(value, start);
    if (match === undefined) throw new TypeError("Invalid Part placeholder.");
    if ("alternatives" in match && match.alternatives?.some(alternative => !("value" in alternative) && literal?.has(alternative.start))) {
      throw new TypeError("A maintained Part alternative requires an authored reference opener.");
    }
    matches.push(match);
    opener.lastIndex = match.end;
  }
}

export function whole_part_reference(value: string): PartReference | undefined {
  if (value[0] !== "%" && value[0] !== "^") return undefined;
  const match = scan_part_reference(value, 0);
  return match?.end === value.length ? match : undefined;
}

/** A bounded lexical selection with the established absence-fallback operand.
 * Reference paths are read by the ordinary selector; fallback Data is read by
 * the existing maintained-choice reader, never a second expression language. */
export function scan_part_lexical_fallback(source: string, start = 0): Readonly<{
  reference: PartReference; fallback: string | number | boolean | null; start: number; end: number;
}> | undefined {
  if (!source.startsWith("^{", start)) return undefined;
  let quote = false, escaped = false, operator = -1, after = -1;
  const limit = Math.min(source.length, start + 8192);
  for (let at = start + 2; at < limit; at++) {
    const ch = source[at];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') quote = false;
      continue;
    }
    if (ch === '"') { quote = true; continue; }
    if (ch === "}") return undefined;
    if (/[ \t\r\n]/.test(ch ?? "") || source.startsWith("//", at)) {
      const tail = hson_lexical_cursor(source.slice(at, limit));
      try {
        if (!tail.skipTrivia() || tail.bareName() !== "OR" || !tail.skipTrivia()) return undefined;
        operator = at;
        after = at + tail.offset();
        break;
      } catch { return undefined; }
    }
  }
  if (operator < 0) return undefined;
  const head = source.slice(start, operator), reference = scan_part_reference(head + "}", 0);
  if (reference?.namespace !== "local" || reference.end !== head.length + 1) return undefined;
  const synthetic = "?{fallback OR " + source.slice(after, limit);
  let choice: MaintainedChoice | undefined;
  try { choice = read_maintained_choice(synthetic, 0); } catch { return undefined; }
  const alternative = choice?.alternatives;
  if (alternative?.length !== 1 || !("value" in alternative[0]!)) return undefined;
  const fallback = alternative[0]!.value;
  if (fallback !== null && typeof fallback !== "string" && typeof fallback !== "number" && typeof fallback !== "boolean") return undefined;
  const end = after + choice!.end - "?{fallback OR ".length;
  return {reference: {...reference, start, end: operator, optional: true}, fallback, start, end};
}

export function part_reference_text(reference: PartReference): string {
  return `${reference.namespace === "incoming" ? "%" : "^"}{${reference.reference}}`;
}

/** Receiving prefixes apply only to definition elements, never connectors. */
export function is_part_receiving_attribute(tag: string, name: string): boolean {
  return tag.toLowerCase() !== "hson-part" && name.includes(":") && part_qualifier(name.split(":")[0]) !== undefined;
}

/** Call only in governed Part contexts; ordinary HTML attributes keep their meaning.
 * Overlapping names such as data:data are interpreted by their receiving/sending position. */
export function part_direction_issue(tag: string, name: string, flag = false): string | undefined {
  if (is_part_iterator_attribute(name)) return undefined;
  const fields = name.split(":");
  if (fields.length < 2) return undefined;
  const prefix = part_qualifier(fields[0]), suffix = part_qualifier(fields.at(-1));
  if (tag.toLowerCase() === "hson-part") {
    if (!name.startsWith(":") && fields.length === 2) {
      const replacement = suffix !== undefined ? `:${name}` : prefix === undefined ? undefined : `:${fields[1]}:${prefix}`;
      if (replacement !== undefined) return `Part sending arguments use :name:type; replace ${JSON.stringify(name)} with ${JSON.stringify(replacement)}.`;
    }
  } else if ((suffix === "data" || suffix === "doc") && prefix === undefined
    && !(flag && is_event_attachment_attribute(name))) {
    // Keep the existing structured migration. Scalar receivers have a known
    // prefix. A scalar suffix alone can also be an ordinary attribute name.
    return `Part receiving declarations use type:local; replace ${JSON.stringify(name)} with ${JSON.stringify(`${suffix}:${name.slice(0, -suffix.length - 1)}`)}.`;
  }
  return undefined;
}

/** Quoted whole presentation can forward an established string binding. */
export function inferred_part_reference(value: unknown, bare: boolean, escaped?: ReadonlySet<number>): PartReference | undefined {
  if (typeof value !== "string" || escaped?.has(0) || !bare && !value.startsWith("^{")) return undefined;
  return whole_part_reference(value);
}

/** A receiving declaration binds one incoming root, never a selected subtree. */
export type PartReceivingDeclaration = Readonly<{ name: string; kind: PartQualifier; reference: PartReference }>;
export function part_receiving_declaration(raw: string, value: unknown, bare: boolean): PartReceivingDeclaration {
  const [prefix, name, extra] = raw.split(":");
  const kind = part_qualifier(prefix);
  const reference = typeof value === "string" && (bare || value.startsWith("%{")) ? whole_part_reference(value) : undefined;
  if (kind === undefined || name === undefined || extra !== undefined || !is_part_parameter_name(name)) {
    throw new TypeError(`Invalid Part receiving declaration ${JSON.stringify(raw)}.`);
  }
  if (reference === undefined || reference.namespace !== "incoming" || reference.path.length !== 0) {
    throw new TypeError(`Part receiving declaration ${JSON.stringify(raw)} requires one whole incoming argument reference.`);
  }
  return { name, kind, reference };
}

export type PartLocalInitialization = Readonly<{
  name: string;
  kind: PartDataQualifier | PartScalarQualifier;
  initializer: MaintainedChoice | PartReference | ExecutableApplication | Readonly<{ literal: OrderedProjectedValue }>
    | Readonly<{ interpolation: string; references: readonly (PartReference | MaintainedChoice)[] }>
    | Readonly<{ lexicalFallback: NonNullable<ReturnType<typeof scan_part_lexical_fallback>> }>;
}>;
export type PartRootBinding = PartReceivingDeclaration | PartLocalInitialization;

export function part_root_binding(raw: string, value: unknown, bare: boolean, literalSigils?: ReadonlySet<number>): PartRootBinding {
  if (bare && typeof value === "string" && value.startsWith("^{")) {
    const lexicalFallback = scan_part_lexical_fallback(value);
    if (lexicalFallback !== undefined && lexicalFallback.end === value.length) {
      const [prefix, name, extra] = raw.split(":"), kind = part_qualifier(prefix), fallback = lexicalFallback.fallback;
      if (!is_part_scalar_qualifier(kind) || name === undefined || !is_part_parameter_name(name) || extra !== undefined
        || (kind === "str" ? typeof fallback !== "string" : kind === "num" ? typeof fallback !== "number" || !Number.isFinite(fallback) : typeof fallback !== "boolean")) {
        throw new TypeError(`Part initializer ${JSON.stringify(raw)} requires a compatible fallback.`);
      }
      return {kind, name, initializer: {lexicalFallback}};
    }
  }
  if (bare && typeof value === "string" && (value.startsWith("?{") || value.startsWith("^"))) {
    const [prefix, name, extra] = raw.split(":");
    const kind = part_qualifier(prefix);
    if ((!is_part_data_qualifier(kind) && !is_part_scalar_qualifier(kind)) || name === undefined
      || !is_part_parameter_name(name) || extra !== undefined) {
      throw new TypeError(`Invalid typed Part initializer ${JSON.stringify(raw)}.`);
    }
    const initializer = starts_executable_application(value) ? read_executable_application(value, true)
      : value.startsWith("?{") ? read_maintained_choice(value, 0) : whole_part_reference(value);
    if (initializer === undefined || initializer.end !== value.length) {
      throw new TypeError(`Part initializer ${JSON.stringify(raw)} requires one whole maintained or lexical reference.`);
    }
    return { kind, name, initializer };
  }
  const [prefix, name, extra] = raw.split(":");
  const kind = part_qualifier(prefix);
  if (is_part_data_qualifier(kind) && name !== undefined && is_part_parameter_name(name) && extra === undefined
    && bare && typeof value === "string" && value.startsWith("{")) {
    const construction = read_part_data_construction(value, bare)!;
    if (construction.slots.length !== 0 || !is_declarative_data_value(kind, construction.shape)) {
      throw new TypeError(`A Part ${kind} initializer requires compatible literal Data or a whole reference.`);
    }
    return {kind, name, initializer: {literal: construction.shape}};
  }
  if (is_part_scalar_qualifier(kind) && name !== undefined && is_part_parameter_name(name) && extra === undefined
    && typeof value === "string" && !((bare || value.startsWith("%{")) && whole_part_reference(value)?.namespace === "incoming" && !literalSigils?.has(0))) {
    if (kind === "str" && !bare) {
      const references = part_scoped_text_references(value, literalSigils);
      return {kind, name, initializer: references.length === 0 ? {literal: value} : {interpolation: value, references}};
    }
    const literal = bare ? read_bare_hson_scalar(value) : undefined;
    if (kind === "num" && typeof literal === "number" || kind === "bool" && typeof literal === "boolean") {
      return {kind, name, initializer: {literal}};
    }
    throw new TypeError(`Part initializer ${JSON.stringify(raw)} requires a compatible ${kind} operand.`);
  }
  return part_receiving_declaration(raw, value, bare);
}

/** Exact decoded replacement span, including selectors but excluding %{ and }. */
export function part_reference_checkpoint(value: string, cursor: number, bare = false): Readonly<{ start: number; end: number; prefix: string; complete: boolean; optional?: true; namespace: "incoming" | "local" }> | undefined {
  let at = 0;
  while ((at = bare && at === 0 && (value[0] === "^" || value[0] === "%") ? 0 : next_part_reference(value, at)) !== -1) {
    const braced = value[at + 1] === "{";
    const nameAt = at + (braced ? 2 : 1);
    if (nameAt > cursor) break;
    let closingBrace: number | undefined;
    const match = scan_part_reference(value, at, true, (segment, start) => {
      if (segment === "close") closingBrace = start;
    });
    if (match === undefined) return undefined;
    const complete = braced ? closingBrace !== undefined : match.name !== "" && !value.slice(at, match.end).endsWith(".");
    const close = closingBrace ?? match.end;
    const end = close - (match.optional ? 1 : 0);
    if (cursor <= close) {
      if (scan_part_reference(value.slice(0, cursor), at, true) === undefined) return undefined;
      return { namespace: match.namespace, start: nameAt, end: close, prefix: value.slice(nameAt, Math.min(cursor, end)), complete,
        ...(match.optional ? { optional: true } : {}) };
    }
    at = match.end;
    if (!braced) break;
  }
  return undefined;
}

export function is_part_maintained_operand(tag: string, name: string): boolean {
  return tag.toLowerCase() === "hson-part" && (part_argument_name(name) !== undefined || inferred_part_argument_name(name) !== undefined) || is_part_receiving_attribute(tag, name);
}

export function is_part_maintained_attribute(tag: string, name: string): boolean {
  return tag.toLowerCase() !== "hson-part" && !is_part_receiving_attribute(tag, name)
    && !is_part_iterator_attribute(name) && !is_event_attachment_attribute(name)
    && (is_public_attr_name(name) || is_css_custom_property(name)) && part_placeholder_placement_issue([], {name, value: ""}, tag) === undefined;
}

/** contentTags are the owners of enclosing content, excluding an attribute's own element. */
export function part_placeholder_placement_issue(contentTags: readonly string[], attribute?: Readonly<{ name: string; value: unknown }>, tag?: string): string | undefined {
  if (contentTags.some(tag => ["script", "style"].includes(tag.toLowerCase()))) return "Part placeholders in script/style content are unsupported.";
  if (attribute !== undefined) {
    const argument = tag?.toLowerCase() === "hson-part" ? part_argument_name(attribute.name) : undefined;
    if ((argument === undefined || argument.kind === "scalar") && /^on/i.test(attribute.name) && typeof attribute.value === "string") return "Part placeholders in event-handler attributes are unsupported.";
    if (attribute.name === "style") return "Part placeholders in style attributes are unsupported.";
    if (typeof attribute.value === "object" && attribute.value !== null) return "Part placeholders in structured attributes are unsupported.";
  }
  return undefined;
}

export function part_structural_reference(node: HsonNode): PartReference | undefined {
  const attrs = node.$_attrs ?? {};
  if (Object.keys(attrs).some(name => name.startsWith("#{"))) throw new TypeError(PART_LOCAL_REFERENCE_MIGRATION);
  const keys = Object.keys(attrs).filter(name => name.startsWith("^"));
  if (!keys.length) return undefined;
  const key = keys[0]!;
  const reference = whole_part_reference(key);
  if (node.$_tag.toLowerCase() !== "hson-part" || keys.length !== 1 || reference?.namespace !== "local"
    || reference.path.length || attrs[key] !== key || node.$_content.length
    || Object.keys(attrs).some(name => name !== key && name !== PART_OPTIONAL)) {
    throw new TypeError("Structural hson-part requires one standalone local Document reference, optional flag, and no lib/at or arguments.");
  }
  return reference;
}

export function has_part_reference(value: string): boolean { return /[%^]\{/.test(value); }
function next_part_reference(value: string, start: number, selector = false): number {
  const incoming = value.indexOf("%{", start), local = value.indexOf("^{", start);
  const next = incoming < 0 ? local : local < 0 ? incoming : Math.min(incoming, local);
  // In a selector the obsolete sigil occupies an invalid relationship position.
  const legacy = selector ? value.indexOf("#{", start) : -1;
  return next < 0 ? legacy : legacy < 0 ? next : Math.min(next, legacy);
}

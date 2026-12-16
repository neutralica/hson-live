import { HSON_SYS_PREFIX } from "./constants.js";

const BARE_NAME_START = /^[A-Za-z_:]$/;
const BARE_NAME_CHAR = /^[A-Za-z0-9:._-]$/;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const IDENTIFIER_START = /^[A-Za-z_]$/;
const IDENTIFIER_CHAR = /^[A-Za-z0-9_-]$/;
const ATTRIBUTE_NAME = /^[A-Za-z_:][A-Za-z0-9:._-]*$/;

export function is_hson_bare_name_start(value: string): boolean {
  return BARE_NAME_START.test(value);
}

export function is_hson_bare_name_char(value: string): boolean {
  return BARE_NAME_CHAR.test(value);
}

/** Attribute, presence-flag, and metadata names share this unquoted grammar. */
export function is_valid_hson_attribute_name(value: string): boolean {
  return ATTRIBUTE_NAME.test(value);
}

/** Reserved structural and operator namespaces are unavailable to ordinary names. */
export function is_reserved_hson_name(value: string): boolean {
  return value.startsWith(HSON_SYS_PREFIX) || value.startsWith("$_");
}

/** Return whether one ordinary data name is outside Hson's reserved namespaces. */
export function is_valid_hson_data_name(value: unknown): value is string {
  return typeof value === "string" && !is_reserved_hson_name(value);
}

/** Require one ordinary canonical Hson data-object member name. */
export function assert_valid_hson_data_name(value: unknown): asserts value is string {
  if (is_valid_hson_data_name(value)) return;
  throw new TypeError(
    `Reserved Hson prefix in data object key ${JSON.stringify(value)}.`,
  );
}

export function is_bare_hson_name(value: string): boolean {
  return IDENTIFIER.test(value);
}

export function quote_hson_name(value: string): string {
  let escaped = "";
  for (const char of value) {
    const unit = char.charCodeAt(0);
    if (char === "\\") escaped += "\\\\";
    else if (char === "'") escaped += "\\'";
    else if (char === "\b") escaped += "\\b";
    else if (char === "\f") escaped += "\\f";
    else if (char === "\n") escaped += "\\n";
    else if (char === "\r") escaped += "\\r";
    else if (char === "\t") escaped += "\\t";
    // String iteration keeps valid surrogate pairs together.
    else if (unit < 0x20 || (char.length === 1 && unit >= 0xd800 && unit <= 0xdfff)) {
      escaped += `\\u${unit.toString(16).padStart(4, "0")}`;
    }
    else escaped += char;
  }
  return `'${escaped}'`;
}

export function serialize_hson_name(value: string): string {
  return is_bare_hson_name(value) ? value : quote_hson_name(value);
}

/** Governed symbols use one atom, outside Hson's reserved namespaces. */
export function is_hson_identifier(value: unknown): value is string {
  return is_valid_hson_data_name(value) && is_bare_hson_name(value);
}

/** Locate the end of one lexical atom. Placement and reserved names are checked by its owner. */
export function hson_identifier_end(source: string, start: number, limit = source.length): number {
  if (start >= limit || !IDENTIFIER_START.test(source.charAt(start))) return start;
  let end = start + 1;
  while (end < limit && IDENTIFIER_CHAR.test(source.charAt(end))) end += 1;
  return end;
}

/** Require an individual Library or Part identifier. */
export function assert_hson_identifier_name(value: string, category: "Library" | "Part"): void {
  if (!is_hson_identifier(value)) throw new TypeError(`${category} name ${JSON.stringify(value)} must be a governed Hson identifier.`);
}

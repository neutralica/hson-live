import { HSON_MAX_NESTING } from "../core/constants.js";
import { is_hson_bare_name_start, is_hson_bare_name_char } from "../core/hson-name.js";

export type AuthoredPathPart = string | number;
export type AuthoredReference = Readonly<{
  library: string;
  member?: string;
  path: readonly AuthoredPathPart[];
  start: number;
  end: number;
}>;

export function whole_maintained_reference(value: unknown, authoredBare: boolean): AuthoredReference | undefined {
  if (!authoredBare || typeof value !== "string") return undefined;
  const reference = scan_maintained_reference(value, 0);
  return reference?.end === value.length ? reference : undefined;
}

export function is_maintained_definition_name(name: string): boolean {
  return name.length > 0 && name.length <= 1024 && is_hson_bare_name_start(name[0]!)
    && [...name].every(char => char !== "." && is_hson_bare_name_char(char));
}

/** Shared address recognition, including an address with no closing delimiter yet. */
export function maintained_reference_address(source: string, start: number, limit = Math.min(source.length, start + 8192)) {
  if (!source.startsWith("?{", start)) return undefined;
  let at = start + 2;
  const name = () => {
    const from = at;
    if (at >= limit || !is_hson_bare_name_start(source[at] ?? "")) return undefined;
    while (at < limit && source[at] !== "." && is_hson_bare_name_char(source[at]!)) at += 1;
    return at - from > 1024 ? undefined : source.slice(from, at);
  };
  const library = name();
  if (library === undefined) return undefined;
  let member: string | undefined;
  if (source[at] === "/" && !source.startsWith("/>", at)) {
    at += 1;
    member = name();
    if (member === undefined) return undefined;
  }
  return { library, member, end: at };
}

/** The only trivia inside a maintained operand is between its address and path. */
export function maintained_path_start(source: string, addressEnd: number, limit: number): number {
  while (addressEnd < limit && /[ \t\r\n]/.test(source[addressEnd]!)) addressEnd += 1;
  return addressEnd;
}

/** Read a governed operand at its authored position. The caller owns placement and literal boundaries. */
export function scan_maintained_reference(source: string, start: number, limit = Math.min(source.length, start + 8192)): AuthoredReference | undefined {
  const address = maintained_reference_address(source, start, limit);
  if (address === undefined) return undefined;
  const { library, member } = address;
  let at = address.end;
  const path: AuthoredPathPart[] = [];
  const pathStart = maintained_path_start(source, at, limit);
  if (source[pathStart] === "«") {
    at = pathStart + 1;
    do {
      if (path.length >= HSON_MAX_NESTING - 1) return undefined;
      const from = at;
      if (source[at] === '"') {
        at += 1;
        while (at < limit && source[at] !== '"') {
          if (source[at] === "\\") at += 1;
          at += 1;
        }
        if (at >= limit || source[at++] !== '"') return undefined;
        try { path.push(JSON.parse(source.slice(from, at))); }
        catch { return undefined; }
      } else {
        while (at < limit && source[at] !== "." && is_hson_bare_name_char(source[at]!)) at += 1;
        if (from === at) return undefined;
        const key = source.slice(from, at);
        const index = Number(key);
        if (/^[+-]?[0-9]+$/.test(key)) {
          if (!/^(0|[1-9][0-9]*)$/.test(key) || !Number.isSafeInteger(index)) return undefined;
          path.push(index);
        } else path.push(key);
      }
    } while (source[at++] === ".");
    if (source[at - 1] !== "»") return undefined;
  }
  if (at >= limit || source[at] !== "}") return undefined;
  return { library, ...(member === undefined ? {} : { member }), path, start, end: at + 1 };
}

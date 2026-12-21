import { HSON_MAX_NESTING } from "../core/constants.js";
import { hson_identifier_end, is_hson_identifier } from "../core/hson-name.js";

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

export function is_maintained_definition_name(name: unknown): name is string {
  return is_hson_identifier(name) && name.length <= 1024;
}

/** Shared address recognition, including an address with no closing delimiter yet. */
export function maintained_reference_address(source: string, start: number, limit = Math.min(source.length, start + 8192)) {
  if (!source.startsWith("?{", start)) return undefined;
  let at = maintained_path_start(source, start + 2, limit);
  const name = () => {
    const from = at;
    at = hson_identifier_end(source, at, limit);
    const value = source.slice(from, at);
    return is_maintained_definition_name(value) ? value : undefined;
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

/** Optional padding around the address and path. */
export function maintained_path_start(source: string, addressEnd: number, limit: number): number {
  while (addressEnd < limit && /[ \t\r\n]/.test(source[addressEnd]!)) addressEnd += 1;
  return addressEnd;
}

/** Read a governed operand at its authored position. The caller owns placement and literal boundaries. */
export function scan_maintained_reference_head(source: string, start: number, limit = Math.min(source.length, start + 8192),
  quotedKey?: (start: number, end: number, closed: boolean) => void, pathPart?: (start: number, end: number) => void): AuthoredReference | undefined {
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
        quotedKey?.(from, Math.min(at + 1, limit), at < limit);
        if (at >= limit || source[at++] !== '"') return undefined;
        try { path.push(JSON.parse(source.slice(from, at))); }
        catch { return undefined; }
      } else {
        at = hson_identifier_end(source, from, limit);
        if (at !== from) {
          path.push(source.slice(from, at));
        } else {
          while (at < limit && /[0-9]/.test(source[at]!)) at += 1;
          if (at === from) return undefined;
          const key = source.slice(from, at);
          const index = Number(key);
          if ((key.length > 1 && key[0] === "0") || !Number.isSafeInteger(index)) return undefined;
          path.push(index);
        }
      }
      pathPart?.(from, at);
    } while (source[at++] === ".");
    if (source[at - 1] !== "»") return undefined;
    at = maintained_path_start(source, at, limit);
  } else {
    at = pathStart;
  }
  if (at >= limit) return undefined;
  return { library, ...(member === undefined ? {} : { member }), path, start, end: at };
}

export function scan_maintained_reference(source: string, start: number, limit?: number): AuthoredReference | undefined {
  const head = scan_maintained_reference_head(source, start, limit);
  if (head === undefined || source[head.end] !== "}") return undefined;
  return { ...head, end: head.end + 1 };
}

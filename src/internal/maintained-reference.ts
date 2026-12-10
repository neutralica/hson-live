import { HSON_MAX_NESTING } from "../core/constants.js";
import { is_hson_bare_name_start, is_hson_bare_name_char } from "../core/hson-name.js";

export type AuthoredPathPart = string | Readonly<{ key: string; index: number }>;
export type AuthoredReference = Readonly<{
  library: string;
  member?: string;
  path: readonly AuthoredPathPart[];
  start: number;
  end: number;
}>;

export function is_maintained_definition_name(name: string): boolean {
  return name.length > 0 && name.length <= 1024 && is_hson_bare_name_start(name[0]!)
    && [...name].every(char => char !== "." && is_hson_bare_name_char(char));
}

/** Read a governed operand at its authored position. The caller owns placement and literal boundaries. */
export function scan_maintained_reference(source: string, start: number): AuthoredReference | undefined {
  if (!source.startsWith("?{", start)) return undefined;
  const limit = Math.min(source.length, start + 8192);
  let at = start + 2;
  const name = () => {
    const from = at;
    if (!is_hson_bare_name_start(source[at] ?? "")) return undefined;
    while (at < limit && source[at] !== "." && is_hson_bare_name_char(source[at]!)) at += 1;
    return at - from > 1024 ? undefined : source.slice(from, at);
  };
  const library = name();
  if (library === undefined) return undefined;
  let member: string | undefined;
  if (source[at] === "/") {
    at += 1;
    member = name();
    if (member === undefined) return undefined;
  }
  const path: AuthoredPathPart[] = [];
  if (source[at] === " ") {
    while (at < limit && source[at] === " ") at += 1;
    if (source[at++] !== "«") return undefined;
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
        path.push(/^(0|[1-9][0-9]*)$/.test(key) && Number.isSafeInteger(index) ? { key, index } : key);
      }
    } while (source[at++] === ".");
    if (source[at - 1] !== "»") return undefined;
  }
  if (at >= limit || source[at] !== "}") return undefined;
  return { library, ...(member === undefined ? {} : { member }), path, start, end: at + 1 };
}
